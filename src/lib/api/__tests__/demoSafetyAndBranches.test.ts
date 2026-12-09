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

  it('blocks demo sessions from CSV ingestion, inventory, facilities, medicines, procurement, and transfer approval', async () => {
    const { POST: ingestPost } = await import('@/app/api/ingestion/route');
    const { POST: invPost } = await import('@/app/api/inventory/route');
    const { POST: facPost } = await import('@/app/api/facilities/route');
    const { POST: medPost } = await import('@/app/api/medicines/route');
    const { POST: poPost, PATCH: poPatch } = await import(
      '@/app/api/procurement/route'
    );
    const { PATCH: trfPatch } = await import('@/app/api/transfers/route');

    const req = (body: unknown) =>
      new Request('http://localhost/api/test', {
        method: 'POST',
        body: JSON.stringify(body),
      });

    expect((await ingestPost(req({}))).status).toBe(403);
    expect((await invPost(req({}))).status).toBe(403);
    expect((await facPost(req({}))).status).toBe(403);
    expect((await medPost(req({}))).status).toBe(403);
    expect((await poPost(req({}))).status).toBe(403);
    expect((await poPatch(req({}))).status).toBe(403);

    const trfRes = await trfPatch(
      new Request('http://localhost/api/transfers', {
        method: 'PATCH',
        body: JSON.stringify({
          id: '11111111-1111-4111-8111-111111111111',
          status: 'approved',
        }),
      })
    );
    expect(trfRes.status).toBe(403);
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
