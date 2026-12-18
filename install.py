import sys,subprocess,os,shutil
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
npm=shutil.which('npm')
if not npm: raise SystemExit('Install Node.js 24 with npm')
for cmd in [[sys.executable,'-m','pip','install','-r','requirements.txt'],[npm,'ci','--ignore-scripts','--no-audit'],[npm,'run','lint'],[npm,'run','build'],[npm,'run','build:server']]:
    subprocess.run(cmd,check=True)
subprocess.run([sys.executable,'lab/weights.py'],check=True)
