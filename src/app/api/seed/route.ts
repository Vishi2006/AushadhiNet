import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/http';
import { requirePermission } from '@/lib/auth/serverAuth';
import { seedJaipurNetwork } from '@/lib/seed/jaipurData';

export async function POST() {
  const auth = await requirePermission(
    'isSuperAdmin',
    'Forbidden: Super Admin access required to reset demo data',
    { disallowDemo: true }
  );
  if (!auth.ok) return auth.response;

  try {
    const summary = await seedJaipurNetwork({ resetExisting: true });
    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    return handleApiError(err, 'Unable to seed network data');
  }
}
