-- Offline sync, personal data (spec 2026-12-24): a debt payment and its balance change in one
-- step that is safe to send twice, and an undo of a deleted debt, investment or goal.

-- p_id is made on the phone, so a send whose answer was lost can be sent again: the second call
-- finds the payment and leaves the balance alone. principal_part is what the payment really took
-- off the balance (after the floor at 0 and the paid-off rounding), so undoing it is exact. The balance moves by this payment only (a
-- delta on the stored row, not a balance the phone worked out), so two phones add up.
-- The maths is applyPayment in packages/core/src/debts.ts. A debt that isn't the caller's is
-- invisible under row security and answers 42501, the same as one that doesn't exist.
-- Months a chitty payment really added (0 when the chit was already at its last month), so
-- undoing the payment takes off exactly that.
alter table public.debt_payments add column months_applied smallint;

create function public.record_debt_payment(p_id uuid, p_debt uuid, p_amount numeric, p_paid_on date)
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
  insert into debt_payments (id, debt_id, paid_on, amount, interest_part, principal_part, months_applied)
  values (p_id, p_debt, p_paid_on, round(p_amount, 2), v_int,
          case when d.type <> 'chitty' then d.balance - v_bal end, v_added)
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

-- Takes the payment back and puts its effect on the balance back (chitty: its months). A debt
-- this payment closed opens again. Pressed twice, or for a payment you can't see, it does nothing.
create function public.delete_debt_payment(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare
  p        debt_payments%rowtype;
  d        debts%rowtype;
  v_months int;
  v_bal    numeric;
begin
  select debt_id into p.debt_id from debt_payments where id = p_id;
  if p.debt_id is null then return; end if;
  select * into d from debts where id = p.debt_id for update;
  delete from debt_payments where id = p_id returning * into p;
  if not found then return; end if;

  v_months := d.months_paid;
  if d.type = 'chitty' then
    v_months := greatest(0, coalesce(d.months_paid, 0)
                - coalesce(p.months_applied,
                           greatest(1, round(p.amount / coalesce(nullif(d.instalment, 0), p.amount)))));
    v_bal := (coalesce(d.total_months, 0) - v_months) * coalesce(d.instalment, 0);
  else
    v_bal := d.balance + coalesce(p.principal_part, p.amount);
  end if;
  update debts set balance = round(v_bal, 2), months_paid = v_months,
                   closed = closed and not (d.balance <= 0.5 and v_bal > 0.5)
   where id = d.id;
end $$;
revoke execute on function public.delete_debt_payment(uuid) from public, anon;
grant execute on function public.delete_debt_payment(uuid) to authenticated;

-- p_row is the deleted row as JSON and p_children its payments (debts, investments). As
-- undo_delete_spend: pressed twice it does nothing, and a group the caller can't see comes back
-- as no link. Spends have their own function.
create function public.undo_delete(p_table text, p_row jsonb, p_children jsonb default '[]')
returns void
language plpgsql security invoker set search_path = public as $$
begin
  if p_table not in ('debts', 'investments', 'goals') then
    raise exception 'Not undoable here' using errcode = '22023';
  end if;
  perform set_config('dft.restoring', 'on', true);
  begin
    perform public.restore_rows(p_table, jsonb_build_array(p_row));
    if p_table = 'debts' then
      perform public.restore_rows('debt_payments', p_children);
    elsif p_table = 'investments' then
      perform public.restore_rows('investment_payments', p_children);
    end if;
  exception when unique_violation then
    null;
  end;
  perform set_config('dft.restoring', 'off', true);
end $$;
revoke execute on function public.undo_delete(text, jsonb, jsonb) from public, anon;
grant execute on function public.undo_delete(text, jsonb, jsonb) to authenticated;
