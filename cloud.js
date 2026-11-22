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
export const MAX_RESULT_BYTES=100_000_000;
const bucket='conversion-results';
export async function saveCloudResult(blob,name,mode,imageCount,userId,requestId){
 if(blob.size>MAX_RESULT_BYTES)throw Error('Результат больше 100 МБ. Локальная копия скачана, облачная не сохранена.');
 const {data:{user},error:authError}=await supabase.auth.getUser();
 if(authError||user?.id!==userId)throw Error('Сессия изменилась. Войдите снова.');
 const id=requestId||crypto.randomUUID(),objectPath=`${user.id}/${id}/result.${mode==='merged'?'pdf':'zip'}`;
 const {data:existing,error:readError}=await supabase.from('conversion_results').select('id,status').eq('id',id).maybeSingle();
 if(readError)throw readError;
 if(existing?.status==='ready')return;
 const {error:insertError}=await supabase.from('conversion_results').insert({id,user_id:user.id,name,object_path:objectPath,mime_type:blob.type,size_bytes:blob.size,mode,image_count:imageCount});
 if(insertError&&insertError.code!=='23505')throw insertError;
 const {error:uploadError}=await supabase.storage.from(bucket).upload(objectPath,blob,{contentType:blob.type,upsert:false});
 if(uploadError&&String(uploadError.statusCode)!=='409')throw uploadError;
 const {error:finishError}=await supabase.rpc('finalize_result',{result_id:id});
 if(finishError)throw finishError;
}
export async function listCloudResults(){const {data,error}=await supabase.from('conversion_results').select('id,name,object_path,mime_type,size_bytes,created_at,expires_at').eq('status','ready').order('created_at',{ascending:false});if(error)throw error;return data;}
export async function downloadCloudResult(record){const {data,error}=await supabase.storage.from(bucket).download(record.object_path);if(error)throw error;return data;}
