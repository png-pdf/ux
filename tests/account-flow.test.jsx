import React from 'react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MantineProvider} from '@mantine/core';

const cloud=vi.hoisted(()=>({save:vi.fn(),list:vi.fn(),download:vi.fn(),listener:null,user:null}));
vi.mock('../cloud.js',()=>({
 authCallback:{},saveCloudResult:cloud.save,listCloudResults:cloud.list,downloadCloudResult:cloud.download,
 supabase:{auth:{
  onAuthStateChange:vi.fn(callback=>{cloud.listener=callback;return {data:{subscription:{unsubscribe(){cloud.listener=null;}}}};}),
  initialize:async()=>({}),getSession:async()=>({data:{session:cloud.user?{user:cloud.user}:null}}),
 }},
}));
// Test component orchestration; actual PDF/ZIP bytes are covered by the first portion.
vi.mock('../conversion.js',()=>({
 inspect:vi.fn(async()=>({width:2,height:3})),
 createResult:vi.fn(async()=>({name:'images.pdf',type:'application/pdf',bytes:new Uint8Array([37,80,68,70])})),
}));
import {App,theme} from '../src.jsx';
import {CloudAccount} from '../CloudAccount.jsx';

const A={id:'account-a',email:'a@example.invalid'},B={id:'account-b',email:'b@example.invalid'};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const record=name=>({id:name,name,created_at:'2026-12-01T00:00:00Z',expires_at:'2026-12-31T00:00:00Z',size_bytes:4});
const wrap=child=><MantineProvider theme={theme} forceColorScheme="light">{child}</MantineProvider>;
beforeEach(()=>{
 vi.clearAllMocks();cloud.user=A;cloud.save.mockReset().mockResolvedValue(undefined);cloud.list.mockReset().mockResolvedValue([]);
 localStorage.clear();sessionStorage.clear();
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:synthetic');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});
 vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 // The only long timeout is the local-download URL cleanup; don't keep it alive.
 const native=globalThis.setTimeout;vi.spyOn(globalThis,'setTimeout').mockImplementation((fn,ms,...args)=>ms===60000?0:native(fn,ms,...args));
 // Any unintended HTTP request is a test failure.
 vi.stubGlobal('fetch',()=>{throw Error('Network forbidden in local component tests');});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
async function openApp(){const view=render(wrap(<App/>));await screen.findByText(A.email);return view;}
async function upload(view,name='source.png'){
 const input=view.container.querySelector('input[type="file"]');
 await userEvent.upload(input,new File(['synthetic PNG'],name,{type:'image/png'}));
 await screen.findByText(name);await waitFor(()=>expect(screen.getByRole('button',{name:'Скачать PDF'}).disabled).toBe(false));
}
async function convert(){await userEvent.click(screen.getByRole('button',{name:'Скачать PDF'}));await waitFor(()=>expect(cloud.save).toHaveBeenCalledTimes(1));}
async function switchUser(user){cloud.user=user;await act(async()=>cloud.listener('SIGNED_IN',{user}));}

test('confirmation: delayed server response → no success until resolved, then refresh list',async()=>{
 const gate=deferred();cloud.save.mockReturnValueOnce(gate.promise);
 const view=await openApp();await upload(view);await convert();
 expect(screen.queryByText(/Готово\./)).toBeNull();expect(screen.getByText(/Сохраняем в аккаунте/)).toBeTruthy();
 const before=cloud.list.mock.calls.length;await act(async()=>gate.resolve());
 expect(screen.getByText(/Готово\. images.pdf сохранён/)).toBeTruthy();
 await waitFor(()=>expect(cloud.list.mock.calls.length).toBe(before+1));
});

test('failed save: PNG and original result survive list changes; retry uses same Blob and UUID',async()=>{
 cloud.save.mockRejectedValueOnce(Error('offline'));const view=await openApp();await upload(view);await convert();
 await screen.findByRole('button',{name:'Повторить сохранение'});expect(screen.getByText('source.png')).toBeTruthy();
 expect(screen.queryByText(/Готово\./)).toBeNull();const original=cloud.save.mock.calls[0];
 await upload(view,'added.png');await userEvent.click(screen.getByRole('button',{name:'Удалить: source.png'}));
 const gate=deferred();cloud.save.mockReturnValueOnce(gate.promise);
 await userEvent.click(screen.getByRole('button',{name:'Повторить сохранение'}));
 expect(cloud.save.mock.calls[1]).toEqual(original);expect(cloud.save.mock.calls[1][0]).toBe(original[0]);
 expect(original[3]).toBe(1);expect(original[4]).toBe(A.id);expect(original[5]).toBeTruthy();
 expect(screen.queryByText(/Готово\./)).toBeNull();await act(async()=>gate.resolve());
 expect(screen.getByText('Готово. Файл сохранён в аккаунте.')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Повторить сохранение'})).toBeNull();expect(screen.getByText('added.png')).toBeTruthy();
});

test('retry error: keeps pending result and PNG; next retry can succeed',async()=>{
 cloud.save.mockRejectedValueOnce(Error('offline')).mockRejectedValueOnce(Error('still offline'));
 const view=await openApp();await upload(view);await convert();
 await userEvent.click(await screen.findByRole('button',{name:'Повторить сохранение'}));
 await screen.findByText(/Результат остаётся в памяти/);expect(screen.getByText('source.png')).toBeTruthy();
 expect(screen.getByRole('button',{name:'Повторить сохранение'}).disabled).toBe(false);
 await userEvent.click(screen.getByRole('button',{name:'Повторить сохранение'}));
 await screen.findByText('Готово. Файл сохранён в аккаунте.');
 expect(cloud.save.mock.calls[2][0]).toBe(cloud.save.mock.calls[0][0]);
 expect(cloud.save.mock.calls[2][5]).toBe(cloud.save.mock.calls[0][5]);
});

test('account change: B cannot retry pending A result; returning A can retry',async()=>{
 cloud.save.mockRejectedValueOnce(Error('offline'));const view=await openApp();await upload(view);await convert();
 await screen.findByRole('button',{name:'Повторить сохранение'});await switchUser(B);
 expect(screen.getByRole('button',{name:'Повторить сохранение'}).disabled).toBe(true);
 await userEvent.click(screen.getByRole('button',{name:'Повторить сохранение'}));expect(cloud.save).toHaveBeenCalledTimes(1);
 await switchUser(A);await userEvent.click(screen.getByRole('button',{name:'Повторить сохранение'}));
 await screen.findByText('Готово. Файл сохранён в аккаунте.');expect(cloud.save.mock.calls[1][4]).toBe(A.id);
});

test('account change during save: late A success must not confirm saving in B account',async()=>{
 const gate=deferred();cloud.save.mockReturnValueOnce(gate.promise);
 const view=await openApp();await upload(view);await convert();await switchUser(B);
 const listRequests=cloud.list.mock.calls.length;
 await act(async()=>gate.resolve());
 expect(screen.queryByText(/Готово\..*сохранён в аккаунте/)).toBeNull();
 expect(screen.getByText(/Аккаунт изменился/)).toBeTruthy();expect(cloud.list.mock.calls.length).toBe(listRequests);
 expect(screen.getByText('source.png')).toBeTruthy();
});

test('account change during retry: late A success must not confirm or refresh B account',async()=>{
 cloud.save.mockRejectedValueOnce(Error('offline'));const view=await openApp();await upload(view);await convert();
 const retry=await screen.findByRole('button',{name:'Повторить сохранение'});
 const gate=deferred();cloud.save.mockReturnValueOnce(gate.promise);await userEvent.click(retry);await switchUser(B);
 const listRequests=cloud.list.mock.calls.length;await act(async()=>gate.resolve());
 expect(screen.queryByText(/Готово\./)).toBeNull();expect(screen.getByText(/Аккаунт изменился/)).toBeTruthy();
 expect(cloud.list.mock.calls.length).toBe(listRequests);expect(screen.getByText('source.png')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Повторить сохранение'})).toBeNull();
});

for(const outcome of ['success','error']){
 test(`list race: A request resolves with ${outcome} after B → B list remains, no A data/error`,async()=>{
  const gate=deferred();cloud.list.mockReturnValueOnce(gate.promise).mockResolvedValueOnce([record('b-result.pdf')]);
  const onUser=vi.fn();const props={onUser,busy:false,revision:0,download:vi.fn()};
  const view=render(wrap(<CloudAccount {...props} user={A}/>));
  await waitFor(()=>expect(cloud.list).toHaveBeenCalledTimes(1));view.rerender(wrap(<CloudAccount {...props} user={B}/>));
  await screen.findByText('b-result.pdf');
  await act(async()=>outcome==='success'?gate.resolve([record('a-secret.pdf')]):gate.reject(Error('old A request failed')));
  expect(screen.getByText('b-result.pdf')).toBeTruthy();expect(screen.queryByText('a-secret.pdf')).toBeNull();
  expect(screen.queryByText(/Не удалось загрузить файлы/)).toBeNull();
 });
}

test('list race: late pre-refresh response cannot overwrite newer list',async()=>{
 const gate=deferred();cloud.list.mockReturnValueOnce(gate.promise).mockResolvedValueOnce([record('new.pdf')]);
 const props={user:A,onUser:vi.fn(),busy:false,download:vi.fn()};const view=render(wrap(<CloudAccount {...props} revision={0}/>));
 await waitFor(()=>expect(cloud.list).toHaveBeenCalledTimes(1));view.rerender(wrap(<CloudAccount {...props} revision={1}/>));
 await screen.findByText('new.pdf');await act(async()=>gate.resolve([record('old.pdf')]));
 expect(screen.getByText('new.pdf')).toBeTruthy();expect(screen.queryByText('old.pdf')).toBeNull();
});
