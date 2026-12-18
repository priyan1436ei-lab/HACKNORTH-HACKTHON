from pathlib import Path
import os,subprocess,tempfile,struct
def read(data):
    if data.startswith(b'\x89PNG\r\n\x1a\n') and data[12:16]==b'IHDR':
        w,h=struct.unpack('>II',data[16:24])
    elif data.startswith(b'\xff\xd8'):
        i=2
        while i+9<len(data) and data[i]==255:
            if data[i+1] in (192,193,194):
                h,w=struct.unpack('>HH',data[i+5:i+9])
                break
            i+=2+int.from_bytes(data[i+2:i+4],'big')
        else: raise ValueError('Invalid JPEG')
    else: raise ValueError('Upload a PNG or JPEG')
    if not 0<w*h<=6000000: raise ValueError('Maximum 6 megapixels')
    with tempfile.TemporaryDirectory() as temp:
        proc=subprocess.run(['node','--max-old-space-size=384',str(Path(__file__).with_name('ocr.cjs'))],cwd=temp,env={k:v for k,v in os.environ.items() if k.upper() in ('PATH','SYSTEMROOT','TEMP','TMP')},input=data,capture_output=True,timeout=30)
    if proc.returncode or not proc.stdout.strip(): raise ValueError('OCR found no readable text')
    return proc.stdout
