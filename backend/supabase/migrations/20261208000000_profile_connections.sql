begin;

create table public.essenza_follows (
  follower_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  followed_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);

create index essenza_follows_followed_idx on public.essenza_follows (followed_id, follower_id);
alter table public.essenza_follows enable row level security;
revoke all on table public.essenza_follows from public, anon, authenticated;

create function public.get_essenza_follow_summary(p_user_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'followers', (select count(*) from public.essenza_follows where followed_id = p.user_id),
    'following', (select count(*) from public.essenza_follows where follower_id = p.user_id),
    'isFollowing', exists (
      select 1 from public.essenza_follows
      where follower_id = auth.uid() and followed_id = p.user_id
    ),
    'photoUri', case
      when length(s.state->'profile'->>'photoUri') <= 96100
        and (s.state->'profile'->>'photoUri') ~* '^data:image/(jpeg|jpg|png|webp);base64,[a-z0-9+/]+={0,2}$'
      then s.state->'profile'->>'photoUri'
      else null
    end
  )
  from public.essenza_profiles p
  left join public.essenza_account_state s on s.user_id = p.user_id
  where auth.uid() is not null and p.user_id = p_user_id;
$$;

create function public.set_essenza_follow(p_user_id uuid, p_follow boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = actor or p_follow is null then
    raise exception 'Invalid follow request' using errcode = '22023';
  end if;

  if p_follow then
    insert into public.essenza_follows (follower_id, followed_id)
    values (actor, p_user_id)
    on conflict do nothing;
  else
    delete from public.essenza_follows
    where follower_id = actor and followed_id = p_user_id;
  end if;

  return public.get_essenza_follow_summary(p_user_id);
end;
$$;

create function public.list_essenza_connections(p_user_id uuid, p_followers boolean, p_offset integer default 0)
returns table (id uuid, name text, "photoUri" text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.username, case
    when length(s.state->'profile'->>'photoUri') <= 96100
      and (s.state->'profile'->>'photoUri') ~* '^data:image/(jpeg|jpg|png|webp);base64,[a-z0-9+/]+={0,2}$'
    then s.state->'profile'->>'photoUri'
    else null
  end
  from public.essenza_follows f
  join public.essenza_profiles p
    on p.user_id = case when p_followers then f.follower_id else f.followed_id end
  left join public.essenza_account_state s on s.user_id = p.user_id
  where auth.uid() is not null and (
    (p_followers and f.followed_id = p_user_id)
    or (not p_followers and f.follower_id = p_user_id)
  )
  order by p.user_id
  offset greatest(p_offset, 0)
  limit 25;
$$;

revoke all on function public.get_essenza_follow_summary(uuid),
  public.set_essenza_follow(uuid, boolean),
  public.list_essenza_connections(uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.get_essenza_follow_summary(uuid),
  public.set_essenza_follow(uuid, boolean),
  public.list_essenza_connections(uuid, boolean, integer) to authenticated;

commit;
