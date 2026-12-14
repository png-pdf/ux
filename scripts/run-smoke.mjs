import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {smokeSettings} from './smoke-settings.mjs';
try{smokeSettings();}catch(error){console.error(error.message);process.exit(1);}
const args=process.argv.slice(2);
if(args.some(arg=>arg!=='--headed'))throw Error('Only --headed is supported; use the configured safe reporter.');
const child=spawn(process.execPath,[fileURLToPath(import.meta.resolve('@playwright/test/cli')),'test',...args],{
 stdio:'inherit',env:{...process.env,DEBUG:'',PWDEBUG:''},
});
child.on('error',()=>{console.error('Smoke runner could not start.');process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code??1;});
