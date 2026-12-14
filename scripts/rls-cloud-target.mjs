export const TEST_PROJECT_REF='vhsyzxonxvhybxuxtluw';
export const TEST_PROJECT_URL=`https://${TEST_PROJECT_REF}.supabase.co`;
export function validateCloudTarget({url,ref,anon,service}){
 if(ref!==TEST_PROJECT_REF||url!==TEST_PROJECT_URL)throw Error('Cloud RLS target rejected: only the confirmed png-pdf-rls-test is allowed.');
 if(typeof anon!=='string'||!anon.startsWith('sb_publishable_')||typeof service!=='string'||!service.startsWith('sb_secret_'))throw Error('Test project keys missing or unexpected format.');
 return {url:TEST_PROJECT_URL,anon,service};
}
