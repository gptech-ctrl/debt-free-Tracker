import { QueryClient, onlineManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { del, get, set } from 'idb-keyval';
import type { ReactNode } from 'react';

const DAY = 24 * 60 * 60 * 1000;

// Opened with no connection: say so straight away (queries wait for the connection) instead of
// trying, retrying and only then failing. Later changes arrive as online/offline events.
if (typeof navigator !== 'undefined') onlineManager.setOnline(navigator.onLine);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true, gcTime: 7 * DAY },
  },
});

/**
 * Bump when cached data must not be reused after an update. v2: reads are now limited to the
 * user's own rows (an admin's cache could hold other people's). v3: tabs carry their purchases
 * (purchaseRows, purchases, firstPurchase), and events their linked spends.
 */
export const CACHE_VERSION = 'v3';

/** Where the cache is kept in IndexedDB. */
export const CACHE_KEY = 'dft.user.cache';

/** The last data is kept in IndexedDB so it can be read offline (§14.3). */
export const persister = createAsyncStoragePersister({
  key: CACHE_KEY,
  storage:
    typeof indexedDB === 'undefined' ? undefined : { getItem: get, setItem: set, removeItem: del },
  throttleTime: 1000,
});

export function QueryProvider({ children }: { children: ReactNode }) {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: 7 * DAY, buster: CACHE_VERSION }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
