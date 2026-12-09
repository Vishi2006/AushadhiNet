import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { logServerError } from '@/lib/log';

const DEFAULT_MAX_BODY_BYTES = 64 * 1024; // 64 KB
export const CSV_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

export function getClientIp(request: Request): string {
  const vercelIp = request.headers
    .get('x-vercel-forwarded-for')
    ?.split(',')[0]
    ?.trim();
  if (vercelIp) return vercelIp;

  if (process.env.TRUSTED_PROXY === 'true') {
    const realIp = request.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;

    const forwarded = request.headers
      .get('x-forwarded-for')
      ?.split(',')[0]
      ?.trim();
    if (forwarded) return forwarded;
  }

  return 'unknown';
}

export async function parseJsonBody<TSchema extends z.ZodTypeAny>(
  request: Request,
  schema: TSchema,
  maxBytes = DEFAULT_MAX_BODY_BYTES
): Promise<
  | { ok: true; data: z.infer<TSchema> }
  | { ok: false; response: NextResponse }
> {
  const contentLength = request.headers.get('content-length');
  if (contentLength && Number(contentLength) > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Request payload too large' },
        { status: 413 }
      ),
    };
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Unable to read request body' },
        { status: 400 }
      ),
    };
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Request payload too large' },
        { status: 413 }
      ),
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid JSON body' },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid request payload' },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

export function handleApiError(
  err: unknown,
  publicMessage = 'An unexpected error occurred',
  route = 'api'
): NextResponse {
  const requestId = logServerError(err, route);
  return NextResponse.json({ error: publicMessage, requestId }, { status: 500 });
}
