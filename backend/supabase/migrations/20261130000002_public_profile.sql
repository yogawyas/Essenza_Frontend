-- Share only profile details and public collections; snapshots remain private.
create function public.get_essenza_public_profile(p_user_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.user_id,
    'name', p.username,
    'bio', left(coalesce(s.state->'profile'->>'bio', ''), 160),
    'shelfPrivate', coalesce(s.state->'privacy'->'shelf' = 'true'::jsonb, false),
    'collections', case
      when s.state->'privacy'->'shelf' = 'true'::jsonb then '[]'::jsonb
      else coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', item->>'id', 'title', item->>'title',
          'description', item->>'description', 'color', item->>'color',
          'cover', item->>'cover', 'visibility', 'public',
          'items', coalesce((
            select jsonb_agg(jsonb_build_object(
              'fragranceId', perfume->>'fragranceId', 'note', perfume->>'note'
            )) from jsonb_array_elements(
              case when jsonb_typeof(item->'items') = 'array' then item->'items' else '[]'::jsonb end
            ) perfume
            where perfume->'private' is distinct from 'true'::jsonb
          ), '[]'::jsonb)
        ))
        from jsonb_array_elements(
          case when jsonb_typeof(s.state->'lists') = 'array' then s.state->'lists' else '[]'::jsonb end
        ) item
        where item->>'visibility' = 'public' and item->>'authorId' = 'local-profile'
      ), '[]'::jsonb)
    end
  )
  from public.essenza_profiles p
  left join public.essenza_account_state s on s.user_id = p.user_id
  where auth.uid() is not null and p.user_id = p_user_id;
$$;
revoke all on function public.get_essenza_public_profile(uuid) from public, anon, authenticated;
grant execute on function public.get_essenza_public_profile(uuid) to authenticated;
