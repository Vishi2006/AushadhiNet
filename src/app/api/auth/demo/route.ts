import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { DEMO_ACCOUNTS, seedJaipurNetwork } from '@/lib/seed/jaipurData';

const demoLoginSchema = z.object({
  role: z.enum([
    'cmo',
    'super_admin',
    'hospital_admin',
    'pharmacist',
    'local_pharmacist',
    'procurement_officer',
    'network_coordinator',
  ]),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = demoLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid role requested' },
        { status: 400 }
      );
    }

    const account = DEMO_ACCOUNTS[parsed.data.role];
    const admin = createAdminClient();

    // Auto-seed Jaipur District Health Network if facilities table is empty
    const { count } = await admin
      .from('facilities')
      .select('id', { count: 'exact', head: true });

    if (!count || count === 0) {
      await seedJaipurNetwork({ resetExisting: false });
    } else {
      // Ensure demo user exists even if facilities were already seeded
      const usersList = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 200,
      });
      const exists = usersList.data?.users?.some(
        (u) => u.email?.toLowerCase() === account.email.toLowerCase()
      );
      if (!exists) {
        await seedJaipurNetwork({ resetExisting: false });
      }
    }

    const supabase = await createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: account.email,
      password: account.password,
    });

    if (signInError) {
      return NextResponse.json(
        { error: signInError.message },
        { status: 401 }
      );
    }

    return NextResponse.json({ ok: true, role: account.role });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Demo login failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
