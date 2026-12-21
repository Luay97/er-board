const K='erboard.v1';
const M=60000;
const TYPES=[['Labs',60],['VBG',20],['Trop',60],['ECG',15],['X-ray',45],['CT',90],['US',90],['MRI',180],['Echo',120],['Consult',60],['Rx response',30],['Other',60]];
const FLAG=Object.fromEntries(TYPES);
const COLORS=['#1f5fd6','#8a3ffc','#0f8a8a','#d4620c','#c0267a','#6b7a00','#777'];
const DISPO=['Undecided','D/C','Admit','ICU','Obs','Transfer'];
const OUT=['Discharged','Admitted','Transferred','LAMA','Other'];
const SEV=['Stable','Watcher','Unstable'];
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,10);
let S=null,U=[],view='board',q='',D=null,sheet=null,rcId=null,toastT=null,storeOk=true;

const p2=n=>String(n).padStart(2,'0');
function dur(ms){ms=Math.max(0,ms);const m=Math.floor(ms/M);if(m<60)return m+'m';return Math.floor(m/60)+'h '+p2(m%60)+'m'}
function tick(ms){ms=Math.max(0,ms);const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return h?h+':'+p2(m)+':'+p2(x):m+':'+p2(x)}
function clock(t){const d=new Date(t);return p2(d.getHours())+':'+p2(d.getMinutes())}
const lab=i=>i.k+(i.d?' · '+i.d:'');
const stName=s=>({p:'pending',b:'result back',s:'reviewed'})[s];
const cmax=()=>(S.cmax||120)*M;
const pt=id=>S.pts.find(p=>p.id===id);
const mem=id=>S.team.find(m=>m.id===id)||{id:null,name:'Unassigned',c:'#999'};

function fresh(){return {v:2,cmax:120,shift:Date.now(),team:[{id:'me',name:'Me',c:COLORS[6]}],lastJr:'me',pts:[]}}
function load(){try{const v=JSON.parse(localStorage.getItem(K));if(v&&Array.isArray(v.pts)&&Array.isArray(v.team))return v}catch(e){}return null}
function save(){try{localStorage.setItem(K,JSON.stringify(S));storeOk=true}catch(e){storeOk=false}}
function commit(fn,msg){U.push(JSON.stringify(S));if(U.length>40)U.shift();fn();save();render();if(msg)toast(msg,true)}
function toast(msg,undo){const t=$('#toast');t.innerHTML='<span>'+esc(msg)+'</span>'+(undo?'<button data-a="undo">Undo</button>':'');t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,4500)}

const active=()=>S.pts.filter(p=>!p.done);
function match(p){if(!q)return true;const s=(p.bed+' '+p.cc+' '+p.dx+' '+mem(p.jr).name+' '+p.items.map(lab).join(' ')).toLowerCase();return s.includes(q.toLowerCase())}
function cState(i,n){if(i.k!=='Consult'||i.st!=='p')return '';const e=n-i.t0;return e>=cmax()?'cx':e>=cmax()/2?'cw':''}
function late(i,n){return i.st==='p'&&i.k!=='Consult'&&n-i.t0>(FLAG[i.k]||60)*M}
function score(p,n){let s=0;if(p.sev==='Unstable')s+=100;if(p.sev==='Watcher')s+=20;if(p.recheck&&p.recheck<n)s+=50;p.items.forEach(i=>{if(i.st==='b')s+=40;if(late(i,n)||cState(i,n)==='cx')s+=30});return s}
function groups(list){const n=Date.now();const g=S.team.map(m=>[m,[]]);const un=[];list.forEach(p=>{const x=g.find(([m])=>m.id===p.jr);(x?x[1]:un).push(p)});if(un.length)g.push([mem(null),un]);g.forEach(([,ps])=>ps.sort((a,b)=>score(b,n)-score(a,n)||String(a.bed).localeCompare(String(b.bed),undefined,{numeric:true})));return g}

function acts(p,n){
  const a=[];
  if(p.recheck){const dt=p.recheck-n;if(dt<0)a.push({l:3,t:'Re-assess overdue '+dur(-dt),b:[['re30','+30m'],['reok','Done']]});else if(dt<=10*M)a.push({l:1,t:'Re-assess due in '+dur(dt),b:[['reok','Done']]})}
  else if(p.sev==='Unstable')a.push({l:2,t:'Unstable — no re-assess time set',b:[['re15','In 15m']]});
  p.items.forEach(i=>{
    const c=cState(i,n);
    if(i.st==='b')a.push({l:2,t:lab(i)+(i.k==='Consult'?' — consult seen, review plan':' — result back, review'),b:[['rev','Reviewed']],i:i.id});
    else if(c==='cx')a.push({l:3,t:lab(i)+' — '+dur(n-i.t0)+' since called',s:'Past '+(S.cmax||120)/60+'h: consult team is now primary',b:[['iback','Seen']],i:i.id});
    else if(c==='cw')a.push({l:2,c:1,t:lab(i)+' — '+dur(n-i.t0)+' since called',s:'Chase the consult',b:[['iback','Seen']],i:i.id});
    else if(late(i,n))a.push({l:2,t:lab(i)+' pending '+dur(n-i.t0)+' — chase',b:[['iback','Back']],i:i.id});
  });
  if(n-p.t0>4*60*M&&p.dispo==='Undecided')a.push({l:1,t:dur(n-p.t0)+' in ED, no dispo',b:[]});
  return a;
}

function stats(){
  const n=Date.now(),A=active();let pend=0,back=0,over=0;
  A.forEach(p=>{if(p.recheck&&p.recheck<n)over++;p.items.forEach(i=>{if(i.st==='p')pend++;if(i.st==='b')back++;if(late(i,n)||cState(i,n)==='cx')over++})});
  $('#stats').innerHTML=[['board','',A.length,'Active'],['act','',pend,'Pending'],['act',back?'bl':'',back,'Results back'],['act',over?'r':'',over,'Overdue']].map(([v,c,x,l])=>'<button data-a="tab" data-v="'+v+'" class="'+c+'"><b class="num">'+x+'</b><span>'+l+'</span></button>').join('');
}

function card(p,n){
  const it=p.items.map(i=>{
    const c=cState(i,n),t=i.st==='p'?'<i class="num tm" data-t0="'+i.t0+'">'+tick(n-i.t0)+'</i>':i.st==='b'?'<i>'+(i.k==='Consult'?'seen':'back')+'</i>':'<i>✓</i>';
    return '<button class="it st-'+i.st+(late(i,n)?' late':'')+(c?' '+c:'')+'" data-a="cyc" data-id="'+p.id+'" data-i="'+i.id+'" data-ck="'+(i.k==='Consult'&&i.st==='p'?1:'')+'">'+esc(lab(i))+t+'</button>';
  }).join('');
  const prim=p.items.filter(i=>cState(i,n)==='cx').map(i=>'<p class="prim">'+esc(i.d||'Consult')+' past '+(S.cmax||120)/60+'h — consult team is primary</p>').join('');
  let re='Set re-assess',rc='';
  if(p.recheck){const dt=p.recheck-n;if(dt<0){re='Re-assess overdue '+dur(-dt);rc='over'}else{re='Re-assess '+clock(p.recheck)+' · '+dur(dt);if(dt<=10*M)rc='soon'}}
  return '<article class="card '+esc(p.sev)+'" data-a="open" data-id="'+p.id+'">'+
    '<div class="ch"><span class="bed">'+esc(p.bed||'—')+'</span>'+(p.age!==''||p.sex?'<span class="tag">'+esc(p.age)+esc(p.sex)+'</span>':'')+(p.sev!=='Stable'?'<span class="tag '+esc(p.sev)+'">'+esc(p.sev)+'</span>':'')+'<span class="los num" title="Time in ED">'+dur(n-p.t0)+'</span></div>'+
    '<p class="cc">'+esc(p.cc||'No complaint entered')+'</p>'+(p.dx?'<p class="dx">'+esc(p.dx)+'</p>':'')+
    prim+(it?'<div class="items">'+it+'</div>':'')+
    (p.hist?'<p class="plan"><b>Hx:</b> '+esc(p.hist)+'</p>':'')+(p.plan?'<p class="plan"><b>Plan:</b> '+esc(p.plan)+'</p>':'')+(p.ifthen?'<p class="ift">If/then: '+esc(p.ifthen)+'</p>':'')+
    '<div class="cf"><span class="dispo'+(p.dispo==='Undecided'?' u':'')+'">'+(p.dispo==='Undecided'?'No dispo yet':'Dispo: '+esc(p.dispo))+'</span><button class="re num '+rc+'" data-a="re" data-id="'+p.id+'">'+re+'</button></div></article>';
}

function render(){
  if(!S)return;
  const n=Date.now(),A=active();
  $('#shiftTxt').textContent='Shift '+dur(n-S.shift)+' · from '+clock(S.shift);
  stats();
  const na=A.reduce((s,p)=>s+acts(p,n).length,0),nc=S.pts.length-A.length;
  $('#t-board').innerHTML='Board';$('#t-act').innerHTML='Action list'+(na?'<b class="num">'+na+'</b>':'');$('#t-closed').innerHTML='Closed'+(nc?' <span class="num">'+nc+'</span>':'');
  ['board','act','closed'].forEach(v=>$('#t-'+v).classList.toggle('on',view===v));
  const cr=$('#crew'),keep=document.activeElement&&document.activeElement.id==='aj-n',kv=keep?$('#aj-n').value:'';
  if(!keep)cr.innerHTML='<p class="lab">On shift — add each junior by name</p><div class="ms">'+S.team.map(m=>'<span class="mch'+(m.id==='me'?' me':'')+'"><i style="--c:'+esc(m.c)+'"></i>'+esc(m.name)+(m.id==='me'?'':'<button data-a="tdel" data-id="'+m.id+'" aria-label="Remove '+esc(m.name)+'">×</button>')+'</span>').join('')+'</div><form class="ajf" id="ajf"><input id="aj-n" placeholder="Junior\'s name" autocomplete="off" aria-label="Junior name"><button type="submit">+ Add junior</button></form>';
  const nt=$('#note');
  if(!storeOk){nt.className='note warn';nt.textContent='This browser is not saving data. Keep this page open, and copy a backup from More.'}
  else{nt.className='note';nt.textContent='Bed numbers only — no patient names or MRN. Saved on this device only.'}
  const main=$('#main');
  if(view==='board'){
    const g=groups(A.filter(match));
    const html=g.map(([m,ps])=>{
      if(q&&!ps.length)return '';
      const pe=ps.reduce((s,p)=>s+p.items.filter(i=>i.st==='p').length,0),bk=ps.reduce((s,p)=>s+p.items.filter(i=>i.st==='b').length,0);
      return '<section class="grp"><h2><i style="--c:'+esc(m.c)+'"></i>'+esc(m.name)+'<small class="num">'+ps.length+' pt'+(ps.length===1?'':'s')+(pe?' · '+pe+' pending':'')+(bk?' · '+bk+' back':'')+'</small></h2>'+
        (ps.length?'<div class="cards">'+ps.map(p=>card(p,n)).join('')+'</div>':'<p class="empty">No patients.</p>')+'</section>';
    }).join('');
    main.innerHTML=html.trim()?html:'<p class="none">'+(q?'No patient matches “'+esc(q)+'”.':'No patients yet. Tap + Patient to add the first one.')+'</p>';
  }else if(view==='act'){
    const rows=[];A.filter(match).forEach(p=>acts(p,n).forEach(a=>rows.push([p,a])));
    rows.sort((x,y)=>y[1].l-x[1].l);
    main.innerHTML=rows.length?'<div class="acts">'+rows.map(([p,a])=>{const m=mem(p.jr);return '<div class="act l'+a.l+(a.c?' l2c':'')+'"><button class="who" data-a="open" data-id="'+p.id+'"><b>'+esc(p.bed||'—')+'</b><span style="--c:'+esc(m.c)+'">'+esc(m.name)+'</span></button><div class="txt num">'+esc(a.t)+(a.s?'<small>'+esc(a.s)+'</small>':'<small>'+esc(p.cc)+'</small>')+'</div><div class="btns">'+a.b.map(([k,l])=>'<button class="sb" data-a="'+k+'" data-id="'+p.id+'" data-i="'+(a.i||'')+'">'+l+'</button>').join('')+'</div></div>'}).join('')+'</div>':'<p class="none">Nothing needs you right now.</p>';
  }else{
    const C=S.pts.filter(p=>p.done&&match(p)).sort((a,b)=>(b.tDone||0)-(a.tDone||0));
    main.innerHTML=C.length?'<div class="acts">'+C.map(p=>{const m=mem(p.jr);return '<div class="act"><button class="who" data-a="open" data-id="'+p.id+'"><b>'+esc(p.bed||'—')+'</b><span style="--c:'+esc(m.c)+'">'+esc(m.name)+'</span></button><div class="txt">'+esc(p.cc)+'<small class="num">'+esc(p.out||'Closed')+(p.tDone?' at '+clock(p.tDone):'')+' · in ED '+dur((p.tDone||n)-p.t0)+'</small></div><div class="btns"><button class="sb" data-a="reopen" data-id="'+p.id+'">Reopen</button></div></div>'}).join('')+'</div>':'<p class="none">No closed cases this shift.</p>';
  }
}

function everySecond(){
  if(!S)return;const n=Date.now();
  document.querySelectorAll('.tm').forEach(e=>{e.textContent=tick(n-Number(e.dataset.t0))});
  document.querySelectorAll('[data-ck="1"]').forEach(b=>{const e=n-Number(b.querySelector('.tm').dataset.t0);b.classList.toggle('cw',e>=cmax()/2&&e<cmax());b.classList.toggle('cx',e>=cmax())});
}

/* ---------- sheets ---------- */
function openSheet(kind,html){$('#toast').hidden=true;sheet=kind;$('#sh').innerHTML=html;$('#ov').hidden=false;document.body.style.overflow='hidden';$('#sh').scrollTop=0}
function closeSheet(){if(rec&&recBtn&&recBtn.classList.contains('hmic')){try{rec.stop()}catch(e){}}sheet=null;D=null;$('#ov').hidden=true;$('#sh').innerHTML='';document.body.style.overflow=''}
const seg=(name,vals,cur,labels)=>'<div class="seg" role="radiogroup">'+vals.map((v,k)=>'<label><input type="radio" name="'+name+'" value="'+esc(v)+'"'+(String(v)===String(cur)?' checked':'')+'><span>'+esc(labels?labels[k]:v)+'</span></label>').join('')+'</div>';

function openEdit(){
  const n=Date.now(),ex=D.id&&pt(D.id);
  openSheet('edit',
    '<div class="sh-h"><h2>'+(D.id?'Bed '+esc(D.bed||'—'):'New patient')+'</h2><button class="ghost" data-a="x">Close</button></div>'+
    '<div class="g3"><label>Bed<input id="f-bed" autocomplete="off" placeholder="B7"></label><label>Age<input id="f-age" inputmode="numeric" autocomplete="off"></label><label>Seen at<input id="f-t0" type="time"></label></div>'+
    '<div class="row"><span class="lab">Sex</span>'+seg('sex',['M','F'],D.sex)+'</div>'+
    '<div class="row"><span class="lab">Severity</span>'+seg('sev',SEV,D.sev)+'</div>'+
    '<div class="row"><span class="lab">Doctor</span><div id="f-jr"></div><div class="ajf"><input id="f-nj" placeholder="New junior\'s name" autocomplete="off" aria-label="New junior name"><button data-a="ajd">+ Add</button></div></div>'+
    '<label>Chief complaint<input id="f-cc" autocomplete="off"></label>'+
    '<label>Working diagnosis<input id="f-dx" autocomplete="off"></label>'+
    '<div class="blk"><span class="lab">Add pending — the timer starts when you tap</span><div class="chips">'+TYPES.map(([k])=>'<button data-a="addi" data-k="'+k+'">+ '+k+'</button>').join('')+'</div><div id="f-items"></div></div>'+
    '<label>History / notes<textarea id="f-hist" rows="3" placeholder="Quick history, exam, anything to remember"></textarea></label>'+(MIC?'<button class="hmic" data-a="hmic">'+MICSVG+'<span>Speak</span></button>':'')+
    '<label>Plan<textarea id="f-plan" rows="3"></textarea></label>'+
    '<label>If / then<input id="f-if" autocomplete="off" placeholder="If trop rises → call cardiology"></label>'+
    '<div class="blk"><span class="lab">Re-assess</span><div id="f-re"></div></div>'+
    '<div class="row"><span class="lab">Dispo plan</span>'+seg('dispo',DISPO,D.dispo)+'</div>'+
    (ex?'<div class="blk"><span class="lab">Close case — patient left the ED</span><div class="chips">'+OUT.map(o=>'<button class="cl" data-a="close" data-o="'+o+'">'+o+'</button>').join('')+'</div></div>'+
      '<div class="blk"><span class="lab">Activity</span><ol class="log num">'+ex.log.slice().reverse().map(l=>'<li><b>'+clock(l.t)+'</b>'+esc(l.m)+'</li>').join('')+'</ol></div>':'')+
    '<div class="sh-f">'+(ex?'<button class="danger" data-a="del">Delete</button>':'')+'<span class="err" id="f-err"></span><button class="pri" data-a="save">Save</button></div>');
  $('#f-bed').value=D.bed;$('#f-age').value=D.age;$('#f-t0').value=clock(D.t0);$('#f-cc').value=D.cc;$('#f-dx').value=D.dx;$('#f-plan').value=D.plan;$('#f-hist').value=D.hist||'';$('#f-if').value=D.ifthen;
  rJr();rItems();rRe();
  if(!D.id)setTimeout(()=>$('#f-bed')?.focus(),50);
}
function rItems(){
  const n=Date.now(),box=$('#f-items');
  box.innerHTML=D.items.map(i=>'<div class="irow"><b>'+esc(i.k)+'<small class="num">'+(i.st==='p'?'<span class="tm" data-t0="'+i.t0+'">'+tick(n-i.t0)+'</span>':clock(i.t0))+'</small></b><input id="i-'+i.id+'" placeholder="'+(i.k==='Consult'?'Service':'Detail')+'" autocomplete="off" aria-label="'+esc(i.k)+' detail"><div class="sg">'+['p','b','s'].map(s=>'<button data-a="ist" data-i="'+i.id+'" data-s="'+s+'" class="'+(i.st===s?'on':'')+'">'+({p:i.k==='Consult'?'Called':'Pending',b:i.k==='Consult'?'Seen':'Back',s:'Reviewed'})[s]+'</button>').join('')+'</div><button class="x" data-a="idel" data-i="'+i.id+'" aria-label="Remove">×</button></div>').join('')||'<p class="mut">Nothing pending.</p>';
  D.items.forEach(i=>{$('#i-'+i.id).value=i.d||''});
}
function rRe(){
  const n=Date.now(),dt=D.recheck?D.recheck-n:0;
  $('#f-re').innerHTML='<p class="reTxt num'+(D.recheck&&dt<0?' over':'')+'">'+(D.recheck?(dt<0?'Overdue by '+dur(-dt)+' (was '+clock(D.recheck)+')':'At '+clock(D.recheck)+' — in '+dur(dt)):'Not set')+'</p><div class="chips">'+[10,15,30,60,120].map(m=>'<button class="cl" data-a="dre" data-m="'+m+'">'+(m<60?m+'m':m/60+'h')+'</button>').join('')+'<button class="cl" data-a="dre" data-m="0">Clear</button></div>';
}
function syncDraft(){
  if(sheet!=='edit'||!D||!$('#f-bed'))return;
  const v=id=>$(id).value.trim(),r=nm=>document.querySelector('#sh input[name="'+nm+'"]:checked')?.value;
  D.bed=v('#f-bed');D.age=v('#f-age');D.cc=v('#f-cc');D.dx=v('#f-dx');D.plan=$('#f-plan').value.trim();D.hist=$('#f-hist').value.trim();D.ifthen=v('#f-if');
  D.sex=r('sex')||D.sex;D.sev=r('sev')||D.sev;D.jr=r('jr')||D.jr;D.dispo=r('dispo')||D.dispo;
  D.items.forEach(i=>{const e=$('#i-'+i.id);if(e)i.d=e.value.trim()});
  const t=$('#f-t0').value;
  if(t&&t!==clock(D.t0)){const[h,m]=t.split(':').map(Number);const d=new Date();d.setHours(h,m,0,0);let x=d.getTime();if(x>Date.now()+5*M)x-=1440*M;D.t0=x}
}
function saveDraft(){
  syncDraft();
  if(!D.bed&&!D.cc){$('#f-err').textContent='Add a bed or a complaint';return}
  const n=Date.now(),d=D,nm=d.bed||d.cc;
  commit(()=>{
    if(d.id){
      const k=S.pts.findIndex(p=>p.id===d.id),o=S.pts[k],L=o.log.slice();
      if(o.dispo!==d.dispo)L.push({t:n,m:'Dispo → '+d.dispo});
      if(o.sev!==d.sev)L.push({t:n,m:'Severity → '+d.sev});
      if(o.jr!==d.jr)L.push({t:n,m:'Moved to '+mem(d.jr).name});
      if(o.recheck!==d.recheck)L.push({t:n,m:d.recheck?'Re-assess set for '+clock(d.recheck):'Re-assess cleared'});
      d.items.forEach(i=>{const x=o.items.find(y=>y.id===i.id);if(!x)L.push({t:n,m:'Ordered '+lab(i)});else if(x.st!==i.st)L.push({t:n,m:lab(i)+' → '+stName(i.st)})});
      o.items.forEach(x=>{if(!d.items.find(i=>i.id===x.id))L.push({t:n,m:'Removed '+lab(x)})});
      S.pts[k]={...o,...d,log:L};
    }else{
      S.pts.push({...d,id:uid(),done:false,log:[{t:n,m:'Added'}].concat(d.items.map(i=>({t:n,m:'Ordered '+lab(i)})))});
    }
    S.lastJr=d.jr;
  },'Saved '+nm);
  closeSheet();
}

function addMember(name){const k=S.team.length,m={id:uid(),name,c:COLORS[(k-1)%6]};commit(()=>{S.team.push(m)},'Added '+name);return m}
function rJr(){$('#f-jr').innerHTML=seg('jr',S.team.map(m=>m.id),D.jr,S.team.map(m=>m.name))}
function openRc(id){
  rcId=id;const p=pt(id);
  openSheet('rc','<div class="sh-h"><h2>Re-assess '+esc(p.bed||'')+'</h2><button class="ghost" data-a="x">Close</button></div><p class="mut">'+esc(p.cc)+(p.recheck?' · now set for '+clock(p.recheck):'')+'</p><div class="big">'+[10,15,30,60,120].map(m=>'<button data-a="rcset" data-m="'+m+'">In '+(m<60?m+' minutes':m/60+(m===60?' hour':' hours'))+'</button>').join('')+(p.recheck?'<button data-a="rcset" data-m="0">Done — clear</button>':'')+'</div><div style="height:16px"></div>');
}
function setRe(id,m,msg){commit(()=>{const p=pt(id),n=Date.now();p.recheck=m?n+m*M:null;p.log.push({t:n,m:m?'Re-assess set for '+clock(p.recheck):'Re-assessed'})},msg)}
function setSt(id,iid,st){const p=pt(id),it=p.items.find(x=>x.id===iid);if(!it)return;commit(()=>{const P=pt(id),I=P.items.find(x=>x.id===iid),n=Date.now();I.st=st;I.tb=st==='p'?null:(st==='b'?n:(I.tb||n));P.log.push({t:n,m:lab(I)+' → '+stName(st)})},(p.bed||p.cc)+': '+lab(it)+' → '+stName(st))}

function openTeam(){
  openSheet('team','<div class="sh-h"><h2>Team on shift</h2><button class="ghost" data-a="x">Done</button></div><p class="mut">Rename juniors or change their colour. Patients of a removed junior move to Unassigned.</p>'+
    S.team.map(m=>{const c=S.pts.filter(p=>!p.done&&p.jr===m.id).length;return '<div class="trow"><label style="margin:0">Name · '+c+' active<input data-tm="'+m.id+'" value="'+esc(m.name)+'" autocomplete="off"></label>'+(m.id==='me'?'<span></span>':'<button class="x" data-a="tdel" data-id="'+m.id+'" aria-label="Remove '+esc(m.name)+'">×</button>')+'<div class="sw">'+COLORS.map(c=>'<button style="--c:'+c+'" class="'+(m.c===c?'on':'')+'" data-a="tcol" data-id="'+m.id+'" data-c="'+c+'" aria-label="Colour"></button>').join('')+'</div></div>'}).join('')+
    '<div class="big"><button data-a="tadd">+ Add junior</button></div><div style="height:16px"></div>');
}

function hoText(){
  const n=Date.now();let o='ER handover — '+new Date(n).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})+' '+clock(n)+'\n';
  groups(active()).forEach(([m,ps])=>{if(!ps.length)return;o+='\n== '+m.name+' ('+ps.length+') ==\n';
    ps.forEach(p=>{
      o+='\n• '+(p.bed||'—')+' | '+p.age+p.sex+' | '+p.sev.toUpperCase()+'\n  '+p.cc+(p.dx?' — '+p.dx:'')+' · in ED '+dur(n-p.t0)+'\n';
      const pe=p.items.filter(i=>i.st!=='s');
      if(pe.length)o+='  Pending: '+pe.map(i=>lab(i)+(i.st==='b'?(i.k==='Consult'?' (seen, plan to review)':' (back, not reviewed)'):' ('+dur(n-i.t0)+(cState(i,n)==='cx'?', consult team primary':'')+')')).join('; ')+'\n';
      if(p.hist)o+='  Hx: '+p.hist+'\n';
      if(p.plan)o+='  Plan: '+p.plan+'\n';
      if(p.ifthen)o+='  If/then: '+p.ifthen+'\n';
      o+='  Dispo: '+p.dispo+(p.recheck?' · re-assess '+clock(p.recheck):'')+'\n';
    })});
  const c=S.pts.filter(p=>p.done);if(c.length)o+='\nClosed this shift: '+c.length+' ('+OUT.map(x=>[x,c.filter(p=>p.out===x).length]).filter(x=>x[1]).map(x=>x[1]+' '+x[0].toLowerCase()).join(', ')+')\n';
  return o;
}
function openHo(){openSheet('ho','<div class="sh-h"><h2>Handover</h2><button class="ghost" data-a="x">Close</button></div><p class="mut">I-PASS style: severity, summary, pending actions, if/then, dispo.</p><textarea class="ho" id="ho-t" readonly aria-label="Handover text"></textarea><div class="sh-f"><button class="pri" data-a="copy">Copy text</button></div>');$('#ho-t').value=hoText()}

function openMenu(){
  openSheet('menu','<div class="sh-h"><h2>More</h2><button class="ghost" data-a="x">Close</button></div>'+
    '<div class="inl"><label>Shift started at<input id="m-shift" type="time"></label><button class="ghost" data-a="mshift" style="min-height:44px">Set</button></div>'+
    '<div class="inl"><label>Consult limit — after this the consult team is primary (minutes)<input id="m-cmax" inputmode="numeric"></label><button class="ghost" data-a="mcmax" style="min-height:44px">Set</button></div>'+
    '<p class="mut">The consult chip turns orange at half the limit and red at the limit.</p>'+
    '<div class="big"><button class="rd" data-a="ns">Start a new shift…</button><button data-a="bk">Copy backup</button></div>'+
    '<label>Restore from a backup — paste it here<textarea id="m-rs" rows="3"></textarea></label><div class="big"><button data-a="rs">Restore</button></div>'+
    '<p class="mut">Other items are flagged red when pending longer than: '+TYPES.filter(t=>t[0]!=='Consult').map(t=>t[0]+' '+t[1]+'m').join(', ')+'.</p>'+
    '<p class="mut">Data is saved only in this browser on this device. Use bed numbers, never names, MRN or ID numbers, and follow your hospital\'s policy.</p><div style="height:16px"></div>');
  $('#m-shift').value=clock(S.shift);$('#m-cmax').value=S.cmax||120;
}
function openNs(){openSheet('ns','<div class="sh-h"><h2>New shift</h2><button class="ghost" data-a="x">Cancel</button></div><p class="mut">This clears every patient, active and closed. You can undo right after.</p><div class="big"><button class="rd" data-a="nsall">Clear patients and juniors (keep Me)</button><button data-a="nskeep">Clear patients, keep the same juniors</button></div><div style="height:16px"></div>')}

function copy(txt,el){
  const ok=()=>toast('Copied'),bad=()=>{if(el){el.focus();el.select()}toast('Select the text and copy it')};
  try{navigator.clipboard.writeText(txt).then(ok,bad)}catch(e){bad()}
}

