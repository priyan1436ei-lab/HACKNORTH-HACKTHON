import re,json,math,hashlib,collections,sys,subprocess,tempfile,os,sqlite3
from pathlib import Path
from latent import similarities
ROOT=Path(__file__).resolve().parent
domains=json.loads((ROOT/'domains.json').read_text())
def connect(path):
    db=sqlite3.connect(path)
    db.row_factory=sqlite3.Row
    db.executescript((ROOT/'schema.sql').read_text())
    return db

def words(s):
    return [x for x in re.findall(r'\w+',s.lower()) if x not in 'what where when why which is was are do does the for how can in to of and a an on it i please find check show me my'.split()]

def embed(base,s):
    terms=words(s)
    v=collections.Counter()
    for term in terms:
        v[term]+=1
        for group in domains[base]['concepts']:
            if term in group.split(): v['@'+group.split()[0]]+=2
    return {k:math.sqrt(n) for k,n in v.items()}

def search(db,b,q,mode='hybrid'):
    query=embed(b,q)
    tok=set(words(q))
    rows=[dict(x) for x in db.execute('select * from chunks where base=?',(b,))]
    freq=collections.Counter()
    for r in rows:
        r['v']=json.loads(r.pop('vector'))
        freq.update(r['v'].keys())
    def weight(k): return 1+math.log((len(rows)+1)/(freq[k]+1))
    def norm(v): return math.sqrt(sum(weight(k)*n*n for k,n in v.items())) or 1
    nq=norm(query)
    latent=similarities(db,b,rows,freq,query) if mode!='keyword' else None
    for i,r in enumerate(rows):
        v=r.pop('v')
        r['semantic']=round(sum(weight(k)*v.get(k,0)*n for k,n in query.items())/(norm(v)*nq),4)
        if latent is not None:
            r['topic']=round(latent[i],4)
            r['semantic']=round(min(1.,r['semantic']+.32*latent[i]),4)
        r['keyword']=round(len(tok.intersection(v))/max(1,len(tok)),4)
        r['score']=.55*r['semantic']+.45*r['keyword'] if mode=='hybrid' else r[mode]
        if mode=='hybrid' and q.lower() in r['body'].lower(): r['score']+=.2
    rows.sort(key=lambda r:-r['score'])
    if mode=='hybrid':
        from graph import expand
        expand(rows,domains[b]['minimum'])
        rows.sort(key=lambda r:-r['score'])
    return [dict(r,score=round(r['score'],4)) for r in rows if r['score']>=domains[b]['minimum']][:7]

def audit(db,b,event):
    db.execute('insert into audit(base,event) values(?,?)',(b,event))

def process(name,data,tool='parse'):
    if tool=='parse' and name.lower().endswith(('.png','.jpg','.jpeg')):
        from image_text import read
        return [('OCR '+loc,text) for loc,text in process('ocr.txt',read(data))]
    script=ROOT/('ingest.py' if tool=='parse' else 'validate.py')
    with tempfile.TemporaryDirectory() as tmp:
        p=subprocess.run([sys.executable,'-I',str(script),name],input=data,capture_output=True,timeout=10,cwd=tmp,env={k:os.environ[k] for k in ('SystemRoot','PATH') if k in os.environ})
    if p.returncode: raise ValueError('Worker exited '+str(p.returncode))
    result=json.loads(p.stdout)
    if 'error' in result: raise ValueError(result['error'])
    return result

def index(db,b,name,data,confirm=False,undo=False):
    if not re.fullmatch(r'[\w][\w .-]{0,99}',name) or name.lower().endswith(('.env','.pem','.key')): raise ValueError('Invalid file name')
    if len(data)>2000000: raise ValueError('2 MB maximum')
    old=db.execute('select * from documents where base=? and name=?',(b,name)).fetchone()
    digest=hashlib.sha256(data).hexdigest()
    if old and digest==old['digest']: return 'Unchanged'
    if old and not confirm: raise ValueError('Confirm replacement')
    parts=process(name,data) if data else []
    count=db.execute('select count(*) from chunks where base=? and name<>?',(b,name)).fetchone()[0]
    if count+len(parts)>2000: raise ValueError('Base limit 2000 chunks')
    if not undo: db.execute('insert into history(base,name,prior) values(?,?,?)',(b,name,old['body'] if old else None))
    db.execute('delete from chunks where base=? and name=?',(b,name))
    db.execute('delete from documents where base=? and name=?',(b,name))
    if parts:
        db.execute('insert into documents values(?,?,?,?)',(b,name,digest,data))
        db.executemany('insert into chunks values(?,?,?,?,?)',[(b,name,l,t,json.dumps(embed(b,name+' '+t))) for l,t in parts])
    db.execute('delete from topics where base=?',(b,))
    db.execute('delete from memory where base=?',(b,))
    audit(db,b,('Rollback ' if undo else 'Changed ')+name)
    return f'{len(parts)} chunks'

def rollback(db,b):
    row=db.execute('select * from history where base=? order by id desc limit 1',(b,)).fetchone()
    if not row: raise ValueError('No changes')
    index(db,b,row['name'],row['prior'] or b'',True,True)
    db.execute('delete from history where id=?',(row['id'],))

def load_adapters(db):
    for name,config in db.execute('select name,config from adapters'):
        domains[name]=json.loads(config)

def create_adapter(db,name,vocabulary,threshold):
    name=name.strip()
    if not re.fullmatch(r'[A-Za-z][A-Za-z0-9 _-]{1,39}',name) or name.casefold() in {b.casefold() for b in domains}: raise ValueError('Choose a new base name with 2–40 letters, spaces or numbers')
    if len(vocabulary)>1500 or len(domains)>=32: raise ValueError('Maximum 32 bases and 1500 characters')
    groups=[' '.join(words(line)) for line in vocabulary.splitlines() if line.strip()]
    if any(len(line.split())<2 for line in groups): raise ValueError('Enter at least two related words per row')
    if not .1<=float(threshold)<=.7: raise ValueError('Threshold out of range')
    config=dict(concepts=groups,minimum=float(threshold),tools=['evidence'])
    db.execute('insert into adapters values(?,?)',(name,json.dumps(config)))
    audit(db,name,'Created read-only knowledge adapter')
    domains[name]=config
    return name
