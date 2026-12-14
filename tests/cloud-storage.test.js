import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCloudStorage} from '../cloud-storage.js';

const userId='00000000-0000-4000-8000-000000000001';
const requestId='00000000-0000-4000-8000-000000000002';
const blob=new Blob(['synthetic PDF bytes'],{type:'application/pdf'});
const args=[blob,'images.pdf','merged',2,userId,requestId];
const path=`${userId}/${requestId}/result.pdf`;
function fake(options={}){
 const calls=[];
 const client={
  auth:{async getUser(){calls.push(['auth']);return {data:{user:{id:userId}},error:null};}},
  from(table){
   assert.equal(table,'conversion_results');
   return {
    select(columns){assert.equal(columns,'id,status');return {eq(column,id){assert.equal(column,'id');assert.equal(id,requestId);return {async maybeSingle(){calls.push(['read',id]);return {data:options.existing||null,error:options.readError};}};}};},
    async insert(row){calls.push(['insert',row]);return {error:options.insertError};},
   };
  },
  storage:{from(bucket){assert.equal(bucket,'conversion-results');return {async upload(...uploadArgs){calls.push(['upload',...uploadArgs]);return {error:options.uploadError};}};}},
  async rpc(name,params){calls.push(['finalize',name,params]);return options.finish?await options.finish():{error:null};},
 };
 return {calls,save:createCloudStorage(client).saveCloudResult};
}

test('save: waits for finalize response; correct metadata → upload → finalize before success',async()=>{
 let finish;
 const gate=new Promise(resolve=>{finish=resolve;});
 const {calls,save}=fake({finish:()=>gate});
 let confirmed=false;const saving=save(...args).then(()=>{confirmed=true;});
 // Drain microtasks until the deferred server response is reached.
 for(let i=0;i<10&&calls.at(-1)?.[0]!=='finalize';i++)await Promise.resolve();
 assert.equal(calls.at(-1)?.[0],'finalize');assert.equal(confirmed,false);
 assert.deepEqual(calls.map(x=>x[0]),['auth','read','insert','upload','finalize']);
 assert.deepEqual(calls[2][1],{id:requestId,user_id:userId,name:'images.pdf',object_path:path,mime_type:'application/pdf',size_bytes:blob.size,mode:'merged',image_count:2});
 assert.deepEqual(calls[3],['upload',path,blob,{contentType:'application/pdf',upsert:false}]);
 assert.deepEqual(calls[4],['finalize','finalize_result',{result_id:requestId}]);
 finish({error:null});await saving;assert.equal(confirmed,true);
});

for(const stage of ['read','insert','upload','finalize']){
 test(`save: ${stage} error → rejected promise, no later operation or success`,async()=>{
  const failure=Error(`synthetic ${stage} failure`);
  const options=stage==='finalize'?{finish:async()=>({error:failure})}:{[`${stage}Error`]:failure};
  const {calls,save}=fake(options);
  await assert.rejects(save(...args),error=>error===failure);
  assert.deepEqual(calls.map(x=>x[0]),['auth','read','insert','upload','finalize'].slice(0,['auth','read','insert','upload','finalize'].indexOf(stage)+1));
 });
}

for(const statusCode of [409,'409']){
 test(`retry: existing uploading row, duplicate 23505 and upload ${JSON.stringify(statusCode)} → same UUID finalized`,async()=>{
  const options={existing:{id:requestId,status:'uploading'},insertError:{code:'23505'},uploadError:{statusCode}};
  const {calls,save}=fake(options);
  const failure=Error('finalize connection lost');options.finish=async()=>({error:failure});
  await assert.rejects(save(...args),error=>error===failure);
  options.finish=async()=>({error:null});await save(...args);
  assert.equal(calls.filter(x=>x[0]==='insert').length,2);
  assert.ok(calls.filter(x=>x[0]==='insert').every(x=>x[1].id===requestId));
  assert.ok(calls.filter(x=>x[0]==='upload').every(x=>x[1]===path&&x[2]===blob));
  assert.deepEqual(calls.filter(x=>x[0]==='finalize').map(x=>x[2]),[{result_id:requestId},{result_id:requestId}]);
 });
}

test('retry: already ready UUID → success without insert, upload or finalize',async()=>{
 const {calls,save}=fake({existing:{id:requestId,status:'ready'}});
 await save(...args);
 assert.deepEqual(calls.map(x=>x[0]),['auth','read']);
});
