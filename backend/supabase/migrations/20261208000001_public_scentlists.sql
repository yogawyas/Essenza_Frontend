begin;

create function public.list_public_essenza_scentlists()
returns table (collection jsonb, author_id uuid, author_name text)
language sql stable security definer set search_path = '' as $$
  with viewer as (
    select auth.uid() as id
  ), candidates as (
    select item, p.user_id, p.username
    from viewer v
    join public.essenza_account_state s on s.user_id <> v.id
    join public.essenza_profiles p on p.user_id = s.user_id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(s.state->'lists') = 'array' then s.state->'lists' else '[]'::jsonb end
    ) item
    where v.id is not null
      and s.state->'privacy'->'shelf' is distinct from 'true'::jsonb
      and item->>'authorId' = 'local-profile'
      and item->>'visibility' = 'public'
      and nullif(btrim(item->>'id'), '') is not null
      and nullif(btrim(item->>'title'), '') is not null
    order by left(item->>'updatedAt', 30) desc nulls last, p.user_id, item->>'id'
    limit 30
  )
  select jsonb_build_object(
    'id', item->>'id',
    'title', left(item->>'title', 60),
    'description', left(item->>'description', 240),
    'visibility', 'public',
    'color', case when item->>'color' ~ '^#[a-fA-F0-9]{6}$' then item->>'color' end,
    'cover', case
      when item->>'cover' in ('campus', 'notes', 'rotation') then item->>'cover'
      when length(item->>'cover') <= 48100
        and item->>'cover' ~ '^data:image/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'
        then item->>'cover'
    end,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('fragranceId', perfume->>'fragranceId', 'note', left(perfume->>'note', 160)) order by position)
      from jsonb_array_elements(
        case when jsonb_typeof(item->'items') = 'array' then item->'items' else '[]'::jsonb end
      ) with ordinality as entries(perfume, position)
      where perfume->'private' is distinct from 'true'::jsonb
        and nullif(btrim(perfume->>'fragranceId'), '') is not null
    ), '[]'::jsonb)
  ), user_id, username
  from candidates
  order by left(item->>'updatedAt', 30) desc nulls last, user_id, item->>'id';
$$;

revoke all on function public.list_public_essenza_scentlists() from public, anon, authenticated;
grant execute on function public.list_public_essenza_scentlists() to authenticated;

commit;

