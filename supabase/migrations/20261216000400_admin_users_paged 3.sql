-- Admin users list: 20 at a time (speed review, Dec 2026). Adds p_limit / p_offset and
-- match_count (how many users match the search and filter, for "21–40 of 57").
-- total_count stays the number of all users.
drop function if exists public.admin_users(text, text);

create function public.admin_users(
  p_search text default null,
  p_filter text default 'all',
  p_limit int default 20,
  p_offset int default 0
)
returns table (
  id uuid, full_name text, email text, phone text, avatar_path text, role public.user_role,
  disabled boolean, is_demo boolean, created_at timestamptz, last_active_at timestamptz,
  login_count int, monthly_income numeric, owes numeric, emis numeric, overdue int,
  total_count bigint, match_count bigint
)
language plpgsql security definer set search_path = public as $$
declare q text := nullif(lower(trim(coalesce(p_search, ''))), '');
begin
  perform require_admin();
  return query
  select p.id, p.full_name, p.email, p.phone, p.avatar_path, p.role, p.disabled, p.is_demo, p.created_at,
         coalesce(p.last_active_at, p.last_login_at), p.login_count, p.monthly_income,
         st.owes, st.emis, st.overdue, (select count(*) from profiles), count(*) over ()
    from profiles p join admin_user_stats st on st.id = p.id
   where (q is null or lower(p.full_name) like '%' || q || '%' or p.email like '%' || q || '%'
          or p.phone like '%' || normalize_phone(q) || '%' and normalize_phone(q) <> '')
     and case coalesce(p_filter, 'all')
           when 'active'   then coalesce(p.last_active_at, p.last_login_at) >= now() - interval '7 days'
           when 'admins'   then p.role = 'admin'
           when 'disabled' then p.disabled
           when 'demo'     then p.is_demo
           else true end
   order by coalesce(p.last_active_at, p.last_login_at, p.created_at) desc, p.id
   limit least(greatest(coalesce(p_limit, 20), 1), 5000)
   offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke execute on function public.admin_users(text, text, int, int) from anon;
