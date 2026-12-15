begin;

create extension if not exists pg_net with schema extensions;

create table public.essenza_push_devices (
  installation_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references auth.sessions(id) on delete cascade,
  token text not null unique check (length(token) between 20 and 2048),
  updated_at timestamptz not null default statement_timestamp()
);
create index essenza_push_devices_user_idx on public.essenza_push_devices (user_id);
create index essenza_push_devices_session_idx on public.essenza_push_devices (session_id);
alter table public.essenza_push_devices enable row level security;
revoke all on public.essenza_push_devices from public, anon, authenticated;
grant select, delete on public.essenza_push_devices to service_role;

create function public.register_essenza_push_device(p_user_id uuid, p_installation uuid, p_token text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  session_id uuid := (auth.jwt()->>'session_id')::uuid;
begin
  if actor is null or actor is distinct from p_user_id or session_id is null then
    raise exception 'Sign in to register notifications' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.sessions s where s.id = session_id and s.user_id = actor) then
    raise exception 'Session no longer exists' using errcode = '42501';
  end if;
  if p_installation is null or p_token is null or length(p_token) not between 20 and 2048 then
    raise exception 'Invalid device registration' using errcode = '22023';
  end if;
  insert into public.essenza_push_devices (installation_id, user_id, session_id, token)
  values (p_installation, actor, session_id, p_token)
  on conflict (installation_id) do update
  set user_id = excluded.user_id,
      session_id = excluded.session_id,
      token = excluded.token,
      updated_at = statement_timestamp();
end;
$$;
revoke all on function public.register_essenza_push_device(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.register_essenza_push_device(uuid, uuid, text) to authenticated;

create function public.queue_essenza_activity_push()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  event_row jsonb := to_jsonb(new);
  recipient uuid := (event_row->>TG_ARGV[1])::uuid;
  actor uuid := (event_row->>TG_ARGV[2])::uuid;
  endpoint text;
  secret text;
  actor_name text;
begin
  if recipient is null or actor is null or recipient = actor or not exists (
    select 1 from public.essenza_push_devices d where d.user_id = recipient
  ) then
    return new;
  end if;

  select decrypted_secret into endpoint from vault.decrypted_secrets
    where name = 'essenza_push_url';
  select decrypted_secret into secret from vault.decrypted_secrets
    where name = 'essenza_push_webhook_secret';
  if nullif(endpoint, '') is null or nullif(secret, '') is null then
    return new;
  end if;

  select left(username, 60) into actor_name from public.essenza_profiles where user_id = actor;
  perform net.http_post(
    url := endpoint,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Essenza-Push-Secret', secret),
    body := jsonb_build_object(
      'eventId', gen_random_uuid(),
      'recipient', recipient,
      'actor', coalesce(nullif(actor_name, ''), 'Someone'),
      'kind', TG_ARGV[0]
    ),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  -- Push delivery is independent of the activity shown in the app.
  raise warning 'Essenza activity push could not be queued (%).', sqlstate;
  return new;
end;
$$;
revoke all on function public.queue_essenza_activity_push() from public, anon, authenticated;

create trigger essenza_push_on_follow after insert on public.essenza_follows
  for each row execute function public.queue_essenza_activity_push('follow', 'followed_id', 'follower_id');
create trigger essenza_push_on_like after insert on public.essenza_scentlist_likes
  for each row execute function public.queue_essenza_activity_push('like', 'owner_id', 'user_id');
create trigger essenza_push_on_comment after insert on public.essenza_scentlist_comments
  for each row execute function public.queue_essenza_activity_push('comment', 'owner_id', 'author_id');
create trigger essenza_push_on_save after insert on public.essenza_scentlist_saves
  for each row execute function public.queue_essenza_activity_push('save', 'owner_id', 'user_id');

commit;
