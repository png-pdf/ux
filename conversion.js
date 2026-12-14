import {PDFDocument,rgb} from 'pdf-lib';
import {zipSync} from 'fflate';

export async function inspect(file,decode=createImageBitmap){
 const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());
 if(![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))throw Error('Это не PNG-файл');
 let bitmap;try{bitmap=await decode(file);}catch{throw Error('PNG повреждён или не может быть прочитан');}
 const size={width:bitmap.width,height:bitmap.height};bitmap.close();return size;
}

// Hooks keep React state and browser scheduling outside the conversion itself.
export async function createResult(items,mode,{onProgress=()=>{},onPacking=()=>{}}={}){
 const merged=mode==='merged'?await PDFDocument.create():null;const entries=Object.create(null);
 for(let i=0;i<items.length;i++){
  const pdf=merged||await PDFDocument.create();
  try{const image=await pdf.embedPng(await items[i].file.arrayBuffer());const page=pdf.addPage([image.width,image.height]);page.drawRectangle({x:0,y:0,width:image.width,height:image.height,color:rgb(1,1,1)});page.drawImage(image,{x:0,y:0,width:image.width,height:image.height});}
  catch{throw Error(`Не удалось обработать «${items[i].file.name}». Возможно, файл повреждён или недостаточно памяти.`);}
  if(!merged){const base=items[i].file.name.replace(/\.png$/i,'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')||'image';entries[`${String(i+1).padStart(2,'0')}-${base}.pdf`]=await pdf.save();}
  await onProgress(i+1,items.length);
 }
 await onPacking();
 return {
  name:merged?'images.pdf':'images-pdf.zip',
  type:merged?'application/pdf':'application/zip',
  bytes:merged?await merged.save():zipSync(entries,{level:0}),
 };
}
