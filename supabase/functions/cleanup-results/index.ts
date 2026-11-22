import {createClient} from 'npm:@supabase/supabase-js@2';
Deno.serve(async(req)=>{
 const secret=Deno.env.get('CLEANUP_SECRET');
 if(req.method!=='POST'||!secret||req.headers.get('x-cleanup-secret')!==secret)return new Response('Unauthorized',{status:401});
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 const now=new Date().toISOString(),cutoff=new Date(Date.now()-3600000).toISOString();
 const {data,error}=await db.from('conversion_results').select('id,object_path').or(`and(status.eq.ready,expires_at.lte.${now}),and(status.eq.uploading,created_at.lte.${cutoff})`).limit(100);
 if(error)return new Response('Query failed',{status:500});
 let deleted=0,failed=0;
 for(const row of data||[]){
  // Delete through Storage API first, never DELETE storage.objects directly.
  const {error:storageError}=await db.storage.from('conversion-results').remove([row.object_path]);
  if(storageError){failed++;continue;}
  const {error:rowError}=await db.from('conversion_results').delete().eq('id',row.id);
  if(rowError)failed++;else deleted++;
 }
 return Response.json({deleted,failed},{status:failed?500:200});
});
