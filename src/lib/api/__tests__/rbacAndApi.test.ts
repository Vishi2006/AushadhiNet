import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPermissions } from '@/lib/auth/rbac';
import { resetRateLimiter } from '@/lib/api/rateLimit';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}));

const mockGetUser = vi.fn();
const mockProfileSelect = vi.fn();
const mockCreateUser = vi.fn();
const mockProfileUpsert = vi.fn();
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
          single: mockProfileSelect,
        }),
      }),
    }),
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        createUser: mockCreateUser,
      },
    },
    from: (table: string) => {
      if (table === 'profiles') {
        return {
          upsert: mockProfileUpsert,
        };
      }
      return {
        select: () => ({
          order: () => ({
            range: async () => ({ data: [], error: null, count: 0 }),
          }),
          eq: () => ({
            single: async () => ({ data: null, error: null }),
          }),
        }),
        insert: async () => ({ data: null, error: null }),
      };
    },
  }),
}));

const FAC_A = '11111111-1111-4111-8111-111111111111';
const FAC_B = '22222222-2222-4222-8222-222222222222';
const MED_1 = '33333333-3333-4333-8333-333333333333';

function setAuthUser(
  role: 'super_admin' | 'pharmacist' | 'hospital_admin' | 'procurement_officer' | 'network_coordinator',
  facilityId: string | null,
  isDemo = false
) {
  mockGetUser.mockResolvedValue({
    data: {
      user: {
        id: 'user-1',
        email: `${role}@jaipurhealth.in`,
        app_metadata: isDemo ? { is_demo: true } : {},
      },
    },
  });
  mockProfileSelect.mockResolvedValue({
    data: {
      id: 'user-1',
      email: `${role}@jaipurhealth.in`,
      full_name: `Test ${role}`,
      role,
      roles: [role],
      facility_id: facilityId,
    },
  });
}

describe('API RBAC, Facility Isolation & Security Controls', () => {
  beforeEach(() => {
    resetRateLimiter();
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockProfileSelect.mockResolvedValue({ data: null });
    mockCreateUser.mockResolvedValue({
      data: { user: { id: 'new-user-1' } },
      error: null,
    });
    mockProfileUpsert.mockResolvedValue({ error: null });
    mockSignInWithPassword.mockResolvedValue({ error: null });
  });

  it('returns 401 unauthenticated across protected endpoints', async () => {
    const routes = [
      (await import('@/app/api/admin/users/route')).GET,
      (await import('@/app/api/seed/route')).POST,
      (await import('@/app/api/facilities/route')).POST,
      (await import('@/app/api/medicines/route')).POST,
      (await import('@/app/api/inventory/route')).POST,
      (await import('@/app/api/transfers/route')).POST,
      (await import('@/app/api/procurement/route')).POST,
      (await import('@/app/api/ingestion/route')).POST,
      (await import('@/app/api/ai/simulate/route')).POST,
      (await import('@/app/api/ai/explain/route')).POST,
      (await import('@/app/api/ai/chat/route')).POST,
    ];

    for (const handler of routes) {
      const req = new Request('http://localhost/api/test', {
        method: 'POST',
        body: '{}',
      });
      const res = await handler(req);
      expect(res.status).toBe(401);
    }
  });

  it('returns 403 when non-super_admin calls /api/seed, /api/admin/users, or /api/facilities', async () => {
    setAuthUser('pharmacist', FAC_A);
    const seedPost = (await import('@/app/api/seed/route')).POST;
    const usersGet = (await import('@/app/api/admin/users/route')).GET;
    const facPost = (await import('@/app/api/facilities/route')).POST;

    expect((await seedPost()).status).toBe(403);
    expect(
      (await usersGet(new Request('http://localhost/api/admin/users'))).status
    ).toBe(403);
    expect(
      (
        await facPost(
          new Request('http://localhost/api/facilities', {
            method: 'POST',
            body: JSON.stringify({
              name: 'Test PHC',
              hfr_code: 'HFR-999',
              type: 'phc',
              has_cold_chain: false,
            }),
          })
        )
      ).status
    ).toBe(403);
  });

  it('enforces facility isolation when pharmacist attempts to write to another facility', async () => {
    setAuthUser('pharmacist', FAC_A);
    const invPost = (await import('@/app/api/inventory/route')).POST;
    const trfPost = (await import('@/app/api/transfers/route')).POST;

    const invRes = await invPost(
      new Request('http://localhost/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          action: 'add_batch',
          facility_id: FAC_B,
          medicine_id: MED_1,
          batch_number: 'B100',
          quantity: 50,
          expiry_date: '2027-06-01',
        }),
      })
    );
    expect(invRes.status).toBe(403);

    const trfRes = await trfPost(
      new Request('http://localhost/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          donor_facility_id: FAC_B,
          recipient_facility_id: '44444444-4444-4444-8444-444444444444',
          medicine_id: MED_1,
          batch_id: '55555555-5555-4555-8555-555555555555',
          quantity: 10,
        }),
      })
    );
    expect(trfRes.status).toBe(403);
  });

  it('blocks self-role-escalation attempt on /api/auth/signup and assigns lowest role', async () => {
    const signupPost = (await import('@/app/api/auth/signup/route')).POST;

    const escalationRes = await signupPost(
      new Request('http://localhost/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          email: 'attacker@example.com',
          password: 'Password123!',
          fullName: 'Attacker',
          role: 'super_admin',
        }),
      })
    );
    expect(escalationRes.status).toBe(400);
    expect(mockCreateUser).not.toHaveBeenCalled();

    const validRes = await signupPost(
      new Request('http://localhost/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          email: 'officer@example.com',
          password: 'Password123!',
          fullName: 'Officer',
        }),
      })
    );
    expect(validRes.status).toBe(200);
    const body = (await validRes.json()) as { role: string; facility_id: null };
    expect(body.role).toBe('pharmacist');
    expect(body.facility_id).toBeNull();
  });

  it('rejects unknown keys via Zod .strict() and enforces rate limits', async () => {
    setAuthUser('super_admin', null);
    const medPost = (await import('@/app/api/medicines/route')).POST;
    const badRes = await medPost(
      new Request('http://localhost/api/medicines', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Test Med',
          category: 'Analgesic',
          requires_cold_chain: false,
          unit_cost_inr: 5,
          supplier_lead_time_days: 3,
          unexpectedField: 'hack',
        }),
      })
    );
    expect(badRes.status).toBe(400);

    const signupPost = (await import('@/app/api/auth/signup/route')).POST;
    let lastStatus = 200;
    for (let i = 0; i < 20; i++) {
      const res = await signupPost(
        new Request('http://localhost/api/auth/signup', {
          method: 'POST',
          headers: { 'x-real-ip': '203.0.113.10' },
          body: '{}',
        })
      );
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });

  it('blocks demo super_admin sessions from destructive /api/seed and PATCH /api/admin/users', async () => {
    setAuthUser('super_admin', null, true);
    const seedPost = (await import('@/app/api/seed/route')).POST;
    const usersPatch = (await import('@/app/api/admin/users/route')).PATCH;

    expect((await seedPost()).status).toBe(403);
    expect(
      (
        await usersPatch(
          new Request('http://localhost/api/admin/users', {
            method: 'PATCH',
            body: JSON.stringify({
              user_id: FAC_A,
              roles: ['pharmacist'],
              facility_id: null,
            }),
          })
        )
      ).status
    ).toBe(403);
  });

  it('maps role permissions accurately', () => {
    const pharm = getPermissions({
      role: 'pharmacist',
      roles: ['pharmacist'],
      facility_id: FAC_A,
    });
    expect(pharm.isFacilityScoped).toBe(true);
    expect(pharm.canManageInventory).toBe(true);
    expect(pharm.canManageUsers).toBe(false);
    expect(pharm.canApproveTransfers).toBe(false);
  });

  it('falls back to lowest-privilege pharmacist profile when profiles row is missing', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: 'no-prof-1',
          email: 'noprof@jaipurhealth.in',
          user_metadata: { role: 'super_admin' },
          app_metadata: {},
        },
      },
    });
    mockProfileSelect.mockResolvedValue({ data: null });

    const { getAuthenticatedContext } = await import('@/lib/auth/serverAuth');
    const ctx = await getAuthenticatedContext();
    expect(ctx?.profile.role).toBe('pharmacist');
    expect(ctx?.profile.facility_id).toBeNull();
    expect(ctx?.permissions.isSuperAdmin).toBe(false);
  });
});
