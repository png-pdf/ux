// Runtime dependencies are passed in: Deno uses real env/client, local tests use doubles.
export function createCleanupHandler({getEnv,createClient,now=Date.now}){
 return async(req)=>{
  const secret=getEnv('CLEANUP_SECRET');
  if(req.method!=='POST'||!secret||req.headers.get('x-cleanup-secret')!==secret)return new Response('Unauthorized',{status:401});
  let db;
  try{db=createClient(getEnv('SUPABASE_URL'),getEnv('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});}
  catch{return new Response('Cleanup failed',{status:500});}
  const timestamp=new Date(now()).toISOString(),cutoff=new Date(now()-3600000).toISOString();
  let data;
  try{
   const result=await db.from('conversion_results').select('id,object_path').or(`and(status.eq.ready,expires_at.lte.${timestamp}),and(status.eq.uploading,created_at.lte.${cutoff})`).limit(100);
   if(result.error)return new Response('Query failed',{status:500});
   data=result.data;
  }catch{return new Response('Query failed',{status:500});}
  let deleted=0,failed=0;
  for(const row of data||[]){
   try{
    // Delete through Storage API first, never DELETE storage.objects directly.
    const {error:storageError}=await db.storage.from('conversion-results').remove([row.object_path]);
    if(storageError){failed++;continue;}
    const {error:rowError}=await db.from('conversion_results').delete().eq('id',row.id);
    if(rowError)failed++;else deleted++;
   }catch{failed++;}
  }
  return Response.json({deleted,failed},{status:failed?500:200});
 };
}
