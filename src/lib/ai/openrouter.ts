import { createOpenRouter } from '@openrouter/ai-sdk-provider';

export function getOpenRouterModel() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    return null;
  }

  const modelId = process.env.OPENROUTER_MODEL?.trim() || 'openrouter/free';
  const openrouter = createOpenRouter({ apiKey });
  return openrouter(modelId);
}
