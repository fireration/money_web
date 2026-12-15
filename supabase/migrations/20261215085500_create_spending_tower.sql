create table public.spending_tower_budgets (
  owner_id uuid not null references auth.users (id) on delete cascade,
  month_start date not null check (extract(day from month_start) = 1),
  amount numeric not null check (amount > 0 and scale(amount) = 0 and amount < 1e30),
  primary key (owner_id, month_start)
);

create table public.spending_tower_expenses (
  id uuid primary key,
  owner_id uuid not null,
  month_start date not null,
  record_no bigint generated always as identity,
  amount numeric not null check (amount > 0 and scale(amount) = 0 and amount < 1e30),
  foreign key (owner_id, month_start)
    references public.spending_tower_budgets (owner_id, month_start) on delete cascade
);

create index spending_tower_expenses_by_month
  on public.spending_tower_expenses (owner_id, month_start, record_no);

alter table public.spending_tower_budgets enable row level security;
alter table public.spending_tower_expenses enable row level security;

revoke all on public.spending_tower_budgets, public.spending_tower_expenses from public, anon, authenticated;
grant select, insert, update on public.spending_tower_budgets to authenticated;
grant select, insert, delete on public.spending_tower_expenses to authenticated;

create policy "Read own budgets" on public.spending_tower_budgets
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Create own budgets" on public.spending_tower_budgets
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Change own budgets" on public.spending_tower_budgets
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Read own expenses" on public.spending_tower_expenses
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Create own expenses" on public.spending_tower_expenses
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Delete own expenses" on public.spending_tower_expenses
  for delete to authenticated using (owner_id = (select auth.uid()));
