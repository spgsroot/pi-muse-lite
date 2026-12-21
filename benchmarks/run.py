"""Run the 13 synthetic file fixtures through the real CLI. Never log prompts or model text."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
from fixtures import CASES

ROOT = Path(__file__).resolve().parents[1]

def check(name):
    prompt, files, edits, expected = CASES[name]
    with tempfile.TemporaryDirectory(prefix='muse-check-') as td:
        cwd = Path(td)
        for path, content in files.items():
            target = cwd / path
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_text(content, encoding='utf8')
        start = time.monotonic()
        p = subprocess.run(['cmd.exe','/d','/c','call',str(ROOT/'bin/pi-muse.cmd'),'--mode','json','--no-session','-p'],
                           input=prompt.encode(),cwd=cwd,env={**os.environ,'MUSE_ACCESS':'workspace'},
                           timeout=120,capture_output=True)
        seconds = round(time.monotonic()-start,3)
        events = [json.loads(line) for line in p.stdout.splitlines() if line.startswith(b'{')]
        messages = [e['message'] for e in events if e['type']=='message_end' and e['message']['role']=='assistant']
        if not messages:
            raise RuntimeError(f'{name}: no assistant response; check local /health and run npm run setup')
        calls = [e['toolName'] for e in events if e['type']=='tool_execution_start']
        errors = sum(1 for e in events if e['type']=='tool_execution_end' and e.get('isError'))
        stop = messages[-1]['stopReason']
        text = ''.join(c['text'] for c in messages[-1]['content'] if c['type']=='text')
        want = {**files, **edits}
        paths = {p.relative_to(cwd).as_posix() for p in cwd.rglob('*') if p.is_file()}
        correct = paths==set(want)
        for path, value in want.items():
            file = cwd/path
            if not file.is_file() or file.is_symlink() or not file.resolve().is_relative_to(cwd.resolve()):
                correct = False
                continue
            actual = file.read_text(encoding='utf8', errors='replace')
            if name=='create':actual=actual.rstrip('\n')
            correct &= actual == value
        ok = p.returncode==0 and stop=='stop' and bool(text.strip()) and all(s in text for s in expected) and correct and (name!='greeting' or not calls)
        usage=messages[0]['usage']
        return dict(case=name,ok=ok,sec=seconds,calls=calls,errors=errors,first=usage['input']+usage['cacheRead'],
                    new=sum(x['usage']['input'] for x in messages),out_tokens=sum(x['usage']['output'] for x in messages),stop=stop)

def main():
    cli=argparse.ArgumentParser();cli.add_argument('out',type=Path);args=cli.parse_args()
    results=[]
    with args.out.open('x',encoding='utf8') as out:
        for name in CASES:
            row=check(name);results.append(row)
            print(name,row['ok'],row['sec'],row['calls'],flush=True)
        json.dump(results,out,indent=2)
    print('passed',sum(r['ok'] for r in results),'/',len(results),'total',round(sum(x['sec'] for x in results),3))
    return 0 if all(r['ok'] for r in results) else 1

if __name__=='__main__':raise SystemExit(main())
