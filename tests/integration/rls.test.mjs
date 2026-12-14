import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {PDFDocument} from 'pdf-lib';
import {validateLocalStatus} from '../../scripts/rls-local.mjs';
import {validateCloudTarget,TEST_PROJECT_REF} from '../../scripts/rls-cloud-target.mjs';

// Separate entry point. Never imported by pnpm test, never reads .env.local.
assert.ok(['png-pdf-rls-isolated',TEST_PROJECT_REF].includes(process.env.RLS_ISOLATED),'Run only through a guarded RLS entry point.');
const target=process.env.RLS_ISOLATED===TEST_PROJECT_REF
 ?validateCloudTarget({ref:process.env.RLS_ISOLATED,url:process.env.RLS_API_URL,anon:process.env.RLS_ANON_KEY,service:process.env.RLS_SERVICE_KEY})
 :validateLocalStatus({API_URL:process.env.RLS_API_URL,DB_URL:'postgresql://127.0.0.1:55322/postgres',ANON_KEY:process.env.RLS_ANON_KEY,SERVICE_ROLE_KEY:process.env.RLS_SERVICE_KEY});
const bucket='conversion-results',table='conversion_results';
const users=[],paths=new Set();let admin,guest,A,B;
function client(key){
 return createClient(target.url,key,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:(input,init)=>{
   const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
   assert.equal(url.origin,target.url,'Refusing a request outside the dedicated local API.');
   return fetch(input,{...init,redirect:'error'});
  }},
 });
}
const success=(result,label)=>assert.equal(!result.error,true,`${label}${result.error?` (code ${result.error.code||result.error.status||result.error.statusCode||'unknown'})`:''}`);
const denied=(result,label)=>assert.equal(Boolean(result.error),true,label);
async function newAccount(label){
 const email=`rls-${label}-${crypto.randomUUID()}@example.invalid`,password=crypto.randomUUID()+crypto.randomUUID();
 const created=await admin.auth.admin.createUser({email,password,email_confirm:true});success(created,'Create temporary confirmed test account');
 assert.ok(created.data.user?.id,'User UUID required');users.push(created.data.user.id);
 const db=client(target.anon);const login=await db.auth.signInWithPassword({email,password});success(login,'Sign in with actual test account');assert.ok(login.data.session,'Actual session required');
 const pdf=await PDFDocument.create();pdf.addPage(label==='a'?[100,200]:[200,100]).drawText(`Synthetic ${label}`);const bytes=await pdf.save();
 return {db,id:created.data.user.id,bytes};
}
function metadata(actor,extra={}){
 const id=crypto.randomUUID();const row={id,user_id:actor.id,name:'synthetic.pdf',object_path:`${actor.id}/${id}/result.pdf`,mime_type:'application/pdf',size_bytes:actor.bytes.byteLength,mode:'merged',image_count:1,...extra};
 paths.add(row.object_path);return row;
}
async function pending(actor,{upload=false,size}={}){
 const row=metadata(actor,size===undefined?{}:{size_bytes:size});success(await actor.db.from(table).insert(row),'Insert own pending row');
 if(upload)success(await actor.db.storage.from(bucket).upload(row.object_path,actor.bytes,{contentType:'application/pdf',upsert:false}),'Upload own pending PDF');
 return row;
}
async function ready(actor){const row=await pending(actor,{upload:true});success(await actor.db.rpc('finalize_result',{result_id:row.id}),'Finalize own result');return row;}
async function downloadOwn(actor,row){
 const response=await actor.db.storage.from(bucket).download(row.object_path);
 if(response.error){
  const control=await admin.storage.from(bucket).download(row.object_path);
  console.log(`Download diagnostic: adminObjectPresent=${!control.error}, ownerDenied=true`);
 }
 success(response,'Owner download must work, not only foreign denial');
 assert.deepEqual(Buffer.from(await response.data.arrayBuffer()),Buffer.from(actor.bytes),'Actual PDF bytes must match');
}
async function adminRow(id){const result=await admin.from(table).select('*').eq('id',id).single();success(result,'Admin fixture read');return result.data;}
async function ageFixture(row,scenario){success(await admin.rpc('_rls_test_age_fixture',{row_id:row.id,scenario}),'Age only synthetic fixture via restricted test helper');}
async function denyDownload(actor,row){
 const result=await actor.storage.from(bucket).download(row.object_path);denied(result,'Foreign/expired download must fail');assert.equal(result.data,null,'No file bytes returned');
 assert.ok([400,401,403,404].includes(Number(result.error.status??result.error.statusCode)),'A server outage/500 is not proof of access denial');
}

before(async()=>{
 admin=client(target.service);guest=client(target.anon);
 const baselineUsers=await admin.auth.admin.listUsers({page:1,perPage:1000});success(baselineUsers,'Read test baseline users');
 const baselineRows=await admin.from(table).select('id',{count:'exact',head:true});success(baselineRows,'Read test baseline row count');
 const baselineObjects=await admin.storage.from(bucket).list('',{limit:1000});success(baselineObjects,'Read test baseline bucket root');
 console.log(`Test baseline counts: users=${baselineUsers.data.users.length}, rows=${baselineRows.count}, rootEntries=${baselineObjects.data.length}`);
 const config=await admin.storage.getBucket(bucket);success(config,'Apply canonical migrations before running RLS tests');
 assert.equal(config.data.public,false,'Bucket must be private');assert.equal(Number(config.data.file_size_limit),100000000,'Bucket limit must match PRD');
 A=await newAccount('a');B=await newAccount('b');A.ready=await ready(A);B.ready=await ready(B);
});

after(async()=>{
 if(!admin||!users.length)return;
 // Only IDs created by this invocation, only after the loopback guard.
 // Never clear/truncate a bucket or table or reset any database here.
 if(paths.size)success(await admin.storage.from(bucket).remove([...paths]),'Cleanup own test objects');
 success(await admin.from(table).delete().in('user_id',users),'Cleanup only temporary users results');
 for(const id of users)success(await admin.auth.admin.deleteUser(id),'Cleanup temporary account');
 const rows=await admin.from(table).select('id').in('user_id',users);success(rows,'Verify fixture rows removed');assert.equal(rows.data.length,0,'No own fixture rows remain');
 for(const id of users){
  const account=await admin.auth.admin.getUserById(id);assert.equal(Number(account.error?.status),404,'Temporary user no longer exists');
  const objects=await admin.storage.from(bucket).list(id,{limit:1000});success(objects,'Verify fixture objects removed');assert.equal(objects.data.length,0,'No own fixture objects remain');
 }
 console.log('Cleanup verified: temporary users=0, fixture rows=0, fixture object folders=0');
});

test('A and B: actual email/password sessions, own PDF creation and byte-identical download',async()=>{
 for(const actor of [A,B]){
  const identity=await actor.db.auth.getUser();success(identity,'Authenticated getUser');assert.equal(identity.data.user.id,actor.id);await downloadOwn(actor,actor.ready);
 }
});

test('A/B rows: own ready row visible, foreign row hidden even with known UUID',async()=>{
 for(const [owner,other] of [[A,B],[B,A]]){
  const own=await owner.db.from(table).select('id').eq('id',owner.ready.id);success(own,'Own select');assert.deepEqual(own.data.map(row=>row.id),[owner.ready.id]);
  const foreign=await owner.db.from(table).select('id').eq('id',other.ready.id);success(foreign,'RLS foreign select returns no rows');assert.deepEqual(foreign.data,[]);
 }
});

test('guest: table reads and inserts denied',async()=>{
 denied(await guest.from(table).select('id'),'Anonymous table read');denied(await guest.from(table).insert(metadata(A)),'Anonymous insert');
});

test('guest: direct private object download denied, owner positive control works',async()=>{
 await denyDownload(guest,A.ready);await downloadOwn(A,A.ready);
});

test('guest: finalize_result execution denied',async()=>{
 denied(await guest.rpc('finalize_result',{result_id:A.ready.id}),'Anonymous RPC');
});

test('A/B: direct foreign Storage download and signed URL creation denied',async()=>{
 for(const [actor,other] of [[A,B],[B,A]]){
  await denyDownload(actor.db,other.ready);denied(await actor.db.storage.from(bucket).createSignedUrl(other.ready.object_path,60),'Foreign signed URL');await downloadOwn(other,other.ready);
 }
});

test('B: spoofed user_id=A insert denied, no row created',async()=>{
 const row=metadata(A);denied(await B.db.from(table).insert(row),'Spoof owner');const check=await admin.from(table).select('id').eq('id',row.id);success(check,'Fixture check');assert.deepEqual(check.data,[]);
});

test('owner: signed URLs denied while authenticated download still works',async()=>{
 const checks=[];
 for(const [label,actor] of [['A',A],['B',B]]){
  const result=await actor.db.storage.from(bucket).createSignedUrl(actor.ready.object_path,3600);
  const signedDenied=!!result.error&&result.data===null&&[400,401,403,404].includes(Number(result.error.status??result.error.statusCode));
  const download=await actor.db.storage.from(bucket).download(actor.ready.object_path);
  const bytesMatch=!download.error&&Buffer.from(await download.data.arrayBuffer()).equals(Buffer.from(actor.bytes));
  checks.push({label,signedDenied,bytesMatch});
  console.log(`Owner ${label}: signedDenied=${signedDenied}, authenticatedDownloadBytesMatch=${bytesMatch}`);
 }
 for(const check of checks){assert.equal(check.signedDenied,true,`${check.label}: owner signed URL must be denied with 4xx`);assert.equal(check.bytesMatch,true,`${check.label}: authenticated download must return original PDF bytes`);}
});

for(const [field,value] of [['status','ready'],['expires_at','2099-01-01T00:00:00Z'],['created_at','2000-01-01T00:00:00Z']]){
 test(`A: client-supplied ${field} denied by column grants`,async()=>{
  denied(await A.db.from(table).insert(metadata(A,{[field]:value})),`Forbidden column ${field}`);
 });
}

test('A: direct UPDATE own/foreign rows denied; values remain unchanged',async()=>{
 for(const row of [A.ready,B.ready]){
  const before=await adminRow(row.id);denied(await A.db.from(table).update({name:'forbidden.pdf'}).eq('id',row.id),'Direct UPDATE');assert.deepEqual(await adminRow(row.id),before);
 }
});

test('A: direct DELETE own/foreign rows denied; rows and bytes retained',async()=>{
 for(const [owner,row] of [[A,A.ready],[B,B.ready]]){
  denied(await A.db.from(table).delete().eq('id',row.id),'Direct DELETE');assert.equal((await adminRow(row.id)).id,row.id);await downloadOwn(owner,row);
 }
});

test('B: upload into A pending object path denied, A can still upload/finalize',async()=>{
 const row=await pending(A);denied(await B.db.storage.from(bucket).upload(row.object_path,B.bytes,{contentType:'application/pdf'}),'Foreign Storage INSERT');
 success(await A.db.storage.from(bucket).upload(row.object_path,A.bytes,{contentType:'application/pdf'}),'Owner upload after denied foreign attempt');success(await A.db.rpc('finalize_result',{result_id:row.id}),'Owner finalize');await downloadOwn(A,row);
});

test('A: overwrite ready object denied; original bytes unchanged',async()=>{
 denied(await A.db.storage.from(bucket).upload(A.ready.object_path,B.bytes,{contentType:'application/pdf',upsert:true}),'Object overwrite');await downloadOwn(A,A.ready);
});

test('A: Storage DELETE does not remove own or foreign bytes',async()=>{
 // RLS may return [] instead of an error: verify bytes, never count only status.
 await A.db.storage.from(bucket).remove([A.ready.object_path,B.ready.object_path]);await downloadOwn(A,A.ready);await downloadOwn(B,B.ready);
});

test('B: finalize A pending result denied; A can finalize it afterwards',async()=>{
 const row=await pending(A,{upload:true});denied(await B.db.rpc('finalize_result',{result_id:row.id}),'Foreign finalize');assert.equal((await adminRow(row.id)).status,'uploading');
 success(await A.db.rpc('finalize_result',{result_id:row.id}),'Owner finalize after denied attempt');await downloadOwn(A,row);
});

test('A: finalize without Storage object denied, state remains uploading',async()=>{
 const row=await pending(A);denied(await A.db.rpc('finalize_result',{result_id:row.id}),'Missing object finalize');assert.equal((await adminRow(row.id)).status,'uploading');
});

test('A: finalize with wrong size denied, state remains uploading',async()=>{
 const row=await pending(A,{upload:true,size:A.bytes.byteLength+1});denied(await A.db.rpc('finalize_result',{result_id:row.id}),'Size mismatch finalize');assert.equal((await adminRow(row.id)).status,'uploading');
});

test('A: server sets ready timestamps and 30-day expiry; repeated finalize denied',async()=>{
 const row=await ready(A),stored=await adminRow(row.id);assert.equal(stored.status,'ready');assert.ok(stored.completed_at);assert.ok(stored.expires_at);
 assert.equal(Date.parse(stored.expires_at)-Date.parse(stored.completed_at),30*86400000,'30-day server retention');denied(await A.db.rpc('finalize_result',{result_id:row.id}),'Finalize twice');
});

test('expired ready result: even owner cannot read row or download bytes',async()=>{
 const row=await ready(A);await ageFixture(row,'expired');
 const read=await A.db.from(table).select('id').eq('id',row.id);success(read,'Owner expired read');assert.deepEqual(read.data,[]);await denyDownload(A.db,row);
});

test('pending older than hour: owner cannot read/upload/finalize',async()=>{
 // Separate fixtures: a duplicate object must not masquerade as an upload denial,
 // and a missing object must not masquerade as an expiry check in finalize.
 const uploaded=await pending(A,{upload:true}),empty=await pending(A);
 await ageFixture(uploaded,'old-pending');await ageFixture(empty,'old-pending');
 const read=await A.db.from(table).select('id').in('id',[uploaded.id,empty.id]);success(read,'Old pending read');assert.deepEqual(read.data,[]);
 denied(await A.db.storage.from(bucket).upload(empty.object_path,A.bytes,{contentType:'application/pdf'}),'Old pending upload');denied(await A.db.rpc('finalize_result',{result_id:uploaded.id}),'Old pending finalize with valid existing object');
});
