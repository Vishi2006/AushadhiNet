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
  checkUpstashRateLimit,
  evictExpiredBuckets,
  getRateLimitBucketCount,
  resetRateLimiter,
} from '@/lib/api/rateLimit';

describe('API HTTP Helpers & Rate Limiter', () => {
  beforeEach(() => {
    resetRateLimiter();
  });

  it('uses only x-vercel-forwarded-for by default and honors x-real-ip/x-forwarded-for only when TRUSTED_PROXY=true', () => {
    const prev = process.env.TRUSTED_PROXY;
    try {
      delete process.env.TRUSTED_PROXY;
      const spoofedOnly = new Request('http://localhost', {
        headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1', 'x-real-ip': '198.51.100.2' },
      });
      expect(getClientIp(spoofedOnly)).toBe('unknown');

      const vercelReq = new Request('http://localhost', {
        headers: {
          'x-forwarded-for': '9.9.9.9',
          'x-vercel-forwarded-for': '198.51.100.1',
        },
      });
      expect(getClientIp(vercelReq)).toBe('198.51.100.1');

      process.env.TRUSTED_PROXY = 'true';
      const realIpReq = new Request('http://localhost', {
        headers: { 'x-real-ip': '198.51.100.2' },
      });
      expect(getClientIp(realIpReq)).toBe('198.51.100.2');

      const xffReq = new Request('http://localhost', {
        headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' },
      });
      expect(getClientIp(xffReq)).toBe('203.0.113.5');
    } finally {
      if (prev === undefined) delete process.env.TRUSTED_PROXY;
      else process.env.TRUSTED_PROXY = prev;
    }
  });

  it('keys unknown-IP requests on userId for authenticated routes and uses a stricter shared bucket for unauthenticated routes', () => {
    const start = 2_000_000;
    // Authenticated unknown-IP requests are isolated per userId
    const u1 = checkRateLimit({ scope: 'authd', userId: 'user-1', ip: 'unknown', config: { refillIntervalMs: 60_000, maxTokens: 2 }, now: start });
    const u2 = checkRateLimit({ scope: 'authd', userId: 'user-2', ip: 'unknown', config: { refillIntervalMs: 60_000, maxTokens: 2 }, now: start });
    expect(u1).toBeNull();
    expect(u2).toBeNull();

    // Unauthenticated unknown-IP requests share a stricter bucket (min 3 tokens)
    const a1 = checkRateLimit({ scope: 'unauth', ip: 'unknown', config: { refillIntervalMs: 60_000, maxTokens: 1 }, now: start });
    const a2 = checkRateLimit({ scope: 'unauth', ip: 'unknown', config: { refillIntervalMs: 60_000, maxTokens: 1 }, now: start });
    const a3 = checkRateLimit({ scope: 'unauth', ip: 'unknown', config: { refillIntervalMs: 60_000, maxTokens: 1 }, now: start });
    const a4 = checkRateLimit({ scope: 'unauth', ip: 'unknown', config: { refillIntervalMs: 60_000, maxTokens: 1 }, now: start });
    expect(a1).toBeNull();
    expect(a4?.status).toBe(429);
    void a2;
    void a3;
  });

  it('evicts expired buckets and caps total bucket map size', () => {
    const start = 1_000_000;
    for (let i = 0; i < 10; i++) {
      checkRateLimit({
        scope: 'evict',
        ip: `10.0.0.${i}`,
        config: AI_RATE_LIMIT,
        now: start,
      });
    }
    expect(getRateLimitBucketCount()).toBe(10);

    // Cap to maxSize = 4
    evictExpiredBuckets(start + 1000, 120_000, 4);
    expect(getRateLimitBucketCount()).toBeLessThanOrEqual(4);

    // Expire remaining after TTL
    evictExpiredBuckets(start + 200_000, 120_000, 5000);
    expect(getRateLimitBucketCount()).toBe(0);
  });

  it('returns null from checkUpstashRateLimit when Upstash env vars are unset', async () => {
    const res = await checkUpstashRateLimit('test:key', AI_RATE_LIMIT);
    expect(res).toBeNull();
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
