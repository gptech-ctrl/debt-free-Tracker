import { useEffect, useState } from 'react';
import { avatarUrl, type MyProfile } from '@dft/api';
import { supabase } from '../lib/supabase';
import { useSync } from './SyncProvider';

/**
 * The profile photo to show: while a new one waits to upload, the copy kept on this phone
 * (offline too); else the saved one, marked with the profile's version so a replaced photo
 * loads fresh instead of from the browser's cache.
 */
export function usePhoto(profile: MyProfile | null): string | null {
  const sync = useSync();
  const { blob } = sync;
  const last = sync
    .list()
    .findLast((o) => o.kind === 'avatar.upload' || o.kind === 'avatar.remove');
  const waiting = last?.kind === 'avatar.upload' ? last.id : undefined;
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    let made: string | null = null;
    blob(waiting).then(
      (b) => {
        if (!live || !b) return;
        made = URL.createObjectURL(b);
        setLocal(made);
      },
      () => {},
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
      setLocal(null);
    };
  }, [waiting, blob]);
  if (waiting) return local;
  return supabase && profile
    ? avatarUrl(supabase, profile.avatarPath, profile.updatedAt ?? '')
    : null;
}
