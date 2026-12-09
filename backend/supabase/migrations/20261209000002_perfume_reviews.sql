begin;

create table public.essenza_perfume_reviews (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.essenza_profiles(user_id) on delete cascade,
  perfume_id text not null check (length(perfume_id) between 1 and 120),
  body text not null check (length(btrim(body)) between 1 and 280),
  rating smallint check (rating between 1 and 5),
  created_at timestamptz not null default statement_timestamp(),
  legacy_id text,
  unique (author_id, legacy_id)
);
create index essenza_perfume_reviews_perfume_time_idx
  on public.essenza_perfume_reviews (perfume_id, created_at desc, id);
alter table public.essenza_perfume_reviews enable row level security;
revoke all on public.essenza_perfume_reviews from public, anon, authenticated;

-- Import eligible legacy account feedback once. Original snapshots are retained.
create function pg_temp.essenza_review_date(value text) returns timestamptz
language plpgsql as $$
begin
  return value::timestamptz;
exception when others then return null;
end;
$$;
insert into public.essenza_perfume_reviews (author_id, perfume_id, body, rating, legacy_id, created_at)
select s.user_id, f->>'target', btrim(f->>'message'),
  case when f->>'rating' ~ '^[1-5]$' then (f->>'rating')::smallint else null end,
  f->>'id', coalesce(pg_temp.essenza_review_date(f->>'createdAt'), statement_timestamp())
from public.essenza_account_state s
join public.essenza_profiles p on p.user_id = s.user_id
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(s.state->'feedback') = 'array' then s.state->'feedback' else '[]'::jsonb end
) f
where f->>'kind' = 'perfume'
  and length(f->>'id') between 1 and 120
  and length(f->>'target') between 1 and 120
  and length(btrim(f->>'message')) between 1 and 280
on conflict (author_id, legacy_id) do nothing;

create function public.list_essenza_perfume_reviews(p_perfume_id text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if length(coalesce(p_perfume_id, '')) not between 1 and 120 then
    raise exception 'Invalid perfume' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', r.id, 'authorId', r.author_id, 'name', p.username,
    'photoUri', case when length(s.state->'profile'->>'photoUri') <= 96100
      and (s.state->'profile'->>'photoUri') ~* '^data:image/(jpeg|jpg|png|webp);base64,[a-z0-9+/]+={0,2}$'
      then s.state->'profile'->>'photoUri' else null end, 'message', r.body,
    'rating', r.rating, 'createdAt', r.created_at, 'canDelete', r.author_id = auth.uid()
  ) order by r.created_at desc, r.id)
  from (select * from public.essenza_perfume_reviews where perfume_id = p_perfume_id
        order by created_at desc, id limit 100) r
  join public.essenza_profiles p on p.user_id = r.author_id
  left join public.essenza_account_state s on s.user_id = r.author_id), '[]'::jsonb);
end;
$$;

create function public.add_essenza_perfume_review(p_perfume_id text, p_body text, p_rating integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if length(coalesce(p_perfume_id, '')) not between 1 and 120 or
     length(btrim(coalesce(p_body, ''))) not between 1 and 280 or
     p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  if (select count(*) from public.essenza_perfume_reviews where author_id = actor
      and created_at > statement_timestamp() - interval '1 minute') >= 10 then
    raise exception 'Too many reviews. Try again in a minute.' using errcode = '54000';
  end if;
  insert into public.essenza_perfume_reviews(author_id, perfume_id, body, rating)
  values (actor, p_perfume_id, btrim(p_body), p_rating);
  return public.list_essenza_perfume_reviews(p_perfume_id);
end;
$$;

create function public.delete_essenza_perfume_review(p_review_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare perfume text;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  delete from public.essenza_perfume_reviews where id = p_review_id and author_id = auth.uid()
  returning perfume_id into perfume;
  if perfume is null then raise exception 'Review unavailable' using errcode = 'P0002'; end if;
  return public.list_essenza_perfume_reviews(perfume);
end;
$$;

revoke all on function public.list_essenza_perfume_reviews(text), public.add_essenza_perfume_review(text,text,integer), public.delete_essenza_perfume_review(uuid) from public, anon;
grant execute on function public.list_essenza_perfume_reviews(text), public.add_essenza_perfume_review(text,text,integer), public.delete_essenza_perfume_review(uuid) to authenticated;
commit;
