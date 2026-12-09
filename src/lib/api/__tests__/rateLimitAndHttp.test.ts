import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  getClientIp,
  handleApiError,
  parseJsonBody,
} from '@/lib/api/http';
import {
  AI_RATE_LIMIT,
  checkRateLimit,
  resetRateLimiter,
} from '@/lib/api/rateLimit';

describe('API HTTP Helpers & Rate Limiter', () => {
  beforeEach(() => {
    resetRateLimiter();
  });

  it('extracts client IP from x-forwarded-for or x-real-ip', () => {
    const req1 = new Request('http://localhost', {
      headers: { 'x-forwarded-for': '198.51.100.1, 10.0.0.1' },
    });
    expect(getClientIp(req1)).toBe('198.51.100.1');

    const req2 = new Request('http://localhost', {
      headers: { 'x-real-ip': '198.51.100.2' },
    });
    expect(getClientIp(req2)).toBe('198.51.100.2');
  });

  it('rejects oversized bodies with 413 and invalid JSON with 400', async () => {
    const schema = z.object({ name: z.string() }).strict();

    const bigReq = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ name: 'x'.repeat(500) }),
    });
    const bigRes = await parseJsonBody(bigReq, schema, 100);
    expect(bigRes.ok).toBe(false);
    if (!bigRes.ok) expect(bigRes.response.status).toBe(413);

    const badJsonReq = new Request('http://localhost', {
      method: 'POST',
      body: '{not-json',
    });
    const badJsonRes = await parseJsonBody(badJsonReq, schema);
    expect(badJsonRes.ok).toBe(false);
    if (!badJsonRes.ok) expect(badJsonRes.response.status).toBe(400);
  });

  it('rejects unknown keys under .strict() Zod schema', async () => {
    const schema = z.object({ name: z.string() }).strict();
    const req = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ name: 'ok', extra: true }),
    });
    const res = await parseJsonBody(req, schema);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.response.status).toBe(400);
  });

  it('returns generic 500 error without leaking internal details', async () => {
    const res = handleApiError(new Error('SELECT * FROM users failed'), 'Operation failed');
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('Operation failed');
  });

  it('enforces per-user rate limit independently of IP', () => {
    for (let i = 0; i < AI_RATE_LIMIT.maxTokens; i++) {
      const limited = checkRateLimit({
        scope: 'ai:test',
        ip: `10.0.0.${i}`,
        userId: 'user-heavy',
        config: AI_RATE_LIMIT,
      });
      expect(limited).toBeNull();
    }

    const blocked = checkRateLimit({
      scope: 'ai:test',
      ip: '10.0.0.99',
      userId: 'user-heavy',
      config: AI_RATE_LIMIT,
    });
    expect(blocked?.status).toBe(429);
  });
});
