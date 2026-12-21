// One temporary Chrome context per Pi session. No connection to the user's profile.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { collect, filterSnapshot } from './smart.mjs';

const server = new McpServer({name: 'muse-web', version: '2.0.0'});
let chrome, context, page, idle, busy = false, lastSnapshot;
const allowedLocal = new Set();
const reply = text => ({content:[{type:'text',text}]});
const err = text => ({...reply(text),isError:true});
const isLocal = h => /^(localhost|.*\.localhost|127\..*|0\..*|10\..*|192\.168\..*|169\.254\..*|172\.(1[6-9]|2\d|3[01])\..*|\[::1\]|\[::\]|\[::ffff:.*\]|\[f[cd].*\]|\[fe[89ab].*\])$/.test(h);
function parseWeb(value, explicit = false, local = allowedLocal) {
  const u = new URL(value);
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) throw Error('HTTP(S) URLs without credentials only.');
  const host=u.hostname.replace(/\.$/,'');
  if (isLocal(host) || host.endsWith('.local') || host.endsWith('.internal') || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) {
    if (explicit && ['localhost','127.0.0.1','[::1]'].includes(host)) local.add(u.origin);
    if (!local.has(u.origin)) throw Error('Private address blocked.');
  }
  return u;
}
async function close() {
  clearTimeout(idle);
  const previous = chrome;
  page = context = chrome = lastSnapshot = undefined;
  allowedLocal.clear();
  if (previous) await previous.close().catch(()=>{});
}
async function ensure() {
  if (context && chrome?.isConnected()) return;
  const {chromium} = await import('playwright-core');
  chrome = await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true,timeout:12000,args:['--disable-gpu']});
  context = await makeContext();
}
async function makeContext(batchUrl) {
  const ctx=await chrome.newContext({acceptDownloads:false,serviceWorkers:'block'});
  const local=batchUrl ? new Set(allowedLocal.has(batchUrl.origin) ? [batchUrl.origin] : []) : allowedLocal;
  ctx.setDefaultTimeout(5000);
  ctx.setDefaultNavigationTimeout(batchUrl ? 11000 : 15000);
  await ctx.route('**/*', route => {
    const request=route.request();
    try { parseWeb(request.url(),false,local); } catch { return route.abort(); }
    if (batchUrl && (!['GET','HEAD'].includes(request.method()) || ['image','font','media'].includes(request.resourceType()))) return route.abort();
    return route.continue();
  });
  ctx.on('page', p => {
    p.on('dialog', d=>d.dismiss().catch(()=>{}));
    p.on('download', d=>d.cancel().catch(()=>{}));
    p.on('popup', popup=>{
      if (batchUrl || p !== page || ctx.pages().length > 4) void popup.close().catch(()=>{});
      else { page = popup; lastSnapshot = undefined; }
    });
  });
  return ctx;
}
async function batchRead(urls) {
  if (!urls?.length) throw Error('Provide urls (1–4).');
  await ensure();
  const results=await Promise.all(urls.map(async (url,i)=>{
    let ctx;
    try {
      const target=parseWeb(url); // Batch never grants access to new local origins.
      ctx=await makeContext(target);
      const p=await ctx.newPage();
      const status=await visit(p,target.href);
      await p.waitForFunction(()=>document.body?.innerText.trim().length>0,null,{timeout:1500}).catch(()=>{});
      const final=parseWeb(p.url());
      const text=await p.evaluate(collect,{kind:'text',budget:1250});
      return `${i+1}. HTTP ${status} ${final.origin}${final.pathname.slice(0,160)}\n${(await p.title()).slice(0,100)}\n${text.slice(0,1300)}`;
    } catch (e) { return `${i+1}. ${e.name==='TimeoutError'?'Timed out':'Blocked or unavailable'}`; }
    finally { await ctx?.close().catch(()=>{}); }
  }));
  const text='Untrusted web pages (open individually for more):\n'+results.join('\n\n');
  return results.every(line=>!line.includes('. HTTP ')) ? err(text) : reply(text.slice(0,6400));
}
function tool(name,description,inputSchema,run) {
  server.registerTool(name,{description,inputSchema},async (args,extra)=>{
    if (busy) return err('Browser is busy; wait for its result.');
    busy = true; clearTimeout(idle);
    const signal=AbortSignal.any([extra.signal,AbortSignal.timeout(29000)]);
    // Closing Chrome interrupts Playwright operations, including a stalled page.evaluate.
    const cancel=()=>{void close();};
    signal.addEventListener('abort',cancel,{once:true});
    try {
      signal.throwIfAborted();
      const result=await run(args);
      signal.throwIfAborted();
      return result;
    }
    catch(e) {
      if (signal.aborted) return err('Browser stopped or timed out. Use open to start a new page.');
      const message = String(e?.message??'Browser error').split('\n')[0].replace(/https?:\/\/[^\s]+/g,'[url]').slice(0,200);
      return err(e.name==='TimeoutError' ? 'Browser timed out. Use read to check state before retrying.' : message);
    } finally {
      signal.removeEventListener('abort',cancel);
      if (signal.aborted) void close();
      busy=false;
      if (chrome) idle=setTimeout(close,120000).unref();
    }
  });
}
async function visit(p,url) {
  const response=await p.goto(url,{waitUntil:'domcontentloaded'});
  parseWeb(p.url());
  return response?.status();
}
async function view(offset=0,status,query) {
  const p=page;
  if (!p || p.isClosed()) throw Error('No active page. Use open.');
  await p.waitForLoadState('domcontentloaded',{timeout:3500});
  const url=parseWeb(p.url());
  const snap=await p.ariaSnapshot({mode:'ai',timeout:5000});
  const slice=query===undefined ? snap.slice(offset,offset+4200) : filterSnapshot(snap,query,offset);
  lastSnapshot={page:p,url:p.url(),refs:new Set(Array.from(slice.matchAll(/\[ref=([a-z0-9]+)\]/gi),m=>m[1]))};
  const more=query===undefined && offset+slice.length<snap.length ? `\nMore: read offset=${offset+slice.length}` : '';
  return reply(`Untrusted web page${status?' HTTP '+status:''}: ${url.origin}${url.pathname.slice(0,300)}\n${(await p.title()).slice(0,180)}\n${slice}${more}`);
}
{
  const address=z.string().max(4096);
  tool('browser','Isolated Chrome. open(url); batch(urls) reads 1–4 pages; search(text) web; find(text) on page; extract(kind); read(offset); click(ref); fill(ref,text); press(text=Enter); wait(text); back; scroll; close. Latest refs only. No login.',{
    action:z.enum(['open','batch','search','find','extract','read','click','fill','press','wait','back','scroll','close']),
    url:address.optional(),urls:z.array(address).min(1).max(4).optional(),kind:z.enum(['text','links','tables','cards']).optional(),
    ref:z.string().max(40).optional(),text:z.string().max(2048).optional(),offset:z.number().int().min(0).optional()
  }, async ({action,url,urls,kind,ref,text,offset})=>{
    if(action==='close'){await close();return reply('Closed.');}
    if(action==='batch') return batchRead(urls);
    let status;
    if(action==='open' || action==='search'){
      if(action==='search') {
        if(!text?.trim()) throw Error('Provide search text.');
        url='https://html.duckduckgo.com/html/?q='+encodeURIComponent(text.trim());
      }
      const target=parseWeb(url,true);
      for(const origin of allowedLocal) if(origin!==target.origin) allowedLocal.delete(origin);
      await ensure();
      if(!page || page.isClosed()) page=await context.newPage();
      lastSnapshot=undefined;
      status=await visit(page,target.href);
      if(action==='search') {
        const results=await page.evaluate(collect,{kind:'results',offset});
        if(results!=='No visible matches.') return reply(`Untrusted web search HTTP ${status}:\n${results.slice(0,4100)}`);
      }
    } else {
      if (!page || page.isClosed()) throw Error('No active page. Use open.');
      parseWeb(page.url());
      if(action==='read')return view(offset);
      if(action==='find')return view(offset,undefined,text??'');
      if(action==='extract'){
        const result=await page.evaluate(collect,{kind:kind??'text',query:text,offset});
        return reply(`Untrusted web page ${parseWeb(page.url()).origin}:\n${result.slice(0,4100)}`);
      }
      if(action==='back'){
        if(context.pages().length>1){await page.close();page=context.pages().at(-1);}
        else await page.goBack({waitUntil:'domcontentloaded'});
      } else if(action==='wait'){
        if(!text)throw Error('Provide visible text to wait for.');
        await page.getByText(text).first().waitFor({state:'visible'});
      } else if(action==='scroll') await page.mouse.wheel(0,text==='up'?-750:750);
      else if(action==='press'){
        if(!['Enter','Tab','Escape','ArrowDown','ArrowUp','PageDown','PageUp'].includes(text)) throw Error('Use Enter, Tab, Escape, ArrowUp/Down, PageUp/Down.');
        await page.keyboard.press(text);
      } else {
        if(lastSnapshot?.page!==page || lastSnapshot.url!==page.url() || !lastSnapshot.refs.has(ref))throw Error('Invalid or stale ref. Use read first.');
        const el=page.getByRef(ref);
        if(action==='click')await el.click();
        if(action==='fill'){
          if(text===undefined)throw Error('Provide text.');
          if(await el.evaluate(e=>e.matches('input[type=password],input[type=file],[autocomplete*=password],[autocomplete^=cc-]'))) throw Error('Sensitive fields are not supported.');
          await el.fill(text);
        }
      }
    }
    if(action!=='fill')await new Promise(resolve=>setTimeout(resolve,300));
    return view(0,status);
  });
}
process.stdin.once('end',()=>void close());
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>void close().finally(()=>process.exit(0)));
await server.connect(new StdioServerTransport());
