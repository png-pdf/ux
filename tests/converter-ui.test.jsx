import React from 'react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MantineProvider} from '@mantine/core';

const conversion=vi.hoisted(()=>({inspect:vi.fn(),create:vi.fn()}));
vi.mock('../cloud.js',()=>({supabase:null,authCallback:{},saveCloudResult:vi.fn(),listCloudResults:vi.fn(),downloadCloudResult:vi.fn()}));
vi.mock('../conversion.js',()=>({inspect:conversion.inspect,createResult:conversion.create}));
import {App,theme} from '../src.jsx';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const result={name:'images.pdf',type:'application/pdf',bytes:new Uint8Array([37,80,68,70])};
const png=name=>new File(['synthetic PNG'],name,{type:'image/png'});
const batch=n=>Array.from({length:n},(_,i)=>png(`image-${i+1}.png`));
let download;
beforeEach(()=>{
 conversion.inspect.mockReset().mockResolvedValue({width:2,height:3});conversion.create.mockReset().mockResolvedValue(result);
 localStorage.clear();sessionStorage.clear();
 vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:synthetic');vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});
 download=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 const native=globalThis.setTimeout;vi.spyOn(globalThis,'setTimeout').mockImplementation((fn,ms,...args)=>ms===60000?0:native(fn,ms,...args));
 vi.stubGlobal('fetch',()=>{throw Error('Network forbidden in converter UI tests');});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const open=()=>render(<MantineProvider theme={theme} forceColorScheme="light"><App/></MantineProvider>);
const input=view=>view.container.querySelector('input[type="file"]');
const rows=view=>[...view.container.querySelectorAll('ol.files > li')];
const names=view=>rows(view).map(row=>row.querySelector('.info').firstElementChild.textContent);
async function upload(view,files){
 await userEvent.upload(input(view),files);
 await waitFor(()=>expect(screen.queryByText(/Проверяем файл /)).toBeNull());
}
function expectLocked(view){
 expect(screen.getByRole('button',{name:'Выбрать PNG'}).disabled).toBe(true);
 expect(view.container.querySelector('button.primary').disabled).toBe(true);
 for(const radio of screen.getAllByRole('radio'))expect(radio.disabled).toBe(true);
 for(const row of rows(view))for(const button of within(row).getAllByRole('button'))expect(button.disabled).toBe(true);
}

test('empty list: no conversion in either mode, including after removing last PNG',async()=>{
 const view=open();expect(screen.getByText('Пока нет изображений.')).toBeTruthy();
 const button=screen.getByRole('button',{name:'Скачать PDF'});expect(button.disabled).toBe(true);
 await userEvent.click(button);await userEvent.click(screen.getByRole('radio',{name:/Отдельные PDF/}));
 expect(screen.getByRole('button',{name:'Скачать ZIP'}).disabled).toBe(true);
 await upload(view,png('only.png'));await userEvent.click(screen.getByRole('button',{name:'Удалить: only.png'}));
 expect(screen.getByText('Пока нет изображений.')).toBeTruthy();expect(screen.getByRole('button',{name:'Скачать ZIP'}).disabled).toBe(true);
 expect(conversion.create).not.toHaveBeenCalled();expect(download).not.toHaveBeenCalled();
});

for(const count of [19,20,21]){
 test(`limit: upload ${count} PNG → ${Math.min(count,20)} accepted, correct skipped count`,async()=>{
  const view=open();const files=batch(count);await upload(view,files);
  expect(names(view)).toEqual(files.slice(0,20).map(file=>file.name));
  expect(conversion.inspect).toHaveBeenCalledTimes(Math.min(count,20));
  expect(screen.getByText(`Добавлено ${Math.min(count,20)} из ${count}. Отклонено: 0. Пропущено из-за лимита: ${Math.max(0,count-20)}.`)).toBeTruthy();
  if(count>=20)expect(screen.getByText('20 из 20. Чтобы добавить другой файл, удалите один.')).toBeTruthy();
  if(count===21)expect(screen.getByRole('alert').textContent).toContain('пропущено файлов: 1');
 });
}

test('limit with existing items: 19 + 2 → keep first 19, add one, skip one',async()=>{
 const view=open();const files=batch(19);await upload(view,files);await upload(view,[png('twenty.png'),png('extra.png')]);
 expect(names(view)).toEqual([...files.map(file=>file.name),'twenty.png']);
 expect(screen.getByText('Добавлено 1 из 2. Отклонено: 0. Пропущено из-за лимита: 1.')).toBeTruthy();
});

test('mixed upload: two good PNG and one damaged → valid items retained, error and counts shown',async()=>{
 conversion.inspect.mockImplementation(async file=>{if(file.name==='broken.png')throw Error('PNG повреждён или не может быть прочитан');return {width:2,height:3};});
 const view=open();await upload(view,[png('first.png'),png('broken.png'),png('last.png')]);
 expect(names(view)).toEqual(['first.png','last.png']);
 expect(screen.getByRole('alert').textContent).toContain('broken.png: PNG повреждён');
 expect(screen.getByText('Добавлено 2 из 3. Отклонено: 1. Пропущено из-за лимита: 0.')).toBeTruthy();
 expect(screen.getByRole('button',{name:'Скачать PDF'}).disabled).toBe(false);
});

test('order/delete: move C above B, delete A → converter receives original C and B files in order',async()=>{
 const view=open();const files=['a.png','b.png','c.png'].map(png);await upload(view,files);
 expect(screen.getByRole('button',{name:'Выше: a.png'}).disabled).toBe(true);
 expect(screen.getByRole('button',{name:'Ниже: c.png'}).disabled).toBe(true);
 await userEvent.click(screen.getByRole('button',{name:'Выше: c.png'}));await userEvent.click(screen.getByRole('button',{name:'Удалить: a.png'}));
 expect(names(view)).toEqual(['c.png','b.png']);
 await userEvent.click(screen.getByRole('button',{name:'Скачать PDF'}));await screen.findByText(/Готово\./);
 const [items,mode]=conversion.create.mock.calls[0];expect(mode).toBe('merged');expect(items.map(item=>item.file)).toEqual([files[2],files[1]]);
 expect(items[0].file).toBe(files[2]);expect(items[1].file).toBe(files[1]);expect(download).toHaveBeenCalledTimes(1);
});

test('full list: remove one and reselect same File → 20 items again, no stale limit error',async()=>{
 const view=open();const files=batch(20);await upload(view,files);
 await userEvent.click(screen.getByRole('button',{name:'Удалить: image-1.png'}));await upload(view,files[0]);
 expect(names(view)).toEqual([...files.slice(1).map(file=>file.name),files[0].name]);
 expect(screen.queryByRole('alert')).toBeNull();expect(screen.getByText('Добавлено 1 из 1. Отклонено: 0. Пропущено из-за лимита: 0.')).toBeTruthy();
});

test('checking: controls locked and drop ignored until inspection completes',async()=>{
 const view=open();await upload(view,png('existing.png'));const gate=deferred();conversion.inspect.mockReturnValueOnce(gate.promise);
 await userEvent.upload(input(view),png('pending.png'));await screen.findByText('Проверяем файл 1 из 1…');expectLocked(view);
 fireEvent.drop(view.container.querySelector('.drop'),{dataTransfer:{files:[png('ignored.png')]}});
 expect(conversion.inspect).toHaveBeenCalledTimes(2);expect(conversion.create).not.toHaveBeenCalled();
 await act(async()=>gate.resolve({width:2,height:3}));await waitFor(()=>expect(screen.getByRole('button',{name:'Выбрать PNG'}).disabled).toBe(false));
 expect(names(view)).toEqual(['existing.png','pending.png']);expect(screen.queryByText('ignored.png')).toBeNull();
});

for(const phase of ['converting','packing']){
 test(`${phase}: double start and drop blocked; controls restored on success`,async()=>{
  const gate=deferred();conversion.create.mockImplementationOnce(async(items,mode,hooks)=>{
   await hooks.onProgress(1,2);
   if(phase==='packing')await hooks.onPacking();
   await gate.promise;return result;
  });
  const view=open();await upload(view,[png('first.png'),png('second.png')]);
  const button=screen.getByRole('button',{name:'Скачать PDF'});await userEvent.click(button);
  await screen.findByText(phase==='packing'?'Изображения обработаны. Подготавливаем файл для скачивания…':'Обработано 1 из 2.');
  expectLocked(view);
  if(phase==='converting')expect(screen.getByRole('progressbar',{name:'Создание PDF'}).getAttribute('aria-valuenow')).toBe('50');
  fireEvent.click(button);fireEvent.drop(view.container.querySelector('.drop'),{dataTransfer:{files:[png('ignored.png')]}});
  expect(conversion.create).toHaveBeenCalledTimes(1);expect(conversion.inspect).toHaveBeenCalledTimes(2);expect(download).not.toHaveBeenCalled();
  await act(async()=>gate.resolve());await screen.findByText(/Готово\./);
  expect(screen.getByRole('button',{name:'Выбрать PNG'}).disabled).toBe(false);expect(screen.getByRole('button',{name:'Скачать PDF'}).disabled).toBe(false);
  expect(screen.getByRole('button',{name:'Удалить: first.png'}).disabled).toBe(false);
  expect(screen.getAllByRole('radio').every(radio=>!radio.disabled)).toBe(true);expect(names(view)).toEqual(['first.png','second.png']);expect(download).toHaveBeenCalledTimes(1);
 });
}

test('conversion error: no download, items retained; remove bad PNG and retry successfully',async()=>{
 conversion.create.mockRejectedValueOnce(Error('Не удалось обработать «bad.png». Возможно, файл повреждён или недостаточно памяти.'));
 const view=open();await upload(view,[png('good.png'),png('bad.png')]);await userEvent.click(screen.getByRole('button',{name:'Скачать PDF'}));
 await screen.findByText('Обработка остановлена. Список изображений сохранён.');
 expect(names(view)).toEqual(['good.png','bad.png']);expect(screen.getByRole('alert').textContent).toContain('bad.png');expect(download).not.toHaveBeenCalled();
 expect(screen.getByRole('button',{name:'Выбрать PNG'}).disabled).toBe(false);expect(screen.getByRole('button',{name:'Скачать PDF'}).disabled).toBe(false);
 await userEvent.click(screen.getByRole('button',{name:'Удалить: bad.png'}));await userEvent.click(screen.getByRole('button',{name:'Скачать PDF'}));
 await screen.findByText(/Готово\./);expect(conversion.create.mock.calls[1][0].map(item=>item.file.name)).toEqual(['good.png']);
 expect(view.container.querySelector('.error-message')).toBeNull();expect(download).toHaveBeenCalledTimes(1);
});
