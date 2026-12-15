import React,{useEffect,useState} from 'react';
import {Alert,Button,Group,Modal,PasswordInput,Stack,Text,TextInput} from '@mantine/core';
import {supabase} from './cloud.js';

export const recoveryKey='png-pdf-password-recovery';
export function rememberRecovery(id){try{if(id)sessionStorage.setItem(recoveryKey,id);else sessionStorage.removeItem(recoveryKey);}catch{/* Recovery still works until refresh. */}}
export function hasRecovery(id){try{return !!id&&sessionStorage.getItem(recoveryKey)===id;}catch{return false;}}
export function rememberInvite(id){try{if(id)sessionStorage.setItem('png-pdf-invite-setup',id);else sessionStorage.removeItem('png-pdf-invite-setup');}catch{/* UI marker only, never an authorization grant. */}}
export function hasInvite(id){try{return !!id&&sessionStorage.getItem('png-pdf-invite-setup')===id;}catch{return false;}}
export function AuthDialog({opened,onClose,mode,setMode,busy,onNotice,linkError=''}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState('');
 const [working,setWorking]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 useEffect(()=>{setPassword('');setConfirmation('');setError('');setMessage('');},[mode,opened]);
 const invite=mode==='invite',info=mode==='invite-info',reset=mode==='reset'||invite,forgot=mode==='forgot',signup=mode==='signup',confirmPassword=reset||signup;
 const title=signup?'Регистрация по email':invite?'Завершение регистрации':info?'Регистрация по приглашению':reset?'Новый пароль':forgot?'Восстановление пароля':'Вход по email и паролю';
 async function submit(event){
  event.preventDefault();if(working||busy||!supabase)return;
  setError('');setMessage('');
  if(confirmPassword&&(password.length<8||password!==confirmation)){setError(password.length<8?'Пароль должен содержать не менее 8 символов.':'Пароли не совпадают.');return;}
  setWorking(true);
  try{
   if(signup){
    const emailRedirectTo=new URL(`${import.meta.env.BASE_URL}?auth=signup`,window.location.origin).href;
    const {data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{emailRedirectTo}});
    if(error)throw error;
    if(data?.session){await supabase.auth.signOut({scope:'local'});throw Error('Email confirmation not enabled');}
    setPassword('');setConfirmation('');
    setMessage('Если регистрация доступна для этого адреса, вы получите письмо для подтверждения. Проверьте почту и папку «Спам», затем откройте ссылку.');
   }else if(forgot){
    const redirectTo=new URL(`${import.meta.env.BASE_URL}?auth=recovery`,window.location.origin).href;
    const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo});
    if(error)throw error;
    setMessage('Если аккаунт с этим email существует, вы получите письмо со ссылкой для восстановления. Проверьте также папку «Спам».');
   }else if(reset){
    const {error}=await supabase.auth.updateUser({password});if(error)throw error;
    rememberRecovery(null);rememberInvite(null);setPassword('');setConfirmation('');onNotice(invite?'Регистрация завершена. Вы вошли в аккаунт.':'Пароль изменён. Вы вошли в аккаунт.');onClose();
   }else{
    const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
    if(error||!data.session)throw error||Error('No session');
    setPassword('');onNotice('Вы вошли.');onClose();
   }
  }catch(error){
   if(!reset&&!forgot){setPassword('');setConfirmation('');}
   if(error?.status===429)setError('Слишком много попыток. Подождите и повторите позже.');
   else if(signup)setError('Не удалось зарегистрироваться. Проверьте соединение и требования к паролю, затем повторите. Если аккаунт уже есть, войдите или восстановите пароль.');
   else if(invite)setError('Не удалось завершить регистрацию. Проверьте требования к паролю и соединение. Если ссылка истекла, обратитесь к владельцу приложения.');
   else if(reset)setError('Не удалось изменить пароль. Проверьте требования к паролю и соединение. Если ссылка истекла, запросите новую.');
   else if(forgot)setError('Не удалось отправить запрос. Проверьте email и соединение, затем повторите.');
   else setError('Не удалось войти. Проверьте email и пароль, подтверждение почты и соединение.');
  }finally{setWorking(false);}
 }
 function close(){if(working)return;onClose();}
 return <Modal opened={opened} onClose={close} title={title} centered closeOnEscape={!working} closeOnClickOutside={!working} withCloseButton={!working}>
  <Stack gap="md">
   {linkError&&<Alert role="alert" className="error-message">{linkError}</Alert>}
   <Text>{signup?'Укажите email и придумайте пароль не менее 8 символов. Для завершения регистрации подтвердите почту по ссылке из письма.':info?'Аккаунт создаётся по приглашению владельца приложения. Откройте ссылку из письма и задайте пароль. Если письмо не пришло или ссылка истекла, обратитесь к владельцу. Конвертер доступен без регистрации.':invite?'Приглашение принято. Задайте пароль: не менее 8 символов.':reset?'Задайте новый пароль: не менее 8 символов.':forgot?'Введите email аккаунта. Мы отправим ссылку для создания нового пароля.':'Введите email и пароль своего аккаунта. Если аккаунта нет, зарегистрируйтесь.'}</Text>
   {!info&&<form onSubmit={submit}><Stack gap="md">
    {!reset&&<TextInput label="Email" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.currentTarget.value)} disabled={working}/>}
    {!forgot&&<PasswordInput label={confirmPassword?'Новый пароль':'Пароль'} autoComplete={confirmPassword?'new-password':'current-password'} required minLength={confirmPassword?8:undefined} value={password} onChange={e=>setPassword(e.currentTarget.value)} disabled={working}/>}
    {confirmPassword&&<PasswordInput label="Повторите пароль" autoComplete="new-password" required value={confirmation} onChange={e=>setConfirmation(e.currentTarget.value)} disabled={working}/>}
    {error&&<Alert role="alert" className="error-message">{error}</Alert>}
    {message&&<Alert role="status" className="success-message">{message}</Alert>}
    <Button type="submit" disabled={working||busy||(confirmPassword?!password||!confirmation|| (signup&&!email.trim()):!email.trim()||(!forgot&&!password))}>{working?'Подождите…':signup?'Зарегистрироваться':invite?'Завершить регистрацию':reset?'Сохранить пароль':forgot?'Отправить ссылку':'Войти'}</Button>
   </Stack></form>}
   <Group>{mode==='login'?<><Button disabled={working||busy} onClick={()=>setMode('forgot')}>Забыли пароль?</Button><Button disabled={working||busy} onClick={()=>setMode('signup')}>Зарегистрироваться</Button></>:<Button disabled={working||busy} onClick={()=>setMode('login')}>Вернуться ко входу</Button>}</Group>
  </Stack>
 </Modal>;
}
