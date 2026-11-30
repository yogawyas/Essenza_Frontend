-- Run as postgres after all migrations; all fixtures are rolled back.
begin;
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'search-a@example.invalid', 'authenticated', 'authenticated', '{"display_name":"Alice Example"}'),
  ('00000000-0000-0000-0000-000000000002', 'search-b@example.invalid', 'authenticated', 'authenticated', '{"display_name":"Bob Example"}');
insert into public.essenza_account_state (user_id, state, revision)
values ('00000000-0000-0000-0000-000000000002', '{"profile":{"name":"Bobby Updated"}}', 1);
update auth.users set raw_user_meta_data = '{"display_name":"Old Name"}'
where id = '00000000-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
do $$
begin
  if (select count(*) from public.search_essenza_users('  bOb  ') where username = 'Bobby Updated') <> 1 then
    raise exception 'Search must find other users case-insensitively';
  end if;
  if exists (select 1 from public.search_essenza_users(' ')) or exists (select 1 from public.search_essenza_users('%')) then
    raise exception 'Blank queries and wildcard characters must not match all users';
  end if;
  if exists (select 1 from public.essenza_profiles where user_id = '00000000-0000-0000-0000-000000000002') then
    raise exception 'Direct access to another profile must remain restricted';
  end if;
end $$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.search_essenza_users(text)', 'execute') then
    raise exception 'Anonymous users must not be able to search';
  end if;
end $$;
rollback;

