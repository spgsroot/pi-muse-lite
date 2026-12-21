"""Exercise the new actions through Pi and the real model on fresh, loopback-only data."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import subprocess as s,threading,os,json,tempfile,secrets
root=Path(__file__).resolve().parents[1]
a,b=[secrets.token_hex(4) for _ in range(2)]
class Fixture(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_GET(self):
        data={'/':'<a href="/one">One</a> <a href="/two">Two</a>', '/one':f'<main>Ticket one: {a}</main>', '/two':f'<main>Ticket two: {b}</main>', '/table':'<p>Filler words here.</p>'*360+f'<table><tr><th>Ticket</th><td>{b}</td></tr></table>'}
        self.send_response(200 if self.path in data else 404);self.send_header('Content-type','text/html; charset=utf-8');self.end_headers();self.wfile.write(data.get(self.path,'').encode())

def check(action,prompt,expect):
    with tempfile.TemporaryDirectory(prefix='muse-smart-') as td:
        p=s.run(['cmd.exe','/d','/c','call',str(root/'bin/pi-muse.cmd'),'--mode','json','--no-session','-p'],cwd=td,input=prompt.encode(),env={**os.environ,'MUSE_ACCESS':'workspace'},capture_output=True,timeout=85)
        events=[json.loads(line) for line in p.stdout.splitlines() if line.startswith(b'{')]
        actions=[e['args'].get('action') for e in events if e['type']=='tool_execution_start' and e['toolName']=='mcp__web__browser']
        messages=[e['message'] for e in events if e['type']=='message_end' and e['message']['role']=='assistant']
        answer=''.join(c.get('text','') for c in messages[-1]['content'] if c['type']=='text') if messages else ''
        ok=p.returncode==0 and action in actions and all(x in answer for x in expect)
        print(action,actions,'correct',ok,flush=True)
        assert ok,(answer[:160],p.stderr[:320])
with ThreadingHTTPServer(('127.0.0.1',0),Fixture) as srv:
    threading.Thread(target=srv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{srv.server_port}'
    try:
        check('extract',f'В браузере открой {url}/table. Используй extract kind=tables. Назови код Ticket.',[b])
        check('batch',f'Открой в браузере {url}/. Затем одним действием batch прочитай {url}/one и {url}/two. Верни оба кода Ticket.',[a,b])
    finally:srv.shutdown()
