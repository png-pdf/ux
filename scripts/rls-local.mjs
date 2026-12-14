import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const workspace=path.join(root,'tests','.supabase-rls');
const config=`project_id = "png-pdf-rls-isolated"

[api]
port = 55321
schemas = ["public", "graphql_public"]
extra_search_path = ["public", "extensions"]

[db]
port = 55322
shadow_port = 55320
major_version = 15

[db.seed]
enabled = false

[studio]
enabled = false

[inbucket]
enabled = false

[auth]
site_url = "http://127.0.0.1:5173"
enable_signup = false

[storage]
enabled = true
file_size_limit = "100MiB"

[analytics]
enabled = false

[edge_runtime]
enabled = false
`;

export function validateLocalStatus(status){
 const reject=()=>{throw Error('Refusing RLS target: expected isolated loopback API 55321 and database 55322.');};
 let api,db;
 try{api=new URL(status.API_URL);db=new URL(status.DB_URL);}catch{reject();}
 if(api.origin!=='http://127.0.0.1:55321'||api.pathname!=='/'||api.search||api.hash||api.username||api.password)reject();
 if(!['postgresql:','postgres:'].includes(db.protocol)||db.hostname!=='127.0.0.1'||db.port!=='55322'||db.pathname!=='/postgres')reject();
 if(typeof status.ANON_KEY!=='string'||!status.ANON_KEY||typeof status.SERVICE_ROLE_KEY!=='string'||!status.SERVICE_ROLE_KEY)throw Error('Local CLI status lacks required keys; values are not printed.');
 return {url:api.origin,anon:status.ANON_KEY,service:status.SERVICE_ROLE_KEY};
}

function prepare(){
 const dir=path.join(workspace,'supabase');const marker=path.join(dir,'config.toml');
 if(fs.existsSync(marker)&&fs.readFileSync(marker,'utf8')!==config)throw Error('Existing isolated config differs. Inspect it manually; nothing overwritten.');
 fs.mkdirSync(path.join(dir,'migrations'),{recursive:true});fs.writeFileSync(marker,config);
 for(const name of fs.readdirSync(path.join(root,'supabase','migrations')).filter(name=>name.endsWith('.sql'))){
  fs.copyFileSync(path.join(root,'supabase','migrations',name),path.join(dir,'migrations',name));
 }
 fs.copyFileSync(path.join(root,'tests','integration','fixture-aging.sql'),path.join(dir,'migrations','202612130000_test_fixture_aging.sql'));
 console.log('Prepared tests/.supabase-rls (separate project, ports 55320–55322). No database started or reset.');
}

function command(program,args){
 // Fixed arguments only. PowerShell resolves Windows CLI .cmd shims as well as .exe.
 const result=process.platform==='win32'
  ?spawnSync('powershell.exe',['-NoProfile','-Command',`& ${program} ${args.map(value=>`'${value.replaceAll("'","''")}'`).join(' ')}`],{cwd:root,encoding:'utf8'})
  :spawnSync(program,args,{cwd:root,encoding:'utf8'});
 if(result.error||result.status!==0)throw Error(`${program} unavailable or command failed. Raw CLI output withheld to avoid printing keys.`);
 return result.stdout;
}

function run(){
 if(fs.readFileSync(path.join(workspace,'supabase','config.toml'),'utf8')!==config)throw Error('Isolated config missing/different. Run pnpm rls:prepare and inspect.');
 if(fs.existsSync(path.join(workspace,'supabase','.temp','project-ref')))throw Error('Linked remote project detected: refusing RLS run.');
 // Detect schema drift instead of silently running tests against stale copied SQL.
 for(const name of fs.readdirSync(path.join(root,'supabase','migrations')).filter(name=>name.endsWith('.sql'))){
  if(fs.readFileSync(path.join(root,'supabase','migrations',name),'utf8')!==fs.readFileSync(path.join(workspace,'supabase','migrations',name),'utf8'))throw Error('Migration copy differs. Prepare again, then reapply only to the isolated local database.');
 }
 if(fs.readFileSync(path.join(root,'tests','integration','fixture-aging.sql'),'utf8')!==fs.readFileSync(path.join(workspace,'supabase','migrations','202612130000_test_fixture_aging.sql'),'utf8'))throw Error('Test fixture helper differs. Prepare the isolated stack again.');
 command('docker',['info','--format','{{.ServerVersion}}']);
 const status=JSON.parse(command('supabase',['status','--workdir','tests/.supabase-rls','--output','json']));
 const target=validateLocalStatus(status);
 const result=spawnSync(process.execPath,['--test','--test-concurrency=1','tests/integration/rls.test.mjs'],{
  cwd:root,stdio:'inherit',env:{...process.env,RLS_API_URL:target.url,RLS_ANON_KEY:target.anon,RLS_SERVICE_KEY:target.service,RLS_ISOLATED:'png-pdf-rls-isolated'},
 });
 process.exitCode=result.status??1;
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 try{if(process.argv.includes('--prepare'))prepare();else run();}
 catch{console.error('RLS BLOCKED: isolated Docker/Supabase unavailable, config invalid, or local stack not started. No RLS test passed. See TEST-PLAN-08.md.');process.exitCode=2;}
}
