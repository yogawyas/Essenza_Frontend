insert into storage.buckets (id, name, public, file_size_limit)
values ('essenza-catalog', 'essenza-catalog', true, 1048576)
on conflict (id) do nothing;
