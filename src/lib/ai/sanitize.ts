const CONTROL_CHARS_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

/**
 * Strips ASCII control characters, normalizes whitespace, and caps length
 * before passing user text into an AI prompt.
 */
export function sanitizePromptInput(input: string, maxLength = 800): string {
  const cleaned = input
    .replace(CONTROL_CHARS_REGEX, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();

  return cleaned.slice(0, maxLength);
}
