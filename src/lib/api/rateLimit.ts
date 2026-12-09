import { NextResponse } from 'next/server';

interface Bucket {
  tokens: number;
  lastRefillMs: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitConfig {
  maxTokens: number;
  refillIntervalMs: number;
}

export const AUTH_RATE_LIMIT: RateLimitConfig = {
  maxTokens: 15,
  refillIntervalMs: 60_000,
};

export const AI_RATE_LIMIT: RateLimitConfig = {
  maxTokens: 20,
  refillIntervalMs: 60_000,
};

function consumeToken(key: string, config: RateLimitConfig, now = Date.now()): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const existing = buckets.get(key);
  if (!existing) {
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
 * Enforces per-IP and optional per-user in-memory token-bucket rate limiting.
 * Limitation: state is per server instance; multi-instance deployments should use Redis/Upstash.
 */
export function checkRateLimit(params: {
  scope: string;
  ip: string;
  userId?: string | null;
  config: RateLimitConfig;
}): NextResponse | null {
  const { scope, ip, userId, config } = params;
  const ipResult = consumeToken(`${scope}:ip:${ip}`, config);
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
    const userResult = consumeToken(`${scope}:user:${userId}`, config);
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

export function resetRateLimiter(): void {
  buckets.clear();
}
