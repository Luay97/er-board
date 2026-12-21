/* ---------- quick voice/text update ---------- */
let AI=null,DI=null,OPS=null,HEARD='',dictOn=false,MIC=false,MICMODE='';
const MICSVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const KINDS=TYPES.map(t=>t[0]);
const bkey=b=>String(b||'').toUpperCase().replace(/^\s*(BED|ROOM)\s*/,'').replace(/[\s\-#]/g,'');
function findBed(b){const k=bkey(b);if(!k)return null;const A=active();return A.find(p=>bkey(p.bed)===k)||A.find(p=>bkey(p.bed).replace(/\D/g,'')===k.replace(/\D/g,'')&&/^\d+$/.test(k))||null}
function findMem(n){if(!n)return null;const x=String(n).trim().toLowerCase();if(!x)return null;if(/^(me|senior|myself|انا|أنا)$/.test(x))return S.team[0];return S.team.find(m=>m.name.toLowerCase()===x)||S.team.find(m=>m.name.toLowerCase().startsWith(x)||x.startsWith(m.name.toLowerCase()))||null}
const cap=t=>t?t.charAt(0).toUpperCase()+t.slice(1):t;
function normKind(k){if(!k)return 'Other';const x=String(k).toLowerCase();return KINDS.find(t=>t.toLowerCase()===x)||(/x.?ray|cxr/.test(x)?'X-ray':/ultra|^us$/.test(x)?'US':/trop/.test(x)?'Trop':/gas|vbg|abg/.test(x)?'VBG':/ecg|ekg/.test(x)?'ECG':/lab|blood|cbc/.test(x)?'Labs':/consult/.test(x)?'Consult':'Other')}

async function aiParse(text){
  const team=S.team.map(m=>m.id==='me'?'Me (the senior)':m.name).join(', ');
  const board=active().map(p=>'- bed '+p.bed+' | '+mem(p.jr).name+' | '+p.cc+(p.items.length?' | items: '+p.items.map(i=>lab(i)+' ['+stName(i.st)+']').join(', '):'')).join('\n')||'(empty)';
  const prompt='You turn an emergency physician\'s spoken shift note into JSON updates for a patient tracking board. The note may mix Gulf Arabic and English and may contain speech-to-text errors; Arabic numbers and names count too.\n\nDoctors on shift: '+team+'.\nPatients on the board now:\n'+board+'\n\nItem kinds (use exactly): '+KINDS.join(', ')+'.\n\nReturn only JSON: {"ops":[...]} with one op per bed mentioned. Each op is either\n{"op":"new","bed":"7","doctor":"Ahmed","age":"34","sex":"F","cc":"Abdominal pain","dx":"","sev":"Stable","items":[{"k":"CT","d":"abdomen"},{"k":"Consult","d":"General surgery"}],"hist":"","plan":"","dispo":"Undecided","recheckMin":null}\nor\n{"op":"update","bed":"7", plus only the fields that change among "doctor","age","sex","cc","dx","sev","hist","plan","dispo","recheckMin", and optionally "addItems":[{"k":"Labs","d":""}], "itemUpdates":[{"k":"CT","d":"","st":"back"}], "close":"Discharged"}\n\nRules:\n- Use "update" when the bed is already on the board, otherwise "new".\n- bed is the label only: "bed 7" -> "7", "resus 2" -> "R2", "B12" -> "B12".\n- doctor is one of the doctors above, or a new first name if a doctor clearly not on the list is named; null if none said. Me/أنا/myself means "Me".\n- sex is "M" or "F". sev is Stable, Watcher or Unstable, only if said (sick/unstable -> Unstable, watch closely -> Watcher).\n- cc and dx are short English clinical terms; translate Arabic. Put "?" or "r/o" in dx when it is a suspicion.\n- "waiting for / pending / sent for / ordered X" -> items. A consult\'s d is the service in English (General surgery, Orthopedics, Cardiology, Internal medicine, Neurology, OB/GYN, Urology, Pediatrics, ICU...). Imaging d is the body part.\n- "X came back / result out / طلع" -> itemUpdates st "back". "reviewed / checked / normal" -> st "reviewed". "seen by surgery / surgery saw him" -> Consult st "back".\n- dispo is one of Undecided, D/C, Admit, ICU, Obs, Transfer. "discharge him / going home" without saying he left -> dispo "D/C". "left / discharged already / admitted and went up" -> close with Discharged, Admitted, Transferred, LAMA or Other.\n- "reassess in 30 minutes" -> recheckMin 30.\n- hist is a short English clinical summary of any history, exam or note given (e.g. "note: known diabetic, pain 2 days"); it is added to the patient notes.\n- Leave out anything not said. Never invent findings, results or plans.\n\nThe spoken note:\n'+text;
  const v=await AI.json(prompt,{modelTier:'default'});
  return Array.isArray(v?.ops)?v.ops:(Array.isArray(v)?v:[]);
}

const AR_CC=[[/الم\s*(في\s*|ب)?(ال)?صدر|كتمه|كتمة/,'Chest pain'],[/الم\s*(في\s*|ب)?(ال)?بطن|مغص/,'Abdominal pain'],[/ضيق\s*(في\s*)?(ال)?(تنفس|نفس)/,'Shortness of breath'],[/حراره|حرارة|حمى|سخونه/,'Fever'],[/صداع/,'Headache'],[/دوخه|دوخة|دوار/,'Dizziness'],[/اغماء|غيبوبه/,'Syncope'],[/ترجيع|استفراغ|قيء/,'Vomiting'],[/اسهال/,'Diarrhea'],[/الم\s*(في\s*|ب)?(ال)?ظهر/,'Back pain'],[/خاصره|خاصرة/,'Flank pain'],[/طيحه|طيحة|سقوط|طاح/,'Fall'],[/حادث/,'MVC'],[/تشنج/,'Seizure'],[/ضعف/,'Weakness'],[/نزيف/,'Bleeding'],[/كحه|كحة|سعال/,'Cough'],[/جرح/,'Laceration'],[/حساسيه|حساسية/,'Allergic reaction'],[/تسمم|بلع/,'Ingestion']];
const AR_SVC=[[/جراحه|جراحة|سيرجري|surgery/,'General surgery'],[/عظام|اورثو|ortho/,'Orthopedics'],[/باطنيه|باطنية|باطنه|medicine/,'Internal medicine'],[/قلب|كارديو|cardio/,'Cardiology'],[/اعصاب|نيورو|neuro/,'Neurology'],[/نساء|ولاده|ولادة|gyn|ob\b/,'OB/GYN'],[/مسالك|يورو|urolog/,'Urology'],[/اطفال|pediatric|peds/,'Pediatrics'],[/عنايه|عناية|icu/,'ICU'],[/انف واذن|ent\b/,'ENT'],[/عيون|ophth/,'Ophthalmology'],[/مخ واعصاب جراح|neurosurg/,'Neurosurgery']];
function normAr(t){return t.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[أإآ]/g,'ا').replace(/ى(?=\s|$)/g,'ي').replace(/[\u064B-\u0652\u0640]/g,'')}
function localParse(text){
  const ops=[];
  const T=normAr(text);
  const parts=T.replace(/(\bbed\b|\broom\b|\bresus\b|سرير|بيد\s*\d)/gi,'\n$1').split('\n').map(x=>x.trim()).filter(Boolean);
  for(let raw of parts){
    let hist='';
    const hm=raw.match(/(?:\b(?:note|notes|history|hx)\b|ملاحظه|ملاحظة|هستري|القصه|القصة)\s*[:\-]?\s*(.+)$/i);
    if(hm){hist=hm[1].trim();raw=raw.slice(0,hm.index).trim()}
    const s=' '+raw.toLowerCase()+' ';
    let bm=s.match(/(?:\bbed|\broom|سرير|بيد)\s*(?:رقم\s*|number\s*|no\.?\s*)?([a-z]?\s?\d{1,3}[a-z]?)(?![\d])/),bed=null;
    if(bm)bed=bm[1].replace(/\s/g,'').toUpperCase();else{const r=s.match(/\bresus\s*(\d)/);if(r)bed='R'+r[1]}
    if(!bed)continue;
    const p=findBed(bed),items=[],ups=[];
    const kw=[[/\bct\b(?:\s+(brain|head|chest|abdomen|abdo|kub|c-?spine|pe|angio))?|سي\s?تي|مقطعي/,'CT'],[/\b(?:x-?ray|xray|cxr)\b(?:\s+(chest|pelvis|hip|knee|ankle|wrist|hand|foot|spine))?|اكس\s?راي|اشعه\s*(سينيه|صدر)|اشعة\s*(سينية|صدر)/,'X-ray'],[/\b(?:ultrasound|u\/s|us)\b(?:\s+(abdomen|kub|pelvis|fast))?|سونار|الترا\s?ساوند/,'US'],[/\b(?:labs?|bloods?|cbc)\b|تحاليل|تحليل|لابات/,'Labs'],[/\btrop(?:onin)?s?\b|تروب/,'Trop'],[/\b(?:vbg|abg|blood gas)\b|غازات/,'VBG'],[/\b(?:ecg|ekg)\b|تخطيط/,'ECG'],[/\bmri\b|رنين/,'MRI'],[/\becho\b|ايكو/,'Echo']];
    const back=/\b(back|came back|result|results|out|done|ready)\b|طلع|طلعت|رجع|رجعت|جات|جت|ظهر/.test(s),rev=/\b(reviewed|checked|normal|unremarkable)\b|طبيعي|شفته|شيكت/.test(s);
    for(const [re,k] of kw){const m=s.match(re);if(!m)continue;const d=m[1]?cap(m[1]):'';if(p&&(back||rev))ups.push({k,d,st:rev?'reviewed':'back'});else items.push({k,d})}
    if(/\bconsult|استشار|كونسلت/.test(s)){
      let sv='';for(const [re,n] of AR_SVC)if(re.test(s)){sv=n;break}
      if(!sv){const cm=s.match(/\b([a-z\/]+)\s+consult/)||s.match(/\bconsult(?:ation)?\s+(?:with\s+|for\s+|to\s+)?([a-z\/]+)/);if(cm&&!/^(and|the|for|a|an|with|to|of|please|waiting)$/.test(cm[1]))sv=cap(cm[1])}
      if(p&&(back||/\bseen\b|\bsaw\b|شاف/.test(s)))ups.push({k:'Consult',d:sv,st:'back'});else items.push({k:'Consult',d:sv})}
    let doctor=null;S.team.forEach(m=>{if(m.id!=='me'&&s.includes(' '+normAr(m.name.toLowerCase())))doctor=m.name});
    if(!doctor&&/\b(with me|my patient|myself)\b|عندي|مريضي/.test(s))doctor='Me';
    if(!doctor){const w=raw.match(/\bwith\s+(?:dr\.?\s+)?([A-Z][a-z]{2,})\b/);if(w&&!/^(Abdominal|Chest|Shortness|Fever|Head|Back|Left|Right|Pain|Sob|Vomiting|Nausea|History|Known|Severe|Acute)$/.test(w[1]))doctor=w[1]}
    let age='',sex='';const am=s.match(/\b(\d{1,3})\s*(?:years?\s*old|yo|y\/o|y)?\s*,?\s*(male|female|man|woman|boy|girl|m|f)\b/);
    if(am){age=am[1];sex=/^(f|female|woman|girl)$/.test(am[2])?'F':'M'}
    else{const sm=s.match(/\b(male|female|man|woman)\b/);if(sm)sex=/^(female|woman)$/.test(sm[1])?'F':'M';
      const aa=s.match(/(\d{1,3})\s*(?:سنه|سنة|سنين|عام)/);if(aa)age=aa[1];
      if(/حرمه|حرمة|انثى|بنت|امراه|امرة|مريضه/.test(s))sex='F';else if(/رجال|ذكر|رجل|ولد|شايب/.test(s))sex='M'}
    let dispo='';if(/\b(discharge|d\/c|going home)\b|خروج|يطلع البيت|ديسشارج/.test(s))dispo='D/C';else if(/\bicu\b/.test(s)&&!/consult|استشار|كونسلت/.test(s))dispo='ICU';else if(/\badmi(t|ssion)\b|تنويم|ادمت|ادميت/.test(s))dispo='Admit';
    let cc='';
    if(!p){
      const hit=AR_CC.filter(([re])=>re.test(s)).map(x=>x[1]);
      if(hit.length)cc=[...new Set(hit)].join(', ');
      else{const rx=t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');let c=raw.replace(bm?new RegExp(rx(bm[0].trim()),'i'):/resus\s*\d/i,'');
        if(doctor&&doctor!=='Me')c=c.replace(new RegExp('(with\\s+)?(dr\\.?\\s+)?'+doctor.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(\\s+the\\s+junior)?','i'),'');
        if(am)c=c.replace(new RegExp(rx(am[0].trim()),'i'),'');
        c=c.split(/\b(?:waiting|pending|awaiting|sent for|ordered|plan|dispo)\b|\bfor\s+(?=ct\b|labs?\b|x-?ray|cxr|us\b|ultrasound|ecg|ekg|trop|vbg|abg|mri|echo|consult|bloods?)/i)[0];
        c=c.replace(/\b(complaint|complaining of|chief complaint|c\/o|presented with|presenting with|the junior|junior|patient)\b/gi,' ').replace(/[,.;:]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(with|and|is|has)\s+/i,'').replace(/\s+(and|with)$/i,'');
        cc=cap(c)}}
    if(p){const o={op:'update',bed};if(doctor)o.doctor=doctor;if(items.length)o.addItems=items;if(ups.length)o.itemUpdates=ups;if(dispo)o.dispo=dispo;if(hist)o.hist=hist;if(Object.keys(o).length>2)ops.push(o)}
    else ops.push({op:'new',bed,doctor,age,sex,cc,hist,items,dispo:dispo||'Undecided'});
  }
  return ops;
}

function describe(o){
  const L=[],p=o.op==='update'?findBed(o.bed):null;
  if(o.op==='new'||!p){
    const m=findMem(o.doctor);
    L.push('Doctor: '+(m?m.name:o.doctor?o.doctor+' (new junior)':mem(S.lastJr).name+' (last used)'));
    if(o.age||o.sex)L.push('Age/sex: '+(o.age||'')+(o.sex||''));
    L.push('Complaint: '+(o.cc||'—'));
    if(o.dx)L.push('Dx: '+o.dx);
    if(o.sev&&o.sev!=='Stable')L.push('Severity: '+o.sev);
    const it=(o.items||o.addItems||[]);if(it.length)L.push('Pending: '+it.map(i=>normKind(i.k)+(i.d?' · '+i.d:'')).join(', '));
    if(o.hist)L.push('History: '+o.hist);
    if(o.plan)L.push('Plan: '+o.plan);
    if(o.dispo&&o.dispo!=='Undecided')L.push('Dispo: '+o.dispo);
    if(o.recheckMin)L.push('Re-assess in '+o.recheckMin+'m');
    return {title:'New patient · Bed '+o.bed,L};
  }
  if(o.doctor){const m=findMem(o.doctor);L.push('Move to '+(m?m.name:o.doctor+' (new junior)'))}
  ['age','sex','cc','dx','sev','plan','dispo'].forEach(f=>{if(o[f])L.push({age:'Age',sex:'Sex',cc:'Complaint',dx:'Dx',sev:'Severity',plan:'Plan',dispo:'Dispo'}[f]+' → '+o[f])});
  if(o.hist)L.push('Add to history: '+o.hist);
  (o.addItems||[]).forEach(i=>L.push('Add pending: '+normKind(i.k)+(i.d?' · '+i.d:'')));
  (o.itemUpdates||[]).forEach(u=>{const it=matchItem(p,u);L.push((it?lab(it):normKind(u.k)+(u.d?' · '+u.d:''))+' → '+(u.st==='reviewed'?'reviewed':'result back')+(it?'':' (not on the board — will be added)'))});
  if(o.recheckMin)L.push('Re-assess in '+o.recheckMin+'m');
  if(o.close)L.push('Close case — '+o.close);
  return {title:'Bed '+p.bed+' · '+mem(p.jr).name,L,sub:p.cc};
}
function matchItem(p,u){const k=normKind(u.k),d=String(u.d||'').toLowerCase();const c=p.items.filter(i=>i.k===k);return (d&&c.find(i=>i.d.toLowerCase().includes(d)||d.includes(i.d.toLowerCase())&&i.d))||c.find(i=>i.st==='p')||c.find(i=>i.st!=='s')||c[0]||null}

function openConfirm(){
  openSheet('qc','<div class="sh-h"><h2>Check before adding</h2><button class="ghost" data-a="x">Cancel</button></div><p class="heard">Heard: '+esc(HEARD)+'</p>'+
    OPS.map((o,k)=>{const d=describe(o);return '<div class="op"><b>'+esc(d.title)+(d.sub?'<small>'+esc(d.sub)+'</small>':'')+'</b><ul>'+d.L.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+((o.op==='new'||!findBed(o.bed))?'<div class="ed"><button class="ghost" data-a="qedit" data-k="'+k+'">Edit this one first</button></div>':'')+'</div>'}).join('')+
    '<div class="sh-f"><button class="ghost" data-a="x">Cancel</button><button class="pri" data-a="qapply">Apply'+(OPS.length>1?' all '+OPS.length:'')+'</button></div>');
}
function memFor(name,created){let m=findMem(name);if(!m&&name){m={id:uid(),name:cap(String(name).trim()),c:COLORS[(S.team.length-1)%6]};S.team.push(m);created.push(m.name)}return m}
function draftFrom(o){const n=Date.now();return {id:null,bed:String(o.bed||''),age:String(o.age||''),sex:o.sex==='F'?'F':o.sex==='M'?'M':'',sev:SEV.includes(o.sev)?o.sev:'Stable',jr:(findMem(o.doctor)||mem(S.lastJr)).id||S.team[0].id,cc:o.cc||'',dx:o.dx||'',hist:o.hist||'',plan:o.plan||'',ifthen:'',dispo:DISPO.includes(o.dispo)?o.dispo:'Undecided',recheck:o.recheckMin?n+Number(o.recheckMin)*M:null,items:(o.items||o.addItems||[]).map(i=>({id:uid(),k:normKind(i.k),d:i.d||'',t0:n,st:'p',tb:null})),t0:n}}
function applyOps(){
  const n=Date.now(),created=[],done=[];
  commit(()=>{
    OPS.forEach(o=>{
      let p=findBed(o.bed);
      if(o.op==='new'||!p){
        const m=o.doctor?memFor(o.doctor,created):null,d=draftFrom(o);d.jr=(m||mem(S.lastJr)).id||S.team[0].id;
        S.pts.push({...d,id:uid(),done:false,log:[{t:n,m:'Added by quick update'}].concat(d.items.map(i=>({t:n,m:'Ordered '+lab(i)})))});S.lastJr=d.jr;done.push(d.bed);return;
      }
      const L=p.log;
      if(o.doctor){const m=memFor(o.doctor,created);if(m&&m.id!==p.jr){p.jr=m.id;L.push({t:n,m:'Moved to '+m.name})}}
      if(o.age)p.age=String(o.age);if(o.sex)p.sex=o.sex==='F'?'F':'M';if(o.cc)p.cc=o.cc;if(o.dx){p.dx=o.dx;L.push({t:n,m:'Dx → '+o.dx})}
      if(SEV.includes(o.sev)&&o.sev!==p.sev){p.sev=o.sev;L.push({t:n,m:'Severity → '+o.sev})}
      if(o.plan)p.plan=p.plan?p.plan+' '+o.plan:o.plan;
      if(o.hist){p.hist=p.hist?p.hist.replace(/[.;\s]+$/,'')+'; '+o.hist:o.hist;L.push({t:n,m:'Note added'})}
      if(DISPO.includes(o.dispo)&&o.dispo!==p.dispo){p.dispo=o.dispo;L.push({t:n,m:'Dispo → '+o.dispo})}
      if(o.recheckMin){p.recheck=n+Number(o.recheckMin)*M;L.push({t:n,m:'Re-assess set for '+clock(p.recheck)})}
      (o.addItems||[]).forEach(i=>{const it={id:uid(),k:normKind(i.k),d:i.d||'',t0:n,st:'p',tb:null};p.items.push(it);L.push({t:n,m:'Ordered '+lab(it)})});
      (o.itemUpdates||[]).forEach(u=>{const st=u.st==='reviewed'?'s':'b';let it=matchItem(p,u);if(!it){it={id:uid(),k:normKind(u.k),d:u.d||'',t0:n,st:'p',tb:null};p.items.push(it)}it.st=st;it.tb=it.tb||n;L.push({t:n,m:lab(it)+' → '+stName(st)})});
      if(o.close&&OUT.includes(o.close)){p.done=true;p.out=o.close;p.tDone=n;L.push({t:n,m:'Closed — '+o.close})}
      done.push(p.bed);
    });
  },'Updated bed '+[...new Set(OPS.map(o=>o.bed))].join(', ')+(created.length?' · added '+created.join(', '):''));
  $('#qa-t').value='';OPS=null;closeSheet();
}
async function quickGo(){
  const t=$('#qa-t').value.trim();if(!t){$('#qa-t').focus();return}
  if(dictOn&&DI){try{await DI.stop()}catch(e){}}
  if(rec){try{rec.stop()}catch(e){}}
  const g=$('#qa-go');g.disabled=true;g.textContent='Reading…';HEARD=t;let ops=null;
  if(AI){try{ops=await aiParse(t)}catch(e){if(e&&e.code==='not_granted')AI=null;toast(e&&e.code==='rate_limited'?'Busy — used the simple reader':'Used the simple reader')}}
  if(!ops||!ops.length)ops=localParse(t);
  ops=ops.filter(o=>o&&o.bed);
  g.disabled=false;g.textContent='Go';
  if(!ops.length){toast('Say a bed number — e.g. “bed 7 Ahmed abdominal pain, CT”');return}
  OPS=ops;openConfirm();
}
$('#qa-go').addEventListener('click',quickGo);
$('#qa-t').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();quickGo()}});
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
let LANG='en-US';try{LANG=localStorage.getItem('erboard.lang')||'en-US'}catch(e){}
let rec=null,recBtn=null;
function setLangBtn(){const b=$('#qa-lang');if(b)b.textContent=LANG==='ar-SA'?'عربي':'EN'}
function srToggle(btn,target){
  if(rec){try{rec.stop()}catch(e){}return}
  const r=new SR();r.lang=LANG;r.interimResults=true;r.continuous=true;
  const base=target.value.trim();
  r.onresult=e=>{let t='';for(let k=0;k<e.results.length;k++)t+=e.results[k][0].transcript+(e.results[k].isFinal?' ':'');target.value=((base?base+' ':'')+t).replace(/\s+/g,' ')};
  r.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed')toast('Allow the microphone for this site, and turn on Siri');else if(e.error!=='no-speech'&&e.error!=='aborted')toast('Mic: '+e.error)};
  r.onend=()=>{rec=null;btn.classList.remove('on');btn.querySelector('span').textContent='Speak';target.value=target.value.trim()};
  try{r.start();rec=r;recBtn=btn;btn.classList.add('on');btn.querySelector('span').textContent='Stop'}catch(e){toast('Could not start the mic')}
}
function micToggle(btn,target){if(MICMODE==='sr')srToggle(btn,target);else if(MICMODE==='di')diToggle(btn,target)}
let diBase='',diTarget=null,diBtn=null;
function diToggle(btn,target){
  if(dictOn){DI.stop().catch(()=>{});return}
  diTarget=target;diBtn=btn;diBase=target.value.trim();
  DI.start().catch(e=>{if(e&&e.code==='not_granted'){toast('Microphone not allowed')}});
}
$('#qa-mic').addEventListener('click',()=>micToggle($('#qa-mic'),$('#qa-t')));
$('#qa-lang').addEventListener('click',()=>{LANG=LANG==='ar-SA'?'en-US':'ar-SA';try{localStorage.setItem('erboard.lang',LANG)}catch(e){}setLangBtn();toast(LANG==='ar-SA'?'Mic listens in Arabic':'Mic listens in English')});
function micReady(mode){
  MICMODE=mode;MIC=true;$('#qa-mic').hidden=false;
  if(mode==='sr'){$('#qa-lang').hidden=false;setLangBtn();$('#qa-hint').textContent='Tap Speak, talk, tap Stop, then Go. EN/عربي switches the listening language.'}
  else $('#qa-hint').textContent='Tap Speak, talk, then Go.';
}
if(SR&&!window.claude)micReady('sr');
(async()=>{
  const use=window.claude&&window.claude.use;if(!use)return;
  try{AI=await window.claude.use('sample')}catch(e){AI=null}
  try{DI=await window.claude.use('dictation')}catch(e){DI=null}
  if(DI){micReady('di');DI.onState(({state})=>{dictOn=state==='listening';if(diBtn){diBtn.classList.toggle('on',dictOn);diBtn.querySelector('span').textContent=dictOn?'Stop':'Speak'}});
    DI.onFinal(({text})=>{if(!diTarget)return;diBase=(diBase?diBase+' ':'')+text;diTarget.value=diBase});
    DI.onPartial(({text})=>{if(diTarget)diTarget.value=(diBase?diBase+' ':'')+text})}
  if(AI)$('#qa-hint').textContent+=' Claude reads the note to fill the board — say bed numbers, never patient names.';
})();

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');
  if(!b){if(e.target.id==='ov'){if(sheet==='edit')syncDraft();closeSheet()}return}
  const a=b.dataset.a,id=b.dataset.id,ii=b.dataset.i;
  switch(a){
    case 'tab':view=b.dataset.v;render();window.scrollTo({top:0});break;
    case 'new':D={id:null,bed:'',age:'',sex:'M',sev:'Stable',jr:(S.team.find(m=>m.id===S.lastJr)||S.team[1]||S.team[0]).id,cc:'',dx:'',hist:'',plan:'',ifthen:'',dispo:'Undecided',recheck:null,items:[],t0:Date.now()};openEdit();break;
    case 'open':D=JSON.parse(JSON.stringify(pt(id)));openEdit();break;
    case 'x':closeSheet();break;
    case 'save':saveDraft();break;
    case 'addi':{syncDraft();const it={id:uid(),k:b.dataset.k,d:'',t0:Date.now(),st:'p',tb:null};D.items.push(it);rItems();$('#i-'+it.id)?.focus();break}
    case 'ist':{syncDraft();const it=D.items.find(x=>x.id===ii);it.st=b.dataset.s;it.tb=it.st==='p'?null:(it.tb||Date.now());rItems();break}
    case 'idel':syncDraft();D.items=D.items.filter(x=>x.id!==ii);rItems();break;
    case 'dre':{syncDraft();const m=Number(b.dataset.m);D.recheck=m?Date.now()+m*M:null;rRe();break}
    case 'close':{syncDraft();const o=b.dataset.o,d=D,n=Date.now();commit(()=>{const k=S.pts.findIndex(p=>p.id===d.id);S.pts[k]={...S.pts[k],...d,done:true,out:o,tDone:n,log:S.pts[k].log.concat({t:n,m:'Closed — '+o})}},(d.bed||d.cc)+' closed — '+o);closeSheet();break}
    case 'del':{const d=D;commit(()=>{S.pts=S.pts.filter(p=>p.id!==d.id)},'Deleted '+(d.bed||d.cc));closeSheet();break}
    case 'reopen':commit(()=>{const p=pt(id);p.done=false;p.out=null;p.log.push({t:Date.now(),m:'Reopened'})},'Reopened '+(pt(id).bed||''));break;
    case 'cyc':{const p=pt(id),it=p.items.find(x=>x.id===ii);setSt(id,ii,{p:'b',b:'s',s:'p'}[it.st]);break}
    case 'rev':setSt(id,ii,'s');break;
    case 'iback':setSt(id,ii,'b');break;
    case 're':openRc(id);break;
    case 'rcset':{const m=Number(b.dataset.m),p=pt(rcId);closeSheet();setRe(p.id,m,m?(p.bed||p.cc)+': re-assess at '+clock(Date.now()+m*M):(p.bed||p.cc)+': re-assessed');break}
    case 're30':setRe(id,30,'Re-assess in 30m');break;
    case 're15':setRe(id,15,'Re-assess in 15m');break;
    case 'reok':setRe(id,0,'Re-assessed');break;
    case 'undo':if(U.length){S=JSON.parse(U.pop());save();render();if(sheet==='team')openTeam();toast('Undone')}break;
    case 'team':openTeam();break;
    case 'tadd':commit(()=>{const k=S.team.length;S.team.push({id:uid(),name:'Junior '+k,c:COLORS[(k-1)%6]})});openTeam();const ins=document.querySelectorAll('[data-tm]');ins[ins.length-1]?.select();break;
    case 'tdel':{const m=mem(id);commit(()=>{S.team=S.team.filter(x=>x.id!==id);S.pts.forEach(p=>{if(p.jr===id)p.jr=null})},'Removed '+m.name);if(sheet==='team')openTeam();break}
    case 'tcol':commit(()=>{mem(id).c=b.dataset.c});openTeam();break;
    case 'ajd':{syncDraft();const v=$('#f-nj').value.trim();if(!v){$('#f-nj').focus();break}const m=addMember(v);D.jr=m.id;$('#f-nj').value='';rJr();break}
    case 'hmic':micToggle(b,$('#f-hist'));break;
    case 'qapply':applyOps();break;
    case 'qedit':{const o=OPS[Number(b.dataset.k)];const created=[];if(o.doctor&&!findMem(o.doctor))commit(()=>{memFor(o.doctor,created)});D=draftFrom(o);OPS.splice(Number(b.dataset.k),1);closeSheet();D=draftFrom(o);openEdit();break}
    case 'ho':openHo();break;
    case 'copy':copy($('#ho-t').value,$('#ho-t'));break;
    case 'menu':openMenu();break;
    case 'mshift':{const t=$('#m-shift').value;if(!t)break;const[h,m]=t.split(':').map(Number),d=new Date();d.setHours(h,m,0,0);let x=d.getTime();if(x>Date.now())x-=1440*M;commit(()=>{S.shift=x},'Shift start set to '+t);break}
    case 'mcmax':{const v=Math.round(Number($('#m-cmax').value));if(!(v>=10&&v<=720)){toast('Enter 10 to 720 minutes');break}commit(()=>{S.cmax=v},'Consult limit '+v+' min');break}
    case 'ns':openNs();break;
    case 'nskeep':commit(()=>{S.pts=[];S.shift=Date.now();S.sample=false},'New shift started');closeSheet();view='board';render();break;
    case 'nsall':commit(()=>{S.pts=[];S.team=[{id:'me',name:'Me',c:COLORS[6]}];S.shift=Date.now();S.sample=false;S.lastJr='me'},'New shift started');closeSheet();view='board';render();break;
    case 'bk':copy(JSON.stringify(S),null);break;
    case 'rs':{let o=null;try{o=JSON.parse($('#m-rs').value)}catch(err){}if(!o||!Array.isArray(o.pts)||!Array.isArray(o.team)){toast('That is not a valid backup');break}commit(()=>{S=o},'Backup restored');closeSheet();break}
  }
});
document.addEventListener('submit',e=>{if(e.target.id!=='ajf')return;e.preventDefault();const v=$('#aj-n').value.trim();if(!v){$('#aj-n').focus();return}$('#aj-n').blur();addMember(v)});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='f-nj'){e.preventDefault();$('[data-a=ajd]').click()}});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset&&t.dataset.tm){const v=t.value.trim();if(v)commit(()=>{mem(t.dataset.tm).name=v})}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheet){if(sheet==='edit')syncDraft();closeSheet()}if(e.key==='Enter'&&sheet==='edit'&&e.target.tagName==='INPUT'&&e.target.id&&e.target.id.startsWith('f-')&&e.target.id!=='f-nj'){e.preventDefault();saveDraft()}});
$('#q').addEventListener('input',e=>{q=e.target.value.trim();render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});
addEventListener('claude:export',e=>e.detail.setRows('#main',active().map(p=>({Doctor:mem(p.jr).name,Bed:p.bed,'Age/sex':p.age+p.sex,Severity:p.sev,Complaint:p.cc,Diagnosis:p.dx,Pending:p.items.filter(i=>i.st!=='s').map(lab).join('; '),Plan:p.plan,Dispo:p.dispo}))));

function start(d){
  S=load()||(d&&d.S&&Array.isArray(d.S.pts)?d.S:null)||fresh();
  if(S.sample||S.v!==2)S=fresh();
  if(!S.cmax)S.cmax=120;
  save();render();
  if(d&&d.D&&d.sheet==='edit'){D=d.D;openEdit()}
  setInterval(everySecond,1000);setInterval(render,30000);
}
const h=window.claude&&window.claude.hot;
if(h&&h.snapshot)h.snapshot(()=>{syncDraft();return {S,D:sheet==='edit'?D:null,sheet:sheet==='edit'?'edit':null}});
if(h&&h.ready)h.ready(start);else start(h&&h.data||{});
