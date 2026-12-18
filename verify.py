"""Run against a clean extract. Browser fixtures never touch the user's primary storage."""
import os,sys,tempfile,subprocess,shutil,time,urllib.request,signal
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
reports=Path('reports/clean')
reports.mkdir(exist_ok=True,parents=True)
def check(name,args,env=None):
    print(name,flush=True)
    with (reports/(name+'.log')).open('w') as f:
        subprocess.run(args,check=True,stdout=f,stderr=subprocess.STDOUT,timeout=300,env=env)
    print('PASS '+name,flush=True)
npm=shutil.which('npm')
for script in ['lint','build','build:server','test','test:regression']:
    check(script.replace(':','-'),[npm,'run',script])
check('lab',[sys.executable,'lab/test_lab.py'])
check('pilot',[sys.executable,'lab/test_pilot.py'])
with tempfile.TemporaryDirectory() as tmp,(reports/'server.log').open('w') as stream:
    env=dict(os.environ,LAB_DATABASE=str(Path(tmp)/'lab.sqlite'),DEVMIND_DATA_DIR=str(Path(tmp)/'studio'))
    p=subprocess.Popen([sys.executable,'start.py'],env=env,stdout=stream,stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name=='nt' else 0)
    try:
        for i in range(60):
            time.sleep(.2)
            if p.poll()!=None: raise RuntimeError('Launcher failed')
            try:
                for url in ['http://127.0.0.1:7319/','http://127.0.0.1:3000/api/v1/health']:
                    with urllib.request.urlopen(url,timeout=1) as r: assert r.status==200
                break
            except OSError: pass
        else: raise RuntimeError('Services unavailable')
        check('browser',[os.getenv('QA_PYTHON',sys.executable),'lab/browser_test.py'],env)
    finally:
        if p.poll() is None: p.send_signal(signal.CTRL_BREAK_EVENT if os.name=='nt' else signal.SIGINT)
        p.wait(timeout=10)
        if p.returncode: raise RuntimeError('Service shutdown failed')
print('PASS clean service shutdown')
