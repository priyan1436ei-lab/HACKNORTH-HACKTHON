import sys,ast,json
if sys.platform.startswith('linux'):
    import resource
    resource.setrlimit(resource.RLIMIT_AS,(256<<20,256<<20))
    resource.setrlimit(resource.RLIMIT_CPU,(3,4))
try:
    from pathlib import Path
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from isolate import seal
    seal()
    data=sys.stdin.buffer.read()
    if sys.argv[1].endswith('.py'): ast.parse(data)
    else: json.loads(data)
    print(json.dumps({'valid':True}))
except SyntaxError as err:
    result={'valid':False,'reason':str(err)[:150]}
    if err.msg=="expected ':'" and err.lineno:
        lines=data.decode('utf-8').splitlines(keepends=True)
        line=lines[err.lineno-1]
        old=line.rstrip('\r\n')
        if '#' not in old and len(old)<300:
            lines[err.lineno-1]=old+':'+line[len(old):]
            try:
                ast.parse(''.join(lines))
                result['repair']={'line':err.lineno,'before':old,'after':old+':'}
            except SyntaxError:
                result['repair_error']='Another syntax error remains'
    print(json.dumps(result))
except Exception as err:
    print(json.dumps({'valid':False,'reason':str(err)[:150]}))
