import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  fullName: z.string().min(2),
  role: z.enum([
    'pharmacist',
    'hospital_admin',
    'procurement_officer',
    'network_coordinator',
  ]),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid signup details', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { email, password, fullName, role } = parsed.data;
    const admin = createAdminClient();

    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          role,
          roles: [role],
        },
      });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: createErr?.message ?? 'Failed to create account' },
        { status: 400 }
      );
    }

    const { error: profErr } = await admin.from('profiles').upsert(
      {
        id: created.user.id,
        email,
        full_name: fullName,
        role,
        roles: [role],
        facility_id: null,
      },
      { onConflict: 'id' }
    );

    if (profErr) {
      await admin.from('profiles').upsert(
        {
          id: created.user.id,
          email,
          full_name: fullName,
          role: 'pharmacist',
          facility_id: null,
        },
        { onConflict: 'id' }
      );
    }

    const supabase = await createClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInErr) {
      return NextResponse.json({ error: signInErr.message }, { status: 401 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Signup failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
