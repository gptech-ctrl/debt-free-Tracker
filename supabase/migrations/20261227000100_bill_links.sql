-- A person's own bill can be linked to an event or a shop tab; paying it puts the spend there.

alter table public.recurring_bills
  add column event_id uuid references public.spend_events (id) on delete set null,
  add column tab_id uuid references public.credit_tabs (id) on delete set null,
  add constraint recurring_bills_one_link check (num_nonnulls(event_id, tab_id) <= 1);
grant update (event_id, tab_id) on public.recurring_bills to authenticated;

-- Only the bill owner's own event or tab is kept (a project bill has no owner, so keeps none).
create function public.guard_bill_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from spend_events where id = new.event_id and user_id = new.user_id) then
    new.event_id := null;
  end if;
  if not exists (select 1 from credit_tabs where id = new.tab_id and user_id = new.user_id) then
    new.tab_id := null;
  end if;
  return new;
end $$;
revoke execute on function public.guard_bill_link() from public, anon, authenticated;
create trigger guard_bill_link before insert or update of event_id, tab_id on public.recurring_bills
  for each row execute function public.guard_bill_link();

-- As before, now carrying the link onto the spend.
create or replace function public.bill_pay(p_id uuid, p_paid_count int, p_entry uuid, p_amount numeric, p_paid_by uuid default null,
                                p_paid_on date default today_ist(), p_pay uuid default null)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  b recurring_bills;
begin
  select * into b from recurring_bills where id = p_id for update;
  if not found then raise exception 'deleted' using errcode = 'PT409', hint = 'deleted'; end if;
  if not exists (select 1 from expenses where id = p_entry)
     and not exists (select 1 from bpt_expenses where id = p_entry) then
    if b.paid_count is distinct from p_paid_count then
      raise exception 'changed' using errcode = 'PT409', hint = 'changed';
    end if;
    if b.project_id is null then
      -- A closed event or tab is left off, so the payment still saves.
      insert into expenses (id, amount, jar, category, note, spent_on, event_id, tab_id)
      values (p_entry, p_amount, 'needs', case b.kind when 'rent' then 'rent' else 'bills' end, b.name, p_paid_on,
              (select id from spend_events where id = b.event_id and closed_at is null),
              (select id from credit_tabs where id = b.tab_id and closed_at is null));
    else
      perform bpt_save_expense(b.project_id, p_entry,
        jsonb_build_object('title', b.name, 'note', b.name, 'amount', p_amount, 'spent_on', p_paid_on, 'category', 'other'),
        jsonb_build_object('id', p_pay, 'amount', p_amount, 'paid_on', p_paid_on, 'paid_by', p_paid_by), true);
    end if;
    update recurring_bills set paid_count = paid_count + 1, amount = p_amount, last_entry = p_entry where id = p_id returning * into b;
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    p_id, b.updated_at, p_entry, (select updated_at from bpt_expenses where id = p_entry)));
end $$;
