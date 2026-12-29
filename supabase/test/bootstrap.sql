-- TEST ONLY. 운영 프로젝트 melbyqpnsczxmtkrkixd 에는 실행하지 않는다.
-- 대상: 로컬 데이터베이스 return_rls

create extension if not exists pgcrypto;
create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key
);
alter table auth.users add column if not exists email text;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')
  )::uuid;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login password 'return-test-authenticator';
  else
    alter role authenticator with login password 'return-test-authenticator';
  end if;
end
$$;

grant anon, authenticated to authenticator;
grant usage on schema public, auth to anon, authenticated, authenticator;
grant select on auth.users to anon, authenticated, authenticator;
