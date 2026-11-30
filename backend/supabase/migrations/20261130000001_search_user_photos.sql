-- The app stores its selected avatar as a small data URI inside its private
-- account snapshot. Expose only that image, never the rest of the snapshot.
begin;
drop function public.search_essenza_users(text);
create function public.search_essenza_users(p_query text)
returns table (user_id uuid, username text, photo_uri text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.username,
    case
      when length(s.state->'profile'->>'photoUri') <= 96100
        and (s.state->'profile'->>'photoUri') ~* '^data:image/(jpeg|jpg|png|webp);base64,[a-z0-9+/]+={0,2}$'
      then s.state->'profile'->>'photoUri'
      else null
    end as photo_uri
  from public.essenza_profiles p
  left join public.essenza_account_state s on s.user_id = p.user_id
  where auth.uid() is not null
    and length(btrim(p_query)) between 1 and 40
    and strpos(lower(p.username), lower(btrim(p_query))) > 0
  order by lower(p.username), p.user_id
  limit 50;
$$;
revoke all on function public.search_essenza_users(text) from public, anon, authenticated;
grant execute on function public.search_essenza_users(text) to authenticated;
commit;
