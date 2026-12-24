// Removes the receipt files the database has queued for deletion (file_trash).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export async function emptyTrash(admin: SupabaseClient): Promise<void> {
  const { data } = await admin.from('file_trash').select('path').limit(100);
  const paths = (data ?? []).map((r) => r.path as string);
  if (!paths.length) return;
  const { error } = await admin.storage.from('bpt-receipts').remove(paths);
  if (!error) await admin.from('file_trash').delete().in('path', paths);
}
