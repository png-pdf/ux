import React from 'react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {cleanup,render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MantineProvider} from '@mantine/core';

const conversion=vi.hoisted(()=>({inspect:vi.fn(),create:vi.fn()}));
vi.mock('../cloud.js',()=>({supabase:null,authCallback:{},saveCloudResult:vi.fn(),listCloudResults:vi.fn(),downloadCloudResult:vi.fn()}));
vi.mock('../conversion.js',()=>({inspect:conversion.inspect,createResult:conversion.create}));
import {App,theme} from '../src.jsx';
const key='png-pdf-mode';
const open=()=>render(<MantineProvider theme={theme} forceColorScheme="light"><App/></MantineProvider>);
const modeRadio=mode=>screen.getByRole('radio',{name:mode==='separate'?/Отдельные PDF/:/Один PDF/});
const modeButton=mode=>screen.getByRole('button',{name:mode==='separate'?'Скачать ZIP':'Скачать PDF'});
beforeEach(()=>{
 localStorage.clear();sessionStorage.clear();
 conversion.inspect.mockReset().mockResolvedValue({width:2,height:3});
 conversion.create.mockReset().mockImplementation(async(items,mode)=>({bytes:new Uint8Array([1,2,3]),name:mode==='separate'?'images-pdf.zip':'images.pdf',type:mode==='separate'?'application/zip':'application/pdf'}));
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:synthetic');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});
 vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 const native=globalThis.setTimeout;vi.spyOn(globalThis,'setTimeout').mockImplementation((fn,ms,...args)=>ms===60000?0:native(fn,ms,...args));
 vi.stubGlobal('fetch',()=>{throw Error('Network forbidden in local storage tests');});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
async function convertOne(view,mode){
 await userEvent.upload(view.container.querySelector('input[type="file"]'),new File(['synthetic'],'source.png',{type:'image/png'}));
 await waitFor(()=>expect(modeButton(mode).disabled).toBe(false));await userEvent.click(modeButton(mode));
 await screen.findByText(/Готово\./);expect(conversion.create.mock.calls.at(-1)[1]).toBe(mode);
}
function unavailable(method){
 const original=Storage.prototype[method];
 return vi.spyOn(Storage.prototype,method).mockImplementation(function(storageKey,...args){
  if(this===localStorage&&storageKey===key)throw new DOMException('Synthetic storage unavailable','SecurityError');
  return original.call(this,storageKey,...args);
 });
}

for(const [stored,expected] of [['merged','merged'],['separate','separate'],[null,'merged'],['unexpected','merged']]){
 test(`restore ${JSON.stringify(stored)} → ${expected} selected and supplied to conversion`,async()=>{
  if(stored!==null)localStorage.setItem(key,stored);
  const view=open();expect(modeRadio(expected).checked).toBe(true);expect(modeButton(expected).disabled).toBe(true);
  await convertOne(view,expected);expect(localStorage.getItem(key)).toBe(expected);
 });
}

test('mode changes persist across remounts in both directions; unrelated browser keys retained',async()=>{
 localStorage.setItem(key,'merged');localStorage.setItem('png-pdf-mock-session','demo');localStorage.setItem('unrelated-key','keep');
 let view=open();await userEvent.click(modeRadio('separate'));expect(localStorage.getItem(key)).toBe('separate');
 view.unmount();view=open();expect(modeRadio('separate').checked).toBe(true);
 await userEvent.click(modeRadio('merged'));expect(localStorage.getItem(key)).toBe('merged');
 view.unmount();view=open();expect(modeRadio('merged').checked).toBe(true);
 expect(localStorage.getItem('png-pdf-mock-session')).toBe('demo');expect(localStorage.getItem('unrelated-key')).toBe('keep');
});

test('getItem throws: default merged, switching mode and converting still work',async()=>{
 localStorage.setItem(key,'separate');const read=unavailable('getItem');
 const view=open();expect(modeRadio('merged').checked).toBe(true);expect(read).toHaveBeenCalled();
 await userEvent.click(modeRadio('separate'));await convertOne(view,'separate');
});

test('setItem throws: mode change works in memory; remount restores last actually saved mode',async()=>{
 localStorage.setItem(key,'merged');const write=unavailable('setItem');
 let view=open();await userEvent.click(modeRadio('separate'));expect(modeRadio('separate').checked).toBe(true);
 expect(write).toHaveBeenCalledWith(key,'separate');expect(localStorage.getItem(key)).toBe('merged');await convertOne(view,'separate');
 view.unmount();view=open();expect(modeRadio('merged').checked).toBe(true);
});

test('getItem and setItem throw: converter remains usable; remount falls back to merged',async()=>{
 unavailable('getItem');unavailable('setItem');let view=open();expect(modeRadio('merged').checked).toBe(true);
 await userEvent.click(modeRadio('separate'));await convertOne(view,'separate');
 view.unmount();view=open();expect(modeRadio('merged').checked).toBe(true);
});
