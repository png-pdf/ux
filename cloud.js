import {createCloudStorage} from './cloud-storage.js';
export {MAX_RESULT_BYTES} from './cloud-storage.js';
import {createClient} from '@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL;
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
// Capture callback metadata before the SDK consumes and clears the URL hash.
// Tokens stay with the SDK and are never copied into this object.
const callbackUrl=new URL(window.location.href),callbackHash=new URLSearchParams(callbackUrl.hash.slice(1));
export const authCallback={
 type:callbackHash.get('type'),requested:callbackUrl.searchParams.get('auth'),
 hasTokens:callbackHash.has('access_token')&&callbackHash.has('refresh_token'),
 hasError:callbackHash.has('error')||callbackUrl.searchParams.has('error'),
};
export const supabase=url&&key?createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
export const {saveCloudResult,listCloudResults,downloadCloudResult}=createCloudStorage(supabase);
