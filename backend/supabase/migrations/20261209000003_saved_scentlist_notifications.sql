begin;

create table public.essenza_scentlist_saves (
  owner_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  list_id text not null check (length(list_id) between 1 and 120),
  user_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  primary key (owner_id, list_id, user_id),
  check (owner_id <> user_id)
);
create index essenza_saves_user_idx on public.essenza_scentlist_saves(user_id, created_at desc);
create index essenza_saves_owner_idx on public.essenza_scentlist_saves(owner_id, created_at desc);
alter table public.essenza_scentlist_saves enable row level security;
revoke all on public.essenza_scentlist_saves from public, anon, authenticated;

create function public.get_essenza_scentlist_saved(p_owner_id uuid, p_list_id text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if not public.essenza_scentlist_is_public(p_owner_id, p_list_id) then
    raise exception 'Scentlist unavailable' using errcode = 'P0002';
  end if;
  return exists (select 1 from public.essenza_scentlist_saves
    where owner_id = p_owner_id and list_id = p_list_id and user_id = auth.uid());
end;
$$;

create function public.set_essenza_scentlist_saved(p_owner_id uuid, p_list_id text, p_saved boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.essenza_require_interaction(p_owner_id, p_list_id);
begin
  if p_saved is null then raise exception 'Invalid save request' using errcode = '22023'; end if;
  if p_saved then
    insert into public.essenza_scentlist_saves(owner_id, list_id, user_id)
    values (p_owner_id, p_list_id, actor) on conflict do nothing;
  else
    delete from public.essenza_scentlist_saves
      where owner_id = p_owner_id and list_id = p_list_id and user_id = actor;
  end if;
  return p_saved;
end;
$$;

-- Return only public data, including public perfumes, for the current account.
create function public.list_essenza_saved_scentlists()
returns table (collection jsonb, author_id uuid, author_name text)
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', item->>'id', 'title', left(item->>'title', 60),
    'description', left(item->>'description', 240), 'visibility', 'public',
    'color', case when item->>'color' ~ '^#[a-fA-F0-9]{6}$' then item->>'color' end,
    'cover', case when item->>'cover' in ('campus', 'notes', 'rotation') then item->>'cover'
      when length(item->>'cover') <= 48100 and item->>'cover' ~ '^data:image/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$' then item->>'cover' end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('fragranceId', perfume->>'fragranceId', 'note', left(perfume->>'note', 160)) order by position)
      from jsonb_array_elements(case when jsonb_typeof(item->'items') = 'array' then item->'items' else '[]'::jsonb end)
        with ordinality as entries(perfume, position)
      where perfume->'private' is distinct from 'true'::jsonb and nullif(btrim(perfume->>'fragranceId'), '') is not null), '[]'::jsonb)
  ), saved.owner_id, p.username
  from public.essenza_scentlist_saves saved
  join public.essenza_profiles p on p.user_id = saved.owner_id
  cross join lateral (select public.essenza_owned_scentlist(saved.owner_id, saved.list_id) as item) source
  where saved.user_id = auth.uid() and auth.uid() is not null
    and public.essenza_scentlist_is_public(saved.owner_id, saved.list_id)
  order by saved.created_at desc
  limit 100;
$$;

create or replace function public.essenza_notification_events(p_user_id uuid)
returns table (id text, kind text, actor_id uuid, list_id text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select 'follow:' || f.follower_id, 'follow', f.follower_id, null::text, null::text, f.created_at
    from public.essenza_follows f where f.followed_id = p_user_id
  union all
  select 'like:' || l.list_id || ':' || l.user_id, 'like', l.user_id, l.list_id, null, l.created_at
    from public.essenza_scentlist_likes l where l.owner_id = p_user_id
  union all
  select 'comment:' || c.id, 'comment', c.author_id, c.list_id, left(c.body, 140), c.created_at
    from public.essenza_scentlist_comments c where c.owner_id = p_user_id
  union all
  select 'save:' || s.list_id || ':' || s.user_id, 'save', s.user_id, s.list_id, null, s.created_at
    from public.essenza_scentlist_saves s where s.owner_id = p_user_id;
$$;

create function public.list_essenza_device_notifications()
returns table (id text, kind text, "actorName" text, "listTitle" text, "createdAt" timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.id, e.kind, p.username,
    case when e.list_id is not null then left(public.essenza_owned_scentlist(auth.uid(), e.list_id)->>'title', 60) end,
    e.created_at
  from public.essenza_notification_events(auth.uid()) e
  join public.essenza_profiles p on p.user_id = e.actor_id
  where auth.uid() is not null and e.kind in ('follow', 'save')
  order by e.created_at desc, e.id
  limit 100;
$$;

revoke all on function public.get_essenza_scentlist_saved(uuid, text),
  public.set_essenza_scentlist_saved(uuid, text, boolean),
  public.list_essenza_saved_scentlists(), public.list_essenza_device_notifications() from public, anon, authenticated;
grant execute on function public.get_essenza_scentlist_saved(uuid, text),
  public.set_essenza_scentlist_saved(uuid, text, boolean),
  public.list_essenza_saved_scentlists(), public.list_essenza_device_notifications() to authenticated;
commit;
