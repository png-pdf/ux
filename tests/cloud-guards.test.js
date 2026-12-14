import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCloudStorage,MAX_RESULT_BYTES} from '../cloud-storage.js';

const owner='00000000-0000-4000-8000-000000000001';
const requestId='00000000-0000-4000-8000-000000000002';
function service(auth={data:{user:{id:owner}},error:null}){
 const calls=[];
 const client={
  auth:{async getUser(){calls.push(['auth']);return auth;}},
  from(table){
   assert.equal(table,'conversion_results');
   return {
    select(){return {eq(column,id){assert.equal(column,'id');assert.equal(id,requestId);return {async maybeSingle(){calls.push(['read']);return {data:null,error:null};}};}};},
    async insert(row){calls.push(['insert',row]);return {error:null};},
   };
  },
  storage:{from(bucket){assert.equal(bucket,'conversion-results');return {async upload(...args){calls.push(['upload',...args]);return {error:null};}};}},
  async rpc(name,args){calls.push(['finalize',name,args]);return {error:null};},
 };
 return {calls,save:createCloudStorage(client).saveCloudResult};
}
// Metadata doubles avoid allocating hundreds of MB. No real upload is attempted.
const sizedResult=size=>({size,type:'application/pdf'});
const save=(svc,blob)=>svc.save(blob,'images.pdf','merged',1,owner,requestId);

for(const size of [99_999_999,100_000_000]){
 test(`size ${size}: accepted and passed unchanged to metadata and upload`,async()=>{
  assert.equal(MAX_RESULT_BYTES,100_000_000);
  const svc=service(),blob=sizedResult(size);await save(svc,blob);
  assert.deepEqual(svc.calls.map(call=>call[0]),['auth','read','insert','upload','finalize']);
  assert.equal(svc.calls[2][1].size_bytes,size);assert.equal(svc.calls[3][2],blob);
  assert.equal(svc.calls[3][1],`${owner}/${requestId}/result.pdf`);
  assert.deepEqual(svc.calls[4],['finalize','finalize_result',{result_id:requestId}]);
 });
}

test('size 100000001: rejected before auth, metadata or upload',async()=>{
 const svc=service();await assert.rejects(save(svc,sizedResult(100_000_001)),/Результат больше 100 МБ/);
 assert.deepEqual(svc.calls,[]);
});

for(const [scenario,auth] of [
 ['another user',{data:{user:{id:'another-user'}},error:null}],
 ['signed out',{data:{user:null},error:null}],
 ['auth error even with matching user',{data:{user:{id:owner}},error:Error('synthetic auth failure')}],
]){
 test(`session ${scenario}: no database/storage operation, session error returned`,async()=>{
  const svc=service(auth);await assert.rejects(save(svc,new Blob(['synthetic'],{type:'application/pdf'})),/Сессия изменилась\. Войдите снова\./);
  assert.deepEqual(svc.calls,[['auth']]);
 });
}
