-- Debit cards and a description for Others (spec 2026-12-26).
--   debts.card_kind: credit or debit; null = credit. A debit card has no bill, so no balance.
--   note on goals, split_expenses, bpt_expenses: what "Others" was for.

alter table public.debts
  add column card_kind text,
  add constraint debts_card_kind check (card_kind is null or (type = 'card' and card_kind in ('credit','debit'))),
  add constraint debts_debit_no_balance check (card_kind is distinct from 'debit' or balance = 0);

alter table public.goals add column note text check (note is null or char_length(note) <= 120);
alter table public.split_expenses add column note text check (note is null or char_length(note) <= 120);
alter table public.bpt_expenses add column note text check (note is null or char_length(note) <= 120);

-- As 20261224000200, plus the note: an edit without the key (an older app) keeps the old one.
create or replace function public.split_save_expense(p_id uuid, p_group uuid, p_expense jsonb, p_shares jsonb, p_base timestamptz)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  e    split_expenses := jsonb_populate_record(null::split_expenses, p_expense);
  v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if jsonb_typeof(p_shares) is distinct from 'array' or jsonb_array_length(p_shares) > 100 then
    raise exception 'Up to 100 shares' using errcode = '22023';
  end if;
  if not public.is_group_member(p_group) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select updated_at into v_at from split_expenses where id = p_id and group_id = p_group for update;
  if p_base is not null and v_at is null then
    raise exception 'deleted' using errcode = 'PT409', hint = 'deleted';
  end if;
  if p_base is not null and v_at is distinct from p_base then
    raise exception 'changed' using errcode = 'PT409', hint = 'changed';
  end if;
  if v_at is not null then
    update split_expenses
       set title = e.title, amount = e.amount, paid_by = e.paid_by, spent_on = coalesce(e.spent_on, spent_on),
           category = coalesce(e.category, category), mode = coalesce(e.mode, mode),
           note = case when p_expense ? 'note' then nullif(trim(p_expense ->> 'note'), '') else note end
     where id = p_id;
  else
    insert into split_expenses (id, group_id, title, amount, paid_by, spent_on, category, mode, note)
    values (p_id, p_group, e.title, e.amount, e.paid_by, coalesce(e.spent_on, current_date),
            coalesce(e.category, 'other'), coalesce(e.mode, 'equal'),
            nullif(trim(p_expense ->> 'note'), ''))
    on conflict (id) do nothing;
    if not found then
      -- Another tab sent the same new expense at the same moment: it landed once.
      select updated_at into v_at from split_expenses where id = p_id and group_id = p_group;
      if found then return jsonb_build_object('id', p_id, 'updated_at', v_at); end if;
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  end if;
  delete from split_expense_shares where expense_id = p_id;
  insert into split_expense_shares (expense_id, member_id, value, share_amount)
  select p_id, x.member_id, x.value, x.share_amount
    from jsonb_to_recordset(p_shares) as x(member_id uuid, value numeric, share_amount numeric);
  return jsonb_build_object('id', p_id, 'updated_at', (select updated_at from split_expenses where id = p_id));
end $$;
revoke execute on function public.split_save_expense(uuid, uuid, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.split_save_expense(uuid, uuid, jsonb, jsonb, timestamptz) to authenticated;

-- As 20261225000100, plus the note in the same way.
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
    insert into bpt_expenses (id, project_id, title, amount, spent_on, category, is_personal, receipt_path, supplier, due_date, note)
    values (coalesce(p_id, gen_random_uuid()), p_project, p_expense ->> 'title', (p_expense ->> 'amount')::numeric,
            coalesce((p_expense ->> 'spent_on')::date, today_ist()), coalesce(p_expense ->> 'category', 'other'),
            coalesce((p_expense ->> 'is_personal')::boolean, false), nullif(p_expense ->> 'receipt_path', ''),
            nullif(trim(p_expense ->> 'supplier'), ''), nullif(p_expense ->> 'due_date', '')::date,
            nullif(trim(p_expense ->> 'note'), ''))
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
      supplier = nullif(trim(p_expense ->> 'supplier'), ''), due_date = nullif(p_expense ->> 'due_date', '')::date,
      note = case when p_expense ? 'note' then nullif(trim(p_expense ->> 'note'), '') else note end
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
