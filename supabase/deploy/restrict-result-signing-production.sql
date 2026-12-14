-- Authorized production rollout, 2026-12-15.
-- Run ONLY in gpvkazkxxghgxnklgczt after the test-project 5/5 result.
-- No user rows, objects, buckets, grants or existing owner/expiry policies removed.
begin;

do $$
begin
 if to_regprocedure('storage.allow_any_operation(text[])') is null then
  raise exception 'Storage helper missing; stop and inspect before deployment';
 end if;
 if not exists (
  select 1 from pg_policies where schemaname='storage' and tablename='objects'
   and policyname='result_no_signed_urls'
 ) then
  create policy result_no_signed_urls on storage.objects
   as restrictive for select to authenticated using (false);
 end if;
 if not exists (
  select 1 from pg_policies where schemaname='storage' and tablename='objects'
   and policyname='result_no_signed_urls' and permissive='RESTRICTIVE'
   and cmd='SELECT' and roles=array['authenticated']::name[]
 ) then
  raise exception 'Unexpected existing policy; transaction aborted without changing it';
 end if;
end;
$$;

alter policy result_no_signed_urls on storage.objects
 using (
  bucket_id <> 'conversion-results'
  or storage.allow_any_operation(array[
   'object.list',
   'object.get_authenticated',
   'object.get_authenticated_info'
  ])
 );

commit;

select policyname, permissive, roles, cmd, qual from pg_policies
where schemaname='storage' and tablename='objects'
 and policyname='result_no_signed_urls';
