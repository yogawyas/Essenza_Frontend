-- Run in a development database after applying the search and photo migrations.
begin;
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000011', 'photo-searcher@example.invalid', 'authenticated', 'authenticated', '{"display_name":"Searcher"}'),
  ('00000000-0000-0000-0000-000000000012', 'photo-owner@example.invalid', 'authenticated', 'authenticated', '{"display_name":"Photo Owner"}');
insert into public.essenza_account_state (user_id, state, revision) values
  ('00000000-0000-0000-0000-000000000012', '{"profile":{"name":"Photo Owner","photoUri":"data:image/png;base64,YWJj"},"secret":"private"}', 1);
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000011', true);
do $$
begin
  if (select photo_uri from public.search_essenza_users('photo owner')) is distinct from 'data:image/png;base64,YWJj' then
    raise exception 'Search must return the selected profile photo';
  end if;
  if exists (select 1 from public.essenza_account_state where user_id = '00000000-0000-0000-0000-000000000012') then
    raise exception 'Other account snapshots must remain private';
  end if;
end $$;
reset role;
update public.essenza_account_state set state = jsonb_set(state, '{profile,photoUri}', '"file:///private"')
where user_id = '00000000-0000-0000-0000-000000000012';
set local role authenticated;
do $$
begin
  if (select photo_uri from public.search_essenza_users('photo owner')) is not null then
    raise exception 'Non-image or local URIs must not be exposed';
  end if;
end $$;
rollback;
