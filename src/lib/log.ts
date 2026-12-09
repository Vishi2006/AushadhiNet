import { randomUUID } from 'node:crypto';

interface StructuredErrorLog {
  level: 'error';
  requestId: string;
  route: string;
  errorName: string;
  timestamp: string;
}

/**
 * Logs a PII-free structured JSON error line on the server without exposing
 * stack traces, SQL, or user identifiers.
 */
export function logServerError(err: unknown, route = 'unknown'): string {
  const requestId = randomUUID();
  const errorName = err instanceof Error ? err.name : 'UnknownError';
  const entry: StructuredErrorLog = {
    level: 'error',
    requestId,
    route,
    errorName,
    timestamp: new Date().toISOString(),
  };
  process.stderr.write(`${JSON.stringify(entry)}\n`);
  return requestId;
}
