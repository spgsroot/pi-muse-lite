import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'..');
const base=join(root,'agent');const m=pathToFileURL(join(root,'bin','context.mjs')).href;
for(const ctx of [120000,130000,131072,200000,224000,260000,55555]) {
  process.env.PI_CODING_AGENT_DIR=base;
  globalThis.fetch=async (url,options)=>{
    assert.equal(url,'http://127.0.0.1:8080/health');assert.equal(options.redirect,'error');
    return {ok:true,json:async()=>({model:'muse-glimmer-uncensored',status:'ok',max_context:ctx})};
  };
  await import(`${m}?test=${ctx}`);
  const dir=process.env.PI_CODING_AGENT_DIR;
  const p=JSON.parse(await readFile(join(dir,'models.json'),'utf8')).providers.bxd;
  assert.equal(p.baseUrl,'http://127.0.0.1:8080/v1');assert.equal(p.models[0].contextWindow,ctx===55555?131072:ctx);
  assert.equal(p.models[0].maxTokens,16384);
  console.log('PASS',ctx,p.models[0].contextWindow);
}
