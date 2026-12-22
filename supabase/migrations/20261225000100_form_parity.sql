-- Add/Edit parity (spec 2026-12-24): every payment can be edited, with the debt's balance worked
-- out again here; a bill edit updates its own payment in the same call.

-- The interest that was due when a loan or gold payment was made, so an edit counts interest
-- again as if the new amount had been typed first time. Null on older payments (and other types).
alter table public.debt_payments add column interest_due numeric;

-- As 20261224000100, plus interest_due kept with a loan or gold payment.
create or replace function public.record_debt_payment(p_id uuid, p_debt uuid, p_amount numeric, p_paid_on date)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  d        debts%rowtype;
  v_rate   numeric;
  v_i      numeric;
  v_inst   numeric;
  v_months int;
  v_int    numeric;
  v_bal    numeric;
  v_n      int;
  v_added  int;
begin
  if p_amount is null or p_amount <= 0 or p_paid_on is null then
    raise exception 'Invalid payment' using errcode = '22023';
  end if;
  select * into d from debts where id = p_debt for update;
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;

  v_months := d.months_paid;
  v_bal := d.balance;
  if d.type in ('loan', 'gold') then
    v_rate := case when d.type = 'loan' then d.interest_rate / 1200 else 0 end;
    v_i := case when d.type = 'loan' then d.balance * v_rate else coalesce(d.monthly_interest, 0) end;
    v_int := round(least(v_i, p_amount));
    v_bal := greatest(0, d.balance - greatest(0, p_amount - v_i));
  elsif d.type = 'chitty' then
    v_inst := coalesce(d.instalment, 0);
    v_months := least(coalesce(d.total_months, 0),
                      coalesce(d.months_paid, 0) + greatest(1, round(p_amount / coalesce(nullif(v_inst, 0), p_amount))));
    v_added := v_months - coalesce(d.months_paid, 0);
    v_bal := (coalesce(d.total_months, 0) - v_months) * v_inst;
  else
    v_bal := greatest(0, d.balance - p_amount);
  end if;

  v_bal := round(v_bal, 2);
  if v_bal <= 0.5 then v_bal := 0; end if;
  insert into debt_payments (id, debt_id, paid_on, amount, interest_part, principal_part, months_applied, interest_due)
  values (p_id, p_debt, p_paid_on, round(p_amount, 2), v_int,
          case when d.type <> 'chitty' then d.balance - v_bal end, v_added, v_i)
  on conflict (id) do nothing;
  get diagnostics v_n = row_count;

  if v_n = 0 and not exists (select 1 from debt_payments where id = p_id and debt_id = p_debt) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_n = 1 then
    update debts set balance = v_bal, months_paid = v_months, closed = closed or v_bal = 0
     where id = p_debt returning * into d;
  end if;
  return jsonb_build_object('id', p_id, 'debt_updated_at', d.updated_at, 'balance', d.balance,
                            'closed', d.closed);
end $$;
revoke execute on function public.record_debt_payment(uuid, uuid, numeric, date) from public, anon;
grant execute on function public.record_debt_payment(uuid, uuid, numeric, date) to authenticated;

-- Changes a payment's amount and date. The balance is set as if the old payment were taken back
-- (delete_debt_payment: principal_part, or months_applied for a chitty) and the new amount then
-- paid (record_debt_payment: same rounding, floor at 0, paid off at 50 paise). Loan and gold count
-- the interest that was due (interest_due) first and the rest off the balance; a payment from
-- before interest_due keeps its own interest, up to the new amount. A debt the payments closed at
-- 0 opens again when money comes back on it; one closed by hand with money left stays closed. The
-- maths is applyPaymentEdit in packages/core/src/debts.ts. Sent twice, the second changes nothing.
create function public.update_debt_payment(p_id uuid, p_amount numeric, p_paid_on date)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  p      debt_payments%rowtype;
  d      debts%rowtype;
  v_amt  numeric := round(p_amount, 2);
  v_inst numeric;
  v_kept int;
  v_mon  int;
  v_add  int;
  v_int  numeric;
  v_base numeric;
  v_bal  numeric;
begin
  if p_amount is null or v_amt <= 0 or p_amount > 1e9 or p_paid_on is null or p_paid_on > today_ist() then
    raise exception 'Invalid payment' using errcode = '22023';
  end if;
  select debt_id into p.debt_id from debt_payments where id = p_id;
  -- Gone, or someone else's (row security hides it): the same answer either way.
  if p.debt_id is null then
    raise exception 'Payment not found' using errcode = '22023', hint = 'payment_gone';
  end if;
  select * into d from debts where id = p.debt_id for update;
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into p from debt_payments where id = p_id for update;
  if not found then raise exception 'Payment not found' using errcode = '22023', hint = 'payment_gone'; end if;

  if p.amount = v_amt then
    -- Same amount (a repeat, or only the date moved): the balance stays as it is.
    update debt_payments set paid_on = p_paid_on where id = p_id and paid_on <> p_paid_on;
    return jsonb_build_object('id', p_id, 'debt_updated_at', d.updated_at, 'balance', d.balance,
                              'closed', d.closed);
  end if;

  v_mon := d.months_paid;
  v_int := p.interest_part;
  if d.type = 'chitty' then
    v_inst := coalesce(d.instalment, 0);
    v_kept := greatest(0, coalesce(d.months_paid, 0)
              - coalesce(p.months_applied, greatest(1, round(p.amount / coalesce(nullif(v_inst, 0), p.amount)))));
    v_mon := least(coalesce(d.total_months, 0),
                   v_kept + greatest(1, round(v_amt / coalesce(nullif(v_inst, 0), v_amt))));
    v_add := v_mon - v_kept;
    v_bal := (coalesce(d.total_months, 0) - v_mon) * v_inst;
  else
    v_base := d.balance + coalesce(p.principal_part, p.amount);
    if d.type in ('loan', 'gold') and p.interest_due is not null then
      v_int := round(least(p.interest_due, v_amt));
      v_bal := greatest(0, v_base - greatest(0, v_amt - p.interest_due));
    elsif d.type in ('loan', 'gold') then
      v_int := round(least(coalesce(p.interest_part, 0), v_amt));
      v_bal := greatest(0, v_base - greatest(0, v_amt - v_int));
    else
      v_bal := greatest(0, v_base - v_amt);
    end if;
  end if;
  v_bal := round(v_bal, 2);
  if v_bal <= 0.5 then v_bal := 0; end if;

  update debt_payments set amount = v_amt, paid_on = p_paid_on, interest_part = v_int,
         principal_part = case when d.type <> 'chitty' then v_base - v_bal end, months_applied = v_add
   where id = p_id;
  update debts set balance = v_bal, months_paid = v_mon,
                   closed = case when d.balance <= 0.5 and v_bal > 0.5 then false else closed or v_bal = 0 end
   where id = d.id returning * into d;
  return jsonb_build_object('id', p_id, 'debt_updated_at', d.updated_at, 'balance', d.balance,
                            'closed', d.closed);
end $$;
revoke execute on function public.update_debt_payment(uuid, numeric, date) from public, anon;
grant execute on function public.update_debt_payment(uuid, numeric, date) to authenticated;

-- As 20261224000200, plus: when p_payment.id names a payment of this bill, that payment is
-- updated (going down: before the bill; going up: after it, so check_bill_paid passes at each
-- step). An id of another bill's payment is refused. Otherwise it is inserted with that id.
-- p_payment.base (optional): the payment's updated_at the edit started from. A payment changed
-- or deleted since is a clash (PT409 'changed'), checked before anything is written, so a
-- partner's deleted payment is never brought back by a bill edit. Answers the payment's
-- updated_at too (pay_updated_at), so an edit queued behind it starts from that version.
create or replace function public.bpt_save_expense(p_project uuid, p_id uuid, p_expense jsonb, p_payment jsonb,
                                                   p_new boolean default false, p_base timestamptz default null)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_id   uuid := p_id;
  v_at   timestamptz;
  v_pay  boolean := p_payment is not null and jsonb_typeof(p_payment) = 'object';
  v_pid  uuid;
  v_pexp uuid;
  v_pold numeric;
  v_pat  timestamptz;
  v_pbase timestamptz;
  v_done boolean := false;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_bpt_member(p_project) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v_pay then
    v_pid := (p_payment ->> 'id')::uuid;
    if v_pid is not null then
      select expense_id, amount, updated_at into v_pexp, v_pold, v_pat
        from bpt_expense_payments where id = v_pid for update;
      if v_pexp is not null and v_pexp is distinct from p_id then
        raise exception 'That payment is on another bill' using errcode = '22023';
      end if;
      v_pbase := nullif(p_payment ->> 'base', '')::timestamptz;
      if v_pbase is not null and v_pat is distinct from v_pbase then
        raise exception 'changed' using errcode = 'PT409', hint = 'changed';
      end if;
    end if;
  end if;
  if v_id is null or p_new then
    insert into bpt_expenses (id, project_id, title, amount, spent_on, category, is_personal, receipt_path, supplier, due_date)
    values (coalesce(p_id, gen_random_uuid()), p_project, p_expense ->> 'title', (p_expense ->> 'amount')::numeric,
            coalesce((p_expense ->> 'spent_on')::date, today_ist()), coalesce(p_expense ->> 'category', 'other'),
            coalesce((p_expense ->> 'is_personal')::boolean, false), nullif(p_expense ->> 'receipt_path', ''),
            nullif(trim(p_expense ->> 'supplier'), ''), nullif(p_expense ->> 'due_date', '')::date)
    on conflict (id) do nothing
    returning id into v_id;
    if v_id is null then
      select updated_at into v_at from bpt_expenses where id = p_id and project_id = p_project;
      if found then
        return jsonb_build_object('id', p_id, 'updated_at', v_at, 'pay_updated_at',
                                  (select updated_at from bpt_expense_payments where id = v_pid and expense_id = p_id));
      end if;
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  else
    select updated_at into v_at from bpt_expenses where id = v_id and project_id = p_project for update;
    if p_base is not null and v_at is null then
      raise exception 'deleted' using errcode = 'PT409', hint = 'deleted';
    end if;
    if p_base is not null and v_at is distinct from p_base then
      raise exception 'changed' using errcode = 'PT409', hint = 'changed';
    end if;
    -- The bill's own payment going down goes first, so the bill never sits below what is paid.
    if v_pexp is not null and (p_payment ->> 'amount')::numeric < v_pold then
      update bpt_expense_payments set amount = (p_payment ->> 'amount')::numeric,
             paid_on = coalesce((p_payment ->> 'paid_on')::date, paid_on),
             paid_by = coalesce((p_payment ->> 'paid_by')::uuid, paid_by), mode = nullif(p_payment ->> 'mode', '')
       where id = v_pid;
      v_done := true;
    end if;
    update bpt_expenses set
      title = p_expense ->> 'title', amount = (p_expense ->> 'amount')::numeric,
      spent_on = coalesce((p_expense ->> 'spent_on')::date, spent_on), category = coalesce(p_expense ->> 'category', category),
      is_personal = coalesce((p_expense ->> 'is_personal')::boolean, is_personal),
      receipt_path = nullif(p_expense ->> 'receipt_path', ''),
      supplier = nullif(trim(p_expense ->> 'supplier'), ''), due_date = nullif(p_expense ->> 'due_date', '')::date
    where id = v_id and project_id = p_project;
    if not found then raise exception 'Expense not found' using errcode = '22023'; end if;
  end if;
  if v_pexp is not null then
    if not v_done then
      update bpt_expense_payments set amount = (p_payment ->> 'amount')::numeric,
             paid_on = coalesce((p_payment ->> 'paid_on')::date, paid_on),
             paid_by = coalesce((p_payment ->> 'paid_by')::uuid, paid_by), mode = nullif(p_payment ->> 'mode', '')
       where id = v_pid;
    end if;
  elsif v_pay then
    insert into bpt_expense_payments (id, project_id, expense_id, amount, paid_on, paid_by, mode)
    values (coalesce(v_pid, gen_random_uuid()), p_project, v_id, (p_payment ->> 'amount')::numeric,
            coalesce((p_payment ->> 'paid_on')::date, today_ist()), (p_payment ->> 'paid_by')::uuid,
            nullif(p_payment ->> 'mode', ''))
    on conflict (id) do nothing;
  end if;
  return jsonb_build_object('id', v_id, 'updated_at', (select updated_at from bpt_expenses where id = v_id),
                            'pay_updated_at', (select updated_at from bpt_expense_payments where id = v_pid and expense_id = v_id));
end $$;
revoke execute on function public.bpt_save_expense(uuid, uuid, jsonb, jsonb, boolean, timestamptz) from public, anon;
grant execute on function public.bpt_save_expense(uuid, uuid, jsonb, jsonb, boolean, timestamptz) to authenticated;

-- split_save_group as in offline sync, except that a member who is not the owner and asks to rename
-- the group (an edit with a base) or remove someone is refused (hint owner_only) instead of the
-- change being dropped without a word. Adding people and editing placeholders stays open to every member.
create or replace function public.split_save_group(p_id uuid, p_name text, p_owner_member uuid, p_members jsonb,
                                                   p_base timestamptz, p_removed uuid[] default '{}')
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v split_groups;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) > 100 then
    raise exception 'Up to 100 members' using errcode = '22023';
  end if;
  -- A new group only when there's no base: an edit never brings back a deleted group.
  if p_base is null then
    perform set_config('dft.owner_member_id', coalesce(p_owner_member::text, ''), true);
    insert into split_groups (id, name) values (p_id, trim(p_name)) on conflict (id) do nothing;
    perform set_config('dft.owner_member_id', '', true);
  end if;
  select * into v from split_groups where id = p_id;
  if not found or not public.is_group_member(p_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v.locked_at is not null then
    raise exception 'This group is view-only.' using errcode = '42501', hint = 'group_locked';
  end if;
  if public.is_group_owner(p_id) then
    -- Locks the row, so two saves queue up; every owner save moves updated_at.
    update split_groups set name = trim(p_name) where id = p_id and (p_base is null or updated_at = p_base);
    if not found then raise exception 'changed' using errcode = 'PT409', hint = 'changed'; end if;
  elsif p_base is not null and v.updated_at is distinct from p_base then
    raise exception 'changed' using errcode = 'PT409', hint = 'changed';
  -- With no base ("Keep mine" after a clash) a member's old copy of the name is not a rename:
  -- it is ignored, as the owner's name stands.
  elsif (p_base is not null and trim(p_name) is distinct from v.name)
        or exists (select 1 from split_members t
                    where t.group_id = p_id and t.role <> 'owner' and t.id = any(p_removed)) then
    raise exception 'Only the owner can change this.' using errcode = '42501', hint = 'owner_only';
  end if;

  begin
    delete from split_members t where t.group_id = p_id and t.role <> 'owner' and t.id = any(p_removed);
  exception when foreign_key_violation then
    raise exception 'That member has entries.' using errcode = '23503', hint = 'member_used';
  end;
  update split_members t
     set display_name = trim(x.display_name), invite_email = x.invite_email, invite_phone = x.invite_phone
    from jsonb_to_recordset(p_members) as x(id uuid, display_name text, invite_email text, invite_phone text)
   where t.id = x.id and t.group_id = p_id and t.user_id is null
     and (t.display_name, t.invite_email, t.invite_phone)
         is distinct from (trim(x.display_name), nullif(lower(trim(x.invite_email)), ''), x.invite_phone);
  insert into split_members (id, group_id, display_name, invite_email, invite_phone)
  select x.id, p_id, trim(x.display_name), x.invite_email, x.invite_phone
    from jsonb_to_recordset(p_members) as x(id uuid, display_name text, invite_email text, invite_phone text)
   where not exists (select 1 from split_members t where t.id = x.id)
  on conflict (id) do nothing;

  return jsonb_build_object('id', p_id, 'updated_at', (select updated_at from split_groups where id = p_id));
end $$;
revoke execute on function public.split_save_group(uuid, text, uuid, jsonb, timestamptz, uuid[]) from public, anon;
grant execute on function public.split_save_group(uuid, text, uuid, jsonb, timestamptz, uuid[]) to authenticated;

-- An auto-numbered invoice or receipt moves only the project's counters: that is not an edit of
-- the project, so its updated_at (the version project edits clash on) stays. Any other change
-- moves it as before.
create function public.set_project_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.next_invoice, new.next_receipt) is distinct from (old.next_invoice, old.next_receipt)
     and (to_jsonb(new) - '{next_invoice,next_receipt,updated_at}'::text[])
         = (to_jsonb(old) - '{next_invoice,next_receipt,updated_at}'::text[]) then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger set_updated_at on public.bpt_projects;
create trigger set_updated_at before update on public.bpt_projects
  for each row execute function public.set_project_updated_at();
