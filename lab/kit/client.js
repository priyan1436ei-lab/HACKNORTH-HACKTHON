const $=s=>document.querySelector(s)
const node=(kind,text)=>{const n=document.createElement(kind);n.textContent=text;return n}
const form=$('form')
let rows=[],fields=[],edit=null
function button(text,fn){
 const b=node('button',text);b.type='button';b.onclick=fn;return b
}
function reset(){edit=null;form.reset();form.querySelector('button').textContent='Add record'}
async function request(payload){
 const r=await fetch('/api',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})
 const result=await r.json()
 if(!r.ok)throw Error(result)
 return result
}
async function save(payload){
 try{await request(payload);rows=(await request()).items;reset();render();$('#error').textContent=''}
 catch(e){$('#error').textContent=e.message}
}
function render(){
 const items=rows.filter(r=>r.values.join(' ').toLowerCase().includes($('#search').value.toLowerCase()))
 $('h3').textContent=items.length+' records'
 $('main').replaceChildren()
 for(const r of items){
  const a=node('article','')
  r.values.forEach((v,i)=>{const d=node('div','');d.append(node('small',fields[i]),node('div',v));a.append(d)})
  a.append(button('Edit',()=>{edit=r.id;r.values.forEach((v,i)=>form.elements[i].value=v);form.querySelector('button').textContent='Save changes';form.elements[0].focus()}),
   button('Delete',()=>{if(confirm('Delete this record?'))save({action:'delete',id:r.id})}))
  $('main').append(a)
 }
}
request().then(({spec,items})=>{
 document.title=$('h1').textContent=spec.title
 fields=spec.fields;rows=items
 for(const f of fields){const l=node('label',f),input=node('input','');input.required=true;input.maxLength=300;l.append(input);form.append(l)}
 form.append(node('button','Add record'),button('Reset',reset))
 form.onsubmit=e=>{e.preventDefault();save({action:edit?'edit':'create',id:edit,values:fields.map((_,i)=>form.elements[i].value.trim())})}
 $('#search').oninput=render;render()
}).catch(e=>$('#error').textContent=e.message)
