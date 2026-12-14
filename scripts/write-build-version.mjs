// Public release metadata only. No configuration or credentials are included.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const commit=process.env.GITHUB_SHA;
assert.match(commit||'',/^[a-f0-9]{40}$/,'GITHUB_SHA must be a complete commit ID');
await writeFile(new URL('../dist/version.json',import.meta.url),
 JSON.stringify({commit,builtAt:new Date().toISOString()},null,2)+'\n');
console.log('Public version.json written for this commit.');
