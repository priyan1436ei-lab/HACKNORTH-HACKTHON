from pathlib import Path
import collections,re
def graph(rows):
    files=collections.defaultdict(list)
    for row in rows: files[row['name']].append(row['body'])
    stems=collections.defaultdict(list)
    for name in files: stems[Path(name).stem].append(name)
    links=collections.defaultdict(set)
    for name,parts in files.items():
        text='\n'.join(parts)
        for pattern in [r'''(?:from\s+|import\s+|require\(\s*|import\(\s*)["']?([\w./-]+)''',r'''\]\(([^)\s]+)\)''',r'''(?:src|href)=["']([^"']+)''']:
            for path in re.findall(pattern,text):
                leaf=path.split('/')[-1].lstrip('.')
                candidates=[leaf] if leaf in files else stems.get(leaf,[])
                if len(candidates)==1 and candidates[0]!=name: links[name].add(candidates[0])
    return links
def expand(rows,threshold):
    links=graph(rows)
    roots=[r['name'] for r in rows[:3] if r['score']>=max(threshold,rows[0]['score']*.55)]
    queue=collections.deque([[n] for n in roots])
    visited=set(roots)
    paths={}
    while queue and len(paths)<12:
        path=queue.popleft()
        if len(path)>3: continue
        for dest in sorted(links.get(path[-1],[])):
            if dest in visited: continue
            visited.add(dest)
            paths[dest]=path
            queue.append(path+[dest])
    for r in rows:
        if r['name'] in paths:
            path=paths[r['name']]
            r['via']=' → '.join(path)
            r['score']=max(r['score'],threshold+.003/len(path))
