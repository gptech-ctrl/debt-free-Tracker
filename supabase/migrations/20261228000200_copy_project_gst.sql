-- A copied project keeps the GST switch.
create or replace function public.bpt_copy_project(p_from uuid, p_id uuid, p_name text, p_owner_partner uuid)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v_n int;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_bpt_member(p_from) then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform set_config('dft.owner_member_id', coalesce(p_owner_partner::text, ''), true);
  insert into bpt_projects (id, name, description, split_mode, rest_mode, gst_on)
  select p_id, trim(p_name), description, split_mode, rest_mode, gst_on from bpt_projects where id = p_from
  on conflict (id) do nothing;
  get diagnostics v_n = row_count;
  perform set_config('dft.owner_member_id', '', true);
  if v_n = 1 then
    update bpt_partners o set share_pct = s.share_pct, fixed_fee = s.fixed_fee
      from bpt_partners s
     where o.project_id = p_id and o.role = 'owner' and s.project_id = p_from and s.user_id = auth.uid();
    insert into bpt_partners (project_id, display_name, invite_email, invite_phone, share_pct, fixed_fee)
    select p_id, display_name, invite_email, invite_phone, share_pct, fixed_fee
      from bpt_partners where project_id = p_from and user_id is distinct from auth.uid() order by created_at;
    insert into bpt_products (project_id, name, price, unit_cost, spec, sort)
    select p_id, name, price, unit_cost, spec, sort from bpt_products where project_id = p_from;
    insert into bpt_business (project_id, data) select p_id, data from bpt_business where project_id = p_from;
  elsif not public.is_bpt_owner(p_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object('id', p_id, 'updated_at', (select updated_at from bpt_projects where id = p_id));
end $$;
