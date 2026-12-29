-- 반품관리 중앙 DB 스키마와 RLS.
-- 이 파일은 저장소에만 둔다. 운영 Supabase에는 별도 승인 전까지 실행하지 않는다.
-- 이미 같은 객체가 있어도 실패하지 않도록 IF NOT EXISTS / DROP POLICY IF EXISTS를 사용한다.

create extension if not exists pgcrypto;

create table if not exists public.staff_profiles (
  user_id uuid primary key references auth.users (id),
  email text not null,
  display_name text,
  role text not null check (role in ('admin', 'viewer')),
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  legacy_id text,
  barcode text not null default '',
  product_name text not null default '',
  purchase_name text not null default '',
  option_name text not null default '',
  zigzag_product_code text not null default '',
  custom_product_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

create table if not exists public.smartstore_products (
  id text primary key,
  product_code text not null default '',
  product_name text not null default '',
  option_name text not null default '',
  barcode text,
  category text,
  price numeric,
  stock numeric,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.returns (
  id text primary key,
  legacy_id text,
  customer_name text not null default '',
  order_number text not null default '',
  product_name text not null default '',
  purchase_name text,
  option_name text not null default '',
  quantity integer not null default 1,
  return_tracking_number text not null default '',
  pickup_tracking_number text,
  return_reason text not null default '',
  detail_reason text,
  barcode text not null default '',
  zigzag_product_code text not null default '',
  custom_product_code text,
  status text not null default 'PENDING' check (status in ('PENDING', 'COMPLETED')),
  completed_at timestamptz,
  order_id text,
  product_id text,
  match_similarity numeric,
  match_type text,
  matched_product_name text,
  matched_product_option text,
  source text not null default 'excel',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  row_version integer not null default 1,
  deleted_at timestamptz
);

create table if not exists public.receive_events (
  id uuid primary key default gen_random_uuid(),
  return_id text not null references public.returns (id),
  tracking_number text,
  received_by uuid,
  received_at timestamptz not null default now(),
  result text not null check (result in ('received', 'already', 'reverted'))
);

create table if not exists public.deletion_logs (
  id uuid primary key default gen_random_uuid(),
  target_table text not null,
  target_id text not null,
  deleted_by uuid,
  deleted_at timestamptz not null default now(),
  snapshot jsonb not null default '{}'::jsonb
);

create table if not exists public.migration_runs (
  id uuid primary key default gen_random_uuid(),
  source_label text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  pending_count integer,
  completed_count integer,
  product_count integer,
  smartstore_count integer,
  status text,
  checksum text
);

create index if not exists products_barcode_idx on public.products (barcode);
create index if not exists products_name_option_idx on public.products (product_name, option_name);
create index if not exists products_zigzag_idx on public.products (zigzag_product_code);
create index if not exists smartstore_product_code_idx on public.smartstore_products (product_code);
create index if not exists smartstore_barcode_idx on public.smartstore_products (barcode);
create index if not exists returns_status_idx on public.returns (status) where deleted_at is null;
create index if not exists returns_pickup_idx on public.returns (pickup_tracking_number);
create index if not exists returns_return_tracking_idx on public.returns (return_tracking_number);
create index if not exists returns_order_idx on public.returns (order_number);
create index if not exists receive_events_return_idx on public.receive_events (return_id);

create unique index if not exists returns_business_key_uidx
  on public.returns (
    customer_name,
    order_number,
    (case when product_name <> '' then product_name else coalesce(purchase_name, '') end),
    option_name,
    (case when return_tracking_number <> '' then return_tracking_number else coalesce(pickup_tracking_number, '') end)
  )
  where deleted_at is null;

-- 권한 조회는 staff_profiles를 다시 RLS로 읽지 않도록 security definer로 분리한다.
create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.staff_profiles
  where user_id = auth.uid()
$$;

revoke all on function public.current_staff_role() from public;
grant execute on function public.current_staff_role() to authenticated;

alter table public.staff_profiles enable row level security;
alter table public.products enable row level security;
alter table public.smartstore_products enable row level security;
alter table public.returns enable row level security;
alter table public.receive_events enable row level security;
alter table public.deletion_logs enable row level security;
alter table public.migration_runs enable row level security;

drop policy if exists staff_profiles_select_own_or_admin on public.staff_profiles;
create policy staff_profiles_select_own_or_admin
  on public.staff_profiles
  for select
  to authenticated
  using (user_id = auth.uid() or public.current_staff_role() = 'admin');

-- 역할 변경은 클라이언트에서 할 수 없다. 계정과 역할은 대시보드 또는 승인된 SQL로만 넣는다.
drop policy if exists staff_profiles_no_client_write on public.staff_profiles;

drop policy if exists products_select_staff on public.products;
create policy products_select_staff
  on public.products for select to authenticated
  using (
    public.current_staff_role() = 'admin'
    or (public.current_staff_role() = 'viewer' and deleted_at is null)
  );

drop policy if exists products_admin_insert on public.products;
create policy products_admin_insert
  on public.products for insert to authenticated
  with check (public.current_staff_role() = 'admin');

drop policy if exists products_admin_update on public.products;
create policy products_admin_update
  on public.products for update to authenticated
  using (public.current_staff_role() = 'admin')
  with check (public.current_staff_role() = 'admin');

drop policy if exists products_admin_delete on public.products;
create policy products_admin_delete
  on public.products for delete to authenticated
  using (public.current_staff_role() = 'admin');

drop policy if exists smartstore_select_staff on public.smartstore_products;
create policy smartstore_select_staff
  on public.smartstore_products for select to authenticated
  using (
    public.current_staff_role() = 'admin'
    or (public.current_staff_role() = 'viewer' and deleted_at is null)
  );

drop policy if exists smartstore_admin_insert on public.smartstore_products;
create policy smartstore_admin_insert
  on public.smartstore_products for insert to authenticated
  with check (public.current_staff_role() = 'admin');

drop policy if exists smartstore_admin_update on public.smartstore_products;
create policy smartstore_admin_update
  on public.smartstore_products for update to authenticated
  using (public.current_staff_role() = 'admin')
  with check (public.current_staff_role() = 'admin');

drop policy if exists smartstore_admin_delete on public.smartstore_products;
create policy smartstore_admin_delete
  on public.smartstore_products for delete to authenticated
  using (public.current_staff_role() = 'admin');

drop policy if exists returns_select_staff on public.returns;
create policy returns_select_staff
  on public.returns for select to authenticated
  using (
    public.current_staff_role() = 'admin'
    or (public.current_staff_role() = 'viewer' and deleted_at is null)
  );

drop policy if exists returns_admin_insert on public.returns;
create policy returns_admin_insert
  on public.returns for insert to authenticated
  with check (public.current_staff_role() = 'admin');

drop policy if exists returns_admin_update on public.returns;
create policy returns_admin_update
  on public.returns for update to authenticated
  using (public.current_staff_role() = 'admin')
  with check (public.current_staff_role() = 'admin');

drop policy if exists returns_admin_delete on public.returns;
create policy returns_admin_delete
  on public.returns for delete to authenticated
  using (public.current_staff_role() = 'admin');

drop policy if exists receive_events_select_staff on public.receive_events;
create policy receive_events_select_staff
  on public.receive_events for select to authenticated
  using (public.current_staff_role() in ('admin', 'viewer'));

drop policy if exists receive_events_admin_insert on public.receive_events;
create policy receive_events_admin_insert
  on public.receive_events for insert to authenticated
  with check (public.current_staff_role() = 'admin');

drop policy if exists deletion_logs_select_admin on public.deletion_logs;
create policy deletion_logs_select_admin
  on public.deletion_logs for select to authenticated
  using (public.current_staff_role() = 'admin');

drop policy if exists deletion_logs_admin_insert on public.deletion_logs;
create policy deletion_logs_admin_insert
  on public.deletion_logs for insert to authenticated
  with check (public.current_staff_role() = 'admin');

drop policy if exists migration_runs_admin_all on public.migration_runs;
create policy migration_runs_admin_all
  on public.migration_runs for all to authenticated
  using (public.current_staff_role() = 'admin')
  with check (public.current_staff_role() = 'admin');

create or replace function public.receive_returns(
  p_ids text[],
  p_completed_at timestamptz,
  p_tracking_number text,
  p_items jsonb
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  item jsonb;
  updated_count integer := 0;
  expected_count integer := coalesce(array_length(p_ids, 1), 0);
begin
  if public.current_staff_role() is distinct from 'admin' then
    raise exception 'forbidden';
  end if;

  for item in select * from jsonb_array_elements(p_items)
  loop
    update public.returns
      set status = 'COMPLETED',
          completed_at = p_completed_at,
          pickup_tracking_number = coalesce(nullif(item->>'pickup_tracking_number', ''), pickup_tracking_number),
          barcode = coalesce(item->>'barcode', barcode),
          purchase_name = coalesce(item->>'purchase_name', purchase_name),
          updated_at = now(),
          row_version = row_version + 1
    where id = item->>'id'
      and status = 'PENDING'
      and deleted_at is null;

    if found then
      updated_count := updated_count + 1;
      insert into public.receive_events (return_id, tracking_number, received_by, result)
      values (item->>'id', p_tracking_number, auth.uid(), 'received');
    end if;
  end loop;

  if updated_count <> expected_count then
    raise exception 'receive_mismatch';
  end if;
end;
$$;

create or replace function public.revert_returns(p_ids text[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  target_id text;
  updated_count integer := 0;
  expected_count integer := coalesce(array_length(p_ids, 1), 0);
begin
  if public.current_staff_role() is distinct from 'admin' then
    raise exception 'forbidden';
  end if;

  foreach target_id in array p_ids
  loop
    update public.returns
      set status = 'PENDING',
          completed_at = null,
          updated_at = now(),
          row_version = row_version + 1
    where id = target_id
      and status = 'COMPLETED'
      and deleted_at is null;

    if found then
      updated_count := updated_count + 1;
      insert into public.receive_events (return_id, tracking_number, received_by, result)
      values (target_id, null, auth.uid(), 'reverted');
    end if;
  end loop;

  if updated_count <> expected_count then
    raise exception 'revert_mismatch';
  end if;
end;
$$;

grant usage on schema public to authenticated;
grant select on public.staff_profiles to authenticated;
grant select, insert, update, delete on public.products, public.smartstore_products, public.returns, public.receive_events to authenticated;
grant select, insert on public.deletion_logs to authenticated;
grant select, insert, update, delete on public.migration_runs to authenticated;
revoke insert, update, delete on public.staff_profiles from authenticated, anon;
revoke all on public.staff_profiles from anon;
revoke all on public.products, public.smartstore_products, public.returns, public.receive_events, public.deletion_logs, public.migration_runs from anon;

revoke all on function public.receive_returns(text[], timestamptz, text, jsonb) from public;
revoke all on function public.revert_returns(text[]) from public;
grant execute on function public.receive_returns(text[], timestamptz, text, jsonb) to authenticated;
grant execute on function public.revert_returns(text[]) to authenticated;
