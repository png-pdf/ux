import React,{useEffect,useState} from 'react';
import {Alert,Button,Group,Paper,Text,Title} from '@mantine/core';
import {supabase,authCallback,listCloudResults,downloadCloudResult} from './cloud.js';
import {AuthDialog,rememberRecovery,hasRecovery,rememberInvite,hasInvite} from './AuthDialog.jsx';
export function CloudAccount({user,onUser,busy,revision,download}){
 const [checking,setChecking]=useState(!!supabase),[opened,setOpened]=useState(false),[mode,setMode]=useState('login'),[working,setWorking]=useState(false),[files,setFiles]=useState([]),[loading,setLoading]=useState(false),[listError,setListError]=useState(''),[notice,setNotice]=useState('');
 const [linkError,setLinkError]=useState('');
 useEffect(()=>{
  if(!supabase)return;
  let alive=true;
  const inviteReturn=authCallback.type==='invite'||authCallback.requested==='invite';
  const signupReturn=authCallback.type==='signup'||authCallback.requested==='signup';
  const returning=signupReturn||inviteReturn||authCallback.type==='recovery'||authCallback.requested==='recovery';
  function setup(id,invite=false){
   if(invite){rememberRecovery(null);rememberInvite(id);}else{rememberInvite(null);rememberRecovery(id);}
   setLinkError('');setMode(invite?'invite':'reset');setOpened(true);
  }
  function cleanCallback(){if(returning||authCallback.hasError)window.history.replaceState(null,'',window.location.pathname);}
  function invalidLink(){
   setLinkError(signupReturn?'Ссылка подтверждения недействительна или истекла. Попробуйте войти, зарегистрироваться повторно или восстановить пароль.':inviteReturn?'Приглашение недействительно или истекло. Попросите владельца приложения прислать новую ссылку.':'Ссылка недействительна или истекла. Запросите новое письмо для восстановления.');
   setMode(signupReturn?'signup':inviteReturn?'invite-info':'forgot');setOpened(true);cleanCallback();
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(!alive)return;
   onUser(session?.user||null);setChecking(false);
   if(event==='PASSWORD_RECOVERY'&&session?.user){setup(session.user.id);cleanCallback();}
   if(event==='SIGNED_OUT'){rememberRecovery(null);rememberInvite(null);setOpened(false);}
  });
  async function restore(){
   const {error:initError}=await supabase.auth.initialize();
   const {data,error}=await supabase.auth.getSession();
   if(!alive)return;
   onUser(data.session?.user||null);
   if(initError||error||authCallback.hasError){if(returning||authCallback.hasError)invalidLink();else setNotice('Не удалось проверить вход. Обновите страницу.');}
   else{
    const id=data.session?.user?.id;
    // initialize() validates the callback session. A query parameter alone cannot start setup.
    if(signupReturn){
     if(authCallback.type==='signup'&&authCallback.hasTokens&&id){setNotice('Почта подтверждена. Вы вошли в аккаунт.');setLinkError('');setOpened(false);cleanCallback();}
     else invalidLink();
    }
    else if(returning&&authCallback.hasTokens&&id&&(authCallback.type==='invite'||authCallback.type==='recovery')){setup(id,authCallback.type==='invite');cleanCallback();}
    else if(returning)invalidLink();
    else if(hasInvite(id))setup(id,true);
    else if(hasRecovery(id))setup(id);
   }
   setChecking(false);
  }
  restore().catch(()=>{if(alive){setNotice('Не удалось проверить вход. Обновите страницу.');setChecking(false);}});
  return()=>{alive=false;subscription.unsubscribe();};
 },[onUser]);
 useEffect(()=>{let alive=true;setFiles([]);setListError('');if(!user)return;setLoading(true);listCloudResults().then(data=>{if(alive)setFiles(data);}).catch(()=>{if(alive)setListError('Не удалось загрузить файлы. Проверьте сеть и обновите страницу.');}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[user?.id,revision]);
 async function logout(){setWorking(true);setNotice('');try{const {error}=await supabase.auth.signOut({scope:'local'});if(error)throw error;onUser(null);setFiles([]);setNotice('Вы вышли на этом устройстве. Облачные файлы сохранены.');}catch{setNotice('Не удалось выйти. Проверьте сеть и повторите.');}finally{setWorking(false);}}
 async function getFile(file){setWorking(true);setListError('');try{download(await downloadCloudResult(file),file.name,file.mime_type);}catch{setListError('Не удалось скачать файл: он мог истечь или сеть недоступна. Обновите список.');}finally{setWorking(false);}}
 return <><Group justify="space-between"><Text size="sm">{checking?'Проверяем вход…':user?user.email:'Гостевой режим'}</Text><Button disabled={!supabase||busy||working||checking} onClick={user?logout:()=>{setMode('login');setOpened(true);}}>{working?'Подождите…':user?'Выйти':'Войти'}</Button></Group>{!supabase&&<Text className="muted">Облачный вход ещё не настроен. Конвертер доступен без входа.</Text>}<Text className="muted">Исходные PNG обрабатываются локально. После входа PDF/ZIP сохраняются в аккаунте на 30 суток, до 100 МБ на файл.</Text>{notice&&<Text role="status">{notice}</Text>}
 <AuthDialog opened={opened} onClose={()=>setOpened(false)} mode={mode} setMode={value=>{setLinkError('');setMode(value);}} busy={busy} onNotice={setNotice} linkError={linkError}/>
 {user&&<Paper component="section"><Title order={2}>Созданные файлы</Title><Text className="muted">Файлы доступны только вам. Через 30 суток доступ закрывается, копии удаляются автоматически.</Text>{loading?<Text role="status">Загружаем список…</Text>:listError?<Alert role="alert" className="error-message">{listError}</Alert>:!files.length?<Text>Пока нет созданных файлов.</Text>:<ul className="saved-files">{files.map(file=><li key={file.id}><div className="info"><Text fw={600}>{file.name}</Text><Text className="muted">{new Date(file.created_at).toLocaleString('ru-RU')} · {file.size_bytes.toLocaleString('ru-RU')} байт</Text><Text className="muted">Хранится до {new Date(file.expires_at).toLocaleString('ru-RU')}</Text></div><Button disabled={working||busy} onClick={()=>getFile(file)}>Скачать</Button></li>)}</ul>}</Paper>}</>;
}
