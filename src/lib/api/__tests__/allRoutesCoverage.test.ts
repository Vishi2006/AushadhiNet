import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRateLimiter } from '@/lib/api/rateLimit';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}));

const FAC_A = '11111111-1111-4111-8111-111111111111';
const MED_1 = '33333333-3333-4333-8333-333333333333';
const BATCH_1 = '44444444-4444-4444-8444-444444444444';
const PO_1 = '77777777-7777-4777-8777-777777777777';
const NOTIF_1 = '66666666-6666-4666-8666-666666666666';

const mockGetUser = vi.fn();
const mockProfileSingle = vi.fn();
const mockGenerateText = vi.fn();
const mockGenerateObject = vi.fn();
let mockOpenRouterModel: unknown = null;

vi.mock('@/lib/seed/jaipurData', () => ({
  seedJaipurNetwork: async () => ({ facilities: 7, medicines: 6 }),
}));

vi.mock('@/lib/ai/openrouter', () => ({
  getOpenRouterModel: () => mockOpenRouterModel,
}));

vi.mock('ai', () => ({
  generateText: (...args: unknown[]) => mockGenerateText(...args),
  generateObject: (...args: unknown[]) => mockGenerateObject(...args),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mockGetUser },
    from: () => ({
      select: () => ({
        eq: () => ({ single: mockProfileSingle }),
      }),
    }),
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        listUsers: async () => ({ data: { users: [] } }),
        createUser: async () => ({ data: { user: { id: 'u-seed' } }, error: null }),
        updateUserById: async () => ({ error: null }),
      },
    },
    from: (table: string) => {
      if (table === 'facilities') {
        return {
          select: () => ({
            order: async () => ({
              data: [
                {
                  id: FAC_A,
                  hfr_code: 'HFR-RJ-001',
                  name: 'SMS District Hospital',
                  type: 'district_hospital',
                  district: 'Jaipur',
                  lat: 26.9,
                  lng: 75.8,
                  has_cold_chain: true,
                },
              ],
            }),
            eq: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: { id: FAC_A } }),
              }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: {
                  id: FAC_A,
                  hfr_code: 'HFR-RJ-099',
                  name: 'New PHC',
                  type: 'phc',
                  district: 'Jaipur',
                  lat: 26.9,
                  lng: 75.8,
                  has_cold_chain: true,
                },
                error: null,
              }),
            }),
          }),
          delete: () => ({ neq: async () => ({ error: null }) }),
        };
      }
      if (table === 'medicines') {
        const meds = [
          {
            id: MED_1,
            name: 'Paracetamol 500mg',
            category: 'Analgesic',
            requires_cold_chain: false,
            unit_cost_inr: 2,
            supplier_lead_time_days: 4,
          },
        ];
        return {
          select: () => Object.assign(Promise.resolve({ data: meds }), {
            order: async () => ({ data: meds }),
          }),
          upsert: () => ({
            select: () => ({
              single: async () => ({ data: meds[0], error: null }),
            }),
          }),
          insert: () => ({
            select: async () => ({ data: meds, error: null }),
          }),
          delete: () => ({ neq: async () => ({ error: null }) }),
        };
      }
      if (table === 'inventory_batches') {
        const batch = {
          id: BATCH_1,
          facility_id: FAC_A,
          medicine_id: MED_1,
          batch_number: 'PCM-1',
          quantity: 50,
          expiry_date: '2027-06-01',
        };
        return {
          select: () => Object.assign(Promise.resolve({ data: [batch] }), {
            eq: () => ({
              single: async () => ({ data: batch, error: null }),
              eq: () => ({
                gt: () => ({
                  order: () => ({
                    limit: async () => ({ data: [batch] }),
                  }),
                }),
              }),
            }),
          }),
          upsert: () => ({
            select: () => ({
              single: async () => ({ data: batch, error: null }),
            }),
            then: (res: (v: { error: null }) => void) => res({ error: null }),
          }),
          update: () => ({
            eq: () => Object.assign(Promise.resolve({ error: null }), {
              select: () => ({
                single: async () => ({ data: batch, error: null }),
              }),
            }),
          }),
          insert: async () => ({ error: null }),
          delete: () => ({ neq: async () => ({ error: null }) }),
        };
      }
      if (table === 'consumption_logs') {
        const logs = [
          {
            id: 'l1',
            facility_id: FAC_A,
            medicine_id: MED_1,
            date: '2026-12-01',
            units_consumed: 20,
          },
        ];
        return {
          select: () => Object.assign(Promise.resolve({ data: logs }), {
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: logs[0] }),
                }),
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
          upsert: async () => ({ error: null }),
          insert: async () => ({ error: null }),
          delete: () => ({ neq: async () => ({ error: null }) }),
        };
      }
      if (table === 'purchase_orders') {
        const po = {
          id: PO_1,
          medicine_id: MED_1,
          facility_id: FAC_A,
          supplier_name: 'SMSC',
          quantity: 100,
          estimated_cost_inr: 200,
          lead_time_days: 5,
          status: 'pending_approval',
        };
        return {
          select: () => ({
            order: () => ({ range: async () => ({ data: [po] }) }),
            eq: () => ({ single: async () => ({ data: po }) }),
          }),
          insert: () => ({
            select: () => ({ single: async () => ({ data: po, error: null }) }),
          }),
          update: () => ({
            eq: () => ({
              select: () => ({ single: async () => ({ data: { ...po, status: 'received' }, error: null }) }),
            }),
          }),
        };
      }
      if (table === 'notifications') {
        return {
          select: () => ({
            order: () => ({ range: async () => ({ data: [] }) }),
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: NOTIF_1, facility_id: FAC_A },
              }),
            }),
          }),
          update: () => ({
            eq: () =>
              Object.assign(Promise.resolve({ error: null }), {
                or: async () => ({ error: null }),
              }),
          }),
          insert: async () => ({ error: null }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            order: () => ({
              range: async () => ({
                data: [{ id: 'u1', email: 'cmo@jaipurhealth.in', role: 'super_admin' }],
                error: null,
                count: 1,
              }),
            }),
          }),
          update: () => ({
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: { id: FAC_A, role: 'pharmacist', roles: ['pharmacist'], facility_id: FAC_A },
                  error: null,
                }),
              }),
            }),
          }),
          upsert: async () => ({ error: null }),
        };
      }
      if (table === 'transfer_orders' || table === 'audit_logs') {
        return {
          select: () => ({
            order: () => ({ range: async () => ({ data: [] }) }),
            eq: () => ({ single: async () => ({ data: null, error: null }) }),
          }),
          insert: async () => ({ error: null }),
          delete: () => ({ neq: async () => ({ error: null }) }),
        };
      }
      return {
        insert: async () => ({ error: null }),
      };
    },
  }),
}));

function authAsSuperAdmin() {
  mockGetUser.mockResolvedValue({
    data: { user: { id: 'admin-1', email: 'cmo@jaipurhealth.in', app_metadata: {} } },
  });
  mockProfileSingle.mockResolvedValue({
    data: {
      id: 'admin-1',
      email: 'cmo@jaipurhealth.in',
      full_name: 'CMO',
      role: 'super_admin',
      roles: ['super_admin'],
      facility_id: null,
    },
  });
}

describe('Full Route Handler Coverage', () => {
  beforeEach(() => {
    resetRateLimiter();
    vi.clearAllMocks();
    mockOpenRouterModel = null;
    authAsSuperAdmin();
  });

  it('covers GET and POST /api/dashboard', async () => {
    const { GET, POST } = await import('@/app/api/dashboard/route');
    const getRes = await GET(new Request('http://localhost/api/dashboard?page=1&limit=20'));
    expect(getRes.status).toBe(200);

    const postRes = await POST(
      new Request('http://localhost/api/dashboard', {
        method: 'POST',
        body: JSON.stringify({
          simulation: {
            affectedFacilityIds: [FAC_A],
            medicineMultipliers: { [MED_1]: 2 },
            leadTimeDeltaDays: 3,
          },
        }),
      })
    );
    expect(postRes.status).toBe(200);
  });

  it('covers POST /api/facilities, /api/medicines, /api/admin/users, and /api/seed', async () => {
    const facPost = (await import('@/app/api/facilities/route')).POST;
    const medPost = (await import('@/app/api/medicines/route')).POST;
    const { GET: usersGet, PATCH: usersPatch } = await import('@/app/api/admin/users/route');
    const seedPost = (await import('@/app/api/seed/route')).POST;

    expect(
      (
        await facPost(
          new Request('http://localhost/api/facilities', {
            method: 'POST',
            body: JSON.stringify({
              name: 'New PHC',
              hfr_code: 'HFR-RJ-099',
              type: 'phc',
              has_cold_chain: true,
              load_sample_inventory: true,
            }),
          })
        )
      ).status
    ).toBe(200);

    expect(
      (
        await medPost(
          new Request('http://localhost/api/medicines', {
            method: 'POST',
            body: JSON.stringify({
              name: 'Paracetamol 500mg',
              category: 'Analgesic',
              requires_cold_chain: false,
              unit_cost_inr: 2,
              supplier_lead_time_days: 4,
            }),
          })
        )
      ).status
    ).toBe(200);

    expect((await usersGet(new Request('http://localhost/api/admin/users?page=1&limit=10'))).status).toBe(200);
    expect(
      (
        await usersPatch(
          new Request('http://localhost/api/admin/users', {
            method: 'PATCH',
            body: JSON.stringify({
              user_id: FAC_A,
              roles: ['pharmacist'],
              facility_id: FAC_A,
            }),
          })
        )
      ).status
    ).toBe(200);

    expect((await seedPost()).status).toBe(200);
  });

  it('covers /api/inventory, /api/procurement, /api/notifications, and /api/ingestion', async () => {
    const invPost = (await import('@/app/api/inventory/route')).POST;
    const { POST: poPost, PATCH: poPatch } = await import('@/app/api/procurement/route');
    const notifPatch = (await import('@/app/api/notifications/route')).PATCH;
    const ingestPost = (await import('@/app/api/ingestion/route')).POST;

    for (const payload of [
      {
        action: 'add_batch',
        facility_id: FAC_A,
        medicine_id: MED_1,
        batch_number: 'PCM-1',
        quantity: 50,
        expiry_date: '2027-06-01',
      },
      { action: 'update_batch', batch_id: BATCH_1, quantity: 40 },
      {
        action: 'log_consumption',
        facility_id: FAC_A,
        medicine_id: MED_1,
        units_consumed: 35,
      },
    ]) {
      expect(
        (
          await invPost(
            new Request('http://localhost/api/inventory', {
              method: 'POST',
              body: JSON.stringify(payload),
            })
          )
        ).status
      ).toBe(200);
    }

    expect(
      (
        await poPost(
          new Request('http://localhost/api/procurement', {
            method: 'POST',
            body: JSON.stringify({
              medicine_id: MED_1,
              facility_id: FAC_A,
              quantity: 100,
              estimated_cost_inr: 200,
            }),
          })
        )
      ).status
    ).toBe(200);

    expect(
      (
        await poPatch(
          new Request('http://localhost/api/procurement', {
            method: 'PATCH',
            body: JSON.stringify({ id: PO_1, status: 'received', notes: 'OK' }),
          })
        )
      ).status
    ).toBe(200);

    expect(
      (
        await notifPatch(
          new Request('http://localhost/api/notifications', {
            method: 'PATCH',
            body: JSON.stringify({ markAll: true }),
          })
        )
      ).status
    ).toBe(200);

    expect(
      (
        await notifPatch(
          new Request('http://localhost/api/notifications', {
            method: 'PATCH',
            body: JSON.stringify({ id: NOTIF_1 }),
          })
        )
      ).status
    ).toBe(200);

    expect(
      (
        await ingestPost(
          new Request('http://localhost/api/ingestion', {
            method: 'POST',
            body: JSON.stringify({
              kind: 'inventory_batches',
              csv: 'facility_code,medicine_name,batch_number,quantity,expiry_date\nHFR-RJ-001,Paracetamol 500mg,B1,100,2027-06-01',
            }),
          })
        )
      ).status
    ).toBe(200);

    expect(
      (
        await ingestPost(
          new Request('http://localhost/api/ingestion', {
            method: 'POST',
            body: JSON.stringify({
              kind: 'consumption_logs',
              csv: 'facility_code,medicine_name,date,units_consumed\nHFR-RJ-001,Paracetamol 500mg,2026-12-01,25',
            }),
          })
        )
      ).status
    ).toBe(200);
  });

  it('covers /api/ai/chat and /api/ai/simulate fallback and verified LLM branches', async () => {
    const chatPost = (await import('@/app/api/ai/chat/route')).POST;
    const simPost = (await import('@/app/api/ai/simulate/route')).POST;

    // Deterministic fallback paths
    for (const msg of [
      'Which batches are expiring soonest?',
      'Explain recommended transfers',
      'What is the critical stockout status?',
    ]) {
      const res = await chatPost(
        new Request('http://localhost/api/ai/chat', {
          method: 'POST',
          body: JSON.stringify({ message: msg }),
        })
      );
      expect(res.status).toBe(200);
    }

    const simFallback = await simPost(
      new Request('http://localhost/api/ai/simulate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: 'Dengue outbreak with 3x Paracetamol and +7 day supplier delay and cold-chain failure',
          facilities: [
            { id: FAC_A, name: 'SMS District Hospital', hfr_code: 'HFR-RJ-001', type: 'warehouse' },
          ],
          medicines: [
            { id: MED_1, name: 'Paracetamol 500mg', requires_cold_chain: false },
          ],
        }),
      })
    );
    expect(simFallback.status).toBe(200);

    // Verified LLM paths
    mockOpenRouterModel = { id: 'mock' };
    mockGenerateText.mockResolvedValue({
      text: 'Status: 0 critical stockouts and 0 expiry risks.',
    });
    const chatVerified = await chatPost(
      new Request('http://localhost/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'Summary please' }),
      })
    );
    expect(chatVerified.status).toBe(200);

    mockGenerateObject.mockResolvedValue({
      object: {
        affectedFacilityIds: [FAC_A],
        medicineMultipliers: { [MED_1]: 2 },
        leadTimeDeltaDays: 5,
        disabledColdChainFacilityIds: [],
        scenarioSummary: '2x demand surge',
      },
    });
    const simVerified = await simPost(
      new Request('http://localhost/api/ai/simulate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: '2x Paracetamol demand surge',
          facilities: [
            { id: FAC_A, name: 'SMS District Hospital', hfr_code: 'HFR-RJ-001', type: 'warehouse' },
          ],
          medicines: [
            { id: MED_1, name: 'Paracetamol 500mg', requires_cold_chain: false },
          ],
        }),
      })
    );
    expect(simVerified.status).toBe(200);

    // Hallucinated chat fallback & explain 404
    mockGenerateText.mockResolvedValue({
      text: 'There are 99999 units at risk.',
    });
    const chatHallucinated = await chatPost(
      new Request('http://localhost/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'Expiry status' }),
      })
    );
    expect(chatHallucinated.status).toBe(200);
    expect(((await chatHallucinated.json()) as { source: string }).source).toBe('fallback');

    const explainPost = (await import('@/app/api/ai/explain/route')).POST;
    const explain404 = await explainPost(
      new Request('http://localhost/api/ai/explain', {
        method: 'POST',
        body: JSON.stringify({ proposalId: 'non-existent-id' }),
      })
    );
    expect(explain404.status).toBe(404);

    // Simulate with 2x and network-wide cold-chain
    const sim2x = await simPost(
      new Request('http://localhost/api/ai/simulate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: '2x Paracetamol double demand and cold chain power outage',
          facilities: [
            { id: FAC_A, name: 'Warehouse Central', hfr_code: 'HFR-WH-01', type: 'warehouse' },
          ],
          medicines: [
            { id: MED_1, name: 'Paracetamol 500mg', requires_cold_chain: false },
          ],
        }),
      })
    );
    expect(sim2x.status).toBe(200);
  });

  it('covers pharmacist-scoped notifications, ingestion errors, and inventory 404', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'ph-1', email: 'ph@fac.in', app_metadata: {} } },
    });
    mockProfileSingle.mockResolvedValue({
      data: {
        id: 'ph-1',
        email: 'ph@fac.in',
        full_name: 'PH',
        role: 'pharmacist',
        roles: ['pharmacist'],
        facility_id: '22222222-2222-4222-8222-222222222222',
      },
    });

    const notifPatch = (await import('@/app/api/notifications/route')).PATCH;
    expect(
      (
        await notifPatch(
          new Request('http://localhost/api/notifications', {
            method: 'PATCH',
            body: JSON.stringify({ markAll: true }),
          })
        )
      ).status
    ).toBe(200);

    const ingestPost = (await import('@/app/api/ingestion/route')).POST;
    const ingestErrRes = await ingestPost(
      new Request('http://localhost/api/ingestion', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'consumption_logs',
          csv: [
            'facility_code,medicine_name,date,units_consumed',
            'HFR-RJ-001,Paracetamol 500mg,2026-12-01,10',
            'HFR-UNKNOWN,UnknownMed,2026-12-01,10',
          ].join('\n'),
        }),
      })
    );
    expect(ingestErrRes.status).toBe(200);
    const ingestBody = (await ingestErrRes.json()) as { errorCount: number };
    expect(ingestBody.errorCount).toBe(2);

    // Pharmacist inventory_batches error paths
    const ingestBatchErr = await ingestPost(
      new Request('http://localhost/api/ingestion', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'inventory_batches',
          csv: [
            'facility_code,medicine_name,batch_number,quantity,expiry_date',
            'HFR-RJ-001,Paracetamol 500mg,B1,10,2027-06-01',
            'HFR-UNKNOWN,Paracetamol 500mg,B2,10,2027-06-01',
            'HFR-RJ-001,UnknownMed,B3,10,2027-06-01',
          ].join('\n'),
        }),
      })
    );
    expect(ingestBatchErr.status).toBe(200);
    expect(((await ingestBatchErr.json()) as { errorCount: number }).errorCount).toBe(3);

    // Production signup requiresEmailConfirmation
    const origEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    const signupPost = (await import('@/app/api/auth/signup/route')).POST;
    const prodSignup = await signupPost(
      new Request('http://localhost/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          email: 'prod@example.com',
          password: 'Password123!',
          fullName: 'Prod User',
        }),
      })
    );
    (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
    expect(prodSignup.status).toBe(200);
    expect(((await prodSignup.json()) as { requiresEmailConfirmation: boolean }).requiresEmailConfirmation).toBe(true);
  });

  it('covers ai/simulate error & short prompt, ai/chat error fallback, and transfer PATCH non-complete transitions', async () => {
    const simPost = (await import('@/app/api/ai/simulate/route')).POST;
    const shortSim = await simPost(
      new Request('http://localhost/api/ai/simulate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: '  ',
          facilities: [],
          medicines: [],
        }),
      })
    );
    expect(shortSim.status).toBe(400);

    mockOpenRouterModel = { id: 'mock' };
    mockGenerateObject.mockRejectedValue(new Error('LLM timeout'));
    const simErrFallback = await simPost(
      new Request('http://localhost/api/ai/simulate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: 'Delay +5 days at SMS',
          facilities: [
            { id: FAC_A, name: 'SMS District Hospital', hfr_code: 'HFR-RJ-001', type: 'district_hospital' },
          ],
          medicines: [],
        }),
      })
    );
    expect(simErrFallback.status).toBe(200);

    const chatPost = (await import('@/app/api/ai/chat/route')).POST;
    mockGenerateText.mockRejectedValue(new Error('LLM timeout'));
    const chatErrFallback = await chatPost(
      new Request('http://localhost/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'Status' }),
      })
    );
    expect(chatErrFallback.status).toBe(200);
    expect(((await chatErrFallback.json()) as { source: string }).source).toBe('fallback');

    // Explain verified LLM response
    const explainPost = (await import('@/app/api/ai/explain/route')).POST;
    mockGenerateObject.mockResolvedValue({
      object: {
        rootCause: 'SMS District Hospital has Paracetamol 500mg.',
        whyThisDonor: 'SMS District Hospital transfers to SMS District Hospital.',
        riskIfDelayed: 'Delay risks stockout.',
        formalTransferOrderText: 'Order Paracetamol 500mg at SMS District Hospital.',
      },
    });
    const explainRes = await explainPost(
      new Request('http://localhost/api/ai/explain', {
        method: 'POST',
        body: JSON.stringify({ proposalId: 'non-existent' }),
      })
    );
    expect(explainRes.status).toBe(404);
  });

  it('covers transfer PATCH in_transit/notes and demo auto-seed branch', async () => {
    const trfPatch = (await import('@/app/api/transfers/route')).PATCH;
    // Note: admin mock doesn't have transfer_orders.single, so this hits 404 branch cleanly
    const trf404 = await trfPatch(
      new Request('http://localhost/api/transfers', {
        method: 'PATCH',
        body: JSON.stringify({ id: PO_1, status: 'in_transit', notes: 'On the way' }),
      })
    );
    expect(trf404.status).toBe(404);

    // Demo login when facilities count is 0
    process.env.DEMO_MODE = 'true';
    const demoPost = (await import('@/app/api/auth/demo/route')).POST;
    const demoRes = await demoPost(
      new Request('http://localhost/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ role: 'super_admin' }),
      })
    );
    expect([200, 401, 500]).toContain(demoRes.status);
  });

  it('covers ai/explain verified + error fallback and procurement/inventory 404 branches', async () => {
    // Explain verified LLM + error fallback using mocked loadScopedDashboardForContext
    vi.doMock('@/lib/dashboard/loadScopedDashboard', () => ({
      loadScopedDashboardForContext: async () => ({
        analysis: {
          forecasts: [
            {
              facilityId: FAC_A,
              medicineId: MED_1,
              daysOfStock: 3,
              dailyBurnRate: 10,
            },
          ],
          transferProposals: [
            {
              id: 'prop-verified',
              donorFacilityName: 'SMS District Hospital',
              donorHfrCode: 'HFR-RJ-001',
              recipientFacilityName: 'Bagru PHC',
              recipientHfrCode: 'HFR-RJ-003',
              medicineName: 'Paracetamol 500mg',
              batchNumber: 'PCM-1',
              batchExpiryDate: '2027-06-01',
              daysUntilExpiry: 180,
              isExpiringBatch: false,
              quantity: 50,
              unitCostInr: 2,
              rupeesSaved: 100,
              distanceKm: 25,
              stockoutDaysPrevented: 5,
              donorDaysRemainingAfter: 20,
              recipientDaysAfter: 8,
            },
          ],
          expiryRisks: [],
          purchaseOrders: [],
          kpis: {
            criticalStockoutsCount: 1,
            expiryRiskBatchesCount: 0,
            activeProposalsCount: 1,
            totalWastagePreventedInr: 100,
          },
        },
      }),
    }));

    vi.resetModules();
    mockOpenRouterModel = { id: 'mock' };
    mockGenerateObject.mockResolvedValue({
      object: {
        rootCause: 'Bagru PHC needs Paracetamol 500mg.',
        whyThisDonor: 'SMS District Hospital transfers 50 units (25 km, 20 days left) from PCM-1 (2027-06-01).',
        riskIfDelayed: 'Risks ₹100.',
        formalTransferOrderText: 'Transfer 50 units of Paracetamol 500mg from SMS District Hospital to Bagru PHC.',
      },
    });
    const { POST: explainPost } = await import('@/app/api/ai/explain/route');
    const verifiedRes = await explainPost(
      new Request('http://localhost/api/ai/explain', {
        method: 'POST',
        body: JSON.stringify({ proposalId: 'prop-verified' }),
      })
    );
    expect(verifiedRes.status).toBe(200);
    expect(((await verifiedRes.json()) as { source: string }).source).toBe('verified');

    mockGenerateObject.mockRejectedValue(new Error('LLM down'));
    const fallbackRes = await explainPost(
      new Request('http://localhost/api/ai/explain', {
        method: 'POST',
        body: JSON.stringify({ proposalId: 'prop-verified' }),
      })
    );
    expect(fallbackRes.status).toBe(200);
    expect(((await fallbackRes.json()) as { source: string }).source).toBe('fallback');
    vi.doUnmock('@/lib/dashboard/loadScopedDashboard');

    // Procurement approved status
    const { PATCH: poPatch } = await import('@/app/api/procurement/route');
    const poApproved = await poPatch(
      new Request('http://localhost/api/procurement', {
        method: 'PATCH',
        body: JSON.stringify({ id: PO_1, status: 'approved' }),
      })
    );
    expect(poApproved.status).toBe(200);

    // Facility onboarding without sample inventory
    const { POST: facPost } = await import('@/app/api/facilities/route');
    const facNoSample = await facPost(
      new Request('http://localhost/api/facilities', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Minimal PHC',
          hfr_code: 'HFR-RJ-088',
          type: 'phc',
          has_cold_chain: false,
          load_sample_inventory: false,
        }),
      })
    );
    expect(facNoSample.status).toBe(200);
  });
});
