import { describe, expect, it, vi } from 'vitest';
import {
  validateChatGrounding,
  validateExplainGrounding,
} from '@/lib/ai/grounding';
import { sanitizePromptInput } from '@/lib/ai/sanitize';

const sampleProposal = {
  id: 'prop-1',
  donorFacilityName: 'SMS District Hospital',
  donorHfrCode: 'HFR-RJ-001',
  recipientFacilityName: 'Bagru PHC',
  recipientHfrCode: 'HFR-RJ-003',
  medicineName: 'Paracetamol 500mg',
  batchNumber: 'PCM-2026-A1',
  batchExpiryDate: '2027-02-15',
  daysUntilExpiry: 76,
  isExpiringBatch: false,
  quantity: 120,
  unitCostInr: 2,
  rupeesSaved: 240,
  distanceKm: 28.4,
  stockoutDaysPrevented: 6,
  donorDaysRemainingAfter: 22.5,
  recipientDaysAfter: 18,
};

describe('AI Prompt Sanitization & Output Grounding', () => {
  it('strips control characters and caps prompt length', () => {
    const dirty = 'Hello\x00\x07\x1F   world\r\nignore\x7F';
    expect(sanitizePromptInput(dirty, 50)).toBe('Hello world\nignore');
    expect(sanitizePromptInput('a'.repeat(100), 20)).toHaveLength(20);
  });

  it('accepts grounded explain output matching engine values', () => {
    const res = validateExplainGrounding(
      {
        rootCause: 'Bagru PHC needs Paracetamol 500mg.',
        whyThisDonor:
          'SMS District Hospital (28.4 km) retains 22.5 days after transferring 120 units from batch PCM-2026-A1 (exp 2027-02-15).',
        riskIfDelayed: 'Risks ₹240 in public health inventory.',
        formalTransferOrderText:
          'Transfer 120 units of Paracetamol 500mg from SMS District Hospital to Bagru PHC.',
      },
      { proposal: sampleProposal }
    );
    expect(res.valid).toBe(true);
  });

  it('rejects LLM explain output that hallucinates a number or date', () => {
    const badNumber = validateExplainGrounding(
      {
        rootCause: 'Bagru PHC needs Paracetamol 500mg.',
        whyThisDonor:
          'SMS District Hospital will transfer 999 units.',
        riskIfDelayed: 'Risks ₹240.',
        formalTransferOrderText: 'Transfer 999 units to Bagru PHC.',
      },
      { proposal: sampleProposal }
    );
    expect(badNumber.valid).toBe(false);
    expect(badNumber.reason).toContain('ungrounded_number:999');

    const badDate = validateExplainGrounding(
      {
        rootCause: 'Bagru PHC needs Paracetamol 500mg.',
        whyThisDonor:
          'SMS District Hospital batch expires 2029-12-31.',
        riskIfDelayed: 'Risks ₹240.',
        formalTransferOrderText: 'Transfer 120 units.',
      },
      { proposal: sampleProposal }
    );
    expect(badDate.valid).toBe(false);
    expect(badDate.reason).toContain('ungrounded_date');
  });

  it('rejects chat reply with hallucinated numbers', () => {
    const context = {
      scopeLabel: 'Bagru PHC',
      criticalCount: 1,
      expiryRiskCount: 2,
      topCritical: [
        {
          facilityName: 'Bagru PHC',
          medicineName: 'ORS',
          currentStock: 30,
          dailyBurnRate: 10,
          daysOfStock: 3,
        },
      ],
      topExpiry: [],
      topTransfers: [],
    };
    expect(
      validateChatGrounding(
        'Bagru PHC has 30 units of ORS (3 days at 10/day).',
        context
      ).valid
    ).toBe(true);
    expect(
      validateChatGrounding(
        'Bagru PHC has 5500 units of ORS.',
        context
      ).valid
    ).toBe(false);

    const richContext = {
      ...context,
      topExpiry: [
        {
          facilityName: 'Bagru PHC',
          medicineName: 'ORS',
          batchNumber: 'ORS-99',
          daysUntilExpiry: 18,
          atRiskUnits: 150,
          atRiskValueINR: 750,
        },
      ],
      topTransfers: [
        {
          donorFacilityName: 'SMS District Hospital',
          recipientFacilityName: 'Bagru PHC',
          medicineName: 'ORS',
          quantity: 120,
          rupeesSaved: 600,
        },
      ],
    };
    expect(
      validateChatGrounding(
        'Transfer 120 units of ORS from SMS District Hospital to Bagru PHC (saves ₹600). Batch ORS-99 expires in 18 days (150 units, ₹750).',
        richContext
      ).valid
    ).toBe(true);
    expect(validateChatGrounding('   ', richContext).valid).toBe(false);
  });

  it('falls back to deterministic template with source: fallback when mocked LLM hallucinates', async () => {
    vi.resetModules();
    vi.doMock('@/lib/auth/serverAuth', () => ({
      requirePermission: async () => ({
        ok: true,
        ctx: {
          userId: 'u-1',
          profile: {
            id: 'u-1',
            email: 'u@test.in',
            full_name: 'Tester',
            role: 'super_admin',
            roles: ['super_admin'],
            facility_id: null,
          },
          permissions: {
            roles: ['super_admin'],
            primaryRole: 'super_admin',
            isSuperAdmin: true,
            isNetworkWide: true,
            isFacilityScoped: false,
            canManageFacilities: true,
            canManageUsers: true,
            canManageCatalogue: true,
            canManageInventory: true,
            canApproveTransfers: true,
            canManageProcurement: true,
            canRunSimulation: true,
          },
        },
      }),
    }));
    vi.doMock('@/lib/dashboard/loadScopedDashboard', () => ({
      loadScopedDashboardForContext: async () => ({
        analysis: {
          transferProposals: [sampleProposal],
          forecasts: [],
          expiryRisks: [],
          purchaseOrders: [],
          kpis: {
            criticalStockoutsCount: 0,
            expiryRiskBatchesCount: 0,
            activeProposalsCount: 1,
            totalWastagePreventedInr: 240,
          },
        },
      }),
    }));
    vi.doMock('@/lib/ai/openrouter', () => ({
      getOpenRouterModel: () => ({ id: 'mock-model' }),
    }));
    vi.doMock('ai', () => ({
      generateObject: async () => ({
        object: {
          rootCause: 'Hallucinated 88888 units needed at Bagru PHC.',
          whyThisDonor: 'SMS District Hospital has 77777 units of Paracetamol 500mg.',
          riskIfDelayed: 'Loss of ₹99999.',
          formalTransferOrderText: 'Send 88888 units.',
        },
      }),
    }));

    const { POST } = await import('@/app/api/ai/explain/route');
    const req = new Request('http://localhost/api/ai/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposalId: sampleProposal.id }),
    });
    const res = await POST(req);
    const body = (await res.json()) as {
      source: string;
      formalTransferOrderText: string;
    };

    expect(res.status).toBe(200);
    expect(body.source).toBe('fallback');
    expect(body.formalTransferOrderText).toContain('120 units');
    expect(body.formalTransferOrderText).not.toContain('88888');

    vi.doUnmock('ai');
    vi.doUnmock('@/lib/ai/openrouter');
    vi.doUnmock('@/lib/dashboard/loadScopedDashboard');
    vi.doUnmock('@/lib/auth/serverAuth');
  });
});
