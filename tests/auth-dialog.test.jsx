import React,{useState} from 'react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MantineProvider} from '@mantine/core';
const api=vi.hoisted(()=>({login:vi.fn(),reset:vi.fn(),update:vi.fn(),signup:vi.fn(),signOut:vi.fn()}));
vi.mock('../cloud.js',()=>({supabase:{auth:{signInWithPassword:api.login,resetPasswordForEmail:api.reset,updateUser:api.update,signUp:api.signup,signOut:api.signOut}}}));
import {AuthDialog} from '../AuthDialog.jsx';

const email='person@example.invalid';
// Synthetic input generated per action, never a real credential or logged value.
const password=(length=12)=>crypto.randomUUID().replaceAll('-','').slice(0,length);
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return {promise,resolve};};
function Dialog({initial='login',notice}){
 const [opened,setOpened]=useState(true),[mode,setMode]=useState(initial);
 return <><button onClick={()=>setOpened(true)}>Open test dialog</button><AuthDialog opened={opened} onClose={()=>setOpened(false)} mode={mode} setMode={setMode} busy={false} onNotice={notice}/></>;
}
const open=(mode='login')=>{const notice=vi.fn();render(<MantineProvider env="test"><Dialog initial={mode} notice={notice}/></MantineProvider>);return notice;};
const field=label=>screen.getByLabelText(new RegExp(`^${label}\\s*\\*?$`),{selector:'input'});
beforeEach(()=>{
 api.login.mockReset().mockResolvedValue({data:{session:{user:{id:'synthetic-user'}}},error:null});api.reset.mockReset().mockResolvedValue({error:null});api.update.mockReset().mockResolvedValue({error:null});
 api.signup.mockReset().mockResolvedValue({data:{session:null},error:null});api.signOut.mockReset().mockResolvedValue({error:null});
 sessionStorage.clear();localStorage.clear();window.history.replaceState(null,'','/ux/');
 vi.stubGlobal('fetch',()=>{throw Error('Network forbidden in local auth tests');});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});
async function loginFields(){await userEvent.type(field('Email'),email);await userEvent.type(field('Пароль'),password());}
async function newPassword(value=password(8),confirm=value){await userEvent.type(field('Новый пароль'),value);await userEvent.type(field('Повторите пароль'),confirm);}

test('login: waits for response, blocks duplicate submit and Escape, then confirms and clears password',async()=>{
 const gate=deferred();api.login.mockReturnValueOnce(gate.promise);const notice=open();
 expect(screen.getByRole('button',{name:'Войти',exact:true}).disabled).toBe(true);await loginFields();
 await userEvent.click(screen.getByRole('button',{name:'Войти',exact:true}));
 expect(field('Email').disabled).toBe(true);expect(field('Пароль').disabled).toBe(true);expect(notice).not.toHaveBeenCalled();
 fireEvent.submit(field('Email').closest('form'));await userEvent.keyboard('{Escape}');expect(screen.getByRole('dialog')).toBeTruthy();expect(api.login).toHaveBeenCalledTimes(1);
 expect(api.login.mock.calls[0][0].email).toBe(email);expect(api.login.mock.calls[0][0].password.length).toBe(12);
 await act(async()=>gate.resolve({data:{session:{user:{id:'synthetic-user'}}},error:null}));expect(notice).toHaveBeenCalledWith('Вы вошли.');
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());await userEvent.click(screen.getByText('Open test dialog'));expect(field('Пароль').value==='').toBe(true);
});

test('login error: email retained, password cleared, retry succeeds',async()=>{
 api.login.mockResolvedValueOnce({data:{session:null},error:{status:400}});const notice=open();await loginFields();
 await userEvent.click(screen.getByRole('button',{name:'Войти',exact:true}));await screen.findByText(/Не удалось войти/);
 expect(field('Email').value).toBe(email);expect(field('Пароль').value==='').toBe(true);expect(notice).not.toHaveBeenCalled();
 await userEvent.type(field('Пароль'),password());await userEvent.click(screen.getByRole('button',{name:'Войти',exact:true}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Вы вошли.'));
});

test('login 429: wait message, no success, entered password cleared after attempt',async()=>{
 api.login.mockResolvedValueOnce({data:{session:null},error:{status:429}});const notice=open();await loginFields();
 await userEvent.click(screen.getByRole('button',{name:'Войти',exact:true}));await screen.findByText(/Слишком много попыток/);
 expect(notice).not.toHaveBeenCalled();expect(field('Email').value).toBe(email);expect(field('Пароль').value==='').toBe(true);
});

for(const base of ['/','/ux/']){
 test(`forgot: BASE_URL=${base} → matching recovery URL and neutral notice only after response`,async()=>{
  vi.stubEnv('BASE_URL',base);const gate=deferred();api.reset.mockReturnValueOnce(gate.promise);open('forgot');await userEvent.type(field('Email'),email);
  await userEvent.click(screen.getByRole('button',{name:'Отправить ссылку'}));expect(screen.queryByText(/Если аккаунт с этим email существует/)).toBeNull();
  expect(api.reset).toHaveBeenCalledWith(email,{redirectTo:new URL(`${base}?auth=recovery`,window.location.origin).href});
  await act(async()=>gate.resolve({error:null}));await screen.findByText(/Если аккаунт с этим email существует/);
 });
}

test('forgot error: retains email and allows another request without claiming mail delivered',async()=>{
 api.reset.mockResolvedValueOnce({error:Error('synthetic offline')});open('forgot');await userEvent.type(field('Email'),email);await userEvent.click(screen.getByRole('button',{name:'Отправить ссылку'}));
 await screen.findByText(/Не удалось отправить запрос/);expect(field('Email').value).toBe(email);expect(screen.queryByText(/Если аккаунт с этим email существует/)).toBeNull();
 await userEvent.click(screen.getByRole('button',{name:'Отправить ссылку'}));await screen.findByText(/Если аккаунт с этим email существует/);expect(api.reset).toHaveBeenCalledTimes(2);
});

for(const mode of ['invite','reset']){
 test(`${mode} validation: short or mismatching password → no updateUser`,async()=>{
  open(mode);const short=password(7);await newPassword(short);
  const submit=screen.getByRole('button',{name:mode==='invite'?'Завершить регистрацию':'Сохранить пароль'});
  await userEvent.click(submit);expect(field('Новый пароль').validity.tooShort||field('Новый пароль').value.length<8).toBe(true);
  // Verify the handler also rejects an explicit form submission.
  fireEvent.submit(field('Новый пароль').closest('form'));await screen.findByText('Пароль должен содержать не менее 8 символов.');expect(api.update).not.toHaveBeenCalled();
  await userEvent.clear(field('Новый пароль'));await userEvent.clear(field('Повторите пароль'));
  const value=password(8);await newPassword(value,`${value}x`);await userEvent.click(submit);
  await screen.findByText('Пароли не совпадают.');expect(api.update).not.toHaveBeenCalled();
 });

 test(`${mode} success: minimum 8 matching characters → wait, clear setup markers, confirm and close`,async()=>{
  sessionStorage.setItem('png-pdf-invite-setup','synthetic-user');sessionStorage.setItem('png-pdf-password-recovery','synthetic-user');
  const gate=deferred();api.update.mockReturnValueOnce(gate.promise);const notice=open(mode);await newPassword();
  await userEvent.click(screen.getByRole('button',{name:mode==='invite'?'Завершить регистрацию':'Сохранить пароль'}));
  expect(notice).not.toHaveBeenCalled();expect(field('Новый пароль').disabled).toBe(true);expect(api.update.mock.calls[0][0].password.length).toBe(8);
  await act(async()=>gate.resolve({error:null}));expect(notice).toHaveBeenCalledWith(mode==='invite'?'Регистрация завершена. Вы вошли в аккаунт.':'Пароль изменён. Вы вошли в аккаунт.');
  expect(sessionStorage.getItem('png-pdf-invite-setup')).toBeNull();expect(sessionStorage.getItem('png-pdf-password-recovery')).toBeNull();await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
 });
}

test('reset error: passwords and setup marker retained for retry, then cleared on success',async()=>{
 sessionStorage.setItem('png-pdf-password-recovery','synthetic-user');api.update.mockResolvedValueOnce({error:Error('synthetic offline')});const notice=open('reset');const value=password(8);await newPassword(value);
 await userEvent.click(screen.getByRole('button',{name:'Сохранить пароль'}));await screen.findByText(/Не удалось изменить пароль/);
 expect(field('Новый пароль').value===value).toBe(true);expect(field('Повторите пароль').value===value).toBe(true);expect(sessionStorage.getItem('png-pdf-password-recovery')).toBe('synthetic-user');expect(notice).not.toHaveBeenCalled();
 await userEvent.click(screen.getByRole('button',{name:'Сохранить пароль'}));await waitFor(()=>expect(notice).toHaveBeenCalledWith('Пароль изменён. Вы вошли в аккаунт.'));
 expect(sessionStorage.getItem('png-pdf-password-recovery')).toBeNull();
});

test('mode/close: invitation is info only; switching modes or closing clears login password',async()=>{
 open();await loginFields();await userEvent.click(screen.getByRole('button',{name:'Зарегистрироваться',exact:true}));
 expect(screen.getByText(/Укажите email и придумайте пароль/)).toBeTruthy();expect(field('Email')).toBeTruthy();
 await userEvent.click(screen.getByRole('button',{name:'Вернуться ко входу'}));expect(field('Пароль').value==='').toBe(true);
 await userEvent.type(field('Пароль'),password());await userEvent.keyboard('{Escape}');await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
 await userEvent.click(screen.getByText('Open test dialog'));expect(field('Пароль').value==='').toBe(true);expect(api.login).not.toHaveBeenCalled();expect(api.update).not.toHaveBeenCalled();
});

for(const base of ['/','/ux/'])test(`signup ${base}: wait for server, confirmation notice, no implicit login`,async()=>{
 vi.stubEnv('BASE_URL',base);const gate=deferred();api.signup.mockReturnValueOnce(gate.promise);const notice=open('signup');
 await userEvent.type(field('Email'),email);await newPassword();await userEvent.click(screen.getByRole('button',{name:'Зарегистрироваться',exact:true}));
 expect(api.signup.mock.calls[0][0].options.emailRedirectTo).toBe(new URL(base+'?auth=signup',window.location.origin).href);
 expect(screen.queryByText(/Если регистрация доступна/)).toBeNull();fireEvent.submit(field('Email').closest('form'));expect(api.signup).toHaveBeenCalledTimes(1);
 await act(async()=>gate.resolve({data:{session:null},error:null}));await screen.findByText(/Если регистрация доступна/);expect(notice).not.toHaveBeenCalled();expect(field('Новый пароль').value).toBe('');
});
test('signup mismatching passwords: request not sent',async()=>{open('signup');await userEvent.type(field('Email'),email);const p=password();await newPassword(p,p+'x');await userEvent.click(screen.getByRole('button',{name:'Зарегистрироваться',exact:true}));await screen.findByText('Пароли не совпадают.');expect(api.signup).not.toHaveBeenCalled();});
test('signup error: retain email, clear passwords, permit retry',async()=>{api.signup.mockResolvedValueOnce({error:{status:500}});open('signup');await userEvent.type(field('Email'),email);await newPassword();await userEvent.click(screen.getByRole('button',{name:'Зарегистрироваться',exact:true}));await screen.findByText(/Не удалось зарегистрироваться/);expect(field('Email').value).toBe(email);expect(field('Новый пароль').value).toBe('');await newPassword();await userEvent.click(screen.getByRole('button',{name:'Зарегистрироваться',exact:true}));await screen.findByText(/Если регистрация доступна/);});
test('signup unexpected session: sign out instead of claiming email verification',async()=>{api.signup.mockResolvedValueOnce({data:{session:{user:{id:'synthetic-user'}}},error:null});open('signup');await userEvent.type(field('Email'),email);await newPassword();await userEvent.click(screen.getByRole('button',{name:'Зарегистрироваться',exact:true}));await screen.findByText(/Не удалось зарегистрироваться/);expect(api.signOut).toHaveBeenCalledWith({scope:'local'});expect(screen.queryByText(/Если регистрация доступна/)).toBeNull();});
