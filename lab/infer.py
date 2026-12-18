"""One CPU inference per process so task timeouts also free model resources."""
import json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from weights import MODEL,verify
from llama_cpp import Llama
verify(MODEL)
request=json.load(sys.stdin)
model=Llama(model_path=str(MODEL),n_ctx=4096,n_threads=2,n_threads_batch=2,verbose=False,seed=42)
result=model.create_chat_completion(messages=request['messages'],max_tokens=300,temperature=0,response_format={'type':'json_object','schema':request['schema']})
print(result['choices'][0]['message']['content'])
