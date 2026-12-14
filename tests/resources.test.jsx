import React from 'react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MantineProvider} from '@mantine/core';
const conversion=vi.hoisted(()=>({inspect:vi.fn(),create:vi.fn()}));
vi.mock('../cloud.js',()=>({supabase:null,authCallback:{},saveCloudResult:vi.fn(),listCloudResults:vi.fn(),downloadCloudResult:vi.fn()}));
vi.mock('../conversion.js',()=>({inspect:conversion.inspect,createResult:conversion.create}));
import {App,theme} from '../src.jsx';

const png=name=>new File(['synthetic'],name,{type:'image/png'});
const result={bytes:new Uint8Array([37,80,68,70]),name:'images.pdf',type:'application/pdf'};
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return {promise,resolve};};
let live,created,revoked,click,timers,elapsed;
const open=()=>render(<MantineProvider env="test" theme={theme}><App/></MantineProvider>);
beforeEach(()=>{
 live=new Set();timers=[];elapsed=0;localStorage.clear();sessionStorage.clear();
 conversion.inspect.mockReset().mockResolvedValue({width:2,height:3});conversion.create.mockReset().mockResolvedValue(result);
 created=vi.spyOn(URL,'createObjectURL').mockImplementation(()=>{const url=`blob:test-${created.mock.calls.length}`;live.add(url);return url;});
 revoked=vi.spyOn(URL,'revokeObjectURL').mockImplementation(url=>live.delete(url));
 click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 // Control only download disposal timers. React/upload scheduling stays real.
 const native=globalThis.setTimeout;vi.spyOn(globalThis,'setTimeout').mockImplementation((fn,ms,...args)=>{
  if(ms!==60000)return native(fn,ms,...args);
  const timer={fn:()=>fn(...args),at:elapsed+ms,fired:false};timers.push(timer);return timers.length;
 });
 vi.stubGlobal('fetch',()=>{throw Error('Network forbidden in local resource tests');});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
function advance(ms){elapsed+=ms;for(const timer of timers)if(!timer.fired&&timer.at<=elapsed){timer.fired=true;timer.fn();}}
async function upload(view,files){await userEvent.upload(view.container.querySelector('input[type="file"]'),files);await waitFor(()=>expect(screen.queryByText(/Проверяем файл /)).toBeNull());}
const urlFor=file=>created.mock.results[created.mock.calls.findIndex(([value])=>value===file)].value;
async function convert(){await userEvent.click(screen.getByRole('button',{name:'Скачать PDF'}));await screen.findByText(/Готово\./);}

test('remove preview: revoke only removed URL; unmount revokes remaining URL without double disposal',async()=>{
 const view=open(),a=png('a.png'),b=png('b.png');await upload(view,[a,b]);const first=urlFor(a),second=urlFor(b);
 await userEvent.click(screen.getByRole('button',{name:'Удалить: a.png'}));expect(revoked.mock.calls).toEqual([[first]]);expect(live).toEqual(new Set([second]));
 view.unmount();expect(revoked.mock.calls).toEqual([[first],[second]]);expect(live.size).toBe(0);
});

test('reorder and mode change: preserve preview URLs until unmount',async()=>{
 const view=open();await upload(view,[png('a.png'),png('b.png')]);const urls=[...live];
 await userEvent.click(screen.getByRole('button',{name:'Выше: b.png'}));await userEvent.click(screen.getByRole('radio',{name:/Отдельные PDF/}));
 expect(created).toHaveBeenCalledTimes(2);expect(revoked).not.toHaveBeenCalled();expect(live).toEqual(new Set(urls));view.unmount();expect(live.size).toBe(0);
});

test('20 upload/remove cycles with same File: no accumulated preview URLs',async()=>{
 const view=open(),file=png('repeat.png');
 for(let i=0;i<20;i++){await upload(view,file);expect(live.size).toBe(1);await userEvent.click(screen.getByRole('button',{name:'Удалить: repeat.png'}));expect(live.size).toBe(0);}
 view.unmount();expect(created).toHaveBeenCalledTimes(20);expect(revoked).toHaveBeenCalledTimes(20);
});

test('mixed upload: rejected file gets no URL; valid preview is released on unmount',async()=>{
 conversion.inspect.mockRejectedValueOnce(Error('synthetic bad PNG'));const view=open();const bad=png('bad.png'),good=png('good.png');await upload(view,[bad,good]);
 expect(created.mock.calls.map(([file])=>file)).toEqual([good]);expect(live.size).toBe(1);view.unmount();expect(live.size).toBe(0);expect(revoked).toHaveBeenCalledTimes(1);
});

test('unmount during inspection: release earlier preview and never create late URL',async()=>{
 const gate=deferred();conversion.inspect.mockResolvedValueOnce({width:2,height:3}).mockReturnValueOnce(gate.promise);
 const view=open();await userEvent.upload(view.container.querySelector('input[type="file"]'),[png('first.png'),png('pending.png')]);
 await waitFor(()=>expect(conversion.inspect).toHaveBeenCalledTimes(2));expect(live.size).toBe(1);view.unmount();expect(live.size).toBe(0);
 await act(async()=>gate.resolve({width:2,height:3}));
 expect(created).toHaveBeenCalledTimes(1);expect(conversion.inspect).toHaveBeenCalledTimes(2);expect(live.size).toBe(0);
});

test('download URL: alive before 60 seconds, revoked at deadline; preview remains valid',async()=>{
 const view=open(),file=png('source.png');await upload(view,file);const preview=urlFor(file);await convert();
 const downloadURL=created.mock.results[1].value;expect(click).toHaveBeenCalledTimes(1);expect(live).toEqual(new Set([preview,downloadURL]));
 advance(59999);expect(revoked).not.toHaveBeenCalled();advance(1);expect(revoked.mock.calls).toEqual([[downloadURL]]);expect(live).toEqual(new Set([preview]));
 view.unmount();expect(live.size).toBe(0);expect(revoked).toHaveBeenCalledTimes(2);
});

test('unmount after download: release preview immediately, preserve download grace timer',async()=>{
 const view=open();await upload(view,png('source.png'));await convert();const downloadURL=created.mock.results[1].value;
 view.unmount();expect(live).toEqual(new Set([downloadURL]));advance(60000);expect(live.size).toBe(0);expect(revoked).toHaveBeenCalledTimes(2);
});

test('two downloads: independent deadlines release both URLs, retaining source preview',async()=>{
 const view=open();await upload(view,png('source.png'));await convert();advance(1000);await convert();
 const first=created.mock.results[1].value,second=created.mock.results[2].value;advance(59000);
 expect(live.has(first)).toBe(false);expect(live.has(second)).toBe(true);advance(1000);expect(live.size).toBe(1);view.unmount();expect(live.size).toBe(0);
});

test('conversion failure: no download URL; preview retained until removal',async()=>{
 conversion.create.mockRejectedValueOnce(Error('synthetic conversion failed'));const view=open();await upload(view,png('source.png'));
 await userEvent.click(screen.getByRole('button',{name:'Скачать PDF'}));await screen.findByText(/Обработка остановлена/);
 expect(created).toHaveBeenCalledTimes(1);expect(click).not.toHaveBeenCalled();expect(live.size).toBe(1);
 await userEvent.click(screen.getByRole('button',{name:'Удалить: source.png'}));expect(live.size).toBe(0);
});

test('download click throws: revoke failed download URL immediately, keep source preview',async()=>{
 click.mockImplementationOnce(()=>{throw Error('synthetic browser download error');});const view=open(),file=png('source.png');await upload(view,file);
 await userEvent.click(screen.getByRole('button',{name:'Скачать PDF'}));await screen.findByText(/Обработка остановлена/);
 expect(live).toEqual(new Set([urlFor(file)]));expect(revoked.mock.calls).toEqual([[created.mock.results[1].value]]);expect(timers.length).toBe(0);
 view.unmount();expect(live.size).toBe(0);
});

test('unmount during conversion: late result must not start download or create a new URL',async()=>{
 const gate=deferred();conversion.create.mockReturnValueOnce(gate.promise);const view=open();await upload(view,png('source.png'));
 await userEvent.click(screen.getByRole('button',{name:'Скачать PDF'}));expect(conversion.create).toHaveBeenCalledTimes(1);view.unmount();expect(live.size).toBe(0);
 await act(async()=>gate.resolve(result));expect(created).toHaveBeenCalledTimes(1);expect(click).not.toHaveBeenCalled();expect(live.size).toBe(0);
});
