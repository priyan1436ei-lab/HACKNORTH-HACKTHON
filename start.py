import signal
signal.signal(signal.SIGINT,signal.default_int_handler)
if hasattr(signal,"SIGBREAK"): signal.signal(signal.SIGBREAK,signal.default_int_handler)
import sys,os,subprocess,time,urllib.request
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
procs=[]
try:
    for cmd,url in [([sys.executable,'lab/server.py'],'http://127.0.0.1:7319/'),(['node','dist-server/server.cjs'],'http://127.0.0.1:3000/api/v1/health')]:
        child_env=dict(os.environ,PORT='3000',LAB_PORT='7319',HOST='127.0.0.1',NODE_ENV='production')
        if cmd[0]=='node':
            child_env.pop('DEVMIND_CLOUD_KEY',None)
        p=subprocess.Popen(cmd,env=child_env)
        procs.append(p)
        for i in range(60):
            time.sleep(.15)
            if p.poll()!=None: raise SystemExit('Service exited during startup')
            try:
                with urllib.request.urlopen(url,timeout=1) as r: assert r.status==200
                break
            except OSError: pass
        else: raise SystemExit('Startup timeout '+url)
    print('Open http://127.0.0.1:3000 • Agent Lab http://127.0.0.1:7319',flush=True)
    while all(p.poll()==None for p in procs): time.sleep(.5)
    raise SystemExit('Service exited unexpectedly')
except KeyboardInterrupt: pass
finally:
    for p in procs:
        if p.poll()==None: p.terminate()
        p.wait()
