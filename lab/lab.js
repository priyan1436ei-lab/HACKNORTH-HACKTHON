const el=id=>document.getElementById(id)
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const options=xs=>xs.map(x=>`<option>${esc(x)}</option>`).join('')
let page='Tasks',data,previous='',selected
const tabs=['Tasks','Autopilot','Knowledge','Search','Memory','Audit']
async function api(action,extra={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,base:el('base').value,...extra})})
 const result=await r.json()
 if(!r.ok)throw Error(result.error)
 return result
}
function evidence(h,i){
 return `<details data-key="${i}"><summary>[${i+1}] ${esc(h.name)} · ${esc(h.loc)} · ${h.score}</summary>
 <small>Semantic ${h.semantic} · Keyword ${h.keyword} ${h.via?' · linked from '+esc(h.via):''}</small><pre>${esc(h.body)}</pre></details>`
}
function show(){
 const b=el('base').value
 el('nav').innerHTML=tabs.map(t=>`<button class="${t===page?'active':''}" data-page="${t}">${t}</button>`).join('')
 let ask=`<textarea id="q" rows="2" aria-label="Question" placeholder="Which port does the gateway listen on?"></textarea>`
 el('input').innerHTML='<h1>'+page+'</h1>'+({
 Autopilot:pilotForm(),
 Tasks:`<section>${ask}<div class="row"><select aria-label="Tool" id="tool">${options(data.domains[b].tools)}</select><select aria-label="Source" id="source">${options(data.files.map(f=>f.name))}</select><select id="priority" aria-label="Priority"><option value="1">Normal</option><option value="2">High</option></select><button class="primary" id="queue">Queue task</button></div><small>Evidence searches the whole base. Syntax checks use the selected file.</small></section>`,
 Knowledge:'<section><p>Index text, code, logs, PDF, DOCX, PNG, JPEG, CSV or JSON. Limit 2 MB each.</p><div class="row"><input type="file" multiple id="files"><button class="primary" id="upload">Index files</button><button id="rollback">Undo last change</button><button id="graph">Show dependencies</button></div><div id="links"></div></section><details><summary>Create a knowledge base</summary><p>Custom bases allow evidence search and research. Group related words on each line.</p><input id="domain" aria-label="Base name" placeholder="Education"><textarea id="vocab" aria-label="Related terms" placeholder="student learner pupil"></textarea><label>Relevance threshold <input type="number" min=".1" max=".7" step=".01" value=".18" id="threshold"></label> <button id="createBase">Create base</button></details>',
 Search:ask+'<div class="row"><select id="mode"><option>hybrid</option><option>semantic</option><option>keyword</option></select><button id="search">Search sources</button></div>',
 Memory:'<button id="forget">Clear verified solutions</button>',Audit:''
 })[page]
 el('results').replaceChildren()
 render()
}
function render(){
 const box=el('results')
 if(page==='Autopilot')return renderPilot()
 if(page==='Search')return
 if(page==='Knowledge')box.innerHTML=data.files.map(f=>`<article class="row">${esc(f.name)} · ${f.chunks} chunks <button data-remove="${esc(f.name)}">Delete</button></article>`).join('')||'No indexed sources.'
 if(page==='Memory')box.innerHTML=data.memory.map(m=>`<article><pre>${esc(m.answer)}</pre></article>`).join('')||'No verified solutions.'
 if(page==='Audit')box.innerHTML=data.audit.map(a=>`<p><small>${a.at} UTC</small> &nbsp; ${esc(a.event)}</p>`).join('')
 if(page!=='Tasks')return
 const job=data.jobs.find(j=>j.id===selected)||data.jobs[0]
 if(!job){box.textContent='Start by indexing files under Knowledge.';return}
 const s=job.state
 const actions={paused:['resume','cancel'],running:['pause','cancel'],queued:['pause','cancel'],failed:['retry'],review:['retry']}
 const expanded=[...box.querySelectorAll('details[open]')].map(d=>d.dataset.key)
 box.innerHTML=`<div class="row">${data.jobs.map(j=>`<button class="${j.id===job.id?'active':''}" data-job="${j.id}">#${j.id} · ${j.status}</button>`).join('')}</div>
 <section><h3>#${job.id} &nbsp; ${esc(job.question)}</h3>
 <div class="row">${data.steps.map((a,i)=>`<span class="tag ${i<job.step?'done':i===job.step?'warn':''}">${i+1} ${a}</span>`).join('')}</div>
 <article><div class="row"><b>${job.status} · ${s.tool}</b>${(actions[job.status]||[]).map(a=>`<button data-action="${a}" data-id="${job.id}">${a}</button>`).join('')}</div>
 ${s.trace.map(([a,m])=>`<div><small>${esc(a)}</small> &nbsp; ${esc(m)}</div>`).join('')}</article>
 ${s.conflicts&&Object.keys(s.conflicts).length?'<pre class="warn">'+esc(JSON.stringify(s.conflicts,null,2))+'</pre>':''}
 ${job.status==='review'&&s.validation?.repair?'<button id="repair">Apply checked fix to indexed copy</button>':''}
 ${s.report?'<button id="download">Save JSON report</button><pre>'+esc(s.report)+'</pre>':''}
 ${(s.hits||[]).map(evidence).join('')}</section>`
 for(const d of box.querySelectorAll('details'))d.open=expanded.includes(d.dataset.key)
}
async function refresh(full=false){
 const b=el('base').value
 const next=await api('state')
 if(el('base').value!==b)return
 const snapshot=JSON.stringify(next)
 if(!full&&snapshot===previous)return
 data=next;previous=snapshot
 if(full){el('base').innerHTML=options(Object.keys(data.domains));el('base').value=b;show()}else render()
}
function error(e){el('msg').textContent=e.message}
el('base').onchange=()=>{selected=null;refresh(true).catch(error)}
document.onclick=async event=>{
 const t=event.target,d=t.dataset
 if(t.tagName!=='BUTTON')return
 el('msg').textContent=''
 try{
 if(d.page){page=d.page;return show()}
 if(page==='Autopilot')return await pilotClick(t)
 if(d.job){selected=+d.job;return render()}
 if(d.action)await api(d.action,{id:+d.id})
 if(t.id==='createBase'){
  const name=await api('adapter',{name:el('domain').value,vocabulary:el('vocab').value,threshold:+el('threshold').value})
  el('base').add(new Option(name,name));el('base').value=name;return await refresh(true)
 }
 if(t.id==='graph'){
  const links=await api('graph')
  el('links').innerHTML=Object.entries(links).map(([file,deps])=>`<article><b>${esc(file)}</b> → ${deps.map(esc).join(' · ')}</article>`).join('')||'<p>No supported file links detected.</p>'
 }
 if(t.id==='queue'){
 selected=await api('queue',{question:el('q').value,priority:+el('priority').value,tool:el('tool').value,file:el('source').value})
 el('q').value=''
 }
 if(t.id==='upload'){
 if(!el('files').files.length)throw Error('Select a document')
 for(const f of el('files').files){
 if(f.size>2000000)throw Error('File exceeds 2 MB')
 const approve=data.files.some(x=>x.name===f.name)
 if(approve&&!confirm('Replace '+f.name+'?'))continue
 const raw=new Uint8Array(await f.arrayBuffer())
 let str=''
 for(let i=0;i<raw.length;i+=8192)str+=String.fromCharCode(...raw.slice(i,i+8192))
 el('msg').textContent=await api('upload',{name:f.name,data:btoa(str),approve})
 }}
 if(d.remove||['rollback','forget'].includes(t.id)){
 if(confirm('Confirm '+(d.remove?'deletion of '+d.remove:t.textContent)+'?'))await api(d.remove?'delete':t.id,{name:d.remove,approve:true})
 }
 if(t.id==='search'){
 const hits=await api('search',{question:el('q').value,mode:el('mode').value})
 el('results').innerHTML=hits.map(evidence).join('')||'No evidence'
 }
 if(t.id==='repair'){
 const job=data.jobs.find(j=>j.id===selected)||data.jobs[0]
 const fix=job.state.validation.repair
 if(confirm('Modify indexed '+job.state.file+' at line '+fix.line+'?\n'+fix.before+'\n→ '+fix.after))selected=await api('repair',{id:job.id,approve:true})
 }
 if(t.id==='download'){
 const a=document.createElement('a')
 a.download='agent-report.json'
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data.jobs.find(j=>j.id===selected)||data.jobs[0],null,2)],{type:'application/json'}))
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 }
 await refresh()
 }catch(e){error(e)}
}
refresh(true).catch(error)
setInterval(()=>{if(data&&['Tasks','Audit','Autopilot'].includes(page))refresh().catch(error)},850)
