-- SEC-03. Validate in png-pdf-rls-test before any production rollout.
-- Does not remove objects/rows or revoke already issued signed URLs.
begin;

do $$
begin
 if to_regprocedure('storage.allow_any_operation(text[])') is null then
  raise exception 'Storage operation helper missing; do not apply without testing compatible Storage';
 end if;
end;
$$;

-- Restrictive policies are ANDed with existing permissive policies.
-- Keep the existing owner/expiry checks; limit SELECT to list/download.
-- Other buckets and the server cleanup role are not changed.
create policy result_no_signed_urls on storage.objects
 as restrictive for select to authenticated
 using (
  bucket_id <> 'conversion-results'
  or storage.allow_any_operation(array['object.list','object.get_authenticated'])
 );

commit;
