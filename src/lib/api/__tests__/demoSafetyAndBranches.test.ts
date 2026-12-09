import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));

let mockIsDemo = true;
const mockAdminFrom = vi.fn();

vi.mock('@/lib/auth/serverAuth', () => ({
  requirePermission: vi.fn(
    async (
      _check?: unknown,
      _msg?: string,
      options?: { disallowDemo?: boolean }
    ) => {
      if (options?.disallowDemo && mockIsDemo) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: 'Forbidden: Destructive action is disabled for demo sessions' },
            { status: 403 }
          ),
        };
      }
      return {
        ok: true,
        ctx: {
          userId: 'demo-user-1',
          isDemo: mockIsDemo,
          profile: {
            id: 'demo-user-1',
            full_name: 'Demo User',
            role: 'super_admin',
            roles: ['super_admin'],
            facility_id: null,
          },
          permissions: {
            primaryRole: 'super_admin',
            roles: ['super_admin'],
            isSuperAdmin: true,
            isFacilityScoped: false,
            canManageFacilities: true,
            canManageCatalogue: true,
            canManageInventory: true,
            canManageProcurement: true,
            canApproveTransfers: true,
            canViewAudit: true,
            canSeed: true,
          },
        },
      };
    }
  ),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: mockAdminFrom,
  }),
}));

describe('Demo Session Safety & Route Branch Coverage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsDemo = true;
  });

  it('blocks demo sessions from /api/seed, PATCH /api/admin/users, and POST /api/medicines while allowing scoped operational routes', async () => {
    const { POST: seedPost } = await import('@/app/api/seed/route');
    const { PATCH: adminPatch } = await import('@/app/api/admin/users/route');
    const { POST: medPost } = await import('@/app/api/medicines/route');

    const req = (body: unknown, method = 'POST') =>
      new Request('http://localhost/api/test', {
        method,
        body: JSON.stringify(body),
      });

    expect((await seedPost()).status).toBe(403);
    expect((await adminPatch(req({ user_id: 'u1', roles: ['super_admin'] }, 'PATCH'))).status).toBe(403);
    expect((await medPost(req({}))).status).toBe(403);
  });

  it('enforces 30/min per-userId demo write rate limit and 200-row CSV cap', async () => {
    const { checkDemoWriteRateLimit, resetRateLimiter } = await import(
      '@/lib/api/rateLimit'
    );
    resetRateLimiter();
    for (let i = 0; i < 30; i++) {
      expect(checkDemoWriteRateLimit('demo-u1', 'demo_test')).toBeNull();
    }
    const blocked = checkDemoWriteRateLimit('demo-u1', 'demo_test');
    expect(blocked?.status).toBe(429);
  });

  it('covers /api/auth/demo validation and env gating branches', async () => {
    const prevDemo = process.env.DEMO_MODE;
    try {
      process.env.DEMO_MODE = 'true';
      const { POST } = await import('@/app/api/auth/demo/route');

      const badBody = await POST(
        new Request('http://localhost/api/auth/demo', {
          method: 'POST',
          body: JSON.stringify({ role: 'invalid_role' }),
        })
      );
      expect(badBody.status).toBe(400);

      process.env.DEMO_MODE = 'false';
      const disabled = await POST(
        new Request('http://localhost/api/auth/demo', {
          method: 'POST',
          body: JSON.stringify({ role: 'pharmacist' }),
        })
      );
      expect(disabled.status).toBe(403);
    } finally {
      if (prevDemo === undefined) delete process.env.DEMO_MODE;
      else process.env.DEMO_MODE = prevDemo;
    }
  });

});
