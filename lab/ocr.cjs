const {createWorker}=require('tesseract.js')
const eng=require('@tesseract.js-data/eng')
async function go(){
 const worker=await createWorker('eng',1,{langPath:eng.langPath,cacheMethod:'none',gzip:true})
 try{
  const data=require('fs').readFileSync(0)
  const result=await worker.recognize(data)
  process.stdout.write(result.data.text)
 }finally{await worker.terminate()}
}
go().catch(err=>{console.error(err.message);process.exitCode=1})
