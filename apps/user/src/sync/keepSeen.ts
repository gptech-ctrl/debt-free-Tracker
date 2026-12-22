import type { OpStore } from './store';

/**
 * Keep a receipt user `uid` has opened (or uploaded) on this phone, only while they are the one
 * signed in (`now`). A sign-out during the write takes it off again, so no receipt of theirs
 * outlives it. True if it was kept.
 */
export async function keepSeen(
  store: Pick<OpStore, 'putSeen' | 'delSeen'>,
  now: () => string | undefined,
  uid: string,
  path: string,
  b: Blob,
): Promise<boolean> {
  if (now() !== uid) return false;
  await store.putSeen(uid, path, b);
  if (now() === uid) return true;
  await store.delSeen(uid, path).catch(() => {});
  return false;
}
