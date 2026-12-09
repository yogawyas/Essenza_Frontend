begin;

-- Follow notifications need to know when a follow happened. Existing rows get
-- the migration time.
alter table public.essenza_follows
  add column created_at timestamptz not null default statement_timestamp();

create index essenza_follows_followed_time_idx
  on public.essenza_follows (followed_id, created_at desc);

-- A scentlist lives inside its owner's account snapshot, so likes and comments
-- address it by (owner_id, list_id).
create table public.essenza_scentlist_likes (
  owner_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  list_id text not null check (length(list_id) between 1 and 120),
  user_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  primary key (owner_id, list_id, user_id),
  check (owner_id <> user_id)
);

create index essenza_scentlist_likes_owner_time_idx
  on public.essenza_scentlist_likes (owner_id, created_at desc);

create table public.essenza_scentlist_comments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  list_id text not null check (length(list_id) between 1 and 120),
  author_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 280),
  created_at timestamptz not null default statement_timestamp(),
  check (owner_id <> author_id)
);

create index essenza_scentlist_comments_list_idx
  on public.essenza_scentlist_comments (owner_id, list_id, created_at);
create index essenza_scentlist_comments_owner_time_idx
  on public.essenza_scentlist_comments (owner_id, created_at desc);

alter table public.essenza_scentlist_likes enable row level security;
alter table public.essenza_scentlist_comments enable row level security;
revoke all on table public.essenza_scentlist_likes from public, anon, authenticated;
revoke all on table public.essenza_scentlist_comments from public, anon, authenticated;

create function public.essenza_profile_photo(p_state jsonb)
returns text
language sql immutable set search_path = '' as $$
  select case
    when length(p_state->'profile'->>'photoUri') <= 96100
      and (p_state->'profile'->>'photoUri') ~* '^data:image/(jpeg|jpg|png|webp);base64,[a-z0-9+/]+={0,2}$'
    then p_state->'profile'->>'photoUri'
  end;
$$;

-- The owner's own scentlist entry, or null when it does not exist.
create function public.essenza_owned_scentlist(p_owner_id uuid, p_list_id text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select item || jsonb_build_object(
    'shelfPrivate', s.state->'privacy'->'shelf' is not distinct from 'true'::jsonb
  )
  from public.essenza_account_state s
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(s.state->'lists') = 'array' then s.state->'lists' else '[]'::jsonb end
  ) item
  where s.user_id = p_owner_id
    and item->>'authorId' = 'local-profile'
    and item->>'id' = p_list_id
  limit 1;
$$;

-- Matches the visibility rule of list_public_essenza_scentlists.
create function public.essenza_scentlist_is_public(p_owner_id uuid, p_list_id text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select list->>'visibility' = 'public' and not (list->>'shelfPrivate')::boolean
    from (select public.essenza_owned_scentlist(p_owner_id, p_list_id) as list) found
    where list is not null
  ), false);
$$;

create function public.get_essenza_scentlist_social(p_owner_id uuid, p_list_id text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  is_owner boolean;
  is_public boolean;
begin
  if actor is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  is_owner := actor = p_owner_id;
  is_public := public.essenza_scentlist_is_public(p_owner_id, p_list_id);
  if not is_owner and not is_public then
    raise exception 'Scentlist unavailable' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'likes', (
      select count(*) from public.essenza_scentlist_likes
      where owner_id = p_owner_id and list_id = p_list_id
    ),
    'liked', exists (
      select 1 from public.essenza_scentlist_likes
      where owner_id = p_owner_id and list_id = p_list_id and user_id = actor
    ),
    'canInteract', not is_owner and is_public,
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'authorId', c.author_id,
        'name', p.username,
        'photoUri', public.essenza_profile_photo(s.state),
        'body', c.body,
        'createdAt', c.created_at,
        'canDelete', c.author_id = actor or is_owner
      ) order by c.created_at)
      from (
        select * from public.essenza_scentlist_comments
        where owner_id = p_owner_id and list_id = p_list_id
        order by created_at desc
        limit 100
      ) c
      join public.essenza_profiles p on p.user_id = c.author_id
      left join public.essenza_account_state s on s.user_id = c.author_id
    ), '[]'::jsonb)
  );
end;
$$;

create function public.essenza_require_interaction(p_owner_id uuid, p_list_id text)
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if p_owner_id is null or p_list_id is null or p_owner_id = actor then
    raise exception 'You cannot react to your own scentlist' using errcode = '22023';
  end if;
  if not public.essenza_scentlist_is_public(p_owner_id, p_list_id) then
    raise exception 'Scentlist unavailable' using errcode = 'P0002';
  end if;
  return actor;
end;
$$;

create function public.set_essenza_scentlist_like(p_owner_id uuid, p_list_id text, p_like boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.essenza_require_interaction(p_owner_id, p_list_id);
begin
  if p_like is null then
    raise exception 'Invalid like request' using errcode = '22023';
  end if;
  if p_like then
    insert into public.essenza_scentlist_likes (owner_id, list_id, user_id)
    values (p_owner_id, p_list_id, actor)
    on conflict do nothing;
  else
    delete from public.essenza_scentlist_likes
    where owner_id = p_owner_id and list_id = p_list_id and user_id = actor;
  end if;
  return public.get_essenza_scentlist_social(p_owner_id, p_list_id);
end;
$$;

create function public.add_essenza_scentlist_comment(p_owner_id uuid, p_list_id text, p_body text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.essenza_require_interaction(p_owner_id, p_list_id);
  message text := btrim(coalesce(p_body, ''));
begin
  if length(message) not between 1 and 280 then
    raise exception 'Comments must be 1 to 280 characters' using errcode = '22023';
  end if;
  if (
    select count(*) from public.essenza_scentlist_comments
    where author_id = actor and created_at > statement_timestamp() - interval '1 minute'
  ) >= 10 then
    raise exception 'Too many comments. Try again in a minute.' using errcode = '54000';
  end if;
  insert into public.essenza_scentlist_comments (owner_id, list_id, author_id, body)
  values (p_owner_id, p_list_id, actor, message);
  return public.get_essenza_scentlist_social(p_owner_id, p_list_id);
end;
$$;

-- The comment author and the scentlist owner may delete a comment.
create function public.delete_essenza_scentlist_comment(p_comment_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  removed public.essenza_scentlist_comments;
begin
  if actor is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  delete from public.essenza_scentlist_comments
  where id = p_comment_id and (author_id = actor or owner_id = actor)
  returning * into removed;
  if removed.id is null then
    raise exception 'Comment unavailable' using errcode = 'P0002';
  end if;
  return public.get_essenza_scentlist_social(removed.owner_id, removed.list_id);
end;
$$;

-- Follows of the caller, and likes and comments on the caller's scentlists.
create function public.list_essenza_notifications(p_offset integer default 0)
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
  with me as (
    select auth.uid() as id
  ), events as (
    select 'follow:' || f.follower_id as id, 'follow' as kind, f.follower_id as actor_id,
      null::text as list_id, null::text as body, f.created_at
    from public.essenza_follows f, me
    where f.followed_id = me.id
    union all
    select 'like:' || l.list_id || ':' || l.user_id, 'like', l.user_id, l.list_id, null, l.created_at
    from public.essenza_scentlist_likes l, me
    where l.owner_id = me.id
    union all
    select 'comment:' || c.id, 'comment', c.author_id, c.list_id, left(c.body, 140), c.created_at
    from public.essenza_scentlist_comments c, me
    where c.owner_id = me.id
  )
  select e.id, e.kind, e.actor_id, p.username, public.essenza_profile_photo(s.state),
    e.list_id,
    case when e.list_id is not null
      then left(public.essenza_owned_scentlist((select id from me), e.list_id)->>'title', 60)
    end,
    e.body, e.created_at
  from events e
  join public.essenza_profiles p on p.user_id = e.actor_id
  left join public.essenza_account_state s on s.user_id = e.actor_id
  where (select id from me) is not null
  order by e.created_at desc, e.id
  offset greatest(p_offset, 0)
  limit 30;
$$;

revoke all on function public.essenza_profile_photo(jsonb),
  public.essenza_owned_scentlist(uuid, text),
  public.essenza_scentlist_is_public(uuid, text),
  public.essenza_require_interaction(uuid, text),
  public.get_essenza_scentlist_social(uuid, text),
  public.set_essenza_scentlist_like(uuid, text, boolean),
  public.add_essenza_scentlist_comment(uuid, text, text),
  public.delete_essenza_scentlist_comment(uuid),
  public.list_essenza_notifications(integer)
  from public, anon, authenticated;
grant execute on function public.get_essenza_scentlist_social(uuid, text),
  public.set_essenza_scentlist_like(uuid, text, boolean),
  public.add_essenza_scentlist_comment(uuid, text, text),
  public.delete_essenza_scentlist_comment(uuid),
  public.list_essenza_notifications(integer)
  to authenticated;

commit;
