import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRateLimiter } from '@/lib/api/rateLimit';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}));

const FAC_A = '11111111-1111-4111-8111-111111111111';
const FAC_B = '22222222-2222-4222-8222-222222222222';
const MED_1 = '33333333-3333-4333-8333-333333333333';
const NOTIF_B = '66666666-6666-4666-8666-666666666666';
const PO_B = '77777777-7777-4777-8777-777777777777';

const mockGetUser = vi.fn();
const mockProfileSingle = vi.fn();
const mockSignInWithPassword = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: mockGetUser,
      signInWithPassword: mockSignInWithPassword,
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: mockProfileSingle,
        }),
      }),
    }),
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        updateUserById: async () => ({ error: null }),
      },
    },
    from: (table: string) => {
      if (table === 'facilities') {
        return {
          select: () => ({
            count: 1,
            order: async () => ({ data: [{ id: FAC_A, hfr_code: 'HFR-A' }] }),
          }),
        };
      }
      if (table === 'medicines') {
        return {
          select: async () => ({
            data: [{ id: MED_1, name: 'Paracetamol 500mg' }],
          }),
          upsert: () => ({
            select: () => ({
              single: async () => ({
                data: { id: MED_1, name: 'Paracetamol 500mg' },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'notifications') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: NOTIF_B, facility_id: FAC_B },
              }),
            }),
          }),
          update: () => ({
            eq: () =>
              Object.assign(Promise.resolve({ error: null }), {
                is: async () => ({ error: null }),
                or: async () => ({ error: null }),
              }),
          }),
        };
      }
      if (table === 'purchase_orders') {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: PO_B,
                  facility_id: FAC_B,
                  medicine_id: MED_1,
                  quantity: 100,
                  status: 'pending_approval',
                },
              }),
            }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: 'demo-user-1', email: 'pharmacist@bagruphc.in' },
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

function setUser(
  role: 'super_admin' | 'pharmacist' | 'procurement_officer' | 'hospital_admin',
  facilityId: string | null
) {
  mockGetUser.mockResolvedValue({
    data: { user: { id: 'u-1', email: `${role}@jaipurhealth.in` } },
  });
  mockProfileSingle.mockResolvedValue({
    data: {
      id: 'u-1',
      email: `${role}@jaipurhealth.in`,
      full_name: role,
      role,
      roles: [role],
      facility_id: facilityId,
    },
  });
}

describe('Mutating Route Security, Demo Gate, 413, 429 & Isolation', () => {
  const originalDemoMode = process.env.DEMO_MODE;

  beforeEach(() => {
    resetRateLimiter();
    vi.clearAllMocks();
    process.env.DEMO_MODE = originalDemoMode;
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockProfileSingle.mockResolvedValue({ data: null });
    mockSignInWithPassword.mockResolvedValue({ error: null });
  });

  it('gates /api/auth/demo off (403) when DEMO_MODE is unset and allows when DEMO_MODE=true', async () => {
    delete process.env.DEMO_MODE;
    const { POST } = await import('@/app/api/auth/demo/route');
    const resOff = await POST(
      new Request('http://localhost/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ role: 'pharmacist' }),
      })
    );
    expect(resOff.status).toBe(403);

    process.env.DEMO_MODE = 'true';
    const resOn = await POST(
      new Request('http://localhost/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ role: 'pharmacist' }),
      })
    );
    expect(resOn.status).toBe(200);
  });

  it('returns 413 when JSON payload exceeds body size limit on /api/inventory', async () => {
    setUser('pharmacist', FAC_A);
    const { POST } = await import('@/app/api/inventory/route');
    const oversized = JSON.stringify({
      action: 'add_batch',
      facility_id: FAC_A,
      medicine_id: MED_1,
      batch_number: 'X'.repeat(70_000),
      quantity: 10,
      expiry_date: '2027-01-01',
    });
    const res = await POST(
      new Request('http://localhost/api/inventory', {
        method: 'POST',
        body: oversized,
      })
    );
    expect(res.status).toBe(413);
  });

  it('enforces facility isolation on PATCH /api/notifications, PATCH /api/procurement, and POST /api/ingestion', async () => {
    setUser('hospital_admin', FAC_A);
    const notifPatch = (await import('@/app/api/notifications/route')).PATCH;
    const poPatch = (await import('@/app/api/procurement/route')).PATCH;

    const notifRes = await notifPatch(
      new Request('http://localhost/api/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ id: NOTIF_B }),
      })
    );
    expect(notifRes.status).toBe(403);

    const poRes = await poPatch(
      new Request('http://localhost/api/procurement', {
        method: 'PATCH',
        body: JSON.stringify({ id: PO_B, status: 'approved' }),
      })
    );
    expect(poRes.status).toBe(403);

    // Pharmacist cannot ingest rows for another facility
    setUser('pharmacist', FAC_A);
    const ingestPost = (await import('@/app/api/ingestion/route')).POST;
    const ingestRes = await ingestPost(
      new Request('http://localhost/api/ingestion', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'inventory_batches',
          csv: 'facility_code,medicine_name,batch_number,quantity,expiry_date\nHFR-UNKNOWN,Paracetamol 500mg,B1,10,2027-01-01',
        }),
      })
    );
    expect(ingestRes.status).toBe(200);
    const ingestBody = (await ingestRes.json()) as { insertedCount: number; errorCount: number };
    expect(ingestBody.insertedCount).toBe(0);
    expect(ingestBody.errorCount).toBe(1);

    // Pharmacist with facility_id: null hitting facility assignment required (400) & scoped notifications (200)
    setUser('pharmacist', null);
    const invPost = (await import('@/app/api/inventory/route')).POST;
    expect(
      (
        await invPost(
          new Request('http://localhost/api/inventory', {
            method: 'POST',
            body: JSON.stringify({
              action: 'add_batch',
              facility_id: FAC_A,
              medicine_id: MED_1,
              batch_number: 'B1',
              quantity: 10,
              expiry_date: '2027-01-01',
            }),
          })
        )
      ).status
    ).toBe(403);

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
  });

  it('enforces 429 rate limit on /api/ai/chat', async () => {
    setUser('pharmacist', FAC_A);
    const chatPost = (await import('@/app/api/ai/chat/route')).POST;
    let lastStatus = 200;
    for (let i = 0; i < 25; i++) {
      const res = await chatPost(
        new Request('http://localhost/api/ai/chat', {
          method: 'POST',
          headers: { 'x-real-ip': '198.51.100.77' },
          body: JSON.stringify({ message: '' }),
        })
      );
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
