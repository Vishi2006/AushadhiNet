// @vitest-environment jsdom
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/app/login/page';
import { CommandCenter } from '@/components/dashboard/CommandCenter';
import { RedistributionTab } from '@/components/dashboard/RedistributionTab';
import { getPermissions } from '@/lib/auth/rbac';
import type { ScopedDashboardPayload } from '@/lib/auth/rbac';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('next/dynamic', () => ({
  default: () => function DynamicPlaceholder() {
    return <div>Dynamic chart placeholder</div>;
  },
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
  }),
}));

afterEach(() => {
  cleanup();
});

const samplePayload: ScopedDashboardPayload = {
  profile: {
    id: 'u1',
    email: 'cmo@jaipurhealth.in',
    full_name: 'Dr. Arvind Rathore',
    role: 'super_admin',
    roles: ['super_admin'],
    facility_id: null,
  },
  permissions: getPermissions({
    role: 'super_admin',
    roles: ['super_admin'],
    facility_id: null,
  }),
  facilities: [
    {
      id: 'fac-1',
      hfr_code: 'HFR-RJ-001',
      name: 'SMS District Hospital',
      type: 'district_hospital',
      district: 'Jaipur',
      lat: 26.9,
      lng: 75.8,
      has_cold_chain: true,
    },
  ],
  medicines: [
    {
      id: 'med-1',
      name: 'Paracetamol 500mg',
      category: 'Analgesic',
      requires_cold_chain: false,
      unit_cost_inr: 2,
      supplier_lead_time_days: 4,
    },
  ],
  batches: [],
  consumptionLogs: [],
  transferOrders: [],
  purchaseOrderRecords: [],
  notifications: [],
  auditLogs: [],
  analysis: {
    forecasts: [],
    expiryRisks: [],
    transferProposals: [
      {
        id: 'prop-1',
        donorFacilityId: 'fac-1',
        donorFacilityName: 'SMS District Hospital',
        donorHfrCode: 'HFR-RJ-001',
        recipientFacilityId: 'fac-2',
        recipientFacilityName: 'Bagru PHC',
        recipientHfrCode: 'HFR-RJ-003',
        medicineId: 'med-1',
        medicineName: 'Paracetamol 500mg',
        batchId: 'batch-1',
        batchNumber: 'PCM-01',
        batchExpiryDate: '2027-06-01',
        daysUntilExpiry: 180,
        isExpiringBatch: false,
        quantity: 100,
        unitCostInr: 2,
        rupeesSaved: 200,
        distanceKm: 25,
        stockoutDaysPrevented: 5,
        donorDaysRemainingAfter: 20,
        recipientDaysAfter: 18,
        selectionReason: 'Nearest donor above 14-day safety floor.',
        rejectedAlternatives: [],
      },
    ],
    purchaseOrders: [],
    kpis: {
      criticalStockoutsCount: 0,
      expiryRiskBatchesCount: 0,
      activeProposalsCount: 1,
      totalWastagePreventedInr: 200,
    },
  },
};

async function runAxe(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      // jsdom does not compute layout/color-contrast stylesheets
      'color-contrast': { enabled: false },
    },
  });
  return results.violations;
}

describe('Automated Accessibility (axe-core)', () => {
  it('has zero axe violations on LoginPage', async () => {
    const { container } = render(<LoginPage />);
    const violations = await runAxe(container);
    expect(violations).toEqual([]);
  });

  it('has zero axe violations on Dashboard CommandCenter', async () => {
    const { container } = render(<CommandCenter initialPayload={samplePayload} />);
    const violations = await runAxe(container);
    expect(violations).toEqual([]);
  });

  it('has zero axe violations on RedistributionTab', async () => {
    const { container } = render(
      <RedistributionTab
        proposals={samplePayload.analysis.transferProposals}
        transferOrders={[]}
        forecasts={[]}
        facilities={samplePayload.facilities}
        medicines={samplePayload.medicines}
        canApproveTransfers={true}
        isSimulationActive={false}
        onRefresh={async () => undefined}
      />
    );
    const violations = await runAxe(container);
    expect(violations).toEqual([]);
  });
});
