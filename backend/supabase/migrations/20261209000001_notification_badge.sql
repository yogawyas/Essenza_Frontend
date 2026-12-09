-- Unread badge for notifications. Apply after 20261209000000_scentlist_social.sql.
begin;

-- When each account last opened its notifications. Existing accounts start
-- with everything read, so follows that predate this migration are not new.
create table public.essenza_notification_reads (
  user_id uuid primary key references public.essenza_profiles(user_id) on delete cascade,
  seen_at timestamptz not null default statement_timestamp()
);

alter table public.essenza_notification_reads enable row level security;
revoke all on table public.essenza_notification_reads from public, anon, authenticated;

insert into public.essenza_notification_reads (user_id)
select user_id from public.essenza_profiles
on conflict do nothing;

-- Follows of an account, and likes and comments on its scentlists. Shared by
-- the notification list and the unread count.
create function public.essenza_notification_events(p_user_id uuid)
returns table (id text, kind text, actor_id uuid, list_id text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select 'follow:' || f.follower_id, 'follow', f.follower_id, null::text, null::text, f.created_at
  from public.essenza_follows f
  where f.followed_id = p_user_id
  union all
  select 'like:' || l.list_id || ':' || l.user_id, 'like', l.user_id, l.list_id, null, l.created_at
  from public.essenza_scentlist_likes l
  where l.owner_id = p_user_id
  union all
  select 'comment:' || c.id, 'comment', c.author_id, c.list_id, left(c.body, 140), c.created_at
  from public.essenza_scentlist_comments c
  where c.owner_id = p_user_id;
$$;

create or replace function public.list_essenza_notifications(p_offset integer default 0)
returns table (
  id text,
  kind text,
  "actorId" uuid,
  "actorName" text,
  "photoUri" text,
  "listId" text,
  "listTitle" text,
  body text,
  "createdAt" timestamptz
)
language sql stable security definer set search_path = '' as $$
  select e.id, e.kind, e.actor_id, p.username, public.essenza_profile_photo(s.state),
    e.list_id,
    case when e.list_id is not null
      then left(public.essenza_owned_scentlist(auth.uid(), e.list_id)->>'title', 60)
    end,
    e.body, e.created_at
  from public.essenza_notification_events(auth.uid()) e
  join public.essenza_profiles p on p.user_id = e.actor_id
  left join public.essenza_account_state s on s.user_id = e.actor_id
  where auth.uid() is not null
  order by e.created_at desc, e.id
  offset greatest(p_offset, 0)
  limit 30;
$$;

-- Number of notifications newer than the last visit, capped at 100.
create function public.count_essenza_unread_notifications()
returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from (
    select 1
    from public.essenza_notification_events(auth.uid()) e
    where auth.uid() is not null
      and e.created_at > coalesce(
        (select seen_at from public.essenza_notification_reads where user_id = auth.uid()),
        '-infinity'::timestamptz
      )
    limit 100
  ) unread;
$$;

-- Marks every notification as read and returns the previous visit time, so
-- the screen can highlight what is new.
create function public.mark_essenza_notifications_seen()
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  previous timestamptz;
begin
  if actor is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  select seen_at into previous from public.essenza_notification_reads where user_id = actor;
  insert into public.essenza_notification_reads (user_id, seen_at)
  values (actor, statement_timestamp())
  on conflict (user_id) do update set seen_at = excluded.seen_at;
  return coalesce(previous, '-infinity'::timestamptz);
end;
$$;

revoke all on function public.essenza_notification_events(uuid),
  public.count_essenza_unread_notifications(),
  public.mark_essenza_notifications_seen()
  from public, anon, authenticated;
grant execute on function public.count_essenza_unread_notifications(),
  public.mark_essenza_notifications_seen()
  to authenticated;

commit;
