import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidTransferTransition } from '@/lib/engine/transfers';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));

let transferCompleted = false;
let existingActiveDuplicate = false;
let mockBatchRow: {
  id: string;
  facility_id: string;
  medicine_id: string;
  quantity: number;
  expiry_date: string;
} | null = null;
let mockMedicineRow: {
  id: string;
  requires_cold_chain: boolean;
  unit_cost_inr: number;
} | null = null;
let mockFacilitiesRows: Array<{
  id: string;
  has_cold_chain: boolean;
  hfr_code?: string;
  name?: string;
  lat?: number;
  lng?: number;
}> = [];
let mockDonorBatchesRows: Array<{ quantity: number }> = [];
let mockDonorLogsRows: Array<{
  id: string;
  facility_id: string;
  medicine_id: string;
  date: string;
  units_consumed: number;
}> = [];
let mockOrderCreatedBy = 'other-creator';
let mockOrderStatus: 'pending_approval' | 'approved' = 'approved';

const TRANSFER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FAC_A = '11111111-1111-4111-8111-111111111111';
const FAC_B = '22222222-2222-4222-8222-222222222222';
const MED_1 = '33333333-3333-4333-8333-333333333333';
const BATCH_1 = '44444444-4444-4444-8444-444444444444';

vi.mock('@/lib/auth/serverAuth', () => ({
  requirePermission: async () => ({
    ok: true,
    ctx: {
      userId: 'admin-1',
      profile: {
        id: 'admin-1',
        email: 'cmo@jaipurhealth.in',
        full_name: 'CMO',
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

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async (fnName: string) => {
      if (fnName === 'complete_transfer_order') {
        if (transferCompleted) {
          return { error: { message: 'Transfer order is already completed' } };
        }
        transferCompleted = true;
        return { error: null };
      }
      return { error: null };
    },
    from: (table: string) => {
      if (table === 'inventory_batches') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockBatchRow }),
              eq: () => ({
                gt: async () => ({ data: mockDonorBatchesRows }),
              }),
            }),
          }),
        };
      }
      if (table === 'medicines') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockMedicineRow }),
            }),
          }),
        };
      }
      if (table === 'facilities') {
        return {
          select: () => ({
            in: async () => ({ data: mockFacilitiesRows }),
          }),
        };
      }
      if (table === 'consumption_logs') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                gte: async () => ({ data: mockDonorLogsRows }),
              }),
            }),
          }),
        };
      }
      if (table === 'transfer_orders') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  in: () => ({
                    maybeSingle: async () => ({
                      data: existingActiveDuplicate ? { id: TRANSFER_ID } : null,
                    }),
                  }),
                }),
              }),
              single: async () => ({
                data: {
                  id: TRANSFER_ID,
                  donor_facility_id: FAC_A,
                  recipient_facility_id: FAC_B,
                  medicine_id: MED_1,
                  batch_id: BATCH_1,
                  quantity: 50,
                  status: transferCompleted ? 'completed' : mockOrderStatus,
                  created_by: mockOrderCreatedBy,
                },
                error: null,
              }),
            }),
          }),
          insert: (row: Record<string, unknown>) => ({
            select: () => ({
              single: async () => ({
                data: { id: TRANSFER_ID, status: 'pending_approval', ...row },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: { id: TRANSFER_ID, status: 'approved' },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {
        insert: async () => ({ data: null, error: null }),
      };
    },
  }),
}));

describe('Transfer Lifecycle, Validation & Concurrency', () => {
  beforeEach(() => {
    transferCompleted = false;
    existingActiveDuplicate = false;
    mockOrderCreatedBy = 'other-creator';
    mockOrderStatus = 'approved';
    mockBatchRow = {
      id: BATCH_1,
      facility_id: FAC_A,
      medicine_id: MED_1,
      quantity: 300,
      expiry_date: '2027-06-01',
    };
    mockMedicineRow = {
      id: MED_1,
      requires_cold_chain: false,
      unit_cost_inr: 12.5,
    };
    mockFacilitiesRows = [
      { id: FAC_A, has_cold_chain: true, hfr_code: 'HFR-DONOR-01', name: 'Jaipur DH', lat: 26.9, lng: 75.8 },
      { id: FAC_B, has_cold_chain: true, hfr_code: 'HFR-RECIP-02', name: 'Sanganer PHC', lat: 26.82, lng: 75.79 },
    ];
    mockDonorBatchesRows = [{ quantity: 300 }];
    mockDonorLogsRows = [
      {
        id: 'l1',
        facility_id: FAC_A,
        medicine_id: MED_1,
        date: '2026-12-01',
        units_consumed: 10,
      },
    ];
  });

  it('validates allowed and disallowed transfer state transitions', () => {
    expect(isValidTransferTransition('proposed', 'pending_approval')).toBe(true);
    expect(isValidTransferTransition('pending_approval', 'approved')).toBe(true);
    expect(isValidTransferTransition('approved', 'in_transit')).toBe(true);
    expect(isValidTransferTransition('approved', 'completed')).toBe(true);
    expect(isValidTransferTransition('in_transit', 'completed')).toBe(true);

    expect(isValidTransferTransition('completed', 'approved')).toBe(false);
    expect(isValidTransferTransition('rejected', 'completed')).toBe(false);
    expect(isValidTransferTransition('cancelled', 'in_transit')).toBe(false);
    expect(isValidTransferTransition('pending_approval', 'completed')).toBe(false);
    expect(isValidTransferTransition('unknown' as never, 'approved')).toBe(false);
  });

  it('returns 409 on duplicate active POST /api/transfers', async () => {
    existingActiveDuplicate = true;
    const { POST } = await import('@/app/api/transfers/route');
    const res = await POST(
      new Request('http://localhost/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          donor_facility_id: FAC_A,
          recipient_facility_id: FAC_B,
          medicine_id: MED_1,
          batch_id: BATCH_1,
          quantity: 25,
        }),
      })
    );
    expect(res.status).toBe(409);
  });

  it('rejects client-supplied rupees_saved and computes rupees_saved server-side', async () => {
    const { POST } = await import('@/app/api/transfers/route');
    const rejected = await POST(
      new Request('http://localhost/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          donor_facility_id: FAC_A,
          recipient_facility_id: FAC_B,
          medicine_id: MED_1,
          batch_id: BATCH_1,
          quantity: 20,
          rupees_saved: 999999,
        }),
      })
    );
    expect(rejected.status).toBe(400);

    const rejectedBrief = await POST(
      new Request('http://localhost/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          donor_facility_id: FAC_A,
          recipient_facility_id: FAC_B,
          medicine_id: MED_1,
          batch_id: BATCH_1,
          quantity: 20,
          ai_brief: 'Client forged brief',
        }),
      })
    );
    expect(rejectedBrief.status).toBe(400);

    const valid = await POST(
      new Request('http://localhost/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          donor_facility_id: FAC_A,
          recipient_facility_id: FAC_B,
          medicine_id: MED_1,
          batch_id: BATCH_1,
          quantity: 20,
        }),
      })
    );
    expect(valid.status).toBe(200);
    const body = (await valid.json()) as {
      order: {
        rupees_saved: number;
        ai_brief: {
          rootCause: string;
          whyThisDonor: string;
          riskIfDelayed: string;
          formalTransferOrderText: string;
          source: string;
          generatedBy: string;
        } | null;
      };
    };
    expect(body.order.rupees_saved).toBe(250);
    expect(body.order.ai_brief).toBeTruthy();
    expect(body.order.ai_brief?.source).toBe('fallback');
    expect(body.order.ai_brief?.generatedBy).toBe('fallback');
    expect(body.order.ai_brief?.formalTransferOrderText).toContain('HFR-DONOR-01');
    expect(body.order.ai_brief?.formalTransferOrderText).toContain('HFR-RECIP-02');
    expect(body.order.ai_brief?.formalTransferOrderText).not.toContain(FAC_A);
    expect(body.order.ai_brief?.formalTransferOrderText).not.toContain(FAC_B);
    expect(body.order.ai_brief?.formalTransferOrderText).not.toContain('+0 days');
    expect(body.order.ai_brief?.whyThisDonor).not.toContain('0 km away');
  });

  it('rejects transfers failing batch ownership, quantity, expiry, cold-chain, or 14-day floor', async () => {
    const { POST } = await import('@/app/api/transfers/route');
    const postTransfer = (qty = 20) =>
      POST(
        new Request('http://localhost/api/transfers', {
          method: 'POST',
          body: JSON.stringify({
            donor_facility_id: FAC_A,
            recipient_facility_id: FAC_B,
            medicine_id: MED_1,
            batch_id: BATCH_1,
            quantity: qty,
          }),
        })
      );

    // Wrong donor batch
    mockBatchRow = {
      id: BATCH_1,
      facility_id: FAC_B,
      medicine_id: MED_1,
      quantity: 300,
      expiry_date: '2027-06-01',
    };
    expect((await postTransfer()).status).toBe(400);

    // Exceeds batch quantity
    mockBatchRow = {
      id: BATCH_1,
      facility_id: FAC_A,
      medicine_id: MED_1,
      quantity: 10,
      expiry_date: '2027-06-01',
    };
    expect((await postTransfer(20)).status).toBe(400);

    // Expired batch
    mockBatchRow = {
      id: BATCH_1,
      facility_id: FAC_A,
      medicine_id: MED_1,
      quantity: 300,
      expiry_date: '2020-01-01',
    };
    expect((await postTransfer()).status).toBe(400);

    // Cold-chain mismatch
    mockBatchRow = {
      id: BATCH_1,
      facility_id: FAC_A,
      medicine_id: MED_1,
      quantity: 300,
      expiry_date: '2027-06-01',
    };
    mockMedicineRow = { id: MED_1, requires_cold_chain: true, unit_cost_inr: 10 };
    mockFacilitiesRows = [
      { id: FAC_A, has_cold_chain: true },
      { id: FAC_B, has_cold_chain: false },
    ];
    expect((await postTransfer()).status).toBe(400);

    // 14-day safety floor breach (300 - 200 = 100 < 140)
    mockMedicineRow = { id: MED_1, requires_cold_chain: false, unit_cost_inr: 10 };
    mockFacilitiesRows = [
      { id: FAC_A, has_cold_chain: true, hfr_code: 'HFR-DONOR-01', name: 'Jaipur DH', lat: 26.9, lng: 75.8 },
      { id: FAC_B, has_cold_chain: true, hfr_code: 'HFR-RECIP-02', name: 'Sanganer PHC', lat: 26.82, lng: 75.79 },
    ];
    expect((await postTransfer(200)).status).toBe(400);
  });

  it('enforces separation of duties so transfer creator cannot approve own order', async () => {
    mockOrderCreatedBy = 'admin-1';
    mockOrderStatus = 'pending_approval';
    const { PATCH } = await import('@/app/api/transfers/route');
    const res = await PATCH(
      new Request('http://localhost/api/transfers', {
        method: 'PATCH',
        body: JSON.stringify({
          id: TRANSFER_ID,
          status: 'approved',
        }),
      })
    );
    expect(res.status).toBe(403);
  });

  it('reconciles inventory exactly once under two parallel complete_transfer_order calls', async () => {
    const { PATCH } = await import('@/app/api/transfers/route');
    const makeReq = () =>
      new Request('http://localhost/api/transfers', {
        method: 'PATCH',
        body: JSON.stringify({
          id: TRANSFER_ID,
          status: 'completed',
        }),
      });

    const [res1, res2] = await Promise.all([PATCH(makeReq()), PATCH(makeReq())]);
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('covers PATCH /api/transfers in_transit with notes and self-route rejection', async () => {
    const { POST, PATCH } = await import('@/app/api/transfers/route');
    const selfRoute = await POST(
      new Request('http://localhost/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          donor_facility_id: FAC_A,
          recipient_facility_id: FAC_A,
          medicine_id: MED_1,
          batch_id: BATCH_1,
          quantity: 10,
        }),
      })
    );
    expect(selfRoute.status).toBe(400);

    mockOrderStatus = 'approved';
    const transitRes = await PATCH(
      new Request('http://localhost/api/transfers', {
        method: 'PATCH',
        body: JSON.stringify({
          id: TRANSFER_ID,
          status: 'in_transit',
          notes: 'Dispatched via cold-chain van',
        }),
      })
    );
    expect(transitRes.status).toBe(200);
  });
});
