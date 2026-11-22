-- Enable pg_cron, pg_net and Vault in the project before applying this file.
-- Add Vault secrets cleanup_url and cleanup_secret via the dashboard (no secrets in this file).
select cron.schedule('cleanup-conversion-results','*/5 * * * *', $job$
 select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='cleanup_url'),
  headers := jsonb_build_object('Content-Type','application/json','x-cleanup-secret',(select decrypted_secret from vault.decrypted_secrets where name='cleanup_secret')),
  body := '{}'::jsonb
 );
$job$);
