import unittest,threading,tempfile,zipfile,io,json
from engine import connect,index,ROOT,search
from server import api
import pilot
class Pilot(unittest.TestCase):
    def setUp(self):
        self.db=connect(':memory:')
        self.lock=threading.Lock()
        for f in (ROOT/'demo').iterdir(): index(self.db,'Engineering',f.name,f.read_bytes())
        self.db.commit()
    def call(self,action,**p):
        with self.db: return api(self.db,dict(action=action,base='Engineering',**p))
    def finish(self):
        for _ in range(12):
            if not pilot.advance(self.db,self.lock): break
        job=self.call('state')['runs'][0]
        print(job['status'],job['state']['trace'],flush=True)
        return job
    def test_project(self):
        i=self.call('start',kind='project',provider='local',prompt='Build a library book tracker. Fields: Title, Author, Year')
        self.call('pauseRun',id=i)
        self.assertFalse(pilot.advance(self.db,self.lock))
        self.call('resumeRun',id=i)
        r=self.finish()
        self.assertEqual(r['status'],'built')
        import base64
        z=zipfile.ZipFile(io.BytesIO(base64.b64decode(self.call('export',id=i))))
        self.assertEqual(json.loads(z.read('schema.json'))['fields'],['Title','Author','Year'])
        self.assertIsNone(z.testzip())
    def test_research(self):
        self.call('start',kind='research',provider='local',prompt='What port does the gateway listen on?')
        r=self.finish()
        self.assertEqual(r['status'],'review')
        self.assertTrue(any('8123' in x['body'] for x in r['state']['hits']))
        self.assertIn('8123',r['state']['answer']['answer'])
        self.assertFalse(r['state']['checks']['unmatched_numbers'])
        self.assertIn('config.py',r['state']['checks']['source'])
    def test_cloud_denied(self):
        with self.assertRaises(ValueError): self.call('start',kind='research',provider='cloud',prompt='private query')
    def test_adapter(self):
        import engine
        self.call('adapter',name='Teaching',vocabulary='student learner pupil',threshold=.16)
        del engine.domains['Teaching']
        engine.load_adapters(self.db)
        index(self.db,'Teaching','lesson.txt',b'student notes')
        self.assertEqual(search(self.db,'Teaching','pupil')[0]['name'],'lesson.txt')
        self.assertFalse(search(self.db,'Engineering','pupil'))
        with self.assertRaises(ValueError): api(self.db,dict(base='Teaching',action='start',provider='local',prompt='build app',kind='project'))
        del engine.domains['Teaching']
    def test_function(self):
        self.call('start',kind='function',provider='local',prompt='Multiply two numbers',examples=[[2,3,6],[4,5,20],[-1,8,-8]])
        r=self.finish()
        self.assertEqual(r['status'],'built')
        self.assertTrue(pilot.synthesis.match(r['state']['formula'],[[7,9,63]]))
    def test_formula_guard(self):
        for bad in ('a.real','f(a)','a ** b','a[0]','a if b else 0'):
            with self.assertRaises(ValueError): pilot.synthesis.safe(bad)
    def test_graph(self):
        index(self.db,'Engineering','main.py',b'import gateway\nunique_entry()')
        self.assertTrue(any('gateway.py' in x.get('via','') and x['name']=='config.py' for x in search(self.db,'Engineering','unique_entry')))
    def test_ocr(self):
        index(self.db,'Engineering','photo.png',(ROOT/'fixtures/synthetic.png').read_bytes())
        self.assertTrue(any(x['name']=='photo.png' and '8123' in x['body'] for x in search(self.db,'Engineering','8123')))
    def test_cancel(self):
        i=self.call('start',provider='local',kind='research',prompt='config port')
        self.call('cancelRun',id=i)
        self.assertFalse(pilot.advance(self.db,self.lock))
    def tearDown(self): self.db.close()
if __name__=='__main__': unittest.main(verbosity=2)
