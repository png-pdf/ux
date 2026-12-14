import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateLocalStatus} from '../scripts/rls-local.mjs';
const status=()=>({API_URL:'http://127.0.0.1:55321',DB_URL:'postgresql://127.0.0.1:55322/postgres',ANON_KEY:crypto.randomUUID(),SERVICE_ROLE_KEY:crypto.randomUUID()});

test('RLS guard: accepts only dedicated loopback endpoints',()=>{
 const data=status();assert.equal(validateLocalStatus(data).url,'http://127.0.0.1:55321');
});
for(const [name,changes] of [
 ['remote API',{API_URL:'https://project.example.invalid'}],
 ['default local stack',{API_URL:'http://127.0.0.1:54321'}],
 ['remote database',{DB_URL:'postgresql://remote.example.invalid:55322/postgres'}],
 ['URL credentials',{API_URL:'http://synthetic@127.0.0.1:55321'}],
 ['missing admin key',{SERVICE_ROLE_KEY:''}],
]){
 test(`RLS guard refuses ${name} before any network call`,()=>assert.throws(()=>validateLocalStatus({...status(),...changes})));
}
