-- Seed config (spec §9.4, §12, §17), Realtime and Storage.

-- First admin: not stored in the repo. Add your own email once, in the Supabase SQL editor:
--   insert into public.admin_allowlist (email) values ('you@example.com') on conflict do nothing;
-- Signing up with that email (and confirming it) then makes you admin.

insert into public.app_config (key, value) values
  ('features', jsonb_build_object(
     'registration', true, 'otp', true, 'recovery', true,
     'payoff', true, 'breakdown', true, 'cards', true,
     'invest', true, 'goals', true, 'retire', true, 'compare', true, 'budget', true,
     'split', true, 'calendar', true, 'emi', true, 'prepay', true, 'currency', true)),
  ('announcement', jsonb_build_object('text', '')),
  ('billing', jsonb_build_object('enabled', false, 'premium_features', '[]'::jsonb))
on conflict (key) do nothing;

-- Announcement text is at most 240 characters (§8.5).
alter table public.app_config add constraint app_config_announcement_len
  check (key <> 'announcement' or length(coalesce(value ->> 'text', '')) <= 240);

-- Realtime: feature flags and shared groups update live (§7.13, §12).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.app_config, public.split_groups, public.split_members, public.split_expenses,
      public.split_expense_shares, public.split_settlements;
  end if;
end $$;

-- Storage: avatars bucket, public read, writes only under "{uid}/…", JPG/PNG/WebP ≤ 300 KB (§18).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', true, 307200, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do nothing;

    create policy avatars_read on storage.objects for select to anon, authenticated
      using (bucket_id = 'avatars');
    create policy avatars_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
    create policy avatars_update on storage.objects for update to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
    create policy avatars_delete on storage.objects for delete to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;
