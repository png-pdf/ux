// Dedicated cloud cleanup verification. No .env loading or credential logging.
import http from 'node:http';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {PDFDocument} from 'pdf-lib';
import {validateCloudTarget,TEST_PROJECT_REF,TEST_PROJECT_URL} from './rls-cloud-target.mjs';
const origin='http://127.0.0.1:55340';
const token=crypto.randomUUID();
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function page(res,result){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});res.end(`<!doctype html><title>Isolated cleanup check</title><h1>png-pdf-rls-test ONLY</h1><pre>${escape(JSON.stringify(result,null,2))}</pre>${admin?['check','cleanup'].map(action=>`<form method="post" action="/${action}"><input type="hidden" name="token" value="${token}"><button>${action}</button></form>`).join(''):`<form method="post" action="/prepare" autocomplete="off"><input type="hidden" name="token" value="${token}"><p><label>Test publishable key <input type="text" style="-webkit-text-security:disc" name="anon" required autocomplete="off"></label></p><p><label>Test server key <input type="text" style="-webkit-text-security:disc" name="service" required autocomplete="off"></label></p><button>Prepare synthetic cleanup fixtures</button></form>`}`);}
let admin,owner,userId,fixtures=[],bytes,busy=false;
function client(key){return createClient(TEST_PROJECT_URL,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>{
 const url=new URL(typeof input==='string'?input:input.url);
 assert.equal(url.origin,TEST_PROJECT_URL);
 return fetch(input,{...init,redirect:'error',signal:AbortSignal.timeout(20000)});
}}});}
function ok(result,label){assert.ok(!result.error,`${label}: ${result.error?.code||result.error?.status||'failed'}`);return result.data;}
async function prepare(credentials){
 assert.ok(!admin,'Already initialized');
 const target=validateCloudTarget({ref:TEST_PROJECT_REF,url:TEST_PROJECT_URL,...credentials});
 admin=client(target.service);owner=client(target.anon);
 assert.equal(ok(await admin.storage.getBucket('conversion-results'),'Read bucket').public,false);
 const email=`rls-a-${crypto.randomUUID()}@example.invalid`,password=crypto.randomUUID()+crypto.randomUUID();
 userId=ok(await admin.auth.admin.createUser({email,password,email_confirm:true}),'Create synthetic user').user.id;
 ok(await owner.auth.signInWithPassword({email,password}),'Sign in');
 const pdf=await PDFDocument.create();pdf.addPage([100,100]).drawText('Synthetic cleanup check');bytes=await pdf.save();
 for(const label of ['direct','cron','control']){
  const id=crypto.randomUUID(),object_path=`${userId}/${id}/result.pdf`;
  const row={id,user_id:userId,name:`cleanup-${label}.pdf`,object_path,mime_type:'application/pdf',size_bytes:bytes.length,mode:'merged',image_count:1};
  fixtures.push({...row,label});
  ok(await owner.from('conversion_results').insert(row),'Insert pending');
  ok(await owner.storage.from('conversion-results').upload(object_path,bytes,{contentType:'application/pdf'}),'Upload PDF');
  ok(await owner.rpc('finalize_result',{result_id:id}),'Finalize');
 }
 return {project:TEST_PROJECT_REF,fixtures:fixtures.map(({id,label})=>({id,label})),checks:await check()};
}
async function check(){
 assert.ok(admin&&fixtures.length,'Prepare first');
 const result=[];
 for(const row of fixtures){
  const records=ok(await admin.from('conversion_results').select('id,status,expires_at').eq('id',row.id),'Read metadata');
  const file=await admin.storage.from('conversion-results').download(row.object_path);
  if(file.error)assert.ok([400,401,403,404].includes(Number(file.error.status??file.error.statusCode)),'Unexpected Storage error');
  else assert.deepEqual(Buffer.from(await file.data.arrayBuffer()),Buffer.from(bytes),'PDF bytes changed');
  result.push({label:row.label,id:row.id,rowExists:records.length===1,bytesExist:!file.error,status:records[0]?.status,expiresAt:records[0]?.expires_at});
 }
 return result;
}
async function cleanup(){
 assert.ok(admin&&userId,'Prepare first');
 ok(await admin.storage.from('conversion-results').remove(fixtures.map(r=>r.object_path)),'Remove own fixtures');
 ok(await admin.from('conversion_results').delete().eq('user_id',userId),'Remove own rows');
 ok(await admin.auth.admin.deleteUser(userId),'Remove synthetic user');
 const remaining=ok(await admin.from('conversion_results').select('id').eq('user_id',userId),'Verify rows');assert.equal(remaining.length,0);
 const files=ok(await admin.storage.from('conversion-results').list(userId),'Verify objects');assert.equal(files.length,0);
 userId=null;owner=null;admin=null;bytes=null;fixtures=[];
 return {ownRows:0,ownObjects:0,syntheticUserDeleted:true,credentialsReleased:true};
}
const server=http.createServer(async(req,res)=>{
 if(req.headers.host==='127.0.0.1:55340'&&req.method==='GET'&&req.url==='/')return page(res,{project:TEST_PROJECT_REF,credentialsStoredOnDisk:false});
 if(req.headers.host!=='127.0.0.1:55340'||req.headers.origin!==origin||req.method!=='POST'){res.writeHead(403);res.end();return;}
 if(busy){res.writeHead(409);res.end();return;}busy=true;
 try{
  let body='';for await(const chunk of req){body+=chunk;if(body.length>8192)throw Error('Request too large');}
  const form=new URLSearchParams(body);assert.equal(form.get('token'),token,'Form token required');
  const result=req.url==='/prepare'?await prepare({anon:form.get('anon')?.trim(),service:form.get('service')?.trim()}):req.url==='/check'?await check():req.url==='/cleanup'?await cleanup():null;
  assert.notEqual(result,null,'Unknown operation');console.log(JSON.stringify({operation:req.url,result}));page(res,result);
 }catch(error){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.name,message:error instanceof assert.AssertionError?error.message:'Operation failed; credentials not logged.'}));}
 finally{busy=false;}
});
server.listen(55340,'127.0.0.1',()=>console.log('Dedicated cleanup control ready on 127.0.0.1:55340. Keys stay in memory.'));
process.on('SIGINT',()=>{if(userId){console.log('Own fixtures remain: use /cleanup before stopping.');return;}server.close(()=>process.exit(0));});
