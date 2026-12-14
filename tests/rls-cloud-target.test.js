import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateCloudTarget,TEST_PROJECT_REF,TEST_PROJECT_URL} from '../scripts/rls-cloud-target.mjs';
const config=()=>({ref:TEST_PROJECT_REF,url:TEST_PROJECT_URL,anon:`sb_publishable_${crypto.randomUUID()}`,service:`sb_secret_${crypto.randomUUID()}`});
test('cloud guard accepts only confirmed dedicated test project',()=>assert.equal(validateCloudTarget(config()).url,TEST_PROJECT_URL));
for(const [name,change] of [
 ['working project',{url:'https://gpvkazkxxghgxnklgczt.supabase.co'}],
 ['unknown project',{url:'https://other.example.invalid'}],
 ['wrong project ref',{ref:'different-project'}],
 ['missing server key',{service:''}],
 ['HTTP instead of HTTPS',{url:TEST_PROJECT_URL.replace('https:','http:')}],
 ['URL credentials',{url:TEST_PROJECT_URL.replace('https://','https://synthetic@')}],
])test(`cloud guard refuses ${name}`,()=>assert.throws(()=>validateCloudTarget({...config(),...change})));
