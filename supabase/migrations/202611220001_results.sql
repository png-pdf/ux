-- Запустить целиком один раз в Supabase SQL Editor нового проекта.
-- Создаёт таблицу, приватный bucket, RLS и finalize_result.
-- Auth/SMTP и Cron настраиваются отдельно по SUPABASE-SETUP.md.
begin;

-- Apply once in a NEW Supabase project. No existing application data is deleted.
create table public.conversion_results (
 id uuid primary key,
 user_id uuid not null references auth.users(id),
 name text not null check (length(name) between 1 and 255),
 object_path text not null unique,
 mime_type text not null check (mime_type in ('application/pdf','application/zip')),
 size_bytes bigint not null check (size_bytes between 1 and 100000000),
 mode text not null check (mode in ('merged','separate')),
 image_count integer not null check (image_count between 1 and 20),
 status text not null default 'uploading' check (status in ('uploading','ready')),
 created_at timestamptz not null default now(),
 completed_at timestamptz,
 expires_at timestamptz,
 check ((mode='merged' and mime_type='application/pdf') or (mode='separate' and mime_type='application/zip')),
 check (object_path=user_id::text || '/' || id::text || '/result.' || case when mode='merged' then 'pdf' else 'zip' end)
);
create index results_owner on public.conversion_results(user_id,created_at desc);
alter table public.conversion_results enable row level security;
revoke all on public.conversion_results from public,anon,authenticated;
grant select on public.conversion_results to authenticated;
grant insert (id,user_id,name,object_path,mime_type,size_bytes,mode,image_count) on public.conversion_results to authenticated;
create policy results_read on public.conversion_results for select to authenticated using (user_id=(select auth.uid()) and ((status='ready' and expires_at>now()) or (status='uploading' and created_at>now()-interval '1 hour')));
create policy results_insert on public.conversion_results for insert to authenticated with check (user_id=(select auth.uid()) and status='uploading');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('conversion-results','conversion-results',false,100000000,array['application/pdf','application/zip']);
create policy result_upload on storage.objects for insert to authenticated with check (
 bucket_id='conversion-results' and (storage.foldername(name))[1]=(select auth.uid())::text
 and exists(select 1 from public.conversion_results r where r.object_path=storage.objects.name and r.user_id=(select auth.uid()) and r.status='uploading' and r.created_at>now()-interval '1 hour')
);
create policy result_download on storage.objects for select to authenticated using (
 bucket_id='conversion-results' and (storage.foldername(name))[1]=(select auth.uid())::text
 and exists(select 1 from public.conversion_results r where r.object_path=storage.objects.name and r.user_id=(select auth.uid()) and r.status='ready' and r.expires_at>now())
);
-- No client UPDATE/DELETE policies: no overwrite, rename or ownership change.
create function public.finalize_result(result_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r public.conversion_results; actual_size bigint;
begin
 select * into r from public.conversion_results where id=result_id and user_id=auth.uid() for update;
 if not found or r.status<>'uploading' or r.created_at<=now()-interval '1 hour' then raise exception 'Invalid pending result'; end if;
 select (o.metadata->>'size')::bigint into actual_size from storage.objects o where o.bucket_id='conversion-results' and o.name=r.object_path;
 if actual_size is null or actual_size<>r.size_bytes then raise exception 'Uploaded object is missing or size does not match'; end if;
 update public.conversion_results set status='ready',completed_at=now(),expires_at=now()+interval '30 days' where id=r.id;
end;
$$;
revoke all on function public.finalize_result(uuid) from public,anon;
grant execute on function public.finalize_result(uuid) to authenticated;

commit;
