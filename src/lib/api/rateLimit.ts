import { NextResponse } from 'next/server';

interface Bucket {
  tokens: number;
  lastRefillMs: number;
}

const buckets = new Map<string, Bucket>();
const MAX_RATE_LIMIT_BUCKETS = 5000;

export interface RateLimitConfig {
  maxTokens: number;
  refillIntervalMs: number;
}

export const AUTH_RATE_LIMIT: RateLimitConfig = {
  maxTokens: 15,
  refillIntervalMs: 60_000,
};

export const DEMO_RATE_LIMIT: RateLimitConfig = {
  maxTokens: 5,
  refillIntervalMs: 60_000,
};

export const AI_RATE_LIMIT: RateLimitConfig = {
  maxTokens: 20,
  refillIntervalMs: 60_000,
};

export function evictExpiredBuckets(
  now = Date.now(),
  ttlMs = 120_000,
  maxSize = MAX_RATE_LIMIT_BUCKETS
): void {
  for (const [key, bucket] of buckets.entries()) {
    if (now - bucket.lastRefillMs > ttlMs) {
      buckets.delete(key);
    }
  }
  while (buckets.size >= maxSize) {
    const oldestKey = buckets.keys().next().value;
    if (!oldestKey) break;
    buckets.delete(oldestKey);
  }
}

function consumeToken(
  key: string,
  config: RateLimitConfig,
  now = Date.now()
): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const existing = buckets.get(key);
  if (!existing) {
    evictExpiredBuckets(now, config.refillIntervalMs * 2);
    buckets.set(key, { tokens: config.maxTokens - 1, lastRefillMs: now });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const elapsed = Math.max(0, now - existing.lastRefillMs);
  const refillRatePerMs = config.maxTokens / config.refillIntervalMs;
  const replenished = Math.min(
    config.maxTokens,
    existing.tokens + elapsed * refillRatePerMs
  );

  if (replenished < 1) {
    const msUntilOne = Math.ceil((1 - replenished) / refillRatePerMs);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(msUntilOne / 1000)),
    };
  }

  buckets.set(key, {
    tokens: replenished - 1,
    lastRefillMs: now,
  });
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Optional Upstash Redis REST sliding-window check when UPSTASH_REDIS_REST_URL
 * and UPSTASH_REDIS_REST_TOKEN are configured.
 */
export async function checkUpstashRateLimit(
  key: string,
  config: RateLimitConfig
): Promise<{ allowed: boolean; retryAfterSeconds: number } | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  try {
    const res = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['PEXPIRE', key, config.refillIntervalMs, 'NX'],
      ]),
    });
    if (!res.ok) return null;
    const results = (await res.json()) as Array<{ result?: number }>;
    const count = results[0]?.result ?? 1;
    if (count > config.maxTokens) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(config.refillIntervalMs / 1000)),
      };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch {
    return null;
  }
}

/**
 * Enforces per-IP and optional per-user rate limiting using a bounded in-memory
 * token bucket (with optional Upstash Redis REST adapter via env vars).
 */
export function checkRateLimit(params: {
  scope: string;
  ip: string;
  userId?: string | null;
  config: RateLimitConfig;
  now?: number;
}): NextResponse | null {
  const { scope, ip, userId, config, now = Date.now() } = params;

  if (ip === 'unknown') {
    if (userId) {
      const userResult = consumeToken(`${scope}:user:${userId}`, config, now);
      if (!userResult.allowed) {
        return NextResponse.json(
          { error: 'Too many requests. Please try again later.' },
          {
            status: 429,
            headers: { 'Retry-After': String(userResult.retryAfterSeconds) },
          }
        );
      }
      return null;
    }

    const strictConfig: RateLimitConfig = {
      maxTokens: Math.max(3, Math.floor(config.maxTokens / 3)),
      refillIntervalMs: config.refillIntervalMs,
    };
    const sharedResult = consumeToken(`${scope}:shared:unknown`, strictConfig, now);
    if (!sharedResult.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        {
          status: 429,
          headers: { 'Retry-After': String(sharedResult.retryAfterSeconds) },
        }
      );
    }
    return null;
  }

  const ipResult = consumeToken(`${scope}:ip:${ip}`, config, now);
  if (!ipResult.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again later.' },
      {
        status: 429,
        headers: { 'Retry-After': String(ipResult.retryAfterSeconds) },
      }
    );
  }

  if (userId) {
    const userResult = consumeToken(`${scope}:user:${userId}`, config, now);
    if (!userResult.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        {
          status: 429,
          headers: { 'Retry-After': String(userResult.retryAfterSeconds) },
        }
      );
    }
  }

  return null;
}

const DEMO_WRITE_RATE_LIMIT: RateLimitConfig = {
  maxTokens: 30,
  refillIntervalMs: 60_000,
};

export function checkDemoWriteRateLimit(
  userId: string,
  scope = 'demo_write'
): NextResponse | null {
  return checkRateLimit({
    scope,
    ip: 'unknown',
    userId,
    config: DEMO_WRITE_RATE_LIMIT,
  });
}

export function getRateLimitBucketCount(): number {
  return buckets.size;
}

export function resetRateLimiter(): void {
  buckets.clear();
}
