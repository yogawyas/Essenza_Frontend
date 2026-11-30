-- Run after migrations in a development database.
begin;
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000021','reader@example.invalid','authenticated','authenticated','{"display_name":"Reader"}'),
 ('00000000-0000-0000-0000-000000000022','author@example.invalid','authenticated','authenticated','{"display_name":"Author"}');
insert into public.essenza_account_state (user_id, state, revision) values (
 '00000000-0000-0000-0000-000000000022',
 '{"profile":{"name":"Author","bio":"Hello"},"privacy":{"shelf":false},"secret":"hidden","lists":[{"id":"public","title":"Public","authorId":"local-profile","visibility":"public","items":[{"fragranceId":"a","note":"visible"},{"fragranceId":"b","note":"secret","private":true}]},{"id":"private","authorId":"local-profile","visibility":"private","items":[]}]}'::jsonb, 1
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000021', true);
do $$
declare result jsonb;
begin
  result := public.get_essenza_public_profile('00000000-0000-0000-0000-000000000022');
  if result->>'bio' <> 'Hello' or jsonb_array_length(result->'collections') <> 1
    or jsonb_array_length(result->'collections'->0->'items') <> 1
    or result::text like '%secret%' then
    raise exception 'Public profile leaked or omitted data: %', result;
  end if;
end $$;
reset role;
update public.essenza_account_state set state = jsonb_set(state, '{privacy,shelf}', 'true')
where user_id = '00000000-0000-0000-0000-000000000022';
set local role authenticated;
do $$
declare result jsonb;
begin
  result := public.get_essenza_public_profile('00000000-0000-0000-0000-000000000022');
  if result->'shelfPrivate' <> 'true'::jsonb or jsonb_array_length(result->'collections') <> 0 then
    raise exception 'Private shelf must hide collections';
  end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.get_essenza_public_profile(uuid)', 'execute') then
    raise exception 'Anonymous users must not read public profiles';
  end if;
end $$;
rollback;
