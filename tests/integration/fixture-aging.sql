-- TEST INFRASTRUCTURE ONLY: png-pdf-rls-test / vhsyzxonxvhybxuxtluw
-- or the separate ignored local png-pdf-rls-isolated stack. Never the working project.
-- Not an application migration. Does not grant table UPDATE to service_role.
create function public._rls_test_age_fixture(row_id uuid, scenario text)
returns void language plpgsql security definer set search_path='' as $$
declare affected integer;
begin
 if coalesce(current_setting('request.jwt.claims',true)::jsonb->>'role','')<>'service_role' then raise exception 'Test administrator required'; end if;
 if scenario='expired' then
  update public.conversion_results r set expires_at=now()-interval '1 minute'
  where r.id=row_id and r.status='ready' and exists (
   select 1 from auth.users u where u.id=r.user_id and u.email ~ '^rls-[ab]-[0-9a-f-]{36}@example\.invalid$'
  );
 elsif scenario='old-pending' then
  update public.conversion_results r set created_at=now()-interval '1 hour 1 second'
  where r.id=row_id and r.status='uploading' and exists (
   select 1 from auth.users u where u.id=r.user_id and u.email ~ '^rls-[ab]-[0-9a-f-]{36}@example\.invalid$'
  );
 else raise exception 'Invalid test scenario';
 end if;
 get diagnostics affected=row_count;
 if affected<>1 then raise exception 'Synthetic test fixture not found'; end if;
end;
$$;
revoke all on function public._rls_test_age_fixture(uuid,text) from public,anon,authenticated;
grant execute on function public._rls_test_age_fixture(uuid,text) to service_role;
notify pgrst,'reload schema';
