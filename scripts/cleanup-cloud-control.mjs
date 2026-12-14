// Local control only; never accepts or prints project credentials.
import assert from 'node:assert/strict';
const action=process.argv[2];assert.ok(['check','cleanup'].includes(action));
const origin='http://127.0.0.1:55340';
const page=await(await fetch(origin)).text();
const token=page.match(/name="token" value="([^"]+)/)?.[1];assert.ok(token);
const response=await fetch(`${origin}/${action}`,{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token})});
const output=await response.text();console.log(output.match(/<pre>([\s\S]*?)<\/pre>/)?.[1]||output);
assert.equal(response.status,200);
