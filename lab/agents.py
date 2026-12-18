from engine import *
STEPS=['Supervisor','Planning','Research','Retrieval','Reasoning','Execution','Testing','Verification','Report Generation']
def enqueue(db,b,q,priority=1,tool='evidence',file=''):
    if tool not in domains[b]['tools']: raise ValueError('Tool denied')
    if not words(q) or len(q)>500: raise ValueError('Enter a specific question')
    if tool!='evidence' and not file.endswith('.py' if tool=='python-check' else '.json'): raise ValueError('Choose a matching indexed file')
    j=db.execute("insert into jobs(base,question,priority,status,step,state) values(?,?,?,'queued',0,?)",(b,q,int(priority),json.dumps(dict(tool=tool,file=file,trace=[])))).lastrowid
    audit(db,b,f'Queued #{j}')
    return j
def snapshot(db,b):
    return dict(db.execute('select name,digest from documents where base=?',(b,)))
def run(db,j,s,agent):
    b,q=j['base'],j['question']
    if agent=='Supervisor':
        s['sources']=snapshot(db,b)
        if s['tool'] not in domains[b]['tools']: raise ValueError('Permission denied')
        return f"{len(s['sources'])} sources • {s['tool']}"
    if s['sources']!=snapshot(db,b): raise ValueError('Index changed')
    if agent=='Planning':
        s['queries']=[v.strip() for v in re.split(r'\?|;|\band\b',q) if words(v)][:4] or [q]
        return ' / '.join(s['queries'])
    if agent=='Research':
        s['prior']=dict(db.execute('select question,answer from memory where base=? and question=?',(b,q))).get(q)
        terms=collections.Counter(k for row in db.execute('select vector from chunks where base=?',(b,)) for k in json.loads(row[0]) if k in words(q))
        s['terms']=sorted(terms,key=terms.get)
        return 'Indexed terms • '+', '.join(s['terms'])+(' • previous solution available' if s['prior'] else '')
    if agent=='Retrieval':
        queries=s['queries']
        if j['attempt'] and s['terms']: queries=queries+s['terms'][:2]
        hits=[search(db,b,query) for query in queries]
        s['hits']=list({(h['name'],h['loc']):h for group in zip_longest(*hits) for h in group if h}.values())[:10]
        if s['tool']!='evidence':
            specific=search(db,b,s['file'],'keyword')
            target=[h for h in specific if h['name']==s['file']]
            if not target: raise ValueError('Selected file is not indexed')
            s['hits']=(target+[h for h in s['hits'] if h['name']!=s['file']])[:10]
        if not s['hits']: raise ValueError('No supporting evidence')
        return f"{len(s['hits'])} citations"
    if agent=='Reasoning':
        facts=collections.defaultdict(set)
        for h in s['hits']:
            for key,val in re.findall(r'(?im)^\s*([\w .-]{1,45})\s*[:=]\s*([^\n,;]+)',h['body']):
                facts[key.lower().strip()].add(val.strip())
        s['conflicts']={k:sorted(v) for k,v in facts.items() if len(v)>1}
        return f"{len(s['conflicts'])} conflicting settings"
    if agent=='Execution':
        if s['tool']=='evidence':
            s['quotes']=[]
            for i,h in enumerate(s['hits'],1):
                lines=h['body'].splitlines()
                line=max(lines,key=lambda l:len(set(embed(b,l))&set(embed(b,q))))
                s['quotes'].append(f"[{i}] {line[:350]}")
            return 'Extracted supporting lines'
        row=db.execute('select body from documents where base=? and name=?',(b,s['file'])).fetchone()
        if not row: raise ValueError('Missing file')
        s['validation']=process(s['file'],row[0],s['tool'])
        if 'repair' in s['validation']:
            s['trace'].append(['Self-Healing','Checked a missing colon correction with the Python parser. Approval required.'])
        return json.dumps(s['validation'])
    if agent=='Testing':
        s['tested']=all(db.execute('select 1 from chunks where base=? and name=? and loc=? and body=?',(b,h['name'],h['loc'],h['body'])).fetchone() is not None for h in s['hits'])
        return 'Citation integrity '+str(s['tested'])
    if agent=='Verification':
        s['verified']=s['tested'] and not s['conflicts'] and s.get('validation',{}).get('valid',True) and (s['tool']!='evidence' or all(any(h['keyword'] or h['semantic']>=.24 for h in search(db,b,x)) for x in s['queries']))
        return 'Evidence checks passed' if s['verified'] else 'Needs human review'
    if agent=='Report Generation':
        s['report']='\n'.join([q,*s.get('quotes',[str(s.get('validation'))]),'',*[f"[{i}] {h['name']} · {h['loc']}" for i,h in enumerate(s['hits'],1)]])
        if s['verified']: db.execute('insert or replace into memory values(?,?,?)',(b,q,s['report']))
        if s.get('prior'):
            s['report']+='\nPrevious verified result '+('matches.' if s['prior']==s['report'] else 'differs. Review both snapshots.')
        return 'Report ready'
from itertools import zip_longest
def tick(db):
    j=db.execute("select * from jobs where status in ('running','queued') order by priority desc,id limit 1").fetchone()
    if not j: return
    s=json.loads(j['state'])
    step,attempt=j['step'],j['attempt']
    agent=STEPS[step]
    try:
        message=run(db,j,s,agent)
        step+=1
        status=('verified' if s['verified'] else 'review') if step==len(STEPS) else 'running'
    except Exception as exc:
        message=str(exc)[:200]
        status='failed'
        if attempt<2:
            s['trace'].append([agent,message])
            agent='Self-Healing'
            attempt+=1
            step=0
            s={k:s[k] for k in ('trace','tool','file')}
            message='Refresh snapshot and expand retrieval • attempt '+str(attempt)
            status='queued'
    s['trace'].append([agent,message])
    db.execute('update jobs set step=?,attempt=?,status=?,state=? where id=?',(step,attempt,status,json.dumps(s),j['id']))
    audit(db,j['base'],f"#{j['id']} {agent} • {status}")

def control(db,b,i,action):
    transitions={'pause':(['queued','running'],'paused'),'resume':(['paused'],'queued'),'cancel':(['paused','queued','running'],'cancelled'),'retry':(['failed','review'],'queued')}
    allowed,status=transitions[action]
    j=db.execute('select * from jobs where id=? and base=?',(i,b)).fetchone()
    if not j or j['status'] not in allowed: raise ValueError('Invalid transition')
    if action=='retry':
        s=json.loads(j['state'])
        db.execute('update jobs set step=0,attempt=0,state=? where id=?',(json.dumps(dict(tool=s['tool'],file=s['file'],trace=[])),i))
    db.execute('update jobs set status=? where id=?',(status,i))
    audit(db,b,f'{action} #{i}')

def apply_repair(db,b,i):
    j=db.execute("select * from jobs where id=? and base=? and status='review'",(i,b)).fetchone()
    if not j: raise ValueError('Review job required')
    s=json.loads(j['state'])
    if s['tool']!='python-check' or s['sources']!=snapshot(db,b): raise ValueError('Stale or invalid proposal')
    fix=s['validation']['repair']
    name=s['file']
    raw=db.execute('select body from documents where base=? and name=?',(b,name)).fetchone()[0]
    lines=raw.decode('utf-8').splitlines(keepends=True)
    pos=fix['line']-1
    assert lines[pos].rstrip('\r\n')==fix['before']
    lines[pos]=fix['after']+lines[pos][len(fix['before']):]
    data=''.join(lines).encode()
    if not process(name,data,'python-check')['valid']: raise ValueError('Patch validation failed')
    index(db,b,name,data,True)
    db.execute("update jobs set status='repaired' where id=?",(i,))
    audit(db,b,f'Approved repair #{i}')
    return enqueue(db,b,j['question'],j['priority'],s['tool'],name)
