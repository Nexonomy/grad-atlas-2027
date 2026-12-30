'use strict';
const $=id=>document.getElementById(id),panel=$('panel'),enc=new TextEncoder(),dec=new TextDecoder();
let db=[],key=null,mode=0,version='',locked=true,dirty=false,menu='all';
const address='grad-atlas-v1', statuses=['Not started','To apply','In progress','Submitted','Interview','Admitted','Rejected','Waitlisted','Withdrawn'],decisions=['Apply','Applied','Backup','Skip'];
const checks=['Degree and transcript','Language proof','CV','Motivation letter','References','Portfolio or test','Funding application','Submission receipt'];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(arr,v)=>arr.map(x=>'<option '+(x===v?'selected':'')+'>'+esc(x)+'</option>').join('');
const safeUrl=s=>{try{let u=new URL(s);return u.protocol==='https:'?u.href:''}catch{return ''}};
const region=r=>r.id.startsWith('E')?'Erasmus Mundus':r.country;
const active=r=>r.decision==='Apply'&&['To apply','In progress'].includes(r.status);
const iso=()=>{let d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const days=r=>r.date?Math.round((Date.parse(r.date)-Date.parse(iso()))/86400000):Infinity;
const soon=r=>active(r)&&days(r)>=0&&days(r)<=30;
const nice=r=>r.date?new Date(r.date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'Check date';
const when=r=>!r.date?'Unconfirmed':days(r)<0?'Past cutoff':days(r)===0?'Today':days(r)===1?'Tomorrow':days(r)+' days left';
const byDate=(a,b)=>((days(a)<0?1:!a.date?2:0)-(days(b)<0?1:!b.date?2:0))||a.date.localeCompare(b.date)||a.id.localeCompare(b.id);
const wrap=(s)=>'<div class="inside">'+s+'<p id="err" class="error" role="alert"></p></div>';
function show(s){panel.innerHTML=wrap(s);if(!panel.open)panel.showModal();panel.scrollTop=0;dirty=false;panel.oninput=()=>dirty=true;panel.querySelectorAll('[data-close]').forEach(b=>b.onclick=closePanel)}
function closePanel(){if(!dirty||confirm('Discard unsaved changes?'))panel.close()}
panel.oncancel=e=>{e.preventDefault();closePanel()};
panel.onclose=()=>{dirty=false;panel.innerHTML=''};
let timer;function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3300)}
const to64=b=>{let a='';for(let x of b)a+=String.fromCharCode(x);return btoa(a)};
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function read(buf){let a=new Uint8Array(buf);let rows=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:a.slice(0,12)},key,a.slice(12))));if(!Array.isArray(rows)||!rows.length||new Set(rows.map(x=>x.id)).size!==rows.length||rows.some(x=>!Array.isArray(x.links)||!Array.isArray(x.done)||typeof x.uni!=='string'))throw Error('Bad archive');return rows}
async function seal(rows){const iv=crypto.getRandomValues(new Uint8Array(12)),body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(rows)));return to64(new Uint8Array([...iv,...new Uint8Array(body)]))}
async function save(rows){
 if((localStorage.getItem(address)||'')!==version)throw Error('Another tab changed this tracker. Reopen your launch link before editing.');
 let blob=await seal(rows);
 if((localStorage.getItem(address)||'')!==version)throw Error('Tracker changed. Reload before editing.');
 localStorage.setItem(address,blob);version=blob;db=rows;render();panel.close();toast('Saved on this device')
}
function fail(e){$('err').textContent=e.message||'Could not save. Check available browser storage.'}
async function unlock(token){
 if(!/^[a-f0-9]{64}$/.test(token))throw Error('Paste the complete access code from launch.md.');
 key=await crypto.subtle.importKey('raw',Uint8Array.from(token.match(/../g),v=>parseInt(v,16)),'AES-GCM',false,['encrypt','decrypt']);
 const res=await fetch('workspace.bin',{cache:'no-store'});if(!res.ok)throw Error('Could not load the workspace. Please try again.');
 let source=await read(await res.arrayBuffer());version=localStorage.getItem(address)||'';
 if(version){const local=await read(from64(version));const ids=new Set(local.map(x=>x.id));db=local.concat(source.filter(r=>!ids.has(r.id)))}else db=source;
 locked=false;panel.close();for(let id of ['workspace','tabs','actions'])$(id).hidden=false;
 $('unlock').hidden=true;$('decision').innerHTML=options(['All decisions',...decisions]);$('status').innerHTML=options(['All statuses',...statuses]);render()
}
$('unlock').onclick=()=>{show('<div class="line"><h2>Unlock workspace</h2><button data-close>Close</button></div><p>Paste the access code from launch.md in your private repository. It stays on this device.</p><label>Access code<input type="password" autocomplete="off" id="token"></label><div class="buttons"><button id="activate" class="primary">Unlock</button></div>');$('activate').onclick=()=>unlock($('token').value.trim().split('#').pop()).catch(()=>fail(Error('Unable to unlock. Check the link and browser storage.')))};
$('lock').onclick=()=>location.reload();
function reset(){for(let id of ['decision','status','area','sort'])$(id).selectedIndex=0;$('query').value='';menu='all'}
function render(){
 if(locked)return;
 const groups={all:db,active:db.filter(active),soon:db.filter(soon),sent:db.filter(r=>['Submitted','Interview','Waitlisted'].includes(r.status)),offers:db.filter(r=>r.status==='Admitted')};
 const labels=['All','Active','30 days','Submitted','Offers'];
 $('stats').innerHTML=Object.keys(groups).map((k,i)=>'<button data-g="'+k+'" class="'+(menu===k?'active':'')+'">'+labels[i]+'<b>'+groups[k].length+'</b></button>').join('');
 for(let b of $('stats').children)b.onclick=()=>{reset();menu=b.dataset.g;render()};
 $('headline').textContent=['Application overview','Deadline calendar','Funding opportunities'][mode];
 const first=groups.active.filter(x=>x.date&&days(x)>=0).sort(byDate)[0];
 $('intro').textContent=mode===2?'Compare tuition, award conditions and scholarship rounds.':first?'Next up · '+first.uni+' · '+nice(first):'Keep your shortlist and decisions up to date.';
 $('heading').textContent=['Programmes','Timeline','Scholarships'][mode];
 const area=$('area').value;$('area').innerHTML=options(['All regions',...new Set(db.map(region).sort())],area);
 const q=$('query').value.trim().toLowerCase();
 const arr=groups[menu].filter(r=>(!$('decision').selectedIndex||r.decision===$('decision').value)&&(!$('status').selectedIndex||r.status===$('status').value)&&(!$('area').selectedIndex||region(r)===$('area').value)&&[r.id,r.uni,r.title,r.country,r.fee,r.notes,r.intake,r.route].join(' ').toLowerCase().includes(q)&&(mode!==2||r.erasmus||r.id.startsWith('N')||r.id.startsWith('W')||/scholar|waiver|funded/i.test(r.fee+' '+r.timing)));
 $('sort').disabled=mode===1;
 if(mode===1||!$('sort').selectedIndex)arr.sort(byDate);else if($('sort').selectedIndex===1)arr.sort((a,b)=>b.fit-a.fit||byDate(a,b));else arr.sort((a,b)=>a.uni.localeCompare(b.uni));
 $('count').textContent=arr.length+' results';
 let out=mode===0?'<div class="row cap"><span>University / programme</span><span>Deadline</span><span>Decision</span><span>Outlook</span><span>Status</span><span></span></div>':'',last='';
 for(let r of arr){
 let month=r.date?new Date(r.date+'T12:00:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'}):'Unconfirmed';
 if(mode===1&&last!==month){out+='<div class="month">'+month+'</div>';last=month}
 const date='<span class="'+(days(r)>=0&&days(r)<=14?'soon':'')+'">'+nice(r)+'<small>'+when(r)+'</small></span>';
 out+='<button class="row '+(mode===2?'funding ':'')+(r.erasmus?'joint':r.id.startsWith('W')?'international':'')+'" data-id="'+esc(r.id)+'"><span class="name"><span class="id">'+esc(r.id)+'</span><span><strong>'+esc(r.uni)+'</strong><small>'+esc(r.title)+'</small></span></span>'+(mode===2?'<span class="desc">'+esc(r.erasmus?.['Award and rounds']||r.fee)+'</span>'+date:date+'<span class="pill '+r.decision.toLowerCase()+'">'+esc(r.decision)+'</span><span>'+esc(r.outlook)+'<small>Fit '+esc(r.fit)+'/5</small></span><span class="pill '+r.status.toLowerCase().replace('in ','')+'">'+esc(r.status)+'</span>')+'<span class="caret">›</span></button>'
 }
 $('list').innerHTML=arr.length?out:'<div class="empty">No programmes match these filters. <button id="reset">Clear filters</button></div>';
 if($('reset'))$('reset').onclick=()=>{reset();render()};
 $('list').querySelectorAll('button[data-id]').forEach(b=>b.onclick=()=>edit(db.find(r=>r.id===b.dataset.id)))
}
for(let id of ['decision','status','area','query','sort'])$(id).oninput=render;
Array.from($('tabs').children).forEach((b,i)=>b.onclick=()=>{mode=i;reset();if(mode===1)menu='active';for(let x of $('tabs').children)x.classList.toggle('on',x===b);render()});
const input=(label,k,v='',type='text',extra='')=>'<label>'+label+'<input id="'+k+'" type="'+type+'" value="'+esc(v)+'" '+extra+'></label>';
const info=(k,v)=>v?'<h3>'+esc(k)+'</h3><p>'+esc(v)+'</p>':'';
function edit(r){
 const fresh=!r;r=r||{id:'C'+Date.now().toString().slice(-7),decision:'Apply',status:'To apply',fit:3,outlook:'Unrated',done:[],links:[],notes:'',fee:'',action:'',intake:'2027',date:'',basis:'Personal entry'};
 show('<div class="line"><span class="tag">'+esc(fresh?'NEW PROGRAMME':r.id+' / '+r.country)+'</span><button data-close>Close</button></div><h2>'+esc(fresh?'Add programme':r.uni)+'</h2><p>'+esc(r.title)+'</p><form id="editor">'+(fresh||r.id.startsWith('C')?'<div class="fields">'+input('University','un',r.uni,'text','required')+input('Degree','ti',r.title,'text','required')+input('Country','co',r.country,'text','required')+input('Programme URL','url',r.links[0],'url')+input('Tuition or award','cost',r.fee)+input('Fit / 5','fit',r.fit,'number','min="1" max="5" required')+'</div>':'')+
 '<div class="fields"><label>Decision<select id="de">'+options(decisions,r.decision)+'</select></label><label>Application status<select id="st">'+options(statuses,r.status)+'</select></label>'+input('Target date','dt',r.date,'date')+input('Submitted on','sub',r.submitted,'date')+input('Intake','intake',r.intake)+input('Award cutoff','adate',r.awardDate,'date')+'</div>'+
 '<p class="muted">'+esc(r.basis)+' · '+esc(r.route||'Check admission portal')+'</p><label>Notes and next steps<textarea id="nt" rows="3" placeholder="Record a task, result or question…">'+esc(r.notes)+'</textarea></label><h3>Preparation checklist</h3><div class="checks">'+checks.map(x=>'<label><input type="checkbox" name="ck" value="'+x+'" '+(r.done.includes(x)?'checked':'')+'> '+x+'</label>').join('')+'</div>'+
 info('Suggested next step',r.action)+info('Funding and timing',r.timing)+info('Tuition and awards',r.fee)+
 (r.erasmus?'<details open><summary>Erasmus requirements</summary>'+Object.entries(r.erasmus).map(([k,v])=>info(k,v)).join('')+'</details>':'')+
 '<details open><summary>Eligibility and sources</summary>'+info('Entry requirements',r.requirements)+info('Language',r.lang)+r.links.map(s=>safeUrl(s)?'<p><a href="'+esc(safeUrl(s))+'" target="_blank" rel="noopener noreferrer">'+esc(new URL(s).host)+' ↗</a> <small>'+esc(new URL(s).pathname.split('/').filter(Boolean).pop())+'</small></p>':'').join('')+'</details><div class="buttons">'+(!fresh&&r.id.startsWith('C')?'<button class="danger" type="button" id="del">Delete</button>':'')+'<button type="button" data-close>Cancel</button><button class="primary">Save changes</button></div></form>');
 if($('del'))$('del').onclick=()=>{if(confirm('Delete this custom programme?'))save(db.filter(x=>x.id!==r.id)).catch(fail)};
 $('editor').onsubmit=e=>{e.preventDefault();const val=k=>$(k).value.trim();
 let x={...r,decision:val('de'),status:val('st'),date:val('dt'),awardDate:val('adate'),submitted:val('sub'),intake:val('intake'),notes:val('nt'),done:new FormData(e.target).getAll('ck')};
 if(x.date!==r.date)x.basis='Edited date';
 if(['To apply','Not started'].includes(x.status))x.status=x.decision==='Apply'?'To apply':'Not started';
 if(x.status==='Submitted'&&x.decision==='Apply')x.decision='Applied';
 if($('un'))Object.assign(x,{uni:val('un'),title:val('ti'),country:val('co'),fee:val('cost'),fit:+val('fit'),links:safeUrl(val('url'))?[val('url')]:[]});
 save(fresh?[...db,x]:db.map(a=>a.id===x.id?x:a)).catch(fail)}
}
$('create').onclick=()=>edit();
$('backup').onclick=()=>{show('<div class="line"><h2>Encrypted backup</h2><button data-close>Close</button></div><p>Edits stay in this browser. Export a copy before switching devices or clearing browser data. Open your private launch link on the other device to restore it.</p><button class="primary" id="export">Export backup</button><p></p><label>Choose a Grad Atlas backup<input id="file" type="file" accept=".atlas"></label><div class="buttons"><button id="restore">Restore backup</button></div>');
 $('export').onclick=async()=>{const b=new Blob([await seal(db)],{type:'application/octet-stream'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='grad-atlas-'+iso()+'.atlas';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
 $('restore').onclick=async()=>{let f=$('file').files[0];if(!f||f.size>20000000)return fail(Error('Choose an .atlas file under 20 MB.'));try{const rows=await read(from64((await f.text()).trim()));if(confirm('Replace current entries with '+rows.length+' from this backup?'))await save(rows)}catch{fail(Error('Restore failed. Check the file and launch link.'))}}
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
(async()=>{let token=location.hash.slice(1);if(token){history.replaceState(null,'',location.pathname);try{await unlock(token)}catch{$('intro').textContent='Unable to unlock. Check the private link and browser storage, then retry.'}}})();