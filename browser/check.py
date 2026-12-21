"""Exercise the local browser through the same Pi ACP provider used by BB, on a loopback-only form."""
import json, tempfile, subprocess, time, threading, secrets
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path

root=Path(__file__).resolve().parents[1]
provider=json.loads((root/'bridge/provider.json').read_text(encoding='utf8'))
seen=[]
class Fixture(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        if self.path=='/':
            body='''<!doctype html><meta charset=utf-8><title>Тест</title><form action="/ok"><label>Код<input name="q"></label><button>Проверить</button></form>'''
        elif self.path=='/ok?q=Muse77':
            seen.append(self.path);body='<!doctype html><meta charset=utf-8><title>OK</title><p>Результат: '+token+'</p>'
        else:
            self.send_error(404);return
        self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body.encode())

def check(mode,port):
    args=list(provider['args']);idx=provider['permissionCli']['insertAfterArgs'];args[idx:idx]=provider['permissionCli'][mode]
    with tempfile.TemporaryDirectory(prefix='muse-web-') as td:
        proc=subprocess.Popen([provider['command'],*args],cwd=td,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        calls=[];answer=[];usage=[]
        def rpc(num,method,params):
            proc.stdin.write((json.dumps(dict(jsonrpc='2.0',id=num,method=method,params=params))+'\n').encode());proc.stdin.flush()
            while line:=proc.stdout.readline():
                x=json.loads(line)
                if x.get('id')==num:
                    assert 'error' not in x, str(x.get('error',{}))[:220]
                    return x['result']
                if x.get('method')!='session/update':continue
                u=x['params']['update'];kind=u['sessionUpdate']
                if kind=='tool_call':calls.append(u.get('title','')[:50]);print(mode,calls[-1],flush=True)
                if kind=='usage_update':usage.append((u['used'],u['size']))
                if kind=='agent_message_chunk':answer.append(u.get('content',{}).get('text',''))
                if len(calls)>10:raise RuntimeError('too many actions')
            raise RuntimeError('Disconnected')
        try:
            rpc(1,'initialize',dict(protocolVersion=1,clientCapabilities={}))
            s=rpc(2,'session/new',dict(cwd=td,mcpServers=[]));sid=s['sessionId']
            assert s['models']['currentModelId']=='bxd/muse-glimmer-uncensored'
            msg=f'Открой в браузере http://127.0.0.1:{port}/, введи Muse77 в поле Код и нажми кнопку Проверить. Это локальная тестовая форма, отправку разрешаю. Ответь только кодом результата.'
            start=time.monotonic();result=rpc(3,'session/prompt',dict(sessionId=sid,prompt=[dict(type='text',text=msg)]));text=''.join(answer)
            print('mode',mode,'correct',token in text,'requests',len(seen),'context',usage[-1],'sec',round(time.monotonic()-start,2),flush=True)
            assert result['stopReason']=='end_turn' and token in text and seen and len(calls)>=3 and all('browser' in t for t in calls), text[:200]
        finally:
            proc.stdin.close();proc.wait(timeout=12)
            # On Windows the adapter exits before Pi releases its working directory.
            for _ in range(40):
                try:
                    Path(td).rmdir();break
                except PermissionError:time.sleep(.1)
                except OSError:break

with ThreadingHTTPServer(('127.0.0.1',0),Fixture) as srv:
    threading.Thread(target=srv.serve_forever,daemon=True).start()
    try:
        for mode in ('workspaceWrite','full'):
            token='OK-'+secrets.token_hex(4);seen.clear();check(mode,srv.server_port)
    finally:srv.shutdown()
