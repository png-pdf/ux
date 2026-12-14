import {defineConfig} from '@playwright/test';
import {smokeSettings} from './scripts/smoke-settings.mjs';
const {baseURL,isCI}=smokeSettings();
export default defineConfig({
 testDir:'./tests/smoke',testMatch:'*.spec.mjs',
 fullyParallel:false,workers:1,retries:0,timeout:60000,
 expect:{timeout:15000},forbidOnly:true,globalTimeout:240000,
 outputDir:'test-results',preserveOutput:'never',
 reporter:[['./tests/smoke/safe-reporter.mjs']],
 use:{
  baseURL,
  browserName:'chromium',channel:isCI?undefined:'chrome',headless:true,
  viewport:{width:1280,height:900},locale:'ru-RU',
  acceptDownloads:true,ignoreHTTPSErrors:false,
  trace:'off',screenshot:'off',video:'off',
 },
});
