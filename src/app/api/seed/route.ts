import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { seedJaipurNetwork } from '@/lib/seed/jaipurData';

export async function POST() {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    if (!ctx.permissions.isSuperAdmin) {
      return NextResponse.json(
        { ok: false, error: 'Forbidden: Super Admin access required to reset demo data' },
        { status: 403 }
      );
    }

    const summary = await seedJaipurNetwork({ resetExisting: true });
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unknown error seeding database';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
