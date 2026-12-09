import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getClientIp, handleApiError, parseJsonBody } from '@/lib/api/http';
import { AUTH_RATE_LIMIT, checkRateLimit } from '@/lib/api/rateLimit';
import { DEMO_ACCOUNTS, seedJaipurNetwork } from '@/lib/seed/jaipurData';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

const demoLoginSchema = z
  .object({
    role: z.enum([
      'cmo',
      'super_admin',
      'hospital_admin',
      'pharmacist',
      'local_pharmacist',
      'procurement_officer',
      'network_coordinator',
    ]),
  })
  .strict();

export async function POST(request: Request) {
  if (process.env.DEMO_MODE !== 'true') {
    return NextResponse.json(
      { error: 'Demo mode is disabled' },
      { status: 403 }
    );
  }

  const rateLimited = checkRateLimit({
    scope: 'auth:demo',
    ip: getClientIp(request),
    config: AUTH_RATE_LIMIT,
  });
  if (rateLimited) return rateLimited;

  const parsed = await parseJsonBody(request, demoLoginSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const account = DEMO_ACCOUNTS[parsed.data.role];
    const admin = createAdminClient();

    const { count } = await admin
      .from('facilities')
      .select('id', { count: 'exact', head: true });

    if (!count || count === 0) {
      await seedJaipurNetwork({ resetExisting: false });
    }

    const usersList = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    let demoUser = usersList.data?.users?.find(
      (u) => u.email?.toLowerCase() === account.email.toLowerCase()
    );

    if (!demoUser) {
      await seedJaipurNetwork({ resetExisting: false });
      const refreshed = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 200,
      });
      demoUser = refreshed.data?.users?.find(
        (u) => u.email?.toLowerCase() === account.email.toLowerCase()
      );
    }

    if (!demoUser) {
      return NextResponse.json(
        { error: 'Demo account unavailable' },
        { status: 500 }
      );
    }

    const ephemeralPassword = randomBytes(24).toString('base64url');
    await admin.auth.admin.updateUserById(demoUser.id, {
      password: ephemeralPassword,
      email_confirm: true,
    });

    const supabase = await createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: account.email,
      password: ephemeralPassword,
    });

    if (signInError) {
      return NextResponse.json(
        { error: 'Unable to sign in to demo account' },
        { status: 401 }
      );
    }

    return NextResponse.json({ ok: true, role: account.role });
  } catch (err) {
    return handleApiError(err, 'Demo login failed');
  }
}
