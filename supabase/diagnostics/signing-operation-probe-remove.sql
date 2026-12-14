-- Remove only the temporary diagnostic, in png-pdf-rls-test ONLY.
-- Restores the restrictive policy that was present before the diagnostic.
-- This is NOT a fix for the failed download and is NOT a production rollout.
begin;
alter policy result_no_signed_urls on storage.objects
 using (
  bucket_id <> 'conversion-results'
  or storage.allow_any_operation(array['object.list','object.get_authenticated'])
 );
drop function public._png_pdf_signing_probe_20261215();
drop table public._png_pdf_signing_probe_20261215;
commit;
