import subprocess,sys,os,json,tempfile,urllib.request,urllib.error
with tempfile.TemporaryDirectory() as tmp:
    p=subprocess.Popen([sys.executable,'-I','app.py'],stdout=subprocess.PIPE,text=True,env=dict(os.environ,RECORD_DB=os.path.join(tmp,'test.sqlite'),RECORD_PORT='0'))
    try:
        url=p.stdout.readline().strip()
        def api(**obj):
            r=urllib.request.Request(url+'/api',data=json.dumps(obj).encode() if obj else None,headers={'Origin':url,'Content-Type':'application/json'})
            with urllib.request.urlopen(r,timeout=4) as f: return json.load(f)
        assert b'client.js' in urllib.request.urlopen(url,timeout=4).read()
        v=['Synthetic']*len(api()['spec']['fields'])
        api(action='create',values=v)
        row=api()['items'][0]
        assert row['values']==v
        v[0]='Updated'
        api(action='edit',values=v,id=row['id'])
        assert api()['items'][0]['values']==v
        api(action='delete',id=row['id'])
        assert not api()['items']
        try: api(action='create',values=[])
        except urllib.error.HTTPError as e: assert e.code==400
        else: raise AssertionError('Validation')
        print('PASS frontend route, create, read, edit, delete and malformed record rejection')
    finally: p.terminate();p.wait(timeout=4)
