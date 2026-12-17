import { describe, expect, it, vi } from 'vitest';
import { isNetworkError, timedFetch } from '../src';

describe('timedFetch', () => {
  it('aborts a request that takes longer than the limit', async () => {
    const slow = vi.fn(
      (_i: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)),
        ),
    );
    const err = await timedFetch(30, slow as typeof fetch)('https://x').catch((e) => e);
    expect(isNetworkError(err)).toBe(true);
  });
  it("keeps the caller's own abort signal", async () => {
    const c = new AbortController();
    const seen = vi.fn(
      (_i: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('stopped'))),
        ),
    );
    const p = timedFetch(10_000, seen as typeof fetch)('https://x', { signal: c.signal });
    c.abort();
    await expect(p).rejects.toThrow('stopped');
  });
  it('passes a quick response through', async () => {
    const ok = vi.fn(async () => new Response('hi'));
    const r = await timedFetch(1000, ok as unknown as typeof fetch)('https://x');
    expect(await r.text()).toBe('hi');
  });
});

describe('isNetworkError', () => {
  it('spots offline, timeout and dropped-connection errors', () => {
    expect(isNetworkError({ message: 'TypeError: Failed to fetch' })).toBe(true);
    expect(isNetworkError({ message: 'TimeoutError: signal timed out' })).toBe(true);
    expect(isNetworkError({ name: 'TypeError', message: 'Load failed' })).toBe(true);
    expect(isNetworkError({ message: 'new row violates row-level security policy' })).toBe(false);
    expect(isNetworkError(undefined)).toBe(false);
  });
});
