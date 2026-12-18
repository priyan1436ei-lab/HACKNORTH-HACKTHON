"""Build numeric functions from constrained model output and concrete examples."""
import ast,math,itertools,subprocess,tempfile,sys,os
from pathlib import Path
from models import ask
def validate(rows):
    if not isinstance(rows,list) or not 3<=len(rows)<=20: raise ValueError('Provide 3–20 examples')
    for row in rows:
        if not isinstance(row,list) or len(row)!=3 or any(type(x) not in (int,float) or not -1e8<=x<=1e8 for x in row): raise ValueError('Each example must be [a, b, result] with finite numbers')
    if len({tuple(r[:2]) for r in rows})!=len(rows): raise ValueError('Each input pair must be unique')
    return rows
def safe(expression):
    expr=ast.parse(expression.strip(),mode='eval')
    nodes=list(ast.walk(expr))
    if len(nodes)>40: raise ValueError('Expression too long')
    for n in nodes:
        if type(n) not in (ast.Expression,ast.Name,ast.Load,ast.BinOp,ast.Add,ast.Sub,ast.Mult,ast.Div,ast.USub,ast.UnaryOp,ast.Constant): raise ValueError('Unsupported operation')
        if isinstance(n,ast.Name) and n.id not in ('a','b'): raise ValueError('Unknown input')
        if isinstance(n,ast.Constant) and (type(n.value) not in (float,int) or not -10000<=n.value<=10000): raise ValueError('Unsupported constant')
    return ast.unparse(expr)
def match(expr,rows):
    try:
        code=compile(safe(expr),'<formula>','eval')
        return all(math.isclose(eval(code,{'__builtins__':{}},{'a':a,'b':b}),out,rel_tol=1e-8,abs_tol=1e-8) for a,b,out in rows)
    except (ArithmeticError,ValueError,SyntaxError,TypeError): return False
def alternatives():
    basis=['a','b','1','2','100']
    one=[f'({x}{op}{y})' for x,op,y in itertools.product(basis,'+-*/',basis)]
    yield from one
    for term,op,x in itertools.product(one,'+-*/',basis):
        yield f'{term}{op}{x}'
        yield f'{x}{op}{term}'
    for lhs,op,rhs in itertools.product(one[:10]+['(a*a)','(b*b)','(a*b)'],'+-*/',one):
        yield f'{lhs}{op}{rhs}'
def propose(s,provider,q):
    rows=validate(s['examples'])
    result=ask(provider,'Python arithmetic developer',q+'\nTest rows [a,b,expected]: '+str(rows)+'\nGive a single short arithmetic expression using a and b with + - * / and parentheses. No return statement.',{'expression':80})
    expr=result['expression']
    if not match(expr,rows):
        s['trace'].append(['Self-Healing','Rejected first expression. Searching bounded arithmetic alternatives against all examples.'])
        expr=next((e for e in alternatives() if match(e,rows)),None)
        if not expr: raise ValueError('No supported arithmetic expression passed all examples')
    s['formula']=safe(expr)
    return 'Candidate: '+s['formula']
def files(s):
    code='def calculate(a, b):\n    return '+safe(s['formula'])+'\n'
    test="""import math
from solution import calculate
rows="""+repr(validate(s['examples']))+"""
for a,b,expected in rows:
    actual=calculate(a,b)
    if not math.isclose(actual,expected,rel_tol=1e-8,abs_tol=1e-8):
        raise AssertionError((a,b,actual,expected))
print('PASS',len(rows),'numeric examples')
"""
    return {'solution.py':code.encode(),'test.py':test.encode(),'README.md':b'Run python test.py with Python 3.12. Import calculate from solution.py. This matches the supplied examples only. Validate additional edge cases before using.'}
def verify(s):
    with tempfile.TemporaryDirectory() as temp:
        for name,data in files(s).items(): (Path(temp)/name).write_bytes(data)
        p=subprocess.run([sys.executable,'-E','-S','test.py'],capture_output=True,cwd=temp,timeout=5,env={k:v for k,v in os.environ.items() if k.upper() in ('SYSTEMROOT','PATH','TEMP','TMP')})
        if p.returncode: raise ValueError('Generated unit tests failed')
        return p.stdout.decode().strip()
