from pathlib import Path
import os,hashlib,urllib.request,shutil
MODEL=Path(os.environ.get('DEVMIND_MODEL',Path.home()/'.devmind-models'/'qwen2.5-coder-0.5b-instruct-q4_k_m.gguf')).absolute()
SHA='1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32'
URL='https://huggingface.co/Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF/resolve/ebb2015119c907b064c512bf053e945850b5875f/qwen2.5-coder-0.5b-instruct-q4_k_m.gguf'
def verify(path):
    with path.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=SHA: raise ValueError('Wrong model checksum. Check DEVMIND_MODEL or move the invalid file and run install.py again.')
if __name__=='__main__':
    if not MODEL.exists():
        MODEL.parent.mkdir(parents=True,exist_ok=True)
        temp=MODEL.with_suffix('.download')
        print('Downloading local Qwen Coder weights (491 MB)',flush=True)
        with urllib.request.urlopen(URL,timeout=180) as r,temp.open('wb') as f:
            shutil.copyfileobj(r,f)
        verify(temp)
        temp.replace(MODEL)
    verify(MODEL)
    print('Local model SHA256 verified',SHA)
