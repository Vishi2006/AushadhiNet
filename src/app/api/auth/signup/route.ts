import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, getClientIp, parseJsonBody } from '@/lib/api/http';
import { AUTH_RATE_LIMIT, checkRateLimit } from '@/lib/api/rateLimit';
import { createAdminClient } from '@/lib/supabase/admin';

const signupSchema = z
  .object({
    email: z.string().email().max(254),
    password: z.string().min(8).max(128),
    fullName: z.string().trim().min(2).max(120),
  })
  .strict();

export async function POST(request: Request) {
  const rateLimited = checkRateLimit({
    scope: 'auth:signup',
    ip: getClientIp(request),
    config: AUTH_RATE_LIMIT,
  });
  if (rateLimited) return rateLimited;

  const parsed = await parseJsonBody(request, signupSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { email, password, fullName } = parsed.data;
    const admin = createAdminClient();

    // Always assign the lowest-privilege role and unassigned facility on self-signup.
    const lowestRole = 'pharmacist' as const;

    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
        },
      });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: 'Unable to create account with the provided details' },
        { status: 400 }
      );
    }

    const { error: profErr } = await admin.from('profiles').upsert(
      {
        id: created.user.id,
        email,
        full_name: fullName,
        role: lowestRole,
        roles: [lowestRole],
        facility_id: null,
      },
      { onConflict: 'id' }
    );

    if (profErr) {
      return NextResponse.json(
        { error: 'Unable to initialize user profile' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      role: lowestRole,
      facility_id: null,
    });
  } catch (err) {
    return handleApiError(err, 'Signup failed');
  }
}
