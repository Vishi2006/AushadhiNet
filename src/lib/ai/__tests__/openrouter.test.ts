import { afterEach, describe, expect, it, vi } from 'vitest';

describe('OpenRouter Model Provider', () => {
  const originalKey = process.env.OPENROUTER_API_KEY;
  const originalModel = process.env.OPENROUTER_MODEL;

  afterEach(() => {
    process.env.OPENROUTER_API_KEY = originalKey;
    process.env.OPENROUTER_MODEL = originalModel;
    vi.resetModules();
  });

  it('returns null when OPENROUTER_API_KEY is missing', async () => {
    delete process.env.OPENROUTER_API_KEY;
    const { getOpenRouterModel } = await import('@/lib/ai/openrouter');
    expect(getOpenRouterModel()).toBeNull();
  });

  it('returns an OpenRouter model instance when OPENROUTER_API_KEY is configured', async () => {
    process.env.OPENROUTER_API_KEY = 'sk-or-test-key';
    process.env.OPENROUTER_MODEL = 'openrouter/free';
    const { getOpenRouterModel } = await import('@/lib/ai/openrouter');
    const model = getOpenRouterModel();
    expect(model).not.toBeNull();
  });
});
