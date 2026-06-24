// ─────────────────────────────────────────────────────────────────────
//  Networks blink. APIs rate-limit. This wraps a call so a momentary
//  hiccup retries (with a growing pause) instead of killing the run.
//  Adapted from the original Opterra pipeline.
// ─────────────────────────────────────────────────────────────────────

export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  label: string;
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));

      if (!isRetryable(lastError) || attempt === opts.maxRetries) {
        throw lastError;
      }

      const delay = opts.baseDelayMs * 2 ** attempt + Math.random() * 500;
      console.log(
        `  ↻ ${opts.label}: attempt ${attempt + 1}/${opts.maxRetries} failed (${lastError.message}). retrying in ${Math.round(delay)}ms`,
      );
      await sleep(delay);
    }
  }

  throw lastError ?? new Error(`${opts.label}: all retries exhausted`);
}

/** Only retry the failures that a retry could actually fix. */
function isRetryable(err: Error): boolean {
  const msg = err.message.toLowerCase();
  return (
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('enotfound') ||
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('timeout') ||
    msg.includes('timed out')
  );
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
