import { createHash } from 'node:crypto';
import { scorePrompt } from './vendor/score.ts';
import { detectRepeatingSuffix, detectSequenceRepeat, hashToolCall } from './vendor/loop.ts';

// A fresh decision for a human request, never for text retrieved from a site or tool.
export function effort(input: string) {
  const text = input.replace(/^\s*<system_instructions>[\s\S]*?<\/system_instructions>\s*/i, '').trim();
  if (/^(?:привет|здравствуй(?:те)?|спасибо|добрый (?:день|вечер)|hi|hello|hey|sup|thanks|ок|ok)[\s!?.]*$/iu.test(text)) return 'none';
  if (/архитектур|спроектируй|взаимоблокиров|гонк[аиу] данных|сложн\S* миграц|глубок\S* анализ|\b(?:architecture|deadlock|race condition|think deeply|ultrathink)\b/i.test(text)) return 'high';
  const {score} = scorePrompt(text, false);
  if (score >= 6) return 'high';
  if (/исправ\S* (?:\S+ ){0,3}(?:ошиб|баг|паден|регресс)|отлад|расслед|разберись|рефактор|оптимиз|нескольк\S* (?:файл|модул)|почему .*не работ|\b(?:debug|bug|regression|traceback|refactor|multiple files)\b/i.test(text)) return 'medium';
  if (/браузер|открой сайт|найди (?:на|в) |\b(?:browse|browser|search the web)\b/i.test(text)) return 'low';
  return score >= 3 ? 'medium' : 'low';
}

const digest = (s:string) => createHash('sha256').update(s).digest('hex');
export function callKey(name:string, args:any) {
  // Changing only the timeout or argument order is not a new approach.
  const input = name === 'bash' && typeof args?.command === 'string' ? {command:args.command.trim()} : args;
  return digest(hashToolCall(name, input));
}
export function resultKey(key:string, error:boolean, text:string) {
  return key + ':' + digest((error?'err:':'ok:')+text);
}
export class Progress {
  history:string[] = [];
  failures = 0;
  blocked = 0;
  failedKeys:string[] = [];
  // Executed results, not just arguments: changed progress breaks an apparent cycle.
  record(key:string, result:string, error:boolean) {
    this.failures = error ? this.failures+1 : 0;
    if (error) this.failedKeys = [...this.failedKeys.slice(-5),key];
    else this.failedKeys = [];
    this.history = [...this.history.slice(-23), result];
    const repeat = this.cycle() > 0;
    if (!repeat && !error) this.blocked = 0;
    return repeat;
  }
  cycle() { return detectSequenceRepeat(this.history); }
  block(key:string) {
    const width=this.cycle();
    const loop = width && this.history.slice(-width).some(result=>result.startsWith(key+':'));
    // Errors can include changing timestamps or random temporary paths.
    if (!loop && this.failedKeys.slice(-2).filter(k=>k===key).length < 2 && this.failures < 6) return;
    this.blocked++;
    const terminate = this.blocked >= 2 || this.failures >= 6;
    return {block:true, terminate, reason:terminate ? 'Muse: stopped repeated tool failures or a no-progress loop.' : 'Muse: repeated call or cycle without progress. Do not retry. Change approach or report the blocker.'};
  }
}

// Reuse pi-loop-police's linear Z scan. Require three consecutive substantial copies;
// two identical paragraphs can be legitimate. Never inspect partial tool arguments.
export function runaway(tail:string, thinking:boolean) {
  const min=thinking ? 240 : 480;
  if (tail.length < min*3 || (!thinking && tail.includes('```'))) return false;
  const hit=detectRepeatingSuffix(tail,min,{MAX_WINDOW:2048});
  if (!hit) return false;
  const w=tail.length-hit.cleanPrefix.length;
  return tail.length>=3*w && tail.slice(-3*w,-2*w)===tail.slice(-w);
}

export function deadlines(command:string, timeout?:number) {
  const build=/\b(?:cmake|ninja|make|msbuild|nvcc|cargo|gradle|mvn|dotnet|pytest|ffmpeg|pip|uv sync|npm (?:ci|install|test|run)|pnpm|yarn|go (?:build|test)|build\.(?:cmd|bat|sh))\b/i.test(command);
  if (timeout !== undefined && timeout > 0 && Number.isFinite(timeout)) {
    const hard = Math.min(3600,timeout);
    return {hard, idle:Math.min(hard,build ? 900 : 180)};
  }
  return build ? {hard:3600,idle:600} : {hard:300,idle:60};
}

// Wrap Pi's backend, retaining its process-tree kill, stderr, output spill and user cancellation.
export function watched(backend:any, policy=deadlines) {
  return {async exec(command:string, cwd:string, options:any) {
    const {hard,idle}=policy(command,options.timeout);
    const stop=new AbortController();
    const signal=options.signal ? AbortSignal.any([options.signal,stop.signal]) : stop.signal;
    const timer=idle<hard ? setTimeout(()=>stop.abort(),idle*1000) : undefined;
    try {
      return await backend.exec(command,cwd,{...options,signal,timeout:hard,onData(data:Buffer){
        if (data.length) timer?.refresh();
        options.onData(data);
      }});
    } catch (e) {
      if (stop.signal.aborted && !options.signal?.aborted) throw Error(`timeout:${idle} idle`);
      throw e;
    } finally {clearTimeout(timer);}
  }};
}
