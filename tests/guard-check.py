"""Hermetic test of Muse + real Pi CLI + deterministic loopback SSE endpoint, no model required."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import os,subprocess,tempfile,json,time,threading,shutil
from pathlib import Path
from contextlib import ExitStack
ROOT=Path(__file__).resolve().parents[1]
MODEL='muse-glimmer-uncensored'
class Fixture(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers['content-length'])))
        calls.append(data); n=len(calls)
        self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
        def emit(delta,finish=None):
            c=dict(id='chatcmpl-fixture',object='chat.completion.chunk',created=int(time.time()),model=MODEL,choices=[dict(index=0,delta=delta,finish_reason=finish)])
            self.wfile.write(('data: '+json.dumps(c)+'\n\n').encode());self.wfile.flush()
        emit(dict(role='assistant'))
        if steps=='runaway':
            try:
                for _ in range(120):
                    emit(dict(reasoning_content='This is an exact repetition for stream cancellation. '*3));time.sleep(.012)
                emit(dict(content='UNEXPECTED'));emit({},'stop')
            except (ConnectionAbortedError,ConnectionResetError,BrokenPipeError):return
        elif n<=len(steps):
            name,args=steps[n-1]
            emit(dict(tool_calls=[dict(index=0,id='call_'+str(n),type='function',function=dict(name=name,arguments=json.dumps(args)))]))
            emit({},'tool_calls')
        else:
            emit(dict(content='Done'));emit({},'stop')
        self.wfile.write(b'data: [DONE]\n\n')

def check(title,prompt,level,plan=(),mode='workspace',extra=(),expected=None):
    global calls,steps
    calls=[];steps=plan
    cmd=['cmd.exe','/d','/c','call',str(ROOT/'bin/pi-muse.cmd'),'--mode','json','--no-session','--agent-dir',str(agent),'--no-mcp',*extra,'-p']
    p=subprocess.run(cmd,cwd=project,env={**os.environ,'MUSE_ACCESS':mode},input=prompt.encode(),capture_output=True,timeout=24)
    logs=p.stderr.decode(errors='replace');events=[json.loads(line) for line in p.stdout.splitlines() if line.startswith(b'{')]
    assert (p.returncode==0 or plan=='runaway') and calls and 'failed to load' not in logs.lower(),(p.returncode,logs[:1200],str(events[-1:])[:400])
    assert not [e for e in events if 'extension_error'==e.get('type')],title
    if plan=='runaway':
        answers=[e['message'] for e in events if e['type']=='message_end' and e['message']['role']=='assistant']
        assert len(calls)==1 and answers and answers[-1]['stopReason']=='aborted' and 'UNEXPECTED' not in str(answers),str(answers)[-300:]
        print('PASS stream guard: aborted',flush=True);return
    names={t['function']['name'] for t in calls[0]['tools']}
    assert names==({'bash','write','read','edit'} if mode=='full' else {'read','edit','write','grep','find'}),names
    levels=[r.get('reasoning_effort') for r in calls];assert levels[0]==level,(title,levels,logs[:500])
    assert len(calls)==(expected or len(plan)+1),(title,len(calls),[r['messages'][-1].get('content','')[-120:] for r in calls[1:]],logs[:500])
    print('PASS',title,levels,flush=True)
    return [r['messages'][-1].get('content','') for r in calls[1:]],events

with tempfile.TemporaryDirectory(dir=ROOT/'agent',prefix='muse-check-') as td, ThreadingHTTPServer(('127.0.0.1',0),Fixture) as srv, ExitStack() as cleanup:
    agent=Path(td)/'agent';agent.mkdir();project=Path(td)/'project';project.mkdir()
    threading.Thread(target=srv.serve_forever,daemon=True).start();cleanup.callback(srv.shutdown)
    config=json.loads((ROOT/'agent/models.json').read_text(encoding='utf8'));config['providers']['bxd']['baseUrl']=f'http://127.0.0.1:{srv.server_port}/v1'
    (agent/'models.json').write_text(json.dumps(config),encoding='utf8')
    for name in ['settings.json','SYSTEM.md']:shutil.copyfile(ROOT/'agent'/name,agent/name)
    (project/'doc.txt').write_text(''.join(f'Строка {n} example text\n' for n in range(1,1001)),encoding='utf8')
    (project/'a').write_text('A');(project/'b').write_text('B')
    check('off','Привет!','none')
    check('low','Открой сайт в браузере','low')
    check('medium','Исправь ошибку в модуле','medium')
    check('high','Спроектируй архитектуру очереди','high')
    check('manual','Привет!','medium',extra=['--thinking','medium'])
    read=lambda p:('read',dict(path=p))
    check('stream','Inspect','low','runaway')
    msgs,_=check('file ranges','Read the sample','low',[read('doc.txt'),('read',dict(path='doc.txt',offset=361,limit=400))])
    assert 'offset=361' in msgs[0] and 'Строка 361 ' not in msgs[0] and 'Строка 760 ' in msgs[1],(msgs[0][-160:],msgs[1][-120:])
    msgs,_=check('errors','Check missing inputs','low',[read('missing1'),read('missing2'),read('a')]);assert calls[2]['reasoning_effort']=='high'
    msgs,events=check('cycle','Check two keys','low',[read('a'),read('b')]*4,expected=6)
    assert 'repeating cycle' in msgs[3] and 'Do not retry' in msgs[4],msgs
    msgs,_=check('invalid inputs','Check file paths','low',[('read',{})]*7,expected=3)
    msgs,_=check('progress','Check a changed file','low',[read('a'),('write',dict(path='a',content='updated')),read('a')]);assert 'updated' in msgs[2]
    log=('bash',dict(command="printf 'HEAD\\n'; seq 1 2700; printf 'ERROR: KEEP_ME\\n'; seq 1 2500; printf 'TAIL\\n'; exit 7"))
    msgs,_=check('logs','Run tests','low',[log],mode='full');s=msgs[0]
    assert all(v in s for v in ['HEAD','TAIL','KEEP_ME','code 7','Read:']) and len(s)<8000,(len(s),s[:150],s[-160:])
    print('Compressed Bash bytes:',len(('HEAD\n'+''.join(str(i)+'\n' for i in range(1,2701))+'ERROR: KEEP_ME\n'+''.join(str(i)+'\n' for i in range(1,2501))+'TAIL\n').encode()),'->',len(s.encode()),flush=True)
    assert not list(agent.glob('muse-output-*'))
    msgs,_=check('recover spill','Inspect the file','low',[('grep',dict(path='doc.txt',pattern='Строка',limit=450))])
    assert 'Read:' in msgs[0] and len(msgs[0])<8000 and not list(agent.glob('muse-output-*')),msgs[0][-180:]
    before=time.monotonic();msgs,_=check('timeout','Run command','low',[('bash',dict(command='sleep 8; echo BAD > forbidden',timeout=0.4))],mode='full')
    assert 'timed out' in msgs[0] and time.monotonic()-before<7 and not (project/'forbidden').exists(),msgs[0]
