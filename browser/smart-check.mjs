// Local integration test: real MCP stdio + sandboxed Chrome, no internet or user profile.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {collect, filterSnapshot} from './smart.mjs';
let active=0, peak=0, posts=0;
const site=createServer((req,res)=>{
  if(req.method!=='GET') posts++;
  res.setHeader('content-type','text/html; charset=utf-8');
  if(req.url.startsWith('/slow')) {
    active++; peak=Math.max(peak,active);
    setTimeout(()=>{active--;res.end(`<nav>NOISE</nav><main><p>${req.url}</p><p hidden>HIDDEN</p><p>${'B'.repeat(2200)}</p></main>`);},600);
  } else if(req.url==='/hang') return;
  else if(req.url==='/results') res.end('<a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2F">Target</a>');
  else res.end(`<!doctype html><title>Fixture</title><nav>NOISE</nav><main><a href="/test">Project</a><a href="javascript:void(0)">BAD</a><input type=password aria-label="secret"><table><tr><th>Title</th><th>Count</th></tr><tr><td>Ряд</td><td>41</td></tr></table><article>Example card <a href="/detail">Source</a></article>${'<p>visible content</p>'.repeat(280)}<button onclick="this.textContent='Verified'">Проверить</button></main>`);
});
await new Promise(r=>site.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${site.address().port}`;
const client=new Client({name:'regression',version:'1'});
const transport=new StdioClientTransport({command:process.execPath,args:['server.mjs'],cwd:import.meta.dirname,stderr:'inherit'});
const call=(action,args={},options)=>client.callTool({name:'browser',arguments:{action,...args}},undefined,options);
async function run(action,args={},error=false) {
  const r=await call(action,args); const text=r.content[0].text;
  assert.equal(!!r.isError,error,action+': '+text.slice(0,200));return text;
}
try {
  await client.connect(transport);
  assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['browser']);
  assert.match(filterSnapshot('zero\nFoo [ref=e7]','FOO'),/e7/);
  for(const url of ['file:///C:/Windows/win.ini','http://name:pw@example.org','http://192.168.1.1','http://[::ffff:127.0.0.1]/']) await run('open',{url},true);
  const first=await run('open',{url:base});assert.match(first,/More: read/);assert.doesNotMatch(first,/Проверить/);
  assert.match(await run('extract',{kind:'tables'}),/Ряд \| 41/);
  const links=await run('extract',{kind:'links'});assert.match(links,/Project → http/);assert.doesNotMatch(links,/javascript|BAD/);
  assert.match(await run('extract',{kind:'cards'}),/Example card Source → http/);
  const txt=await run('extract',{kind:'text'});assert.doesNotMatch(txt,/NOISE/);assert.match(txt,/More: offset/);
  const next=+txt.match(/offset=(\d+)/)[1];assert.match(await run('extract',{kind:'text',offset:next}),/Проверить/);
  await run('click',{ref:'e99999'},true);
  const found=await run('find',{text:'проверить'});const ref=found.match(/\[ref=(\w+)\]/)[1];
  const batch=await run('batch',{urls:[base+'/slow1',base+'/slow2','http://192.168.1.1',base+'/slow3']});
  assert.match(batch,/slow1[\s\S]*slow2[\s\S]*3\. Blocked[\s\S]*slow3/);assert.doesNotMatch(batch,/NOISE|HIDDEN/);assert.ok(batch.length<6300);assert.ok(peak>1);
  await run('click',{ref});assert.match(await run('find',{text:'Verified'}),/Verified/);
  assert.equal(posts,0);
  await run('close');await run('read',{},true);
  // Exercise the fixed search extractor without contacting a search provider.
  const {chromium}=await import('playwright-core');const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true,args:['--disable-gpu']});
  try {const p=await browser.newPage();await p.goto(base+'/results');assert.equal(await p.evaluate(collect,{kind:'results'}),'Target → https://example.org/');} finally {await browser.close();}
  await run('open',{url:base});
  await assert.rejects(call('open',{url:base+'/hang'},{signal:AbortSignal.timeout(300)}));
  await new Promise(r=>setTimeout(r,700));
  assert.match(await run('open',{url:base}),/Fixture/);await run('close');
  console.log('PASS smart browser: single tool, DOM, links, refs, batch, permissions, search parser, cancellation/reopen; peak='+peak);
} finally { await client.close();site.closeAllConnections();site.close(); }
