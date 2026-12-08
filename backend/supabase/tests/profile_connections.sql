-- Run after applying 20261208000000_profile_connections.sql.
begin;
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000081', 'follower@example.invalid', 'authenticated', 'authenticated', '{"display_name":"Follower"}'),
  ('00000000-0000-0000-0000-000000000082', 'followed@example.invalid', 'authenticated', 'authenticated', '{"display_name":"Followed"}');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000081', true);
do $$
declare
  actor constant uuid := '00000000-0000-0000-0000-000000000081';
  target constant uuid := '00000000-0000-0000-0000-000000000082';
  summary jsonb;
begin
  perform public.set_essenza_follow(target, true);
  summary := public.set_essenza_follow(target, true);
  if summary->'followers' is distinct from '1'::jsonb
    or summary->'isFollowing' is distinct from 'true'::jsonb then
    raise exception 'An idempotent follow must produce exactly one follower';
  end if;
  if (select id from public.list_essenza_connections(actor, false)) is distinct from target then
    raise exception 'Following must list the target account';
  end if;
  perform set_config('request.jwt.claim.sub', target::text, true);
  if (select id from public.list_essenza_connections(target, true)) is distinct from actor then
    raise exception 'The target account must see the follower';
  end if;
  perform set_config('request.jwt.claim.sub', actor::text, true);
  summary := public.set_essenza_follow(target, false);
  if summary->'followers' is distinct from '0'::jsonb
    or summary->'isFollowing' is distinct from 'false'::jsonb then
    raise exception 'Unfollow must remove the relationship';
  end if;
  begin
    perform public.set_essenza_follow(actor, true);
    raise exception 'Self follow must fail';
  exception when invalid_parameter_value then null;
  end;
  if has_function_privilege('anon', 'public.set_essenza_follow(uuid, boolean)', 'execute') then
    raise exception 'Anonymous accounts must not be able to follow';
  end if;
end $$;
rollback;
