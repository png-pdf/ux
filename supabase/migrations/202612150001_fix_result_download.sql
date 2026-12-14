-- png-pdf-rls-test FIRST. Production rollout requires separate approval.
-- Observed download prerequisite: object.get_authenticated_info.
-- Keeps signing forbidden and retains the original owner/expiry policies.
begin;

do $$
begin
 if not exists (
  select 1 from pg_policies
  where schemaname='storage' and tablename='objects'
   and policyname='result_no_signed_urls'
   and permissive='RESTRICTIVE' and cmd='SELECT'
   and roles=array['authenticated']::name[]
 ) then
  raise exception 'Expected restrictive authenticated SELECT policy missing; inspect before applying';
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

-- Remove only our temporary diagnostic after the policy stops calling it.
drop function if exists public._png_pdf_signing_probe_20261215();
drop table if exists public._png_pdf_signing_probe_20261215;

commit;
