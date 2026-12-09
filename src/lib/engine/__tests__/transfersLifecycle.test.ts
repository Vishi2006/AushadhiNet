import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidTransferTransition } from '@/lib/engine/transfers';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
}));

let transferCompleted = false;
let existingActiveDuplicate = false;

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

const TRANSFER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FAC_A = '11111111-1111-4111-8111-111111111111';
const FAC_B = '22222222-2222-4222-8222-222222222222';
const MED_1 = '33333333-3333-4333-8333-333333333333';
const BATCH_1 = '44444444-4444-4444-8444-444444444444';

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
                  status: transferCompleted ? 'completed' : 'approved',
                },
                error: null,
              }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: { id: TRANSFER_ID, status: 'pending_approval' },
                error: null,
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

describe('Transfer Lifecycle & Concurrency', () => {
  beforeEach(() => {
    transferCompleted = false;
    existingActiveDuplicate = false;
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
});
