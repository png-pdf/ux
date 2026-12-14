import {test,expect} from '@playwright/test';
import {PDFDocument} from 'pdf-lib';
import {createHash} from 'node:crypto';
import {png} from './png.mjs';
import {smokeSettings} from '../../scripts/smoke-settings.mjs';
const {baseURL:base,expectedSHA}=smokeSettings();
const email=process.env.SMOKE_TEST_EMAIL,password=process.env.SMOKE_TEST_PASSWORD;
const red=()=>png('smoke-red.png',2,3,[255,0,0]);
const blue=()=>png('smoke-blue.png',4,1,[0,0,255]);
async function open(page){
 if(expectedSHA){
  await expect.poll(async()=>{
   try{
    const response=await page.request.get(new URL(`version.json?commit=${expectedSHA}`,base).href,{timeout:5000});
    return response.ok()?(await response.json()).commit:null;
   }catch{return null;}
  },{timeout:45000,intervals:[1000,2000,5000],message:'Published version must match the deployed commit'}).toBe(expectedSHA);
 }
 const response=await page.goto(base,{waitUntil:'domcontentloaded'});
 expect(response?.status()).toBe(200);
 await expect(page.getByRole('heading',{name:'PNG → PDF',exact:true})).toBeVisible();
 await expect(page.getByText('Гостевой режим',{exact:true})).toBeVisible();
}
async function download(page,button){
 const waiting=page.waitForEvent('download');await button.click();const file=await waiting;
 expect(file.suggestedFilename()).toBe('images.pdf');
 const stream=await file.createReadStream();expect(stream).not.toBeNull();
 const chunks=[];for await(const chunk of stream)chunks.push(chunk);return Buffer.concat(chunks);
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function diagnose(value){test.info().annotations.push({type:'smoke-diagnostic',description:value});}

test('01 — Публичная страница и пустое состояние',async({page})=>{
 await test.step('Открыть HTTPS-страницу → заголовок и гостевой режим',async()=>{await open(page);});
 await test.step('Пустой список → скачивание заблокировано, вход доступен',async()=>{
  await expect(page.getByText('Пока нет изображений.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Скачать PDF',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Войти',exact:true})).toBeEnabled();
 });
});

test('02 — Гость: два PNG → читаемый общий PDF',async({page})=>{
 await test.step('Открыть конвертер без входа',async()=>{await open(page);});
 await test.step('Добавить PNG 2×3 и 4×1 → две миниатюры в исходном порядке',async()=>{
  await page.locator('input[type=file]').setInputFiles([red(),blue()]);
  await expect(page.locator('ol.files > li')).toHaveCount(2);
  await expect(page.locator('ol.files > li').nth(0)).toContainText('smoke-red.png');
  await expect(page.locator('ol.files > li').nth(1)).toContainText('smoke-blue.png');
  await page.getByRole('radio',{name:/Один PDF/}).check();
 });
 await test.step('Скачать PDF → сообщение успеха и две страницы 2×3, 4×1',async()=>{
  const bytes=await download(page,page.getByRole('button',{name:'Скачать PDF',exact:true}));
  await expect(page.getByText('Готово. images.pdf передан браузеру для скачивания.',{exact:true})).toBeVisible();
  const pdf=await PDFDocument.load(bytes);
  expect(pdf.getPages().map(p=>p.getSize())).toEqual([{width:2,height:3},{width:4,height:1}]);
 });
 await test.step('Обновить → исходные PNG очищены, режим сохранён',async()=>{
  await page.reload();await expect(page.getByText('Пока нет изображений.',{exact:true})).toBeVisible();
  await expect(page.getByRole('radio',{name:/Один PDF/})).toBeChecked();
 });
});

test('03 — Тестовый аккаунт: вход, сохранение, обновление и выход',async({page})=>{
 test.skip(!email||!password,'Both smoke account environment variables are required.');
 let initialCount,localBytes,listing;
 await test.step('Открыть опубликованный конвертер',async()=>{await open(page);});
 await test.step('Войти отдельным аккаунтом → сервер принимает email и пароль',async()=>{
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  const dialog=page.getByRole('dialog');
  listing=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname==='/rest/v1/conversion_results').catch(()=>null);
  const authorization=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/auth/v1/token').catch(()=>null);
  await dialog.getByLabel(/^Email/).fill(email);
  await dialog.getByLabel(/^Пароль/).fill(password);
  await dialog.getByRole('button',{name:'Войти',exact:true}).click();
  const response=await authorization;
  if(!response){diagnose('auth-no-response');throw Error('Authentication response missing');}
  let code=response.ok()?'ok':'other';
  if(!response.ok()){
   const body=await response.json().catch(()=>({}));
   const known=['invalid_credentials','email_not_confirmed','over_request_rate_limit','over_email_send_rate_limit','user_banned','validation_failed','unexpected_failure'];
   const candidate=body.error_code||body.code;
   if(known.includes(candidate))code=candidate;
  }
  diagnose(`auth-http-${response.status()}-${code}`);
  expect(response.ok()).toBe(true);
 });
 await test.step('Вход завершён → форма закрыта, возврат в /ux/ и облачный список',async()=>{
  await expect(page.getByRole('button',{name:'Выйти',exact:true})).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();await expect(page).toHaveURL(base);
  const response=await listing;expect(response).not.toBeNull();expect(response.ok()).toBe(true);
  initialCount=(await response.json()).length;
  await expect(page.locator('.saved-files > li')).toHaveCount(initialCount);
 });
 await test.step('Добавить синтетический PNG → скачать и дождаться серверного сохранения',async()=>{
  await page.locator('input[type=file]').setInputFiles([red()]);
  await expect(page.locator('ol.files > li')).toHaveCount(1);
  await page.getByRole('radio',{name:/Один PDF/}).check();
  localBytes=await download(page,page.getByRole('button',{name:'Скачать PDF',exact:true}));
  await expect(page.getByText('Готово. images.pdf сохранён в аккаунте и передан браузеру.',{exact:true})).toBeVisible();
  await expect(page.locator('.saved-files > li')).toHaveCount(initialCount+1);
 });
 await test.step('Обновить → вход и новый результат сохранены, PNG очищен',async()=>{
  await page.reload();await expect(page.getByRole('button',{name:'Выйти',exact:true})).toBeVisible();
  await expect(page.locator('.saved-files > li')).toHaveCount(initialCount+1);
  await expect(page.getByText('Пока нет изображений.',{exact:true})).toBeVisible();
 });
 await test.step('Скачать первый сохранённый PDF → байты совпадают с локальным',async()=>{
  const bytes=await download(page,page.locator('.saved-files > li').first().getByRole('button',{name:'Скачать',exact:true}));
  expect(hash(bytes)).toBe(hash(localBytes));
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
 });
 await test.step('Выйти → гостевой режим, облачный список скрыт',async()=>{
  await page.getByRole('button',{name:'Выйти',exact:true}).click();
  await expect(page.getByText('Гостевой режим',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Созданные файлы',exact:true})).toBeHidden();
 });
});
