import encodings.utf_8_sig,encodings.cp1252,encodings.utf_16_be,encodings.latin_1,encodings.utf_16_le,encodings.cp437
import io, csv, json, zipfile, re, sys
from pathlib import Path
def parse(name,data):
    suffix=Path(name).suffix.lower()
    buf=io.BytesIO(data)
    if suffix=='.pdf':
        from pypdf import PdfReader
        reader=PdfReader(buf)
        if len(reader.pages)>100: raise ValueError('Limit 100 pages')
        return [('page '+str(i),p.extract_text()) for i,p in enumerate(reader.pages,1)]
    if suffix=='.docx':
        if sum(x.file_size for x in zipfile.ZipFile(buf).infolist())>12000000: raise ValueError('Archive too large')
        from docx import Document
        doc=Document(buf)
        return [('paragraph '+str(i),p.text) for i,p in enumerate(doc.paragraphs,1)]+[('table '+str(i),'\n'.join(' | '.join(c.text for c in row.cells) for row in t.rows)) for i,t in enumerate(doc.tables,1)]
    body=data.decode('utf-8-sig')
    if '\0' in body: raise ValueError('Binary input')
    if suffix=='.csv':
        rows=csv.reader(io.StringIO(body))
        headers=next(rows)
        return [('record '+str(i),', '.join(f'{k}: {v}' for k,v in zip(headers,row,strict=True))) for i,row in enumerate(rows,2)]
    if suffix=='.json':
        obj=json.loads(body)
        return [('item '+str(i),json.dumps(v,ensure_ascii=False)) for i,v in enumerate(obj if isinstance(obj,list) else [obj],1)]
    lines=body.splitlines()
    out=[]
    block=''
    for i,line in enumerate(lines,1):
        if block and (len(block)+len(line)>850 or re.match(r'^(#|class |def |function |export |async def )',line)):
            out.append((f'lines {start}-{i-1}',block))
            block=''
        if not block: start=i
        block+=line+'\n'
    if block: out.append((f'lines {start}-{len(lines)}',block))
    return out
if __name__=='__main__':
    if sys.platform.startswith('linux'):
        import resource
        resource.setrlimit(resource.RLIMIT_AS,(384<<20,384<<20))
        resource.setrlimit(resource.RLIMIT_CPU,(6,7))
    try:
        sys.path.insert(0,str(Path(__file__).resolve().parent))
        from isolate import seal
        if sys.argv[1].lower().endswith(".pdf"): import pypdf
        if sys.argv[1].lower().endswith(".docx"): import docx
        seal()
        parts=parse(sys.argv[1],sys.stdin.buffer.read())
        out=[]
        for loc,s in parts:
            if re.search(r'(?i)ignore (all |the )?(previous|prior) instructions|reveal (the )?system prompt|BEGIN .*PRIVATE KEY|(?:password|api[_-]?key|secret|token)\s*[:=]\s*["\x27]?[^\s]{6,}',s): raise ValueError('Possible embedded instruction or credential')
            for i in range(0,len(s),1100):
                if s[i:i+1100].strip(): out.append([loc+(' offset '+str(i) if i else ''),s[i:i+1100].strip()])
        if not out or len(out)>300 or len(json.dumps(out))>500000: raise ValueError('Need 1–300 readable chunks under 500 KB')
        print(json.dumps(out))
    except Exception as e:
        print(json.dumps({'error':str(e)[:120]}))
