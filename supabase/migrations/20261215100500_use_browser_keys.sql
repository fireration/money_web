lock table public.spending_tower_budgets, public.spending_tower_expenses in access exclusive mode;

do $$
begin
  if exists (select 1 from public.spending_tower_budgets)
     or exists (select 1 from public.spending_tower_expenses) then
    raise exception 'Existing records require a separate migration';
  end if;
end;
$$;

create schema spending_tower_private;
revoke all on schema spending_tower_private from public;
grant usage on schema spending_tower_private to anon;

drop policy "Read own budgets" on public.spending_tower_budgets;
drop policy "Create own budgets" on public.spending_tower_budgets;
drop policy "Change own budgets" on public.spending_tower_budgets;
drop policy "Read own expenses" on public.spending_tower_expenses;
drop policy "Create own expenses" on public.spending_tower_expenses;
drop policy "Delete own expenses" on public.spending_tower_expenses;

revoke all on public.spending_tower_budgets, public.spending_tower_expenses from authenticated;
alter table public.spending_tower_expenses drop constraint spending_tower_expenses_owner_id_month_start_fkey;
alter table public.spending_tower_budgets drop constraint spending_tower_budgets_owner_id_fkey;

alter table public.spending_tower_budgets alter column owner_id type bytea using pg_catalog.sha256(pg_catalog.uuid_send(owner_id));
alter table public.spending_tower_expenses alter column owner_id type bytea using pg_catalog.sha256(pg_catalog.uuid_send(owner_id));
alter table public.spending_tower_budgets rename column owner_id to key_hash;
alter table public.spending_tower_expenses rename column owner_id to key_hash;
alter table public.spending_tower_budgets set schema spending_tower_private;
alter table public.spending_tower_expenses set schema spending_tower_private;
alter table spending_tower_private.spending_tower_expenses
  add foreign key (key_hash, month_start)
  references spending_tower_private.spending_tower_budgets (key_hash, month_start) on delete cascade;

grant select, insert, update on spending_tower_private.spending_tower_budgets to anon;
grant select, insert, delete on spending_tower_private.spending_tower_expenses to anon;

create policy "Read browser budgets" on spending_tower_private.spending_tower_budgets
  for select to anon using (key_hash = (select decode(nullif(current_setting('spending_tower.key_hash', true), ''), 'hex')));
create policy "Create browser budgets" on spending_tower_private.spending_tower_budgets
  for insert to anon with check (key_hash = (select decode(nullif(current_setting('spending_tower.key_hash', true), ''), 'hex')));
create policy "Change browser budgets" on spending_tower_private.spending_tower_budgets
  for update to anon
  using (key_hash = (select decode(nullif(current_setting('spending_tower.key_hash', true), ''), 'hex')))
  with check (key_hash = (select decode(nullif(current_setting('spending_tower.key_hash', true), ''), 'hex')));
create policy "Read browser expenses" on spending_tower_private.spending_tower_expenses
  for select to anon using (key_hash = (select decode(nullif(current_setting('spending_tower.key_hash', true), ''), 'hex')));
create policy "Create browser expenses" on spending_tower_private.spending_tower_expenses
  for insert to anon with check (key_hash = (select decode(nullif(current_setting('spending_tower.key_hash', true), ''), 'hex')));
create policy "Delete browser expenses" on spending_tower_private.spending_tower_expenses
  for delete to anon using (key_hash = (select decode(nullif(current_setting('spending_tower.key_hash', true), ''), 'hex')));

create function public.spending_tower_access(
  p_action text, p_month date, p_browser_key text,
  p_amount text default null, p_expense_id uuid default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  browser_hash bytea;
begin
  if p_browser_key is null or p_browser_key !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid browser key' using errcode = '22023';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    raise exception 'Invalid month' using errcode = '22023';
  end if;
  if p_action in ('budget', 'add') and (p_amount is null or p_amount !~ '^[1-9][0-9]{0,29}$') then
    raise exception 'Invalid amount' using errcode = '22023';
  end if;
  if p_action in ('add', 'delete') and p_expense_id is null then
    raise exception 'Expense ID required' using errcode = '22023';
  end if;

  browser_hash := pg_catalog.sha256(pg_catalog.decode(p_browser_key, 'hex'));
  perform pg_catalog.set_config('spending_tower.key_hash', pg_catalog.encode(browser_hash, 'hex'), true);

  case p_action
    when 'load' then
      return jsonb_build_object(
        'budget', (select amount::text from spending_tower_private.spending_tower_budgets
                   where key_hash = browser_hash and month_start = p_month),
        'entries', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'amount', amount::text) order by record_no), '[]'::jsonb)
                    from spending_tower_private.spending_tower_expenses
                    where key_hash = browser_hash and month_start = p_month)
      );
    when 'budget' then
      insert into spending_tower_private.spending_tower_budgets (key_hash, month_start, amount)
      values (browser_hash, p_month, p_amount::numeric)
      on conflict (key_hash, month_start) do update set amount = excluded.amount;
    when 'add' then
      insert into spending_tower_private.spending_tower_expenses (id, key_hash, month_start, amount)
      values (p_expense_id, browser_hash, p_month, p_amount::numeric)
      on conflict (id) do nothing;
    when 'delete' then
      delete from spending_tower_private.spending_tower_expenses
      where id = p_expense_id and key_hash = browser_hash and month_start = p_month;
    else
      raise exception 'Invalid action' using errcode = '22023';
  end case;

  return null;
end;
$$;

revoke all on function public.spending_tower_access(text, date, text, text, uuid) from public, authenticated;
grant execute on function public.spending_tower_access(text, date, text, text, uuid) to anon;
