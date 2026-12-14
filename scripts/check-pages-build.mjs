// Verify the actual Vite artifact for https://png-pdf.github.io/ux/.
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
const root=new URL('../dist/',import.meta.url);
const html=await readFile(new URL('index.html',root),'utf8');
const assets=[...html.matchAll(/(?:src|href)="([^"]+)"/g)]
 .map(match=>match[1]).filter(value=>value.startsWith('/')&&value.includes('/assets/'));
assert.ok(assets.length>0,'No built assets found in dist/index.html');
for(const asset of assets){
 assert.ok(asset.startsWith('/ux/assets/'),'Built assets must use /ux/assets/');
 const file=new URL(asset.slice('/ux/'.length),root);
 assert.ok(file.href.startsWith(root.href),'Asset must stay within dist');
 assert.ok((await stat(file)).isFile(),'Referenced asset must exist');
}
console.log(`Pages artifact OK: dist/index.html, ${assets.length} existing assets under /ux/assets/.`);
