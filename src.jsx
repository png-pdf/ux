import React,{useCallback,useEffect,useRef,useState} from 'react';
import {inspect,createResult} from './conversion.js';
import {createTheme,Paper,Button,FileButton,Radio,Progress,Loader,Alert,Title,Text,Image,Stack,Group} from '@mantine/core';
import '@mantine/core/styles.css';
import './style.css';
import {CloudAccount} from './CloudAccount.jsx';
import {saveCloudResult} from './cloud.js';
export const theme=createTheme({fontFamily:'Arial, sans-serif',defaultRadius:0,headings:{fontFamily:'Arial, sans-serif',fontWeight:'400'},spacing:{xs:'4px',sm:'8px',md:'16px',lg:'24px',xl:'32px'},components:{Button:Button.extend({defaultProps:{variant:'filled',radius:'xl',color:'dark'}}),Paper:Paper.extend({defaultProps:{withBorder:true,shadow:'none'}})}});
function readMode(){try{const value=localStorage.getItem('png-pdf-mode');return value==='separate'?'separate':'merged';}catch{return 'merged';}}
const pause=()=>new Promise(r=>setTimeout(r,0));
function download(bytes,name,type){const url=URL.createObjectURL(new Blob([bytes],{type}));try{const a=document.createElement('a');a.href=url;a.download=name;a.click();}catch(error){URL.revokeObjectURL(url);throw error;}setTimeout(()=>URL.revokeObjectURL(url),60000);}
export function App(){
 const [user,setUser]=useState(null),[revision,setRevision]=useState(0),[pendingResult,setPendingResult]=useState(null);
 const activeUser=useRef(null);
 const changeUser=useCallback(next=>{activeUser.current=next?.id||null;setUser(next);},[]);
 const [items,setItems]=useState([]),[mode,setMode]=useState(readMode),[phase,setPhase]=useState('idle');
 const [uploadStatus,setUploadStatus]=useState(''),[uploadErrors,setUploadErrors]=useState([]),[status,setStatus]=useState(''),[errors,setErrors]=useState([]);
 const [progress,setProgress]=useState(0),[check,setCheck]=useState({current:0,total:0}),[drag,setDrag]=useState(false);
 const resetInput=useRef(null),lock=useRef(false),urls=useRef(new Set()),mounted=useRef(false);const busy=phase!=='idle';
 useEffect(()=>{try{localStorage.setItem('png-pdf-mode',mode);}catch{}},[mode]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;urls.current.forEach(url=>URL.revokeObjectURL(url));urls.current.clear();};},[]);
 function clearMessages(){setStatus('');setErrors([]);setUploadStatus('');setUploadErrors([]);setProgress(0);}
 async function upload(files){
  if(lock.current||!files.length)return;lock.current=true;setPhase('checking');clearMessages();setCheck({current:0,total:files.length});
  const added=[],problems=[];let skipped=0;
  try{
   for(let i=0;i<files.length;i++){
    if(!mounted.current)return;
    if(items.length+added.length>=20){skipped=files.length-i;problems.push(`Из-за лимита 20 изображений пропущено файлов: ${skipped}. Удалите одно изображение, чтобы добавить другое.`);break;}
    const file=files[i];setCheck({current:i+1,total:files.length});await pause();
    if(!mounted.current)return;
    try{const size=await inspect(file);if(!mounted.current)return;const url=URL.createObjectURL(file);urls.current.add(url);added.push({id:crypto.randomUUID(),file,url,...size});}
    catch(error){problems.push(`${file.name}: ${error.message}.`);}
   }
   if(mounted.current){setItems(prev=>[...prev,...added]);setUploadErrors(problems);setUploadStatus(`Добавлено ${added.length} из ${files.length}. Отклонено: ${files.length-added.length-skipped}. Пропущено из-за лимита: ${skipped}.`);}
  }finally{lock.current=false;if(mounted.current){setPhase('idle');resetInput.current?.();}}
 }
 function remove(id){const item=items.find(x=>x.id===id);URL.revokeObjectURL(item.url);urls.current.delete(item.url);setItems(prev=>prev.filter(x=>x.id!==id));clearMessages();}
 function move(i,d){setItems(prev=>{const next=[...prev];[next[i],next[i+d]]=[next[i+d],next[i]];return next;});clearMessages();}
 function changeMode(value){setMode(value);clearMessages();}
 async function convert(){
  if(lock.current||!items.length)return;lock.current=true;clearMessages();setPhase('converting');setStatus('Создаём PDF…');
  try{
   const {name,type,bytes}=await createResult(items,mode,{
    onProgress:async(current,total)=>{if(!mounted.current)return;setProgress(current);setStatus(`Обработано ${current} из ${total}.`);await pause();},
    onPacking:async()=>{if(!mounted.current)return;setPhase('packing');setStatus('Изображения обработаны. Подготавливаем файл для скачивания…');await pause();},
   });
   if(!mounted.current)return;
   download(bytes,name,type);
   setPendingResult(null);
   if(user){
    const result={requestId:crypto.randomUUID(),blob:new Blob([bytes],{type}),name,mode,imageCount:items.length,userId:user.id};
    setStatus('Файл передан браузеру. Сохраняем в аккаунте…');
    try{await saveCloudResult(result.blob,result.name,result.mode,result.imageCount,result.userId,result.requestId);if(activeUser.current===result.userId){setRevision(v=>v+1);setStatus(`Готово. ${name} сохранён в аккаунте и передан браузеру.`);}else setStatus('Аккаунт изменился. Файл передан браузеру; сохранение проверьте в исходном аккаунте.');}
    catch{setPendingResult(result);setErrors(['Облачное сохранение не подтверждено. Локальная копия доступна; изображения и результат сохранены в памяти.']);setStatus('Повторите сохранение после восстановления соединения.');}
   }else setStatus(`Готово. ${name} передан браузеру для скачивания.`);
  }catch(error){setErrors([`${error.message||'Не удалось создать PDF.'} Удалите часть изображений и повторите попытку.`]);setStatus('Обработка остановлена. Список изображений сохранён.');}
  finally{lock.current=false;if(mounted.current)setPhase('idle');}
 }
 async function retrySave(){
  if(lock.current||!pendingResult||user?.id!==pendingResult.userId)return;
  lock.current=true;setPhase('packing');setErrors([]);setStatus('Повторяем сохранение в аккаунте…');
  try{await saveCloudResult(pendingResult.blob,pendingResult.name,pendingResult.mode,pendingResult.imageCount,pendingResult.userId,pendingResult.requestId);setPendingResult(null);if(activeUser.current===pendingResult.userId){setRevision(v=>v+1);setStatus('Готово. Файл сохранён в аккаунте.');}else setStatus('Аккаунт изменился. Сохранение проверьте в исходном аккаунте.');}
  catch{setErrors(['Сохранение не подтверждено. Результат остаётся в памяти — попробуйте снова.']);setStatus('Не удалось сохранить в аккаунте.');}
  finally{lock.current=false;setPhase('idle');}
 }
 return <main><Stack gap="lg"><CloudAccount user={user} onUser={changeUser} busy={busy} revision={revision} download={download}/><header><Title order={1} className="brand">PNG → PDF</Title><Text>Объедините изображения в PDF или сохраните каждое отдельно.</Text><Text className="muted">Исходные PNG обрабатываются в браузере. После входа готовые PDF/ZIP отправляются в ваше облачное хранилище.</Text></header>
 <Paper component="section" className={`drop ${drag?'active':''}`} onDragOver={e=>{e.preventDefault();if(!busy)setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);if(!busy)upload(Array.from(e.dataTransfer.files));}}>
 <Stack gap="md" align="center"><Text>{busy?'Загрузка временно недоступна — дождитесь завершения обработки':'Перетащите сюда PNG'}</Text><FileButton resetRef={resetInput} onChange={files=>upload(files)} accept="image/png,.png" multiple disabled={busy}>{props=><Button {...props} disabled={busy}>Выбрать PNG</Button>}</FileButton>
 <Text className="muted">{items.length?'Новые файлы добавятся к списку':'Можно выбрать несколько файлов'} • до 20 изображений</Text>
 {items.length===20&&<Text>20 из 20. Чтобы добавить другой файл, удалите один.</Text>}
 <div className="upload-feedback" role="status" aria-live="polite">{phase==='checking'?<><Text>Проверяем файл {check.current} из {check.total}…</Text><Progress aria-label="Проверка файлов" value={check.total?check.current/check.total*100:0}/></>:uploadStatus&&<Text>{uploadStatus}</Text>}</div>
 {uploadErrors.length>0&&<Alert role="alert" className="error-message">{uploadErrors.map((error,i)=><Text key={i}>{error}</Text>)}</Alert>}</Stack></Paper>
 <Paper component="section" className={!items.length?'empty-section':''}><Title order={2}>Изображения <Text component="span" className="muted">{items.length} / 20</Text></Title>{!items.length?<Text className="muted">Пока нет изображений.</Text>:<ol className="files">{items.map((item,i)=><li key={item.id}><Text component="span" className="number" aria-label={`Изображение ${i+1}`}>{i+1}.</Text><Image src={item.url} alt="" w={68} h={68} fit="contain" radius={4}/><div className="info"><Text fw={600} size="sm">{item.file.name}</Text><Text className="muted">{item.width} × {item.height} пикселей</Text></div><Group gap="sm" className="actions"><Button disabled={busy||i===0} onClick={()=>move(i,-1)} aria-label={`Выше: ${item.file.name}`}>Выше</Button><Button disabled={busy||i===items.length-1} onClick={()=>move(i,1)} aria-label={`Ниже: ${item.file.name}`}>Ниже</Button><Button disabled={busy} onClick={()=>remove(item.id)} aria-label={`Удалить: ${item.file.name}`}>Удалить</Button></Group></li>)}</ol>}</Paper>
 <Paper component="section"><Stack gap="md"><Radio.Group label="Режим конвертации" value={mode} onChange={changeMode}><Stack gap="md" mt="md"><Radio disabled={busy} value="merged" label={<>Один PDF <Text component="span" className="muted">— каждое изображение на своей странице</Text></>}/><Radio disabled={busy} value="separate" label={<>Отдельные PDF <Text component="span" className="muted">— скачать одним ZIP-архивом</Text></>}/></Stack></Radio.Group><Text className="muted">Страницы по размеру изображений, без полей и обрезки. Прозрачность заменяется белым фоном.</Text>
 <Button className="primary" variant="filled" disabled={busy||!items.length} onClick={convert}>{phase==='checking'?'Проверка файлов…':phase==='converting'?'Создаём PDF…':phase==='packing'?'Подготовка скачивания…':mode==='merged'?'Скачать PDF':'Скачать ZIP'}</Button>{!items.length&&<Text className="muted">Добавьте хотя бы одно PNG.</Text>}
 <div role="status" aria-live="polite">{status&&(status.startsWith('Готово.')?<Alert className="success-message">{status}</Alert>:<Group gap="sm">{phase==='packing'&&<Loader size="sm" color="#20211E"/>}<Text>{status}</Text></Group>)}{phase==='converting'&&<Progress aria-label="Создание PDF" value={progress/items.length*100}/>}</div>{errors.length>0&&<Alert role="alert" className="error-message">{errors.map((error,i)=><Text key={i}>{error}</Text>)}</Alert>}</Stack></Paper>
 {pendingResult&&<Paper component="section"><Text>Не подтверждено сохранение {pendingResult.name}. Повторная попытка сохраняет этот результат, даже если список PNG изменён. Обновление страницы очистит несохранённую копию.</Text><Button disabled={busy||user?.id!==pendingResult.userId} onClick={retrySave}>Повторить сохранение</Button>{user?.id!==pendingResult.userId&&<Text>Для повторной попытки войдите в исходный аккаунт.</Text>}</Paper>}
 <Text component="footer" className="muted">После обновления или закрытия страницы список очищается.</Text></Stack></main>;
}
