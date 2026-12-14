-- TEMPORARY DIAGNOSTIC, png-pdf-rls-test ONLY (vhsyzxonxvhybxuxtluw).
-- Not an application migration. Do not apply to production.
-- Records only the operation name and original allow/deny decision.
-- Preserves the existing restrictive decision; does not allow signing/download.
begin;

create table public._png_pdf_signing_probe_20261215 (
 operation text,
 allowed boolean
);
alter table public._png_pdf_signing_probe_20261215 enable row level security;
-- No client policies: anon/authenticated cannot read or write this table.
-- The SECURITY DEFINER probe below writes as its owner, not the caller.
revoke all on public._png_pdf_signing_probe_20261215 from public, anon, authenticated;

create function public._png_pdf_signing_probe_20261215() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
 op text := storage.operation();
 permitted boolean := storage.allow_any_operation(array['object.list','object.get_authenticated']);
begin
 insert into public._png_pdf_signing_probe_20261215(operation,allowed) values (op,permitted);
 return permitted;
end;
$$;
revoke all on function public._png_pdf_signing_probe_20261215() from public, anon;
grant execute on function public._png_pdf_signing_probe_20261215() to authenticated;

alter policy result_no_signed_urls on storage.objects
 using (
  bucket_id <> 'conversion-results'
  or public._png_pdf_signing_probe_20261215()
 );

commit;

-- After one short test run, read (no secrets):
-- select distinct operation, allowed from public._png_pdf_signing_probe_20261215;
-- Remove this instrumentation after diagnosis using signing-operation-probe-remove.sql.
