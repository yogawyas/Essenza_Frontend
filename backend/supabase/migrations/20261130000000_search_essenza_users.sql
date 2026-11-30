-- Keep the searchable name aligned with the profile saved by the application.
create function public.sync_essenza_profile_from_state()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.essenza_profiles
  set username = left(btrim(new.state->'profile'->>'name'), 40)
  where user_id = new.user_id
    and nullif(btrim(new.state->'profile'->>'name'), '') is not null;
  return new;
end;
$$;
revoke all on function public.sync_essenza_profile_from_state() from public, anon, authenticated;
create trigger sync_essenza_profile_from_state
  after insert or update of state on public.essenza_account_state
  for each row execute function public.sync_essenza_profile_from_state();

update public.essenza_profiles p
set username = left(btrim(s.state->'profile'->>'name'), 40)
from public.essenza_account_state s
where s.user_id = p.user_id and nullif(btrim(s.state->'profile'->>'name'), '') is not null;

-- Only expose the public identifier and username, never account snapshots or email.
create function public.search_essenza_users(p_query text)
returns table (user_id uuid, username text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.username
  from public.essenza_profiles p
  where auth.uid() is not null
    and length(btrim(p_query)) between 1 and 40
    and strpos(lower(p.username), lower(btrim(p_query))) > 0
  order by lower(p.username), p.user_id
  limit 50;
$$;
revoke all on function public.search_essenza_users(text) from public, anon, authenticated;
grant execute on function public.search_essenza_users(text) to authenticated;

-- Auth metadata changes must not overwrite a name edited in the app.
create or replace function public.sync_essenza_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.essenza_profiles (user_id, username)
  values (new.id, left(coalesce(
    (select nullif(btrim(s.state->'profile'->>'name'), '')
     from public.essenza_account_state s where s.user_id = new.id),
    nullif(btrim(new.raw_user_meta_data->>'display_name'), ''),
    nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data->>'name'), ''),
    nullif(split_part(new.email, '@', 1), '')
  ), 40))
  on conflict (user_id) do update set username = excluded.username;
  return new;
end;
$$;
