import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { del, get, set } from 'idb-keyval';
import type { ReactNode } from 'react';

const DAY = 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true, gcTime: 7 * DAY },
  },
});

/** The last data is kept in IndexedDB so it can be read offline (§14.3). */
export const persister = createAsyncStoragePersister({
  key: 'dft.user.cache',
  storage:
    typeof indexedDB === 'undefined' ? undefined : { getItem: get, setItem: set, removeItem: del },
  throttleTime: 1000,
});

export function QueryProvider({ children }: { children: ReactNode }) {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: 7 * DAY }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
