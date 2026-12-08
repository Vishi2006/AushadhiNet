import { NextResponse } from 'next/server';
import { seedJaipurNetwork } from '@/lib/seed/jaipurData';

export async function POST() {
  try {
    const summary = await seedJaipurNetwork({ resetExisting: true });
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unknown error seeding database';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
