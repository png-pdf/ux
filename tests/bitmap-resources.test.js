import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspect} from '../conversion.js';

test('20 inspections with one decode failure: each created bitmap closed exactly once',async()=>{
 const file=new File([new Uint8Array([137,80,78,71,13,10,26,10])],'synthetic.png');
 const bitmaps=[];let decoded=0;
 const decode=async()=>{
  if(decoded++===10)throw Error('synthetic decode failure');
  const bitmap={width:2,height:3,closed:0,close(){this.closed++;}};bitmaps.push(bitmap);return bitmap;
 };
 for(let i=0;i<20;i++){
  if(i===10)await assert.rejects(inspect(file,decode),/PNG повреждён/);
  else assert.deepEqual(await inspect(file,decode),{width:2,height:3});
 }
 assert.equal(decoded,20);assert.equal(bitmaps.length,19);assert.ok(bitmaps.every(bitmap=>bitmap.closed===1));
});
