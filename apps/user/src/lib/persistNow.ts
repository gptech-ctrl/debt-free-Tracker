import { dehydrate } from '@tanstack/react-query';
import { set } from 'idb-keyval';
import { CACHE_KEY, CACHE_VERSION, queryClient } from './query';

/**
 * Save the cache now, not up to a second later: after a change lands (or sample data loads),
 * a quick reload must not bring back the data from before it. Refetched queries are saved
 * with their new data; ones not yet refetched are saved as invalidated, so they refetch on open.
 */
export async function persistNow(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const saved = {
    buster: CACHE_VERSION,
    timestamp: Date.now(),
    clientState: dehydrate(queryClient),
  };
  await set(CACHE_KEY, JSON.stringify(saved)).catch(() => {});
}
