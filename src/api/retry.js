// When to try a request again. The API runs on a free Render instance that sleeps when idle and
// takes up to a minute to start; while it starts (or redeploys) Render answers 502/503, often
// without CORS headers, so the browser reports only "Failed to fetch". Those are worth waiting
// out. A 404 or a 500 from the API itself is not: retrying would only hide a real fault.

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const TRANSIENT_STATUS = new Set([408, 429, 502, 503, 504]);

export function isTransient(err) {
  if (!err) return false;
  if (err instanceof ApiError) return TRANSIENT_STATUS.has(err.status);
  // fetch() rejects with a TypeError when no response came back at all (network down, CORS
  // blocked on a gateway error page, connection reset while the instance starts).
  return err.name === "TypeError";
}

// 1 + 2 + 4 + 8 + 8 + ... seconds: ten retries wait about 70 s in all, longer than a cold start.
export const MAX_RETRIES = 10;
export const shouldRetry = (failureCount, err) => failureCount < MAX_RETRIES && isTransient(err);
export const retryDelay = (attempt) => Math.min(1000 * 2 ** attempt, 8000);
