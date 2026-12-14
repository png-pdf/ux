import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCleanupHandler} from '../supabase/functions/cleanup-results/handler.js';

const time=Date.parse('2026-12-13T12:00:00.000Z');
const iso=offset=>new Date(time+offset).toISOString();
const row=(id,fields={})=>({id,object_path:`synthetic-owner/${id}/result.pdf`,status:'ready',created_at:iso(-31*86400000),expires_at:iso(-1),...fields});

// Small, deliberately limited PostgREST filter interpreter. This exercises the
// actual filter/limit passed by the handler; it is not PostgreSQL or an RLS test.
function matches(record,filter){
 const branches=[...filter.matchAll(/and\(status\.eq\.(\w+),(\w+)\.(lte|lt|gte|gt|eq)\.([^)]+)\)/g)];
 assert.equal(branches.length,2,'expected two supported cleanup filter branches');
 return branches.some(([,status,field,operator,value])=>{
  if(record.status!==status||record[field]==null)return false;
  const left=Date.parse(record[field]),right=Date.parse(value);
  return {lte:left<=right,lt:left<right,gte:left>=right,gt:left>right,eq:left===right}[operator];
 });
}
function fixture(initial=[],options={}){
 const records=initial.map(item=>({...item})),objects=new Set(records.map(item=>item.object_path));
 const calls=[],secret=crypto.randomUUID(),role=crypto.randomUUID();
 const environment={CLEANUP_SECRET:secret,SUPABASE_URL:'https://db.example.invalid',SUPABASE_SERVICE_ROLE_KEY:role,...options.env};
 const db={
  from(table){
   assert.equal(table,'conversion_results','never directly delete storage.objects');
   return {
    select(columns){assert.equal(columns,'id,object_path');return {or(filter){return {async limit(count){
     calls.push(['query',filter,count]);if(options.query)await options.query();
     return options.queryError?{data:null,error:options.queryError}:{data:records.filter(record=>matches(record,filter)).slice(0,count),error:null};
    }};}};},
    delete(){return {async eq(column,id){
     assert.equal(column,'id');calls.push(['delete',id]);
     const error=await options.removeRow?.(id);if(error)return {error};
     const index=records.findIndex(record=>record.id===id);if(index>=0)records.splice(index,1);return {error:null};
    }};},
   };
  },
  storage:{from(bucket){assert.equal(bucket,'conversion-results');return {async remove(paths){
   assert.equal(paths.length,1);calls.push(['storage',paths[0]]);const error=await options.removeObject?.(paths[0]);
   if(error)return {error};objects.delete(paths[0]);return {data:[],error:null};
  }};}},
 };
 const handler=createCleanupHandler({
  getEnv:name=>environment[name],now:()=>time,
  createClient(url,key,config){
   calls.push(['client']);assert.equal(url,environment.SUPABASE_URL);assert.equal(key,role);assert.deepEqual(config,{auth:{persistSession:false}});
   if(options.createClient)options.createClient();return db;
  },
 });
 const request=({method='POST',header=secret}={})=>new Request('https://function.example.invalid/cleanup',{method,headers:header===null?{}:{'x-cleanup-secret':header}});
 return {handler,request,records,objects,calls};
}

for(const [name,options,requestOptions] of [
 ['wrong method',{}, {method:'GET'}],['missing header',{}, {header:null}],
 ['wrong header',{}, {header:'synthetic-invalid'}],['missing configured secret',{env:{CLEANUP_SECRET:undefined}},{}],
]){
 test(`access ${name}: 401 before client/query/delete`,async()=>{
  const f=fixture([row('a')],options);const response=await f.handler(f.request(requestOptions));
  assert.equal(response.status,401);assert.equal(await response.text(),'Unauthorized');assert.deepEqual(f.calls,[]);assert.equal(f.records.length,1);assert.equal(f.objects.size,1);
 });
}

test('empty authorized queue: server client without persisted session, 200 and zero counts',async()=>{
 const f=fixture();const response=await f.handler(f.request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{deleted:0,failed:0});
 assert.deepEqual(f.calls.map(call=>call[0]),['client','query']);assert.equal(f.calls[1][2],100);
});

test('ready boundary: expiry before/at/after now → delete first two, keep future and NULL expiry',async()=>{
 const f=fixture([row('before',{expires_at:iso(-1)}),row('at',{expires_at:iso(0)}),row('future',{expires_at:iso(1)}),row('null',{expires_at:null})]);
 const response=await f.handler(f.request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{deleted:2,failed:0});
 assert.deepEqual(f.records.map(item=>item.id),['future','null']);assert.equal(f.objects.size,2);
});

test('uploading boundary: older than/exactly/less than one hour → delete first two only',async()=>{
 const f=fixture([row('old',{status:'uploading',created_at:iso(-3600001)}),row('at',{status:'uploading',created_at:iso(-3600000)}),row('recent',{status:'uploading',created_at:iso(-3599999)}),row('unknown',{status:'other'})]);
 const response=await f.handler(f.request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{deleted:2,failed:0});assert.deepEqual(f.records.map(item=>item.id),['recent','unknown']);
});

test('retention is based on expires_at: old creation alone must not delete unexpired ready result',async()=>{
 const f=fixture([row('old-but-valid',{created_at:iso(-40*86400000),expires_at:iso(86400000)}),row('expired',{created_at:iso(-30*86400000),expires_at:iso(0)})]);
 const response=await f.handler(f.request());assert.deepEqual(await response.json(),{deleted:1,failed:0});assert.deepEqual(f.records.map(item=>item.id),['old-but-valid']);
});

test('delete order: Storage API first, then metadata by id; repeated empty cleanup is harmless',async()=>{
 const a=row('a'),b=row('b');const f=fixture([a,b]);await f.handler(f.request());
 assert.deepEqual(f.calls.filter(call=>['storage','delete'].includes(call[0])),[['storage',a.object_path],['delete','a'],['storage',b.object_path],['delete','b']]);
 assert.equal(f.objects.size,0);assert.equal(f.records.length,0);const second=await f.handler(f.request());assert.deepEqual(await second.json(),{deleted:0,failed:0});
});

test('batch limit: 101 expired rows → 100 then remaining 1 on next request',async()=>{
 const f=fixture(Array.from({length:101},(_,i)=>row(`result-${i}`)));
 const first=await f.handler(f.request());assert.deepEqual(await first.json(),{deleted:100,failed:0});assert.equal(f.records.length,1);
 const second=await f.handler(f.request());assert.deepEqual(await second.json(),{deleted:1,failed:0});assert.equal(f.records.length,0);assert.equal(f.objects.size,0);
});

test('query returns error: generic 500, nothing removed',async()=>{
 const f=fixture([row('a')],{queryError:Error('synthetic internal details')});const response=await f.handler(f.request());
 assert.equal(response.status,500);assert.equal(await response.text(),'Query failed');assert.equal(f.calls.filter(call=>call[0]==='storage'||call[0]==='delete').length,0);assert.equal(f.records.length,1);assert.equal(f.objects.size,1);
});

test('Storage returns error: keep its row/object, process next row; later retry succeeds',async()=>{
 let fail=true;const f=fixture([row('a'),row('b')],{removeObject:async path=>fail&&path.includes('/a/')?Error('synthetic storage failure'):null});
 const first=await f.handler(f.request());assert.equal(first.status,500);assert.deepEqual(await first.json(),{deleted:1,failed:1});
 assert.deepEqual(f.records.map(item=>item.id),['a']);assert.equal(f.objects.size,1);assert.ok(!f.calls.some(call=>call[0]==='delete'&&call[1]==='a'));
 fail=false;const second=await f.handler(f.request());assert.equal(second.status,200);assert.deepEqual(await second.json(),{deleted:1,failed:0});assert.equal(f.records.length,0);
});

test('metadata returns error: object gone, row remains; retry tolerates absent object and deletes row',async()=>{
 let fail=true;const f=fixture([row('a')],{removeRow:async()=>fail?Error('synthetic database failure'):null});
 const first=await f.handler(f.request());assert.equal(first.status,500);assert.deepEqual(await first.json(),{deleted:0,failed:1});assert.equal(f.records.length,1);assert.equal(f.objects.size,0);
 fail=false;const second=await f.handler(f.request());assert.equal(second.status,200);assert.deepEqual(await second.json(),{deleted:1,failed:0});assert.equal(f.records.length,0);
});

test('query throws: generic 500 response, no unhandled rejection or deletion',async()=>{
 const f=fixture([row('a')],{query:async()=>{throw Error('synthetic internal details');}});const response=await f.handler(f.request());
 assert.equal(response.status,500);assert.equal(await response.text(),'Query failed');assert.equal(f.records.length,1);assert.equal(f.objects.size,1);
});

for(const stage of ['storage','metadata']){
 test(`${stage} throws: failed row counted, next row processed, retry completes`,async()=>{
  let fail=true;const options=stage==='storage'?{removeObject:async path=>{if(fail&&path.includes('/a/'))throw Error('synthetic network exception');}}:{removeRow:async id=>{if(fail&&id==='a')throw Error('synthetic network exception');}};
  const f=fixture([row('a'),row('b')],options);const first=await f.handler(f.request());assert.equal(first.status,500);assert.deepEqual(await first.json(),{deleted:1,failed:1});assert.deepEqual(f.records.map(item=>item.id),['a']);
  if(stage==='storage')assert.ok(!f.calls.some(call=>call[0]==='delete'&&call[1]==='a'));
  fail=false;const second=await f.handler(f.request());assert.equal(second.status,200);assert.deepEqual(await second.json(),{deleted:1,failed:0});assert.equal(f.records.length,0);assert.equal(f.objects.size,0);
 });
}

test('client initialization throws: generic 500, no internal error details or deletion',async()=>{
 const f=fixture([row('a')],{createClient:()=>{throw Error('synthetic sensitive internal details');}});const response=await f.handler(f.request());
 assert.equal(response.status,500);assert.equal(await response.text(),'Cleanup failed');assert.equal(f.records.length,1);assert.equal(f.objects.size,1);
});
