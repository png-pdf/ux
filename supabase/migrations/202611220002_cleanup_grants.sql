-- Server-only cleanup needs SQL grants in addition to bypassing RLS.
-- No extra permissions are granted to browser roles.
grant select, delete on public.conversion_results to service_role;
