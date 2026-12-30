import { describe, expect, it } from "vitest";
import { ApiError, MAX_RETRIES, isTransient, retryDelay, shouldRetry } from "../api/retry";

describe("retry policy", () => {
  it("retries the answers a sleeping or redeploying server gives", () => {
    for (const s of [502, 503, 504]) expect(isTransient(new ApiError("x", s))).toBe(true);
    expect(isTransient(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("does not retry real faults or a missing API address", () => {
    for (const s of [400, 404, 422, 500]) expect(isTransient(new ApiError("x", s))).toBe(false);
    expect(isTransient(new Error("VITE_API_URL is not set"))).toBe(false);
  });

  it("gives up after MAX_RETRIES and backs off, capped at 8 s", () => {
    const e = new ApiError("x", 503);
    expect(shouldRetry(MAX_RETRIES - 1, e)).toBe(true);
    expect(shouldRetry(MAX_RETRIES, e)).toBe(false);
    expect([0, 1, 2, 3, 4, 9].map(retryDelay)).toEqual([1000, 2000, 4000, 8000, 8000, 8000]);
    const total = Array.from({ length: MAX_RETRIES }, (_, i) => retryDelay(i)).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThanOrEqual(60_000);
  });
});
