import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRateLimiter } from '@/lib/api/rateLimit';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}));

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

let mockCreateUserError = false;
let mockDbError = false;
let mockNotFound = false;

vi.mock('@/lib/auth/serverAuth', () => ({
  requirePermission: async () => ({
    ok: true,
    ctx: {
      userId: 'admin-1',
      isDemo: false,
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

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      signInWithPassword: async () => ({ error: { message: 'invalid' } }),
    },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        createUser: async () =>
          mockCreateUserError
            ? { data: { user: null }, error: { message: 'create failed' } }
            : { data: { user: { id: UUID_1 } }, error: null },
      },
    },
    from: (table: string) => {
      if (table === 'facilities') {
        return {
          select: () =>
            Object.assign(
              Promise.resolve({
                data: [{ id: UUID_1, hfr_code: 'HFR-RJ-001' }],
              }),
              {
                eq: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: { id: UUID_1 } }),
                  }),
                }),
              }
            ),
          insert: () => ({
            select: () => ({
              single: async () =>
                mockDbError
                  ? { data: null, error: { message: 'err' } }
                  : { data: { id: UUID_1 }, error: null },
            }),
          }),
        };
      }
      if (table === 'medicines') {
        return {
          select: async () => ({
            data: [{ id: UUID_2, name: 'Paracetamol 500mg' }],
          }),
          upsert: () => ({
            select: () => ({
              single: async () =>
                mockDbError
                  ? { data: null, error: { message: 'err' } }
                  : { data: { id: UUID_2 }, error: null },
            }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            order: () => ({
              range: async () =>
                mockDbError
                  ? { data: null, error: { message: 'err' }, count: null }
                  : { data: [], error: null, count: 0 },
            }),
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
          update: () => ({
            eq: () => ({
              select: () => ({
                single: async () =>
                  mockDbError
                    ? { data: null, error: { message: 'err' } }
                    : { data: { id: UUID_1 }, error: null },
              }),
            }),
          }),
          upsert: async () =>
            mockDbError ? { error: { message: 'prof err' } } : { error: null },
        };
      }
      if (table === 'inventory_batches') {
        return {
          select: () => ({
            eq: () => ({
              single: async () =>
                mockNotFound
                  ? { data: null, error: { message: 'not found' } }
                  : { data: { id: UUID_1, facility_id: UUID_1, quantity: 10 }, error: null },
            }),
          }),
          upsert: () => ({
            select: () => ({
              single: async () =>
                mockDbError
                  ? { data: null, error: { message: 'err' } }
                  : { data: { id: UUID_1 }, error: null },
            }),
            then: (res: (v: { error: unknown }) => void) =>
              res(mockDbError ? { error: { message: 'upsert err' } } : { error: null }),
          }),
          update: () => ({
            eq: () => ({
              select: () => ({
                single: async () => ({ data: null, error: { message: 'err' } }),
              }),
            }),
          }),
        };
      }
      if (table === 'consumption_logs') {
        return {
          upsert: () => ({
            select: () => ({
              single: async () =>
                mockDbError
                  ? { data: null, error: { message: 'err' } }
                  : { data: { id: UUID_1 }, error: null },
            }),
            then: (res: (v: { error: unknown }) => void) =>
              res(mockDbError ? { error: { message: 'upsert err' } } : { error: null }),
          }),
        };
      }
      if (table === 'purchase_orders') {
        return {
          select: () => ({
            eq: () => ({
              single: async () =>
                mockNotFound
                  ? { data: null }
                  : { data: { id: UUID_1, facility_id: UUID_1, medicine_id: UUID_2, quantity: 10, status: 'approved' } },
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: null, error: { message: 'err' } }),
            }),
          }),
          update: () => ({
            eq: () => ({
              select: () => ({
                single: async () => ({ data: null, error: { message: 'err' } }),
              }),
            }),
          }),
        };
      }
      if (table === 'notifications') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
        };
      }
      return {
        insert: async () => ({ error: null }),
      };
    },
  }),
}));

describe('API Error & 404 Branches', () => {
  beforeEach(() => {
    resetRateLimiter();
    mockCreateUserError = false;
    mockDbError = false;
    mockNotFound = false;
  });

  it('covers 400/500 error branches in signup, admin/users, facilities, medicines, and ingestion', async () => {
    mockCreateUserError = true;
    mockDbError = true;
    const signupPost = (await import('@/app/api/auth/signup/route')).POST;
    expect(
      (
        await signupPost(
          new Request('http://localhost/api/auth/signup', {
            method: 'POST',
            body: JSON.stringify({
              email: 'a@b.com',
              password: 'Password123!',
              fullName: 'User A',
            }),
          })
        )
      ).status
    ).toBe(400);

    mockCreateUserError = false;
    expect(
      (
        await signupPost(
          new Request('http://localhost/api/auth/signup', {
            method: 'POST',
            body: JSON.stringify({
              email: 'a2@b.com',
              password: 'Password123!',
              fullName: 'User A',
            }),
          })
        )
      ).status
    ).toBe(500);

    // Signup in development mode when signInWithPassword returns an error (401)
    const origNodeEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'development';
    mockDbError = false;
    expect(
      (
        await signupPost(
          new Request('http://localhost/api/auth/signup', {
            method: 'POST',
            body: JSON.stringify({
              email: 'devsignin@b.com',
              password: 'Password123!',
              fullName: 'Dev User',
            }),
          })
        )
      ).status
    ).toBe(200);
    (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
    mockDbError = true;

    const { GET: usersGet, PATCH: usersPatch } = await import('@/app/api/admin/users/route');
    expect((await usersGet(new Request('http://localhost/api/admin/users'))).status).toBe(500);
    expect(
      (
        await usersPatch(
          new Request('http://localhost/api/admin/users', {
            method: 'PATCH',
            body: JSON.stringify({
              user_id: UUID_1,
              roles: ['pharmacist'],
              facility_id: null,
            }),
          })
        )
      ).status
    ).toBe(500);

    const facPost = (await import('@/app/api/facilities/route')).POST;
    expect(
      (
        await facPost(
          new Request('http://localhost/api/facilities', {
            method: 'POST',
            body: JSON.stringify({
              name: 'Fail PHC',
              hfr_code: 'HFR-FAIL',
              type: 'phc',
              has_cold_chain: false,
            }),
          })
        )
      ).status
    ).toBe(500);

    const medPost = (await import('@/app/api/medicines/route')).POST;
    expect(
      (
        await medPost(
          new Request('http://localhost/api/medicines', {
            method: 'POST',
            body: JSON.stringify({
              name: 'Fail Med',
              category: 'Analgesic',
              requires_cold_chain: false,
              unit_cost_inr: 1,
              supplier_lead_time_days: 3,
            }),
          })
        )
      ).status
    ).toBe(500);

    const ingestPost = (await import('@/app/api/ingestion/route')).POST;
    expect(
      (
        await ingestPost(
          new Request('http://localhost/api/ingestion', {
            method: 'POST',
            body: JSON.stringify({
              kind: 'inventory_batches',
              csv: 'facility_code,medicine_name,batch_number,quantity,expiry_date\nHFR-RJ-001,Paracetamol 500mg,B1,10,2027-06-01',
            }),
          })
        )
      ).status
    ).toBe(500);

    expect(
      (
        await ingestPost(
          new Request('http://localhost/api/ingestion', {
            method: 'POST',
            body: JSON.stringify({
              kind: 'consumption_logs',
              csv: 'facility_code,medicine_name,date,units_consumed\nHFR-RJ-001,Paracetamol 500mg,2026-12-01,10',
            }),
          })
        )
      ).status
    ).toBe(500);
  });

  it('covers 404 and 500 branches in inventory, procurement, and notifications', async () => {
    mockNotFound = true;
    const invPost = (await import('@/app/api/inventory/route')).POST;
    expect(
      (
        await invPost(
          new Request('http://localhost/api/inventory', {
            method: 'POST',
            body: JSON.stringify({
              action: 'update_batch',
              batch_id: UUID_1,
              quantity: 5,
            }),
          })
        )
      ).status
    ).toBe(404);

    mockNotFound = false;
    expect(
      (
        await invPost(
          new Request('http://localhost/api/inventory', {
            method: 'POST',
            body: JSON.stringify({
              action: 'update_batch',
              batch_id: UUID_1,
              quantity: 5,
            }),
          })
        )
      ).status
    ).toBe(500);

    const { POST: poPost, PATCH: poPatch } = await import('@/app/api/procurement/route');
    expect(
      (
        await poPost(
          new Request('http://localhost/api/procurement', {
            method: 'POST',
            body: JSON.stringify({
              medicine_id: UUID_2,
              quantity: 10,
              estimated_cost_inr: 20,
            }),
          })
        )
      ).status
    ).toBe(500);

    mockNotFound = true;
    expect(
      (
        await poPatch(
          new Request('http://localhost/api/procurement', {
            method: 'PATCH',
            body: JSON.stringify({ id: UUID_1, status: 'approved' }),
          })
        )
      ).status
    ).toBe(404);

    const notifPatch = (await import('@/app/api/notifications/route')).PATCH;
    expect(
      (
        await notifPatch(
          new Request('http://localhost/api/notifications', {
            method: 'PATCH',
            body: JSON.stringify({ id: UUID_1 }),
          })
        )
      ).status
    ).toBe(404);

    // Procurement PATCH update error (500)
    mockNotFound = false;
    expect(
      (
        await poPatch(
          new Request('http://localhost/api/procurement', {
            method: 'PATCH',
            body: JSON.stringify({ id: UUID_1, status: 'received', notes: 'test' }),
          })
        )
      ).status
    ).toBe(500);

    // Demo login unavailable (500) when profiles returns null
    process.env.DEMO_MODE = 'true';
    const demoPost = (await import('@/app/api/auth/demo/route')).POST;
    expect(
      (
        await demoPost(
          new Request('http://localhost/api/auth/demo', {
            method: 'POST',
            body: JSON.stringify({ role: 'pharmacist' }),
          })
        )
      ).status
    ).toBe(500);

    // Inventory add_batch DB error (500)
    mockDbError = true;
    const invAddErr = await invPost(
      new Request('http://localhost/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          action: 'add_batch',
          facility_id: UUID_1,
          medicine_id: UUID_2,
          batch_number: 'B99',
          quantity: 10,
          expiry_date: '2027-06-01',
        }),
      })
    );
    expect(invAddErr.status).toBe(500);

    // ai/chat empty-after-sanitize (400)
    const chatPost = (await import('@/app/api/ai/chat/route')).POST;
    expect(
      (
        await chatPost(
          new Request('http://localhost/api/ai/chat', {
            method: 'POST',
            body: JSON.stringify({ message: '   ' }),
          })
        )
      ).status
    ).toBe(400);

    // ai/explain invalid body (400)
    const explainPost = (await import('@/app/api/ai/explain/route')).POST;
    expect(
      (
        await explainPost(
          new Request('http://localhost/api/ai/explain', {
            method: 'POST',
            body: JSON.stringify({ proposalId: '' }),
          })
        )
      ).status
    ).toBe(400);

    // dashboard GET without query params & POST invalid JSON
    const { POST: dashPost } = await import('@/app/api/dashboard/route');
    expect(
      (
        await dashPost(
          new Request('http://localhost/api/dashboard', {
            method: 'POST',
            body: '{bad',
          })
        )
      ).status
    ).toBe(400);
  });
});
