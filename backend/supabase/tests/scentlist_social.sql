-- Run after applying 20261209000000_scentlist_social.sql and 20261209000001_notification_badge.sql.
begin;
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000091', 'owner@example.invalid', 'authenticated', 'authenticated', '{"display_name":"Owner"}'),
  ('00000000-0000-0000-0000-000000000092', 'fan@example.invalid', 'authenticated', 'authenticated', '{"display_name":"Fan"}');

insert into public.essenza_profiles (user_id, username) values
  ('00000000-0000-0000-0000-000000000091', 'Owner'),
  ('00000000-0000-0000-0000-000000000092', 'Fan')
on conflict (user_id) do nothing;

insert into public.essenza_account_state (user_id, state, revision) values (
  '00000000-0000-0000-0000-000000000091',
  '{"privacy":{"shelf":false},"lists":[
    {"id":"public-list","authorId":"local-profile","visibility":"public","title":"Public","items":[]},
    {"id":"private-list","authorId":"local-profile","visibility":"private","title":"Private","items":[]}
  ]}',
  1
) on conflict (user_id) do update set state = excluded.state;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000092', true);
do $$
declare
  owner constant uuid := '00000000-0000-0000-0000-000000000091';
  fan constant uuid := '00000000-0000-0000-0000-000000000092';
  social jsonb;
  comment_id uuid;
begin
  perform public.set_essenza_scentlist_like(owner, 'public-list', true);
  social := public.set_essenza_scentlist_like(owner, 'public-list', true);
  if social->'likes' is distinct from '1'::jsonb or social->'liked' is distinct from 'true'::jsonb then
    raise exception 'An idempotent like must count once';
  end if;

  social := public.add_essenza_scentlist_comment(owner, 'public-list', '  Lovely picks  ');
  if jsonb_array_length(social->'comments') <> 1
    or social->'comments'->0->>'body' <> 'Lovely picks'
    or social->'canInteract' is distinct from 'true'::jsonb then
    raise exception 'A comment must be stored trimmed and visible';
  end if;
  comment_id := (social->'comments'->0->>'id')::uuid;

  begin
    perform public.add_essenza_scentlist_comment(owner, 'private-list', 'Hidden');
    raise exception 'Commenting on a private scentlist must fail';
  exception when no_data_found then null;
  end;
  begin
    perform public.add_essenza_scentlist_comment(owner, 'public-list', '   ');
    raise exception 'An empty comment must fail';
  exception when invalid_parameter_value then null;
  end;

  perform set_config('request.jwt.claim.sub', owner::text, true);
  begin
    perform public.add_essenza_scentlist_comment(owner, 'public-list', 'Self');
    raise exception 'Commenting on your own scentlist must fail';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.set_essenza_scentlist_like(owner, 'public-list', true);
    raise exception 'Liking your own scentlist must fail';
  exception when invalid_parameter_value then null;
  end;

  social := public.get_essenza_scentlist_social(owner, 'public-list');
  if social->'canInteract' is distinct from 'false'::jsonb
    or social->'comments'->0->'canDelete' is distinct from 'true'::jsonb then
    raise exception 'The owner must read and moderate comments without interacting';
  end if;

  if (select count(*) from public.list_essenza_notifications() where kind in ('like', 'comment')) <> 2 then
    raise exception 'The owner must be notified of the like and the comment';
  end if;
  if (select "listTitle" from public.list_essenza_notifications() where kind = 'like') <> 'Public' then
    raise exception 'Notifications must name the scentlist';
  end if;

  perform set_config('request.jwt.claim.sub', fan::text, true);
  perform public.set_essenza_follow(owner, true);
  perform set_config('request.jwt.claim.sub', owner::text, true);
  if not exists (select 1 from public.list_essenza_notifications() where kind = 'follow' and "actorId" = fan) then
    raise exception 'The owner must be notified of the follow';
  end if;
  if exists (select 1 from public.list_essenza_notifications() where "actorId" = owner) then
    raise exception 'Notifications must not include the owner''s own actions';
  end if;

  if public.count_essenza_unread_notifications() <> 3 then
    raise exception 'The follow, like and comment must be unread';
  end if;
  perform public.mark_essenza_notifications_seen();
  if public.count_essenza_unread_notifications() <> 0 then
    raise exception 'Opening notifications must clear the unread count';
  end if;

  social := public.delete_essenza_scentlist_comment(comment_id);
  if jsonb_array_length(social->'comments') <> 0 then
    raise exception 'The owner must be able to delete a comment';
  end if;

  if has_function_privilege('anon', 'public.add_essenza_scentlist_comment(uuid, text, text)', 'execute')
    or has_table_privilege('authenticated', 'public.essenza_scentlist_comments', 'select') then
    raise exception 'Comments must only be reachable through the functions';
  end if;
end $$;
rollback;
