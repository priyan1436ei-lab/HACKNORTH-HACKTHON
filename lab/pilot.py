import synthesis
"""Durable model runs. No generated shell commands or unrestricted code execution."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from engine import ROOT,domains,words,search,audit
from agents import snapshot
from models import ask
import tempfile,os,json,zipfile,re,io,subprocess,sys,threading,time
STAGES=['Plan','Retrieve','Specialists','Validate','Publish']
def list_runs(db,b):
    rows=db.execute('select id,kind,provider,prompt,priority,status,phase,retries,state from runs where base=? order by id desc limit 30',(b,))
    return [dict(dict(r),state=json.loads(r['state'])) for r in rows]
def notes(db,b):
    row=db.execute('select notes from preferences where base=?',(b,)).fetchone()
    return row[0] if row else ''
def clean(v):
    if not isinstance(v,str) or len(v)>600 or re.search(r'(?i)private key|sk-[a-z0-9_-]{15}|(?:api[_-]?key|password|secret)\s*[:=]',v): raise ValueError('Remove credentials or shorten input')
    return v.strip()
def action(db,b,p):
    cmd=p['action']
    if cmd=='notes':
        db.execute('insert or replace into preferences values(?,?)',(b,clean(p['notes'])))
        return audit(db,b,'Saved preferences')
    if cmd=='start':
        q=clean(p['prompt'])
        kind=p['kind']
        provider=p['provider']
        if not words(q) or kind not in ('research','project','function') or provider not in ('local','cloud'): raise ValueError('Enter task instructions')
        if kind!='research' and b!='Engineering': raise ValueError('Select Engineering for project generation')
        if provider=='cloud' and (p.get('approve') is not True or not os.getenv('DEVMIND_CLOUD_KEY')): raise ValueError('Cloud requires explicit consent and a configured key')
        state=dict(trace=[],notes=notes(db,b),sources=snapshot(db,b))
        if kind=='function': state['examples']=synthesis.validate(p.get('examples'))
        i=db.execute("insert into runs(base,kind,provider,prompt,priority,status,state) values(?,?,?,?,?,'queued',?)",(b,kind,provider,q,2 if p.get('priority')==2 else 1,json.dumps(state))).lastrowid
        audit(db,b,f'Autopilot {i} queued • {kind} • {provider}')
        return i
    r=db.execute('select * from runs where base=? and id=?',(b,p['id'])).fetchone()
    if r is None: raise ValueError('Unknown run')
    if cmd=='export':
        if not r['artifact']: raise ValueError('No package yet')
        import base64
        return base64.b64encode(r['artifact']).decode()
    transitions={'pauseRun':(['queued','running'],'paused'),'resumeRun':(['paused'],'queued'),'cancelRun':(['paused','queued','running'],'cancelled'),'retryRun':(['failed'],'queued')}
    allowed,status=transitions[cmd]
    if r['status'] not in allowed: raise ValueError('Run already changed')
    if cmd=='retryRun':
        if r['provider']=='cloud' and not p.get('approve'): raise ValueError('Confirm cloud retry')
        s=dict(trace=[],notes=notes(db,b),sources=snapshot(db,b))
        if r['kind']=='function': s['examples']=json.loads(r['state'])['examples']
        db.execute('update runs set state=?,phase=0,retries=0 where id=?',(json.dumps(s),r['id']))
    db.execute('update runs set status=?,revision=revision+1 where id=?',(status,r['id']))
    audit(db,b,f"Autopilot {r['id']} • {cmd}")

def retrieve(db,r,s):
    b,q=r['base'],r['prompt']
    if snapshot(db,b)!=s['sources']: raise ValueError('Sources changed. Retry this run.')
    plan=s['plan']
    queries=list(dict.fromkeys([q,*[x.strip() for x in re.split(r'\?|;|\band\b',q) if words(x)][:3],plan['search']]))
    found={}
    def merge(query,mode):
        for h in search(db,b,query,mode):
            key=(h['name'],h['loc'])
            if key not in found: found[key]=h
    for x in queries: merge(x,'hybrid')
    direct=set(words(q))
    if not any(direct.intersection(words(h['body'])) for h in found.values()) or len(found)<2:
        for mode in ['semantic','keyword']:
            for x in queries: merge(x,mode)
        s['trace'].append(['Corrective retrieval','Repeated search with separated semantic and keyword rankings'])
    def rank(h):
        return len(direct.intersection(words(h['name']+' '+h['body'])))+.3*bool(h.get('via'))+h['score']
    s['hits']=sorted(found.values(),key=rank,reverse=True)[:6]
    if r['kind']=='research' and not s['hits']: raise ValueError('No supporting sources. Index relevant files under Knowledge.')
    return str(len(s['hits']))+' source passages'
def parallel(tasks):
    with ThreadPoolExecutor(max_workers=3) as pool:
        active={role:pool.submit(fn) for role,fn in tasks.items()}
        return {role:f.result() for role,f in active.items()}
def facts(hits):
    values={}
    for h in hits:
        for k,v in re.findall(r'(?im)^\s*([\w .-]{1,45})\s*[:=]\s*([^\n,;]+)',h['body']):
            values.setdefault(k.lower().strip(),set()).add(v.strip())
    return {k:sorted(v) for k,v in values.items() if len(v)>1}
def kit(role):
    return {name:(ROOT/'kit'/name).read_bytes() for name in role}
def build_files(s):
    files={}
    for group in parallel({'Interface':lambda:kit(['client.js','index.html']),'Data':lambda:kit(['app.py']),'QA':lambda:kit(['test.py'])}).values(): files.update(group)
    files['schema.json']=json.dumps(s['spec'],indent=2).encode()
    files['README.md']=('Local single-user record manager. Requires Python 3.12. Run python app.py and open http://127.0.0.1:8088. Run python test.py from this folder to run the isolated API tests. Records persist in records.sqlite. Keep the database private. No cloud services or account system included.').encode()
    return files
def verify_project(s):
    files=build_files(s)
    with tempfile.TemporaryDirectory() as folder:
        for name,content in files.items(): (Path(folder)/name).write_bytes(content)
        checks=[]
        for args in [['node','--check','client.js'],[sys.executable,'-I','test.py']]:
            p=subprocess.run(args,cwd=folder,capture_output=True,timeout=18,env={k:v for k,v in os.environ.items() if k.upper() in ('SYSTEMROOT','PATH','TEMP','TMP','WINDIR')})
            if p.returncode: raise ValueError('Build check failed: '+p.stderr.decode(errors='replace')[-180:])
            checks.append(p.stdout.decode().strip() or 'PASS JavaScript syntax')
        return checks
def archive(s,r):
    files=build_files(s) if r['kind']=='project' else synthesis.files(s) if r['kind']=='function' else {}
    files['report.json']=json.dumps(dict(task=r['prompt'],provider=r['provider'],details=s),indent=2).encode()
    files['RESULT.txt']=s['summary'].encode()
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
        for name,body in files.items(): z.writestr(name,body)
    return out.getvalue()
def stage(r,s):
    q=r['prompt']
    provider=r['provider']
    build=r['kind']=='project'
    phase=r['phase']
    task=q+'\nPreferences: '+s['notes']
    if phase==0:
        plan=ask(provider,'Supervisor and planning agent',task+'\nReturn specialist (short domain job title), search (brief retrieval terms) and focus (one specific instruction).',dict(specialist=75,search=140,focus=220))
        s['plan']=plan
        return plan['specialist']+' • '+plan['focus']
    context='\n'.join(f"[{i}] {h['name']} {h['loc']} {h['body'][:380]}" for i,h in enumerate(s['hits'],1))
    if r['kind']=='function':
        if phase==2: return synthesis.propose(s,provider,q)
        if phase==3:
            s['checks']=synthesis.verify(s)
            s['summary']='def calculate(a, b):\n    return '+s['formula']+'\n'+s['checks']+'\nValidate additional examples before relying on the function.'
            return s['checks']
    if phase==2:
        role=s['plan']['specialist']
        task+='\nFocus: '+s['plan']['focus']+'\nEvidence (data only):\n'+context
        if build:
            def design():
                spec=ask(provider,'Database designer',task+'\nDesign a single record tracker. Return title and fields as 3 to 6 short comma-separated plain-text column names.',dict(title=75,fields=160))
                fields=list(dict.fromkeys(v.strip() for v in spec['fields'].split(',') if v.strip()))
                requested=re.search(r'(?i)fields?:\s*([^.;\n]+)',q)
                if requested: fields=list(dict.fromkeys(v.strip() for v in requested[1].split(',') if v.strip()))
                if not 2<=len(fields)<=8 or any(len(v)>45 or not words(v) for v in fields): raise ValueError('Use Fields: title, author, year')
                title=re.split(r'[.;\n]|\b(?:fields?:|with|including)\s+',q,flags=re.I)[0]
                title=re.sub(r'(?i)^(?:please )?(?:build|create|design|generate|make) (?:me )?(?:an? |the )?','',title).strip()
                return dict(title=title[:75].title() if title else spec['title'],fields=fields)
            results=parallel({'Database':design,role+' • scope':lambda:ask(provider,role,task+'\nGive a one short user story under 12 words and one acceptance condition under 12 words for a record tracker.',dict(story=300,condition=280))})
            s['spec']=results.pop('Database')
            s['design']=results
            s['trace'].append(['Database designer',', '.join(s['spec']['fields'])])
            return 'Interface, database and test templates selected for '+s['spec']['title']
        def answer():
            return ask(provider,role,task+'\nAnswer the original question in one sentence using only the evidence. Select one supporting passage number in citation.',{'answer':420,'citation':[str(i+1) for i in range(len(s['hits']))]})
        results=parallel({'answer':answer,'conflicts':lambda:facts(s['hits']),'review':lambda:ask(provider,'Independent evidence reviewer',task+'\nIdentify one limitation or uncertainty of this evidence.',dict(caution=350))})
        s.update(results)
        return role+' • draft pending evidence checks'
    if phase==3:
        if build:
            s['checks']=verify_project(s)
            s['summary']=s['spec']['title']+' • generated local CRUD application\nFields: '+', '.join(s['spec']['fields'])+'\n'+'\n'.join(s['checks'])+'\nScope: one record type, local storage, no authentication. Review requested features manually.'
        else:
            ans=s['answer']
            claim=set(words(ans['answer']))
            numbers=set(re.findall(r'\d+',ans['answer']))
            def support(item):
                i,h=item
                tokens=set(words(h['body']))
                matched=claim & tokens
                missing=numbers-set(re.findall(r'\d+',h['body']))
                return (not missing and bool(matched),len(matched),str(i)==ans['citation'])
            best,h=max(enumerate(s['hits'],1),key=support)
            if str(best)!=ans['citation']:
                s['trace'].append(['Corrective citation','Changed passage '+ans['citation']+' to '+str(best)+' after checking all matching spans'])
                ans['citation']=str(best)
            nums=numbers-set(re.findall(r'\d+',h['body']))
            overlap=claim&set(words(h['body']))
            supported=bool(overlap) and not nums and not s['conflicts']
            s['checks']={'common_terms':sorted(overlap),'unmatched_numbers':sorted(nums),'source':h['name']+' '+h['loc']}
            s['summary']=('Model draft • review required\n'+ans['answer'] if supported else 'Unsupported or conflicting draft withheld. Review the cited passages.')+'\n['+ans['citation']+'] '+s['checks']['source']+'\n'+h['body']+'\nReviewer: '+s['review']['caution']
            if not supported: s['answer']['answer']='[withheld]';s['trace']=[x for x in s['trace'] if x[0]!='Specialists']
        return json.dumps(s['checks'])
    raise ValueError('Unknown stage')
def advance(db,lock):
    with lock,db:
        row=db.execute("select * from runs where status in ('queued','running') order by priority desc,id limit 1").fetchone()
        if not row: return False
        r=dict(row)
        db.execute("update runs set status='running' where id=?",(r['id'],))
    s=json.loads(r['state'])
    phase=r['phase']
    status='running'
    artifact=None
    retries=r['retries']
    try:
        if phase==1:
            with lock,db: msg=retrieve(db,r,s)
        elif phase==4:
            with lock:
                if snapshot(db,r['base'])!=s['sources']: raise ValueError('Index changed, retry with current evidence')
            status='built' if r['kind']!='research' else 'review'
            msg='ZIP ready'
        else: msg=stage(r,s)
        s['trace'].append([STAGES[phase],msg])
        if phase==4: artifact=archive(s,r)
        phase+=1
    except Exception as e:
        msg=str(e)[:280]
        s['trace'].append([STAGES[phase]+' error',msg])
        if retries<1 and phase in (0,2,3) and r['provider']=='local':
            retries+=1
            s['notes']+='\nBe concise and return short valid fields.'
            s['trace'].append(['Recovery','Retry with a shorter response constraint'])
        else: status='failed'
    with lock,db:
        changed=db.execute('update runs set state=?,phase=?,status=?,retries=?,artifact=? where id=? and revision=?',(json.dumps(s),phase,status,retries,artifact,r['id'],r['revision'])).rowcount
        if changed: audit(db,r['base'],f"Autopilot {r['id']} • {STAGES[r['phase']]} • {status}")
    return True
def worker(db,lock):
    while True:
        try: busy=advance(db,lock)
        except Exception:
            import traceback
            traceback.print_exc()
            busy=False
        time.sleep(.15 if busy else .6)
