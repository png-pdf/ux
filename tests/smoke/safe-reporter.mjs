import {mkdir,writeFile} from 'node:fs/promises';
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export default class SafeReporter{
 rows=new Map();steps=new WeakMap();errors=0;
 onTestBegin(test){this.rows.set(test.id,{name:test.title,status:'running',steps:[]});console.log(`TEST: ${test.title}`);}
 onStepBegin(test,result,step){if(step.category==='test.step'){
  const entry={name:step.title,status:'running'};this.steps.set(step,entry);this.rows.get(test.id)?.steps.push(entry);
  console.log(`  STEP: ${step.title}`);
 }}
 onStepEnd(test,result,step){
  // Never serialize API calls, errors, attachments, source, form values or responses.
  if(step.category!=='test.step')return;
  const entry=this.steps.get(step);if(!entry)return;entry.status=step.error?'failed':'passed';
  console.log(`  ${entry.status.toUpperCase()}: ${entry.name}`);
 }
 onTestEnd(test,result){
  const row=this.rows.get(test.id)||{name:test.title,steps:[]};row.status=result.status;this.rows.set(test.id,row);
  for(const step of row.steps)if(step.status==='running')step.status='interrupted';
  row.diagnostics=test.annotations.filter(a=>a.type==='smoke-diagnostic'&&/^auth-(?:no-response|http-[1-5][0-9]{2}-(?:ok|other|invalid_credentials|email_not_confirmed|over_request_rate_limit|over_email_send_rate_limit|user_banned|validation_failed|unexpected_failure))$/.test(a.description||'')).map(a=>a.description);
  for(const diagnostic of row.diagnostics)console.log(`  DIAGNOSTIC: ${diagnostic}`);
  if(result.status==='skipped')row.note='Account check not executed: both SMOKE_TEST_EMAIL and SMOKE_TEST_PASSWORD are required.';
  console.log(`${result.status.toUpperCase()}: ${test.title}`);
 }
 onStdOut(){} onStdErr(){}
 onError(){this.errors++;console.log('Smoke infrastructure error. Raw details omitted to protect credentials.');}
 async onEnd(result){
  const tests=[...this.rows.values()];
  const report={status:result.status,infrastructureErrors:this.errors,tests};
  const directory=new URL('../../playwright-report/',import.meta.url);await mkdir(directory,{recursive:true});
  await writeFile(new URL('results.json',directory),JSON.stringify(report,null,2));
  const content=tests.map(test=>`<section><h2>${escape(test.name)} — ${escape(test.status)}</h2>${test.note?`<p>${escape(test.note)}</p>`:''}${(test.diagnostics||[]).map(d=>`<p>${escape(d)}</p>`).join('')}<ol>${test.steps.map(step=>`<li><strong>${escape(step.status)}</strong>: ${escape(step.name)}</li>`).join('')}</ol>${['failed','timedOut','interrupted'].includes(test.status)&&!test.steps.length?'<p>Stopped during browser/fixture setup.</p>':''}</section>`).join('');
  await writeFile(new URL('index.html',directory),`<!doctype html><html lang="ru"><meta charset="utf-8"><title>PNG → PDF smoke</title><body><h1>Smoke: ${escape(result.status)}</h1><p>Failed шаг показывает место остановки. Skipped не означает успешную проверку аккаунта. Значения полей и сетевые данные не сохраняются.</p>${content}</body></html>`);
  console.log(`Smoke: ${result.status}; passed=${tests.filter(t=>t.status==='passed').length}, skipped=${tests.filter(t=>t.status==='skipped').length}. Report: playwright-report/index.html`);
 }
}
