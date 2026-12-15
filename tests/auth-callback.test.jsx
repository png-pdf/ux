import React,{useState} from 'react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MantineProvider} from '@mantine/core';
const state=vi.hoisted(()=>({callback:{},user:null,listener:null,initialize:vi.fn(),session:vi.fn(),signOut:vi.fn(),list:vi.fn()}));
vi.mock('../cloud.js',()=>({
 authCallback:state.callback,listCloudResults:state.list,downloadCloudResult:vi.fn(),
 supabase:{auth:{initialize:state.initialize,getSession:state.session,signOut:state.signOut,onAuthStateChange:fn=>{state.listener=fn;return {data:{subscription:{unsubscribe(){state.listener=null;}}}};}}},
}));
import {CloudAccount} from '../CloudAccount.jsx';
const user={id:'synthetic-user',email:'person@example.invalid'};
function Account(){const [current,setCurrent]=useState(state.user);return <CloudAccount user={current} onUser={setCurrent} busy={false} revision={0} download={vi.fn()}/>;}
const open=()=>render(<MantineProvider env="test"><Account/></MantineProvider>);
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return {promise,resolve};};
beforeEach(()=>{
 Object.keys(state.callback).forEach(key=>delete state.callback[key]);state.user=user;
 state.initialize.mockReset().mockResolvedValue({error:null});state.session.mockReset().mockImplementation(async()=>({data:{session:state.user?{user:state.user}:null},error:null}));
 state.signOut.mockReset().mockImplementation(async()=>{state.user=null;state.listener('SIGNED_OUT',null);return {error:null};});state.list.mockReset().mockResolvedValue([]);
 sessionStorage.clear();localStorage.clear();window.history.replaceState(null,'','/ux/');vi.stubGlobal('fetch',()=>{throw Error('Network forbidden in local callback tests');});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});

for(const type of ['invite','recovery']){
 test(`callback ${type}: wait for initialize, validated session → setup dialog, clean URL but retain /ux/`,async()=>{
  Object.assign(state.callback,{type,hasTokens:true});window.history.replaceState(null,'','/ux/?auth='+type+'#synthetic-callback');
  const gate=deferred();state.initialize.mockReturnValueOnce(gate.promise);open();expect(screen.queryByRole('dialog')).toBeNull();expect(state.session).not.toHaveBeenCalled();
  await act(async()=>gate.resolve({error:null}));await screen.findByRole('dialog');
  expect(screen.getByRole('heading',{name:type==='invite'?'Завершение регистрации':'Новый пароль'})).toBeTruthy();
  expect(sessionStorage.getItem(type==='invite'?'png-pdf-invite-setup':'png-pdf-password-recovery')).toBe(user.id);
  expect(window.location.pathname).toBe('/ux/');expect(window.location.search).toBe('');expect(window.location.hash).toBe('');
 });

 test(`expired ${type} callback → error, no password setup`,async()=>{
  Object.assign(state.callback,{type,hasTokens:true,hasError:true});state.initialize.mockResolvedValueOnce({error:Error('synthetic expired link')});open();
  await screen.findByRole('dialog');expect(screen.getByText(type==='invite'?/Приглашение недействительно или истекло/:/Ссылка недействительна или истекла/)).toBeTruthy();
  expect(screen.queryByLabelText(/^Новый пароль/)).toBeNull();expect(sessionStorage.getItem('png-pdf-invite-setup')).toBeNull();expect(sessionStorage.getItem('png-pdf-password-recovery')).toBeNull();
 });
}

test('query auth=invite alone with existing session → no setup or authorization',async()=>{
 Object.assign(state.callback,{requested:'invite',hasTokens:false});window.history.replaceState(null,'','/ux/?auth=invite');open();
 await screen.findByText(/Приглашение недействительно или истекло/);expect(screen.queryByLabelText(/^Новый пароль/)).toBeNull();expect(sessionStorage.getItem('png-pdf-invite-setup')).toBeNull();expect(window.location.pathname).toBe('/ux/');
});

test('PASSWORD_RECOVERY auth event → recovery form for event user',async()=>{
 open();await screen.findByText(user.email);await act(async()=>state.listener('PASSWORD_RECOVERY',{user}));
 await screen.findByRole('heading',{name:'Новый пароль'});expect(sessionStorage.getItem('png-pdf-password-recovery')).toBe(user.id);
});

test('logout success: local signOut, hide account/list, retain browser data, clear setup markers',async()=>{
 open();await screen.findByText(user.email);await screen.findByText('Пока нет созданных файлов.');
 sessionStorage.setItem('png-pdf-invite-setup',user.id);sessionStorage.setItem('png-pdf-password-recovery',user.id);localStorage.setItem('png-pdf-mode','separate');
 await userEvent.click(screen.getByRole('button',{name:'Выйти'}));await screen.findByText('Гостевой режим');
 expect(state.signOut).toHaveBeenCalledWith({scope:'local'});expect(screen.queryByText('Созданные файлы')).toBeNull();expect(localStorage.getItem('png-pdf-mode')).toBe('separate');
 expect(sessionStorage.getItem('png-pdf-invite-setup')).toBeNull();expect(sessionStorage.getItem('png-pdf-password-recovery')).toBeNull();
 await screen.findByText('Вы вышли на этом устройстве. Облачные файлы сохранены.');
});

test('logout error: remain signed in, show error, retry available',async()=>{
 state.signOut.mockResolvedValueOnce({error:Error('synthetic offline')});open();await screen.findByText(user.email);await userEvent.click(screen.getByRole('button',{name:'Выйти'}));
 await screen.findByText('Не удалось выйти. Проверьте сеть и повторите.');expect(screen.getByText(user.email)).toBeTruthy();expect(screen.getByRole('button',{name:'Выйти'}).disabled).toBe(false);
 await userEvent.click(screen.getByRole('button',{name:'Выйти'}));await waitFor(()=>expect(screen.getByText('Гостевой режим')).toBeTruthy());
});

test('signup validated callback: confirmed notice, no password setup, clean URL',async()=>{Object.assign(state.callback,{type:'signup',requested:'signup',hasTokens:true});window.history.replaceState(null,'','/ux/?auth=signup#synthetic');open();await screen.findByText('Почта подтверждена. Вы вошли в аккаунт.');expect(screen.queryByRole('dialog')).toBeNull();expect(window.location.search).toBe('');expect(window.location.hash).toBe('');});
for(const bad of ['query','expired'])test(`signup ${bad}: no confirmation without validated tokens`,async()=>{Object.assign(state.callback,{requested:'signup',type:bad==='expired'?'signup':null,hasTokens:bad==='expired',hasError:bad==='expired'});open();await screen.findByText(/Ссылка подтверждения недействительна/);expect(screen.queryByText('Почта подтверждена. Вы вошли в аккаунт.')).toBeNull();});
