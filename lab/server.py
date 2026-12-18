import pilot
from agents import *
import threading,time,base64
from http.server import BaseHTTPRequestHandler,HTTPServer
def api(db,p):
    b=p['base']
    if b not in domains: raise ValueError('Unknown base')
    a=p['action']
    if a=='adapter': return create_adapter(db,p['name'],p['vocabulary'],p['threshold'])
    if a=='graph':
        from graph import graph
        return {k:sorted(v) for k,v in graph(db.execute('select name,body from chunks where base=?',(b,))).items()}
    if a=='state':
        def rows(sql): return list(map(dict,db.execute(sql,(b,))))
        jobs=rows('select * from jobs where base=? order by id desc limit 30')
        for j in jobs: j['state']=json.loads(j['state'])
        return dict(runs=pilot.list_runs(db,b),notes=pilot.notes(db,b),cloud=bool(os.getenv('DEVMIND_CLOUD_KEY')),phases=pilot.STAGES,domains=domains,steps=STEPS,files=rows('select name,count(*) as chunks from chunks where base=? group by name'),jobs=jobs,memory=rows('select * from memory where base=? limit 50'),audit=rows('select * from audit where base=? order by id desc limit 60'))
    if a in ('start','pauseRun','resumeRun','retryRun','cancelRun','export','notes'): return pilot.action(db,b,p)
    if a=='upload':
        data=base64.b64decode(p['data'],validate=True)
        if not data: raise ValueError('Empty document')
        return index(db,b,p['name'],data,p.get('approve') is True)
    if a=='search': return search(db,b,p['question'],p['mode'])
    if a=='queue': return enqueue(db,b,p['question'],p['priority'],p['tool'],p['file'])
    if a in ['pause','resume','retry','cancel']: return control(db,b,p['id'],a)
    if p.get('approve') is not True: raise ValueError('Approval required')
    if a=='repair': return apply_repair(db,b,p['id'])
    if a=='rollback': return rollback(db,b)
    if a=='forget':
        db.execute('delete from memory where base=?',(b,))
        return audit(db,b,'Cleared solutions')
    if a=='delete': return index(db,b,p['name'],b'',True)
    raise ValueError('Unknown command')

class Handler(BaseHTTPRequestHandler):
    def reply(self,status,body,mime='application/json'):
        self.send_response(status)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'")
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        if self.headers.get('Host')!=host or self.path not in ['/','/lab.js','/autopilot.js']: return self.send_error(404)
        js=self.path.endswith('.js')
        self.reply(200,(ROOT/(self.path[1:] if js else 'index.html')).read_bytes(),'text/javascript' if js else 'text/html')
    def do_POST(self):
        if self.headers.get('Host')!=host or self.headers.get('Origin')!='http://'+host or self.path!='/api' or self.headers.get('Content-Type')!='application/json': return self.send_error(403)
        try:
            self.connection.settimeout(12)
            n=int(self.headers['Content-Length'])
            if not 0<n<2800000: raise ValueError('Request size')
            p=json.loads(self.rfile.read(n))
            with lock,db: res=api(db,p)
            self.reply(200,json.dumps(res).encode())
        except Exception as e:
            self.reply(400,json.dumps({'error':str(e)[:200]}).encode())
def worker():
    while True:
        time.sleep(.32)
        with lock,db: tick(db)
if __name__=='__main__':
    port=int(os.getenv('LAB_PORT','7319'))
    host=f'127.0.0.1:{port}'
    db=sqlite3.connect(os.getenv('LAB_DATABASE',str(ROOT/'lab.sqlite')),check_same_thread=False)
    db.row_factory=sqlite3.Row
    db.executescript((ROOT/'schema.sql').read_text())
    load_adapters(db)
    lock=threading.Lock()
    server=HTTPServer(('127.0.0.1',port),Handler)
    threading.Thread(target=pilot.worker,args=(db,lock),daemon=True).start()
    threading.Thread(target=worker,daemon=True).start()
    print('Agent Lab http://'+host,flush=True)
    server.serve_forever()
