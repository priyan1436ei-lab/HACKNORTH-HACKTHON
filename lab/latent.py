"""Learn local term embeddings from the base's chunk/term matrix."""
import os
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np
import json

def similarities(db,base,rows,freq,query):
    if len(rows)<3: return None
    cached=db.execute('select vocabulary,vectors from topics where base=?',(base,)).fetchone()
    if cached:
        vocab=json.loads(cached[0])
        vectors=np.frombuffer(cached[1],dtype='float32').reshape(len(vocab),-1)
    else:
        vocab={k:i for i,k in enumerate([k for k,v in freq.most_common() if not k.startswith('@') and v<len(rows) and len(k)>2][:512])}
        if len(vocab)<3: return None
        x=np.zeros((len(rows),len(vocab)),dtype='float32')
        for i,r in enumerate(rows):
            for k,n in r['v'].items():
                if k in vocab: x[i,vocab[k]]=n
        # Low-rank approximation of term co-occurrence using eigenvectors of X'X.
        gram=x.T@x
        vals,vec=np.linalg.eigh(gram)
        rank=min(48,max(2,int(len(rows)**0.65)),len(vocab)-1)
        vectors=vec[:,-rank:]*np.sqrt(np.maximum(vals[-rank:],0))
        vectors/=np.maximum(np.linalg.norm(vectors,axis=1,keepdims=True),1e-6)
        db.execute('insert or replace into topics values(?,?,?)',(base,json.dumps(vocab),vectors.astype('float32').tobytes()))
    def encode(v):
        z=np.zeros(vectors.shape[1],dtype='float32')
        for k,n in v.items():
            if k in vocab: z+=vectors[vocab[k]]*n
        return z/max(float(np.linalg.norm(z)),1e-6)
    q=encode(query)
    return [max(0.,float(encode(r['v'])@q)) for r in rows]
