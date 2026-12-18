let currentRun=null
function pilotForm(){
 return `<section><div class="row"><b>Autopilot</b><small>Local inference • Qwen2.5 Coder 0.5B</small></div>
 <p>Ask about indexed files, or generate a single-table record app with a browser UI and SQLite storage.</p>
 <textarea maxlength="600" id="brief" aria-label="Task brief" rows="3" placeholder="Build a library book tracker. Fields: Title, Author, Year"></textarea>
 <div class="row"><select id="kind" aria-label="Workflow"><option value="research">Research indexed files</option>${el('base').value==='Engineering'?'<option value="project">Build a record app</option><option value="function">Generate a numeric Python function</option>':''}</select>
 <select id="provider" aria-label="Inference"><option value="local">Local CPU</option>${data.cloud?'<option value="cloud">OpenAI cloud</option>':''}</select>
 <select id="importance" aria-label="Run priority"><option value="1">Normal</option><option value="2">High</option></select><button class="primary" id="begin">Start run</button></div>
 <div id="examplePanel" hidden><p>Enter 3–20 numeric examples as [a, b, expected]. Supports +, −, × and ÷.</p><textarea id="examples" aria-label="Numeric examples" placeholder="[[2,3,6],[4,5,20],[-1,8,-8]]"></textarea></div>
 <details><summary>Workspace preferences</summary><textarea id="notes" maxlength="600" aria-label="Saved preferences">${esc(data.notes)}</textarea><button id="store">Save preferences</button></details></section>`
}
function renderPilot(){
 const runs=data.runs,box=el('results')
 const r=runs.find(j=>j.id===currentRun)||runs[0]
 if(!r){box.textContent='No runs in this knowledge base.';return}
 const s=r.state
 const actions={running:['pause','cancel'],queued:['pause','cancel'],paused:['resume','cancel'],failed:['retry']}
 const opened=[...box.querySelectorAll('details[open]')].map(d=>d.dataset.key)
 box.innerHTML=`<div class="row">${runs.map(j=>`<button data-run="${j.id}" class="${j.id===r.id?'active':''}">#${j.id} · ${j.status}</button>`).join('')}</div>
 <section><small>${r.provider} / ${r.kind} / ${r.priority===2?'High':'Normal'} priority</small>
 <h3>${esc(r.prompt)}</h3>
 <div class="row">${data.phases.map((p,i)=>`<span class="tag ${i<r.phase?'done':i===r.phase?'warn':''}">${i+1} ${p}</span>`).join('')}</div>
 <article><div class="row"><b>${r.status}${r.status==='running'?' · '+data.phases[r.phase]+'…':''}</b>${(actions[r.status]||[]).map(a=>`<button data-op="${a}Run" data-id="${r.id}">${a}</button>`).join('')}</div>
 ${s.trace.map(([role,text])=>`<p><small>${esc(role)}</small> &nbsp; ${esc(text)}</p>`).join('')}
 </article>
 ${s.design?'<pre>'+esc(JSON.stringify(s.design,null,2))+'</pre>':''}
 ${s.summary?'<pre>'+esc(s.summary)+'</pre>':''}
 ${['built','review'].includes(r.status)?`<button class="primary" data-op="export" data-id="${r.id}">Download ${r.kind==='project'?'app':r.kind==='function'?'function':'report'} ZIP</button>`:''}
 ${s.conflicts&&Object.keys(s.conflicts).length?'<pre class="warn">'+esc(JSON.stringify(s.conflicts,null,2))+'</pre>':''}
 ${(s.hits||[]).map(evidence).join('')}</section>`
 for(const d of box.querySelectorAll('details'))d.open=opened.includes(d.dataset.key)
}
async function pilotClick(t){
 const d=t.dataset
 if(d.run){currentRun=+d.run;return renderPilot()}
 if(t.id==='store'){await api('notes',{notes:el('notes').value});el('msg').textContent='Preferences saved for future runs.'}
 const consent=()=>confirm('Send task, preferences and retrieved document passages to OpenAI? API usage may incur charges.')
 if(t.id==='begin'){
  const provider=el('provider').value
  if(provider==='cloud'&&!consent())return
  const examples=el('kind').value==='function'?JSON.parse(el('examples').value):undefined
  currentRun=await api('start',{examples,prompt:el('brief').value,provider,kind:el('kind').value,priority:+el('importance').value,approve:provider==='cloud'})
  el('brief').value=''
 }
 if(d.op){
  const id=+d.id
  if(d.op==='retryRun'&&data.runs.find(j=>j.id===id).provider==='cloud'&&!consent())return
  const result=await api(d.op,{id,approve:true})
  if(d.op==='export'){
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(result),c=>c.charCodeAt(0))],{type:'application/zip'}))
   a.download='DevMind-run-'+id+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
 }
 await refresh()
}

document.addEventListener('change',event=>{
 if(event.target.id==='kind')el('examplePanel').hidden=event.target.value!=='function'
})
