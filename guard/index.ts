// Loaded explicitly by pi-muse.cmd only. No global Pi extensions, background workers or model calls.
import type {ExtensionAPI} from '@earendil-works/pi-coding-agent';
import {createBashToolDefinition,createLocalBashOperations,getAgentDir,truncateHead,truncateTail} from '@earendil-works/pi-coding-agent';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {Progress,callKey,resultKey,runaway,effort,watched} from './policy.ts';

const auto=process.env.MUSE_AUTO_THINKING !== '0' && !process.argv.some(s=>/^--thinking(?:=|$)/.test(s));
const asText=(content:any[])=>content?.filter(x=>x.type==='text').map(x=>x.text).join('\n') ?? '';

export default function guard(pi:ExtensionAPI) {
  if (process.env.MUSE_ACCESS==='full') {
    const bash=createBashToolDefinition(process.cwd(),{operations:watched(createLocalBashOperations())});
    pi.registerTool({...bash,executionMode:'sequential'});
  }
  let progress=new Progress();
  let decision='low', previous='', manual=false;
  let stream='', stride=0, kind='', stopped=false;
  const active=new Map<string,{key:string,recorded:boolean,blocked?:boolean}>();
  let spill:Promise<string>|undefined, serial=0;
  pi.on('session_shutdown',async()=>{
    const dir=await spill?.catch(()=>undefined);
    if (dir) await rm(dir,{recursive:true,force:true}).catch(()=>{});
  });
  pi.on('before_agent_start',e=>{
    if (e.messageType!=='user') return;
    decision=effort(e.prompt);
    progress=new Progress();active.clear();stopped=false;
  });
  pi.on('thinking_level_select',e=>{manual=e.level!=='low';});
  pi.on('before_provider_request',(event,ctx)=>{
    if (!auto || manual || ctx.model?.provider!=='bxd' || ctx.model.id!=='muse-glimmer-uncensored' || ctx.thinkingLevel!=='low') return;
    const body=event.payload as any;
    if (!Array.isArray(body?.messages)) return;
    // Muse puts strength in the system prefix. Do not invalidate an expensive live KV cache
    // for a minor route change. A manual selection always takes precedence.
    let next=progress.failures>=2 ? 'high' : decision;
    if (previous && (ctx.getContextUsage()?.tokens??0)>12000 && progress.failures<2 &&
        (next==='low'||next==='none') && (previous==='medium'||previous==='high')) next=previous;
    previous=next;
    if(ctx.mode==='tui') ctx.ui.setStatus('muse-auto',`Muse auto: ${next}`);
    return {...body,reasoning_effort:next};
  });

  pi.on('message_start',()=>{stream='';stride=0;kind='';});
  pi.on('message_update',(e,ctx)=>{
    const part=e.assistantMessageEvent;
    if (stopped || (part.type!=='thinking_delta' && part.type!=='text_delta')) return;
    if (part.type!==kind) {kind=part.type;stream='';stride=0;}
    stream=(stream+part.delta).slice(-6144); stride+=part.delta.length;
    if (stride<128) return;
    stride=0;
    if (runaway(stream,part.type==='thinking_delta')) {
      stopped=true;stream='';
      if(ctx.hasUI) ctx.ui.notify('Muse: остановлена повторяющаяся генерация.','warning');
      ctx.abort();
    }
  });
  pi.on('message_end',()=>{stream='';});
  pi.on('tool_execution_start',e=>{
    active.set(e.toolCallId,{key:callKey(e.toolName,e.args),recorded:false});
  });
  pi.on('tool_call',(e,ctx)=>{
    const key=callKey(e.toolName,e.input);
    const denied=progress.block(key);
    active.set(e.toolCallId,{key,recorded:false,blocked:!!denied});
    if (denied?.terminate && ctx.hasUI) ctx.ui.notify(denied.reason,'warning');
    return denied;
  });
  pi.on('tool_result',async e=>{
    const state=active.get(e.toolCallId);
    const raw=asText(e.content);
    let warning='';
    if(state) {
      state.recorded=true;
      if(progress.record(state.key,resultKey(state.key,e.isError,raw),e.isError))
        warning='\n[Muse: unchanged result or repeating cycle. Use the evidence; do not repeat.]';
      else if(progress.failures>=2) warning='\n[Muse: repeated errors. Change approach or report the blocker.]';
    }
    if(e.content.length!==1 || e.content[0].type!=='text' || e.parentToolCallId) return;
    let text=raw;
    const details=e.details as any;
    if(e.toolName==='read' && !e.isError && e.input.limit==null) {
      const head=truncateHead(raw,{maxBytes:14336,maxLines:360});
      if(head.truncated && head.outputLines>0 && !head.firstLineExceedsLimit)
        text=`${head.content}\n\n[Muse: read offset=${Number(e.input.offset||1)+head.outputLines} to continue; use limit for an exact range.]`;
    } else if(['bash','find','grep','ls'].includes(e.toolName) && (Buffer.byteLength(raw)>8192 || details?.truncation?.truncated)) {
      // Pi keeps up to 1 MiB for scripted consumers, even when its native 2K-line tail
      // has already lost the start of the log. Don't open model-supplied file paths.
      const typed=e.structuredContent as any;
      const source:string=e.toolName==='bash' && details?.truncation?.truncated &&
        typeof typed?.output==='string' && !typed.truncated ? typed.output +
          (typed.exit_code ? `\nCommand exited with code ${typed.exit_code}` : '') : raw;
      let file=details?.fullOutputPath;
      if(!file && serial<128) {
        try {
          spill??=mkdtemp(join(getAgentDir(),'muse-output-'));
          const path=join(await spill,`${++serial}.txt`);
          await writeFile(path,source,{flag:'wx',mode:0o600});file=path;
        } catch { /* Leave the native result intact on write failure. */ }
      }
      if(file) {
        const head=truncateHead(source,{maxBytes:2304,maxLines:50});
        const tail=truncateTail(source,{maxBytes:3328,maxLines:70});
        const middle=source.slice(head.content.length,source.length-tail.content.length);
        const errors=middle.split(/\r?\n/).filter(s=>/\b(error|fatal|exception|panic|fail(?:ed|ure)?|traceback|denied|warning)\b|ошибк|отказано/i.test(s));
        const keyLines=[...new Set(errors)].slice(0,8).map(s=>s.slice(0,240)).join('\n');
        text=`${head.content}\n[Muse: middle compressed, ${Buffer.byteLength(source)} bytes received. Read: ${file}]\n${keyLines}\n${tail.content}`;
      }
    }
    if(text===raw && !warning)return;
    // Only the model-facing text changes. Preserve typed output, exit code, errors and UI metadata.
    return {content:[{type:'text' as const,text:text+warning}],structuredContent:e.structuredContent};
  });
  pi.on('tool_execution_end',(e,ctx)=>{
    const state=active.get(e.toolCallId);active.delete(e.toolCallId);
    if (!state || state.blocked || state.recorded || !e.isError) return;
    // Malformed calls can bypass tool_call/tool_result altogether.
    progress.record(state.key,resultKey(state.key,true,asText(e.result?.content)),true);
    if (progress.failures>=6 || (progress.failures>=3 && progress.cycle())) {
      if(ctx.hasUI)ctx.ui.notify('Muse: остановлен цикл некорректных вызовов.','warning');
      ctx.abort();
    }
  });
}
