import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument,PDFDict,PDFName,decodePDFRawStream} from 'pdf-lib';
import {unzipSync,zlibSync} from 'fflate';
import {createResult,inspect} from '../conversion.js';

// Small synthetic RGB PNGs, generated in memory without personal files.
function crc32(bytes){
 let crc=0xffffffff;
 for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 return (crc^0xffffffff)>>>0;
}
function chunk(type,data){
 const body=Buffer.concat([Buffer.from(type),data]);
 const length=Buffer.alloc(4),crc=Buffer.alloc(4);
 length.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(body));
 return Buffer.concat([length,body,crc]);
}
function png(name,width,height,color){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
 const pixels=Buffer.alloc(height*(1+width*3));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixels.set(color,y*(1+width*3)+1+x*3);
 return {file:new File([Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlibSync(pixels)),chunk('IEND',Buffer.alloc(0))])],name,{type:'image/png'})};
}
const red=png('same.png',2,3,[255,0,0]),blue=png('same.png',4,1,[0,0,255]);
function firstPixel(page){
 const images=page.node.Resources().lookup(PDFName.of('XObject'),PDFDict);
 const image=images.lookup(images.keys()[0]);
 return [...decodePDFRawStream(image).decode().slice(0,3)];
}

test('merged: blue 4×1 then red 2×3 → two readable pages with matching sizes and pixels',async()=>{
 const result=await createResult([blue,red],'merged');
 assert.equal(result.name,'images.pdf');assert.equal(result.type,'application/pdf');
 const pdf=await PDFDocument.load(result.bytes);
 assert.equal(pdf.getPageCount(),2);
 assert.deepEqual(pdf.getPages().map(p=>p.getSize()),[{width:4,height:1},{width:2,height:3}]);
 assert.deepEqual(pdf.getPages().map(firstPixel),[[0,0,255],[255,0,0]]);
});

test('separate: duplicate and unsafe names → unique safe ZIP entries, each a readable one-page PDF',async()=>{
 const unsafe=png('../bad:photo.PNG',1,2,[0,255,0]);
 const result=await createResult([red,blue,unsafe],'separate');
 assert.equal(result.name,'images-pdf.zip');assert.equal(result.type,'application/zip');
 const entries=unzipSync(result.bytes);
 assert.deepEqual(Object.keys(entries),['01-same.pdf','02-same.pdf','03-.._bad_photo.pdf']);
 const sizes=[],colors=[];
 for(const bytes of Object.values(entries)){
  const pdf=await PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),1);
  sizes.push(pdf.getPage(0).getSize());colors.push(firstPixel(pdf.getPage(0)));
 }
 assert.deepEqual(sizes,[{width:2,height:3},{width:4,height:1},{width:1,height:2}]);
 assert.deepEqual(colors,[[255,0,0],[0,0,255],[0,255,0]]);
});

test('inspect: valid PNG → decoded dimensions and closed bitmap',async()=>{
 let closed=0;
 const size=await inspect(red.file,async file=>{assert.equal(file,red.file);return {width:2,height:3,close(){closed++;}};});
 assert.deepEqual(size,{width:2,height:3});assert.equal(closed,1);
});

for(const [name,bytes] of [['renamed JPEG',[255,216,255,224,0,0,0,0]],['truncated signature',[137,80,78]]]){
 test(`inspect: ${name} → PNG error before decoder`,async()=>{
  let decoded=false;
  await assert.rejects(inspect(new File([new Uint8Array(bytes)],'fake.png'),async()=>{decoded=true;}),/Это не PNG-файл/);
  assert.equal(decoded,false);
 });
}

test('inspect: PNG signature but decoder failure → damaged PNG error',async()=>{
 const broken=new File([new Uint8Array([137,80,78,71,13,10,26,10])],'broken.png');
 await assert.rejects(inspect(broken,async()=>{throw Error('decode failed');}),/PNG повреждён или не может быть прочитан/);
});
