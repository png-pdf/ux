// Temporary loopback-only test control. Secrets remain in memory, never in .env.
import http from 'node:http';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validateCloudTarget,TEST_PROJECT_REF,TEST_PROJECT_URL} from './rls-cloud-target.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const origin='http://127.0.0.1:55339',token=crypto.randomUUID();
let credentials=null,running=false,report='No tests started.',run=0;
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const page=body=>`<!doctype html><html lang="en"><meta charset="utf-8"><title>Isolated RLS test control</title><body><h1>png-pdf-rls-test only</h1><p>${TEST_PROJECT_REF}</p>${body}</body></html>`;
function send(res,status,body){res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});res.end(page(body));}
function start(pattern=''){
 running=true;report='Running RLS integration tests…';run++;
 const name=`qa-assets/rls-cloud-run-${run}.log`;fs.mkdirSync(new URL('../qa-assets/',import.meta.url),{recursive:true});fs.writeFileSync(new URL(`../${name}`,import.meta.url),'');
 const args=['--test','--test-concurrency=1'];if(pattern)args.push(`--test-name-pattern=${pattern}`);args.push('tests/integration/rls.test.mjs');
 const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,RLS_API_URL:TEST_PROJECT_URL,RLS_ANON_KEY:credentials.anon,RLS_SERVICE_KEY:credentials.service,RLS_ISOLATED:TEST_PROJECT_REF},stdio:['ignore','pipe','pipe']});
 let output='';
 const redact=text=>text.replaceAll(credentials.anon,'[REDACTED]').replaceAll(credentials.service,'[REDACTED]').replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[JWT REDACTED]');
 for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{output+=chunk.toString();});
 child.on('error',()=>{report='Test process could not start.';running=false;});
 child.on('close',code=>{report=`Run ${run}: exit ${code}\n${redact(output)}`;fs.writeFileSync(new URL(`../${name}`,import.meta.url),report);running=false;console.log(`RLS run ${run} finished: exit ${code}. Report ${name}`);});
 console.log(`RLS run ${run} started for dedicated test project.`);
}

const server=http.createServer(async(req,res)=>{
 if(req.headers.host!=='127.0.0.1:55339')return send(res,403,'Wrong host');
 if(req.method==='GET'&&req.url==='/')return send(res,200,`<p>Keys are used only by the local Node test process. They are never echoed or saved.</p><form method="post" action="/credentials" autocomplete="off"><input type="hidden" name="token" value="${token}"><p><label>Test publishable key <input type="password" name="anon" required autocomplete="off"></label></p><p><label>Test server key <input type="password" name="service" required autocomplete="off"></label></p><button>Start isolated RLS tests</button></form>`);
 if(req.method==='GET'&&req.url==='/status')return send(res,200,`<p>${running?'Running':'Idle'}</p><pre>${escape(report)}</pre><a href="/status">Refresh status</a>${credentials?`<form method="post" action="/run"><input type="hidden" name="token" value="${token}"><label>Test name filter (optional) <input name="pattern" maxlength="120"></label><button ${running?'disabled':''}>Run again</button></form>`:''}`);
 if(req.method!=='POST'||!['/credentials','/run'].includes(req.url))return send(res,404,'Not found');
 if(req.headers.origin!==origin)return send(res,403,'Wrong origin');
 let body='';for await(const chunk of req){body+=chunk;if(body.length>8192)return send(res,413,'Too large');}
 const form=new URLSearchParams(body);if(form.get('token')!==token)return send(res,403,'Wrong token');
 if(running)return send(res,409,'Tests are running');
 if(req.url==='/credentials'){
  try{credentials=validateCloudTarget({ref:TEST_PROJECT_REF,url:TEST_PROJECT_URL,anon:form.get('anon')?.trim(),service:form.get('service')?.trim()});}catch{return send(res,400,'Keys rejected. Values are not printed.');}
 }
 if(!credentials)return send(res,400,'Test keys missing');
 start((form.get('pattern')||'').slice(0,120));res.writeHead(303,{Location:'/status','Cache-Control':'no-store'});res.end();
});
server.listen(55339,'127.0.0.1',()=>console.log(`${origin}/ — dedicated test control ready. No keys stored on disk.`));
function stop(){if(running){console.log('Tests still running; wait for cleanup before stopping.');return;}credentials=null;server.close(()=>process.exit(0));}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
