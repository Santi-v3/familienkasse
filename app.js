/* Familienkasse – Oberfläche und Rechenlogik */
{
'use strict';
/* ---------- helpers ---------- */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const EURF=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'});
const EUR0=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR',maximumFractionDigits:0});
const eur=c=>EURF.format((c||0)/100);
const eur0=c=>EUR0.format((c||0)/100);
const pad=n=>String(n).padStart(2,'0');
const dstr=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>dstr(new Date());
const curYM=()=>today().slice(0,7);
const addM=(k,n)=>{let [y,m]=k.split('-').map(Number);m+=n;while(m<1){m+=12;y--}while(m>12){m-=12;y++}return y+'-'+pad(m)};
const MS=['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
const ML=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const fmtD=d=>{if(!d)return'';const[y,m,t]=d.split('-');return `${+t}. ${MS[+m-1]} ${y}`};
const mLabel=k=>{const[y,m]=k.split('-');return ML[+m-1]+' '+y};
const parseAmt=s=>{s=String(s??'').trim().replace(/[€\s]/g,'');if(!s)return NaN;if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');const n=Number(s);return isFinite(n)?Math.round(n*100):NaN};
const parseNum=s=>{s=String(s??'').trim().replace(',','.');const n=Number(s);return s&&isFinite(n)?n:NaN};
const fmtIn=c=>(c/100).toFixed(2).replace('.',',');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const ls={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};

const IC={
 cart:'<path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
 home:'<path d="M3 11l9-7 9 7v9H3z"/><path d="M9 20v-6h6v6"/>',
 bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
 car:'<path d="M5 16l1.5-6h11L19 16M3 16h18v3H3zM7 19v2M17 19v2"/>',
 star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
 fork:'<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 6s1 4 3 4v8"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
 heart:'<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
 kid:'<circle cx="12" cy="6" r="3"/><path d="M6 21l2-8h8l2 8M8 13l-3-3M16 13l3-3"/>',
 gift:'<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1-3-5-4-5-1.5S12 7 12 7zM12 7c1-3 5-4 5-1.5S12 7 12 7z"/>',
 dots:'<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
 swap:'<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
 note:'<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/>',
 cam:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
 scan:'<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 9h10M7 12h10M7 15h6"/>'
};
const svg=(k,cls='')=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}" aria-hidden="true">${IC[k]}</svg>`;

const CATS=[
 {id:'lebensmittel',n:'Lebensmittel',c:'#0d7680',i:'cart',h:'Supermarkt, Bäcker, Drogerie'},
 {id:'haushalt',n:'Haushalt',c:'#3d6fb6',i:'home',h:'Haushaltswaren, Möbel, Reparaturen'},
 {id:'wohnen',n:'Wohnen & Nebenkosten',c:'#1f4e5f',i:'bolt',h:'Miete, Strom, Internet, Versicherung'},
 {id:'mobilitaet',n:'Mobilität',c:'#6b6b6b',i:'car',h:'Tanken, Tickets, Auto'},
 {id:'freizeit',n:'Freizeit',c:'#7a5195',i:'star',h:'Kino, Sport, Ausflüge, Abos'},
 {id:'restaurant',n:'Essen gehen',c:'#e07b39',i:'fork',h:'Restaurant, Lieferdienst, Café'},
 {id:'urlaub',n:'Urlaub',c:'#c9a227',i:'sun',h:'Reisen, Hotel, Flüge'},
 {id:'gesundheit',n:'Gesundheit',c:'#990f3d',i:'heart',h:'Apotheke, Arzt'},
 {id:'kinder',n:'Kinder & Schule',c:'#2f8f5b',i:'kid',h:'Schule, Kita, Spielzeug, Kleidung'},
 {id:'geschenke',n:'Geschenke',c:'#b85c8a',i:'gift',h:'Geschenke, Feiern'},
 {id:'sonstiges',n:'Sonstiges',c:'#8a7a72',i:'dots',h:'Alles andere'}
];
const cat=id=>CATS.find(c=>c.id===id)||CATS[CATS.length-1];
const MCOL=['#0d7680','#990f3d','#e07b39','#3d6fb6','#7a5195','#c9a227','#2f8f5b','#b85c8a'];

/* ---------- state ---------- */
const S={members:[],groups:[],expenses:[],payments:[],loaded:{},db:null,assets:null,scan:null,canScan:false,uid:null,canWrite:true,hh:null,B:null};
let view='uebersicht';
let grp=ls.get('fk-grp')||'';
const filt={q:'',cat:'',mem:'',mon:''};
let range='12m';
let guideKind=(window.FKInstall?.device&&['iphone','ipad','android'].includes(window.FKInstall.device()))?window.FKInstall.device():'iphone';
let E=null;          // open editor state
let openDetail=null; // id of open detail
let pendingDraft=null;

const mem=id=>S.members.find(m=>m.id===id);
const mName=id=>mem(id)?.name||'Ehemaliges Mitglied';
const mColor=id=>{const m=mem(id);if(/^#[0-9a-f]{3,8}$/i.test(m?.color||''))return m.color;let h=0;for(const c of String(id))h=(h*31+c.charCodeAt(0))>>>0;return MCOL[h%MCOL.length]};
const av=(id,cls='')=>`<span class="av ${cls}" style="background:${esc(mColor(id))}">${esc((mName(id)[0]||'?').toUpperCase())}</span>`;
const active=()=>S.members.filter(m=>!m.archived).sort((a,b)=>(a.order??0)-(b.order??0)||String(a.name).localeCompare(b.name));
const me=()=>S.uid?S.members.find(m=>m.userId===S.uid):null;
const inG=x=>!grp||x.group===grp;
const exps=()=>S.expenses.filter(e=>inG(e)&&e.amount>0&&e.date);
const pays=()=>S.payments.filter(p=>inG(p)&&p.amount>0&&p.date);
const gName=id=>S.groups.find(g=>g.id===id)?.name||'';

/* ---------- money logic ---------- */
function alloc(total,w){
 const ids=Object.keys(w).filter(k=>w[k]>0);const W=ids.reduce((s,k)=>s+w[k],0);if(!W||!ids.length)return null;
 const raw=ids.map(k=>[k,total*w[k]/W]);const out={};let used=0;
 raw.forEach(([k,r])=>{out[k]=Math.floor(r+1e-9);used+=out[k]});
 raw.sort((a,b)=>(b[1]-Math.floor(b[1]))-(a[1]-Math.floor(a[1])));
 for(let i=0;used<total;i=(i+1)%raw.length){out[raw[i][0]]++;used++}
 return out;
}
function shares(total,mode,parts){
 if(!(total>0))return{err:'Bitte einen Betrag eingeben.'};
 const ids=Object.keys(parts);
 if(!ids.length)return{err:'Wähle mindestens eine Person aus.'};
 if(mode==='equal'){return{s:alloc(total,Object.fromEntries(ids.map(k=>[k,1])))}}
 if(mode==='exact'){const s={};let sum=0;for(const k of ids){const v=parts[k];if(!(v>=0))return{err:'Bitte gültige Beträge eingeben.'};s[k]=v;sum+=v}
  const d=total-sum;if(d!==0)return{err:d>0?`Es fehlen noch ${eur(d)}.`:`${eur(-d)} zu viel verteilt.`,s};return{s}}
 if(mode==='percent'){let sum=0;for(const k of ids){if(!(parts[k]>=0))return{err:'Bitte gültige Prozentwerte eingeben.'};sum+=parts[k]}
  if(Math.abs(sum-100)>0.01)return{err:`Summe ist ${String(Math.round(sum*100)/100).replace('.',',')} % statt 100 %.`};return{s:alloc(total,parts)}}
 if(mode==='shares'){for(const k of ids)if(!(parts[k]>0))return{err:'Anteile müssen größer als 0 sein.'};return{s:alloc(total,parts)}}
 return{err:'Unbekannte Aufteilung'};
}
function balances(){
 const net={};active().forEach(m=>net[m.id]=0);
 for(const e of exps()){net[e.paidBy]=(net[e.paidBy]||0)+e.amount;for(const[k,v]of Object.entries(e.shares||{}))net[k]=(net[k]||0)-v}
 for(const p of pays()){net[p.from]=(net[p.from]||0)+p.amount;net[p.to]=(net[p.to]||0)-p.amount}
 return net;
}
function settle(net){
 const d=[],c=[];for(const[k,v]of Object.entries(net)){if(v<0)d.push([k,-v]);else if(v>0)c.push([k,v])}
 d.sort((a,b)=>b[1]-a[1]);c.sort((a,b)=>b[1]-a[1]);
 const out=[];let i=0,j=0;
 while(i<d.length&&j<c.length){const x=Math.min(d[i][1],c[j][1]);if(x>0)out.push({from:d[i][0],to:c[j][0],amount:x});d[i][1]-=x;c[j][1]-=x;if(!d[i][1])i++;if(!c[j][1])j++}
 return out;
}

/* ---------- rendering ---------- */
let rq=0;
function render(){if(rq)return;rq=requestAnimationFrame(()=>{rq=0;draw()})}
function draw(){
 document.querySelectorAll('.tabs a').forEach(a=>a.classList.toggle('on',a.dataset.v===view));
 document.querySelectorAll('.view').forEach(s=>s.classList.toggle('on',s.id==='v-'+view));
 $('#addBtn').hidden=!S.canWrite;$('#fab').hidden=!S.canWrite||!S.db;
 const gs=$('#grp');const opts='<option value="">Alle Gruppen</option>'+S.groups.slice().sort((a,b)=>String(a.name).localeCompare(b.name)).map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');
 if(gs.dataset.o!==opts){gs.innerHTML=opts;gs.dataset.o=opts}
 if(grp&&!S.groups.some(g=>g.id===grp)&&S.loaded.groups)grp='';
 gs.value=grp;gs.hidden=!S.groups.length;
 const fn={uebersicht:vOverview,ausgaben:vList,statistik:vStats,familie:vFamily}[view];
 const el=$('#v-'+view);
 if(view==='ausgaben')vList(el);else el.innerHTML=fn();
 if(openDetail&&$('#dlg').open&&!E)showDetail(openDetail,true);
}

function loadingOrEmpty(){
 if(!S.db)return`<p class="muted">Verbinde …</p>`;
 if(!S.loaded.members&&!S.members.length)return`<p class="muted">Lade Daten…</p>`;
 if(!active().length)return`<div class="card onb"><h2>Willkommen in eurer Familienkasse</h2><p>Lege zuerst an, wer mitmacht – danach könnt ihr Ausgaben eintragen, Bons scannen und sehen, wer wem etwas schuldet.</p>
  ${S.canWrite?`<form class="addf" data-form="addmem"><input id="onbName" placeholder="Namen, z. B. Mama, Papa, Lena" aria-label="Namen"><button class="pri">Hinzufügen</button></form><p class="muted small">Mehrere Namen mit Komma trennen.</p>`:'<p class="muted">Du hast nur Lesezugriff.</p>'}</div>`;
 return'';
}

function monthTotal(k){return exps().filter(e=>e.date.startsWith(k)).reduce((s,e)=>s+e.amount,0)}
function pctChange(a,b){if(!b)return null;return Math.round((a-b)/b*100)}

function vOverview(){
 const le=loadingOrEmpty();if(le)return le;
 const net=balances(),st=settle(net),m=me();
 const k=curYM(),cur=monthTotal(k),prev=monthTotal(addM(k,-1));
 const ch=pctChange(cur,prev);
 const open=st.reduce((s,x)=>s+x.amount,0);
 const catMap={};exps().filter(e=>e.date.startsWith(k)).forEach(e=>catMap[e.cat]=(catMap[e.cat]||0)+e.amount);
 const topCat=Object.entries(catMap).sort((a,b)=>b[1]-a[1])[0];
 let title,eyebrow;
 if(m){const v=net[m.id]||0;eyebrow=`Hallo ${m.name}`;title=v>0?`Du bekommst noch ${eur(v)}`:v<0?`Du schuldest noch ${eur(-v)}`:'Bei dir ist alles ausgeglichen'}
 else{eyebrow=mLabel(k);title=cur?`${eur0(cur)} ausgegeben`:'Diesen Monat noch keine Ausgaben'}
 const max=Math.max(1,...Object.values(net).map(Math.abs));
 const ids=Object.keys(net).filter(id=>mem(id)&&(!mem(id).archived||net[id]));
 const bars=ids.sort((a,b)=>net[b]-net[a]).map(id=>{const v=net[id],w=Math.abs(v)/max*100;
  return`<div class="nm">${av(id,'s')}<span>${esc(mName(id))}</span></div><div class="neg">${v<0?`<i style="width:${w}%"></i>`:''}</div><div class="pos">${v>0?`<i style="width:${w}%"></i>`:''}</div><div class="v ${v>0?'down':v<0?'up':''}">${v>0?'+':''}${eur(v)}</div>`}).join('');
 const stl=st.length?st.map(x=>`<${S.canWrite?`button type="button" data-act="settle" data-f="${esc(x.from)}" data-t="${esc(x.to)}" data-a="${x.amount}" aria-label="${esc(mName(x.from))} zahlt ${esc(eur(x.amount))} an ${esc(mName(x.to))} – begleichen"`:'div'} class="settle"><span class="t">${av(x.from,'s')}<b>${esc(mName(x.from))}</b><span class="arrow">→</span>${av(x.to,'s')}<b>${esc(mName(x.to))}</b></span><b class="sa">${eur(x.amount)}</b>${S.canWrite?'<span class="chev" aria-hidden="true">›</span>':''}</${S.canWrite?'button':'div'}>`).join('')+(S.canWrite?'<p class="muted small" style="margin:8px 0 0">Antippen, um eine Zahlung als erledigt einzutragen.</p>':'')
  :`<p class="muted">Niemand schuldet jemandem etwas. Sauber!</p>`;
 const recent=[...exps().map(e=>({...e,_t:'e'})),...pays().map(p=>({...p,_t:'p'}))].sort(sortNew).slice(0,6);
 return`<div class="hero"><div>
  <div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2>
  <div class="kpis">
   <div class="kpi"><small>${esc(ML[+k.slice(5)-1])}</small><b>${eur0(cur)}</b><small>${ch===null?'kein Vormonat':`<span class="${ch>0?'up':'down'}">${ch>0?'+':''}${ch} %</span> ggü. Vormonat`}</small></div>
   <div class="kpi"><small>Offen zum Ausgleich</small><b>${eur0(open)}</b><small>${st.length} ${st.length===1?'Zahlung':'Zahlungen'} nötig</small></div>
   <div class="kpi"><small>Größte Kategorie</small><b class="txt">${topCat?esc(cat(topCat[0]).n):'–'}</b><small>${topCat?eur(topCat[1])+' diesen Monat':'noch nichts'}</small></div>
  </div></div>
  <div class="card"><div class="sechead"><h3>Kontostand je Person</h3><span class="muted small">+ bekommt Geld · − schuldet</span></div><div class="bal">${bars}</div></div>
 </div>
 <div class="grid g2">
  <div class="card"><div class="sechead"><h3>So wird ausgeglichen</h3>${S.canWrite?'<button class="sm" data-act="pay">Zahlung erfassen</button>':''}</div>${stl}</div>
  <div><div class="sechead"><h3>Zuletzt eingetragen</h3><a href="#ausgaben" class="btn sm ghost">Alle anzeigen</a></div><div class="list">${recent.length?recent.map(rowHTML).join(''):'<div class="empty">Noch keine Ausgaben. Tippe auf „+ Ausgabe“.</div>'}</div></div>
 </div>`;
}
const sortNew=(a,b)=>(b.date||'').localeCompare(a.date||'')||String(b.createdAt||'').localeCompare(String(a.createdAt||''));

function rowHTML(x){
 if(x._t==='p')return`<button class="row pay" data-act="openpay" data-id="${esc(x.id)}"><span class="cdot">${svg('swap')}</span><span class="mid"><span class="ti">${esc(mName(x.from))} → ${esc(mName(x.to))}</span><span class="sub"><span>Ausgleich · ${fmtD(x.date)}</span>${x.note?`<span>${esc(x.note)}</span>`:''}</span></span><span class="amt">${eur(x.amount)}</span></button>`;
 const c=cat(x.cat),m=me(),my=m?(x.shares?.[m.id]||0):null;
 const ph=(x.photos||[])[0];
 return`<button class="row" data-act="open" data-id="${esc(x.id)}">${ph?`<img class="thumb" data-ph="${esc(ph)}" alt="">`:`<span class="cdot" style="background:${c.c}">${svg(c.i)}</span>`}<span class="mid"><span class="ti">${esc(x.title)}</span><span class="sub"><span>${fmtD(x.date)} · ${esc(mName(x.paidBy))} hat bezahlt</span>${x.notes?`<span title="Notiz">${svg('note')}</span>`:''}${(x.photos||[]).length?`<span title="Fotos">${svg('cam')} ${(x.photos||[]).length}</span>`:''}${!grp&&x.group&&gName(x.group)?`<span class="tag">${esc(gName(x.group))}</span>`:''}</span></span><span class="amt">${eur(x.amount)}${my!==null?`<small class="${x.paidBy===m.id?'down':my?'up':'muted'}">${x.paidBy===m.id?'du bekommst '+eur(x.amount-my):my?'dein Anteil '+eur(my):'nicht beteiligt'}</small>`:''}</span></button>`;
}

/* list view: toolbar built once, results patched */
let listRows=[];
function vList(el){
 const le=loadingOrEmpty();
 if(le){el.innerHTML=le;el.dataset.b='';return}
 if(el.dataset.b!=='1'){
  el.innerHTML=`<div class="tools"><input id="fq" type="search" placeholder="Suchen in Titel, Notizen, Positionen…" aria-label="Suchen"><select id="fcat" aria-label="Kategorie"></select><select id="fmem" aria-label="Person"></select><select id="fmon" aria-label="Monat"></select></div><div id="explist"></div>`;
  el.dataset.b='1';
  $('#fq').value=filt.q;
 }
 const setOpts=(id,html,val)=>{const s=$(id);if(s.dataset.o!==html){s.innerHTML=html;s.dataset.o=html}s.value=val};
 setOpts('#fcat','<option value="">Alle Kategorien</option><option value="_pay">Nur Ausgleichszahlungen</option>'+CATS.map(c=>`<option value="${c.id}">${esc(c.n)}</option>`).join(''),filt.cat);
 setOpts('#fmem','<option value="">Alle Personen</option>'+S.members.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join(''),filt.mem);
 const months=[...new Set([...exps(),...pays()].map(e=>e.date.slice(0,7)))].sort().reverse();
 setOpts('#fmon','<option value="">Alle Monate</option>'+months.map(k=>`<option value="${k}">${mLabel(k)}</option>`).join(''),filt.mon);
 drawList();
}
function drawList(){
 const q=filt.q.trim().toLowerCase();
 let rows=[];
 if(filt.cat!=='_pay')rows.push(...exps().filter(e=>(!filt.cat||e.cat===filt.cat)&&(!filt.mem||e.paidBy===filt.mem||e.shares?.[filt.mem]>0)).map(e=>({...e,_t:'e'})));
 if(!filt.cat||filt.cat==='_pay')rows.push(...pays().filter(p=>!filt.mem||p.from===filt.mem||p.to===filt.mem).map(p=>({...p,_t:'p'})));
 if(filt.mon)rows=rows.filter(r=>r.date.startsWith(filt.mon));
 if(q)rows=rows.filter(r=>[r.title,r.notes,r.note,cat(r.cat).n,mName(r.paidBy||r.from),mName(r.to),...(r.items||[]).map(i=>i.name)].join(' ').toLowerCase().includes(q));
 rows.sort(sortNew);listRows=rows;
 const by={};rows.forEach(r=>(by[r.date.slice(0,7)]??=[]).push(r));
 const html=Object.keys(by).sort().reverse().map(k=>{const t=by[k].filter(r=>r._t==='e').reduce((s,r)=>s+r.amount,0);
  return`<div class="mhead">${mLabel(k)}<span>${eur(t)}</span></div><div class="list">${by[k].map(rowHTML).join('')}</div>`}).join('');
 $('#explist').innerHTML=html||'<div class="list"><div class="empty">Keine passenden Einträge.</div></div>';
}

function inRange(d){
 const k=curYM();
 if(range==='1m')return d.startsWith(k);
 if(range==='3m')return d.slice(0,7)>=addM(k,-2);
 if(range==='12m')return d.slice(0,7)>=addM(k,-11);
 if(range==='y')return d.startsWith(k.slice(0,4));
 return true;
}
function vStats(){
 const le=loadingOrEmpty();if(le)return le;
 const all=exps();const xs=all.filter(e=>inRange(e.date));
 const tot=xs.reduce((s,e)=>s+e.amount,0);
 const k=curYM();
 const first=all.map(e=>e.date.slice(0,7)).sort()[0]||k;
 let nM={'1m':1,'3m':3,'12m':12}[range];
 if(range==='y')nM=+k.slice(5);
 if(range==='all'){nM=1;let t=first;while(t<k){t=addM(t,1);nM++}}
 const firstInRange=xs.map(e=>e.date.slice(0,7)).sort()[0];
 if(firstInRange&&range!=='1m'){let n=1,t=firstInRange;while(t<k){t=addM(t,1);n++}nM=Math.min(nM,n)}
 const big=xs.slice().sort((a,b)=>b.amount-a.amount)[0];
 // months chart
 let start=range==='all'?first:addM(k,-11);if(range==='all'&&((+k.slice(0,4)-+first.slice(0,4))*12+(+k.slice(5)-+first.slice(5)))<5)start=addM(k,-5);
 const ms=[];for(let t=start;t<=k;t=addM(t,1))ms.push(t);
 const mv=ms.map(t=>monthTotal(t));const mmax=Math.max(1,...mv);const imax=mv.indexOf(Math.max(...mv));
 const cols=ms.map((t,i)=>`<div class="col ${t===k?'cur':''} ${i===imax?'max':''}" title="${mLabel(t)}: ${eur(mv[i])}"><i style="height:${mv[i]/mmax*100}%"><em>${eur0(mv[i])}</em></i><span>${MS[+t.slice(5)-1]}${t.endsWith('-01')||i===0?' '+t.slice(2,4):''}</span></div>`).join('');
 // categories
 const cm={};xs.forEach(e=>cm[e.cat]=(cm[e.cat]||0)+e.amount);
 const cs=Object.entries(cm).sort((a,b)=>b[1]-a[1]);const cmax=cs[0]?.[1]||1;
 const chb=cs.map(([id,v])=>{const c=cat(id);return`<div class="lab">${esc(c.n)}</div><div class="track"><i style="width:${v/cmax*100}%;background:${c.c}"></i></div><div class="v">${eur0(v)}<small>${Math.round(v/tot*100)} %</small></div>`}).join('');
 // people
 const paid={},used={};xs.forEach(e=>{paid[e.paidBy]=(paid[e.paidBy]||0)+e.amount;for(const[m,v]of Object.entries(e.shares||{}))used[m]=(used[m]||0)+v});
 const pids=[...new Set([...Object.keys(paid),...Object.keys(used)])].sort((a,b)=>(used[b]||0)-(used[a]||0));
 const pmax=Math.max(1,...pids.map(id=>Math.max(paid[id]||0,used[id]||0)));
 const pp=pids.map(id=>`<div><div class="who">${av(id,'s')}${esc(mName(id))}</div>
  <div class="ln"><span class="muted">bezahlt</span><i style="width:${(paid[id]||0)/pmax*100}%;background:var(--teal)"></i><b>${eur0(paid[id]||0)}</b></div>
  <div class="ln"><span class="muted">Anteil</span><i style="width:${(used[id]||0)/pmax*100}%;background:var(--claret)"></i><b>${eur0(used[id]||0)}</b></div></div>`).join('');
 // top titles
 const tt={};xs.forEach(e=>{const key=String(e.title).trim().toLowerCase();(tt[key]??={t:e.title,n:0,s:0});tt[key].n++;tt[key].s+=e.amount});
 const tops=Object.values(tt).sort((a,b)=>b.s-a.s).slice(0,6);
 // headline finding
 const cur=monthTotal(k),prev=monthTotal(addM(k,-1)),ch=pctChange(cur,prev);
 let head;
 if(range==='1m'&&prev)head=`${ML[+k.slice(5)-1]}: ${eur0(cur)} – ${ch===0?'genauso viel wie':Math.abs(ch)+' % '+(ch>0?'mehr':'weniger')+' als'} im Vormonat`;
 else if(cs[0]&&tot)head=`${cat(cs[0][0]).n} macht ${Math.round(cs[0][1]/tot*100)} % eurer Ausgaben aus`;
 else head='Noch keine Ausgaben in diesem Zeitraum';
 const R=[['1m','Dieser Monat'],['3m','3 Monate'],['12m','12 Monate'],['y','Dieses Jahr'],['all','Alles']];
 return`<div class="sechead"><div class="chips">${R.map(([v,l])=>`<button class="chip ${range===v?'on':''}" data-act="range" data-r="${v}">${l}</button>`).join('')}</div></div>
 <h2 style="font-size:clamp(28px,4.4vw,44px);font-weight:800;margin:8px 0 18px">${esc(head)}</h2>
 <div class="kpis" style="margin-bottom:16px">
  <div class="kpi"><small>Gesamt</small><b>${eur0(tot)}</b><small>${xs.length} Ausgaben</small></div>
  <div class="kpi"><small>Ø pro Monat</small><b>${eur0(tot/Math.max(1,nM))}</b><small>über ${nM} ${nM===1?'Monat':'Monate'}</small></div>
  <div class="kpi"><small>Ø pro Ausgabe</small><b>${eur0(xs.length?tot/xs.length:0)}</b><small>Durchschnitt</small></div>
  <div class="kpi"><small>Größte Ausgabe</small><b>${big?eur0(big.amount):'–'}</b><small>${big?esc(big.title):'–'}</small></div>
 </div>
 <div class="card"><h3>Ausgaben pro Monat</h3><div class="cols">${cols}</div></div>
 <div class="grid g2 sec">
  <div class="card"><h3>Nach Kategorie</h3>${chb?`<div class="hb">${chb}</div>`:'<p class="muted">Keine Daten.</p>'}</div>
  <div class="card"><h3>Pro Person: bezahlt und Anteil</h3>${pp?`<div class="pp">${pp}</div>`:'<p class="muted">Keine Daten.</p>'}</div>
 </div>
 <div class="card sec"><h3>Größte Posten nach Titel</h3>${tops.length?`<div class="hb">${tops.map(t=>`<div class="lab">${esc(t.t)}</div><div class="track"><i style="width:${t.s/tops[0].s*100}%;background:var(--teal)"></i></div><div class="v">${eur0(t.s)}<small>${t.n}×</small></div>`).join('')}</div>`:'<p class="muted">Keine Daten.</p>'}</div>`;
}

function vFamily(){
 if(!S.db)return loadingOrEmpty();
 const m=me(),demo=[...S.members,...S.groups,...S.expenses,...S.payments].some(x=>x.demo);
 const ms=S.members.slice().sort((a,b)=>(a.archived?1:0)-(b.archived?1:0)||(a.order??0)-(b.order??0));
 const used=id=>S.expenses.some(e=>e.paidBy===id||e.shares?.[id])||S.payments.some(p=>p.from===id||p.to===id);
 const W=S.canWrite;
 const unclaimed=S.uid&&!m&&W?S.members.filter(x=>!x.archived&&!x.userId):[];
 return`${unclaimed.length?`<div class="card" style="margin-bottom:16px"><h3>Wer bist du?</h3><p class="muted small" style="margin-top:-6px">Tippe deinen Namen an. Dann zeigt dir die Übersicht direkt, was du bekommst oder schuldest.</p><div class="chips">${unclaimed.map(x=>`<button class="chip" data-act="claim" data-id="${esc(x.id)}">${av(x.id,'s')} ${esc(x.name)}</button>`).join('')}</div></div>`:''}
 <div class="grid g2">
 <div class="card"><h3>Mitglieder</h3>
  ${ms.map(x=>`<div class="mem">${av(x.id)}<span class="n">${esc(x.name)} ${x.userId&&x.userId===S.uid?'<span class="tag">Du</span>':''}${x.archived?' <span class="tag">archiviert</span>':''}</span>
   ${W?`<button class="sm ghost more" data-act="memopts" data-id="${esc(x.id)}" aria-label="Optionen für ${esc(x.name)}">⋯</button>`:''}
  </div>`).join('')||'<p class="muted">Noch niemand angelegt.</p>'}
  ${W?`<form class="addf" data-form="addmem"><input id="newMem" placeholder="Neues Mitglied" aria-label="Name des neuen Mitglieds"><button class="pri">Hinzufügen</button></form>`:''}
 </div>
 <div class="card"><h3>Gruppen</h3>
  <p class="muted small" style="margin-top:-6px">Trennt z. B. Haushalt, Urlaub 2026 oder Geburtstag Oma. Oben rechts filtert ihr Übersicht, Liste und Statistik nach Gruppe.</p>
  ${S.groups.map(g=>`<div class="mem"><span class="n">${esc(g.name)} <span class="muted small">${S.expenses.filter(e=>e.group===g.id).length} Ausgaben</span></span>${W?`<button class="sm ghost" data-act="rengrp" data-id="${esc(g.id)}">Umbenennen</button><button class="sm ghost danger" data-act="delgrp" data-id="${esc(g.id)}">Löschen</button>`:''}</div>`).join('')||'<p class="muted">Noch keine Gruppen – alles landet in einer gemeinsamen Kasse.</p>'}
  ${W?`<form class="addf" data-form="addgrp"><input id="newGrp" placeholder="Neue Gruppe" aria-label="Name der neuen Gruppe"><button class="pri">Anlegen</button></form>`:''}
 </div>
 <div class="card"><h3>Familie einladen</h3>
  <p class="muted small" style="margin-top:-6px">Schick deiner Familie den Link zur App und diesen Einladungscode. Nach dem Registrieren geben sie den Code ein und sehen sofort alle Daten.</p>
  <div class="mem"><span class="n" style="font-size:24px;letter-spacing:.08em;font-variant-numeric:tabular-nums">${esc(S.hh?.invite_code||'')}</span><button class="sm pri" data-act="copyinv">Code kopieren</button><button class="sm" data-act="copylink">Einladung kopieren</button></div>
  <div class="mem"><span class="n">${esc(S.hh?.name||'Familie')} <span class="muted small">Name der Familie</span></span><button class="sm ghost" data-act="renhh">Umbenennen</button></div>
 </div>
 <div class="card"><h3>App installieren</h3>
  <p class="muted small" style="margin-top:-6px">${window.FKInstall?.isStandalone()?'Du nutzt die App bereits vom Home-Bildschirm. So legen die anderen sie an:':'So liegt die Familienkasse als App auf dem Home-Bildschirm – im Vollbild und dauerhaft angemeldet:'}</p>
  <div class="chips" style="margin-bottom:8px">${[['iphone','iPhone'],['ipad','iPad'],['android','Android']].map(([k,l])=>`<button class="chip ${guideKind===k?'on':''}" data-act="guide" data-k="${k}">${l}</button>`).join('')}</div>
  ${window.FKInstall?.guide(guideKind)||''}
 </div>
 <div class="card"><h3>Daten & Konto</h3>
  <p class="muted small" style="margin-top:-6px">Alle Familienmitglieder sehen dieselben Daten live. Angemeldet als ${esc(S.email||'')}.</p>
  <div class="chips"><button data-act="csvdl">CSV herunterladen</button><button data-act="csv">Als CSV kopieren</button>${demo&&W?'<button class="danger" data-act="cleardemo">Beispieldaten entfernen</button>':''}<button class="ghost" data-act="logout">Abmelden</button></div>
  ${demo?'<p class="muted small">Die Einträge von Mama, Papa, Lena und Jonas sind Beispieldaten zum Ausprobieren.</p>':''}
 </div></div>`;
}

/* ---------- dialogs ---------- */
const dlg=$('#dlg');
function openDlg(html){dlg.innerHTML=html;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
function closeDlg(){if(dlg.open)dlg.close()}
dlg.addEventListener('close',()=>{if(E&&E.fresh.length)E.fresh.forEach(p=>S.assets?.delete(p).catch(()=>{}));E=null;openDetail=null;dlg.innerHTML=''});
dlg.addEventListener('click',e=>{if(e.target===dlg&&!E)closeDlg()});

function ask(title,text,ok='OK',danger=false,input=null){
 return new Promise(res=>{
  openDlg(`<form class="sheet" data-form="ask"><header><h2>${esc(title)}</h2></header>${text?`<p>${esc(text)}</p>`:''}${input!==null?`<label>Name<input id="askIn" value="${esc(input)}"></label>`:''}<footer><span></span><button type="button" class="ghost" data-close>Abbrechen</button><button class="${danger?'red':'pri'}">${esc(ok)}</button></footer></form>`);
  const f=dlg.querySelector('form');const i=$('#askIn');if(i)setTimeout(()=>i.focus(),50);
  let done=false;
  f.onsubmit=e=>{e.preventDefault();done=true;const v=i?i.value.trim():true;closeDlg();res(v)};
  dlg.addEventListener('close',()=>{if(!done)res(null)},{once:true});
 });
}

let tT=0;
function toast(msg,undo){const t=$('#toast');const prev=t._done;t._done=null;prev?.();t.innerHTML=`<span>${esc(msg)}</span>${undo?'<button data-act="undo">Rückgängig</button>':''}`;t.hidden=false;t._u=undo;clearTimeout(tT);tT=setTimeout(()=>{t.hidden=true;t._u=null;const d=t._done;t._done=null;d?.()},undo?6000:3500)}

function errMsg(e){console.error(e);const c=e?.code;if(e?.message&&/fetch|network/i.test(e.message))return'Keine Internetverbindung. Bitte erneut versuchen.';if(c==='42501'||/row-level security/i.test(e?.message||''))return'Keine Berechtigung für diese Familie.';if(/quota|exceed|too large|payload/i.test(e?.message||''))return'Der Speicher ist voll oder die Datei ist zu groß.';if(c==='quota_exceeded')return'Der Speicher ist voll. Bitte alte Fotos oder Einträge löschen.';if(c==='invalid_argument')return'Speichern nicht erlaubt – du brauchst Bearbeiter-Zugriff.';if(c==='resource_exhausted')return'Zu viele Anfragen, bitte kurz warten.';return'Speichern fehlgeschlagen. Bitte noch einmal versuchen.'}
async function put(col,id,data){try{await S.db.doc(col+'/'+id).set(data);return true}catch(e){toast(errMsg(e));return false}finally{S.wrote=1}}
async function patch(col,id,data){try{await S.db.doc(col+'/'+id).update(data);return true}catch(e){toast(errMsg(e));return false}}
async function del(col,id){try{await S.db.doc(col+'/'+id).delete();return true}catch(e){toast(errMsg(e));return false}}
const clean=o=>JSON.parse(JSON.stringify(o));

/* detail */
async function showDetail(id,refresh){
 const e=S.expenses.find(x=>x.id===id);if(!e){if(refresh)closeDlg();return}
 openDetail=id;const c=cat(e.cat);
 const sh=Object.entries(e.shares||{}).sort((a,b)=>b[1]-a[1]);
 const modeL={equal:'gleichmäßig',exact:'nach Beträgen',percent:'nach Prozent',shares:'nach Anteilen',items:'nach Artikeln'}[e.split?.mode]||'';
 const wl=(e.split?.mode==='shares'||e.split?.mode==='items')?e.split.parts||{}:null;
 const who=e.createdBy?(S.members.find(m=>m.userId===e.createdBy)?.name||''):'';
 const html=`<div class="sheet"><header><span class="cdot" style="background:${c.c}">${svg(c.i)}</span><h2>${esc(e.title)}</h2><button class="x" data-close aria-label="Schließen">×</button></header>
 <div class="dt-amt">${eur(e.amount)}</div>
 <div class="meta"><span>${fmtD(e.date)}</span><span>${esc(c.n)}</span>${e.group&&gName(e.group)?`<span>${esc(gName(e.group))}</span>`:''}<span>bezahlt von <b>${esc(mName(e.paidBy))}</b></span></div>
 <h3>Aufteilung <span class="muted small" style="font-weight:500">${modeL}</span></h3>
 <div class="card" style="padding:8px 16px;margin-bottom:18px">${sh.map(([m,v])=>`<div class="shr">${av(m,'s')}<span>${esc(mName(m))}${wl&&wl[m]!=null?` <span class="muted small">${fmtW(wl[m])} ${wl[m]===1?'Anteil':'Anteile'}</span>`:''}${m===e.paidBy?' <span class="tag">hat bezahlt</span>':''}</span><b>${eur(v)}</b></div>`).join('')}</div>
 ${(e.items||[]).length?`<details class="items" ${e.split?.mode==='items'?'open':''}><summary>Artikel (${e.items.length})</summary>${e.items.map(normItem).map(i=>`<div class="it" style="grid-template-columns:minmax(0,1fr) auto auto"><span style="${i.on?'':'text-decoration:line-through;opacity:.6'}">${esc(i.name)}</span><span class="muted small">${!i.on?'nicht geteilt':i.who.length?esc(i.who.map(mName).join(', ')):'alle'}</span><b>${eur(i.price)}</b></div>`).join('')}</details>`:''}
 ${e.notes?`<h3>Notizen</h3><div class="notes" style="margin-bottom:18px">${esc(e.notes)}</div>`:''}
 ${(e.photos||[]).length?`<h3>Fotos</h3><div class="ph">${e.photos.map(p=>`<figure><img data-ph="${esc(p)}" alt="Foto zur Ausgabe" data-act="zoom"></figure>`).join('')}</div>`:''}
 <p class="muted small">${who?`Eingetragen von ${esc(who)}`:'Eingetragen'}${e.createdAt?' am '+esc(new Date(e.createdAt).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})):''}${e.updatedAt&&e.updatedAt!==e.createdAt?' · zuletzt geändert '+esc(new Date(e.updatedAt).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})):''}</p>
 ${S.canWrite?`<footer><button class="ghost danger" data-act="delexp" data-id="${esc(e.id)}">Löschen</button><span></span><button class="pri" data-act="edit" data-id="${esc(e.id)}">Bearbeiten</button></footer>`:''}</div>`;
 if(refresh&&dlg.querySelector('.sheet')?.dataset.h===html)return;
 openDlg(html);dlg.querySelector('.sheet').dataset.h=html;
}

/* payment dialog */
function memDlg(id){
 const x=mem(id);if(!x)return;
 const used=S.expenses.some(e=>e.paidBy===id||e.shares?.[id])||S.payments.some(p=>p.from===id||p.to===id);
 const mine=x.userId&&x.userId===S.uid;
 openDlg(`<div class="sheet"><header>${av(id)}<h2>${esc(x.name)}</h2><button class="x" data-close aria-label="Schließen">×</button></header>
 <div class="optlist">
  <button data-act="renmem" data-id="${esc(id)}">Umbenennen</button>
  ${mine?`<button data-act="unclaim" data-id="${esc(id)}">Verknüpfung mit meinem Konto lösen</button>`:(!x.userId&&S.uid&&!me()?`<button data-act="claim" data-id="${esc(id)}">Das bin ich</button>`:'')}
  ${x.archived?`<button data-act="unarch" data-id="${esc(id)}">Reaktivieren</button>`:used?`<button class="danger" data-act="arch" data-id="${esc(id)}">Archivieren</button>`:`<button class="danger" data-act="delmem" data-id="${esc(id)}">Entfernen</button>`}
 </div>
 <p class="muted small">${x.userId?(mine?'Mit deinem Konto verknüpft.':'Mit dem Konto eines Familienmitglieds verknüpft.'):'Noch mit keinem Konto verknüpft.'}${used&&!x.archived?' Archivierte Mitglieder tauchen bei neuen Ausgaben nicht mehr auf, alte Einträge bleiben.':''}</p></div>`);
}
function payDlg(p){
 const ms=active();const isNew=!p.id;
 const o=(sel)=>ms.map(m=>`<option value="${esc(m.id)}" ${m.id===sel?'selected':''}>${esc(m.name)}</option>`).join('');
 openDlg(`<form class="sheet" data-form="pay"><header><h2>${isNew?'Zahlung erfassen':'Ausgleichszahlung'}</h2><button type="button" class="x" data-close aria-label="Schließen">×</button></header>
 <div class="row2"><label>Von<select id="pFrom">${o(p.from)}</select></label><label>An<select id="pTo">${o(p.to)}</select></label></div>
 <div class="row2"><label>Betrag (€)<input id="pAmt" inputmode="decimal" value="${p.amount?fmtIn(p.amount):''}" placeholder="0,00"></label><label>Datum<input id="pDate" type="date" value="${esc(p.date||today())}"></label></div>
 ${S.groups.length?`<label>Gruppe<select id="pGrp"><option value="">Keine</option>${S.groups.map(g=>`<option value="${esc(g.id)}" ${g.id===(p.group??grp)?'selected':''}>${esc(g.name)}</option>`).join('')}</select></label>`:''}
 <label>Notiz<input id="pNote" value="${esc(p.note||'')}" placeholder="z. B. per PayPal, bar"></label>
 <p class="msg bad" id="pMsg"></p>
 <footer>${!isNew&&S.canWrite?`<button type="button" class="ghost danger" data-act="delpay" data-id="${esc(p.id)}">Löschen</button>`:''}<span></span><button type="button" class="ghost" data-close>Abbrechen</button>${S.canWrite?'<button class="pri">Speichern</button>':''}</footer></form>`);
 dlg.querySelector('form').dataset.id=p.id||'';
}

/* ---------- editor ---------- */
const MODES=[['equal','Gleich'],['shares','Anteile'],['items','Artikel'],['exact','Beträge'],['percent','%']];
const vkey=m=>m==='items'?'shares':m;
const normItem=it=>({name:String(it?.name??'').slice(0,80),price:Math.round(Number(it?.price)||0),on:it?.on!==false,who:Array.isArray(it?.who)?it.who.filter(Boolean):(it?.who?[it.who]:[])});
const fmtW=n=>String(Math.round(n*100)/100).replace('.',',');
const allocS=(t,w)=>t<0?Object.fromEntries(Object.entries(alloc(-t,w)||{}).map(([k,v])=>[k,-v])):(alloc(t,w)||{});
function roundTo(raw,total){
 // Beträge in Cent mit Kommastellen auf ganze Cent runden, sodass die Summe genau stimmt
 const ids=Object.keys(raw);const out={};let used=0;
 ids.forEach(k=>{out[k]=Math.floor(raw[k]+1e-9);used+=out[k]});
 const order=ids.slice().sort((a,b)=>(raw[b]-Math.floor(raw[b]))-(raw[a]-Math.floor(raw[a])));
 for(let i=0;used<total&&order.length;i=(i+1)%order.length){out[order[i]]++;used++}
 return out;
}
function itemShares(total,items,w,payer){
 if(!(total>0))return{err:'Bitte einen Betrag eingeben.'};
 const inc=Object.keys(w).filter(k=>w[k]>0);if(!inc.length)return{err:'Wähle mindestens eine Person mit Anteil aus.'};
 if(!items.length)return{err:'Füge Artikel hinzu oder scanne einen Bon.'};
 const raw={},add=(k,v)=>{raw[k]=(raw[k]||0)+v};let sum=0;
 for(const it of items){
  if(!it.price)continue;sum+=it.price;
  if(!it.on){add(payer,it.price);continue}
  let ppl=it.who.filter(k=>inc.includes(k));if(!ppl.length)ppl=inc;
  const W=ppl.reduce((s,k)=>s+w[k],0);ppl.forEach(k=>add(k,it.price*w[k]/W));
 }
 const diff=total-sum;
 if(diff){const base=Object.fromEntries(Object.entries(raw).filter(([,v])=>v>0));const src=Object.keys(base).length?base:Object.fromEntries(inc.map(k=>[k,w[k]]));const B=Object.values(src).reduce((s,v)=>s+v,0);for(const k in src)add(k,diff*src[k]/B)}
 const out=roundTo(raw,total);
 for(const k in out)if(!out[k])delete out[k];
 if(Object.values(out).some(v=>v<0))return{err:'Ein Anteil wäre negativ – bitte Artikel und Betrag prüfen.',s:out,sum,diff};
 return{s:out,sum,diff};
}
function editor(ex,draft){
 const e=draft||ex||{};
 const m=me();
 const ms=active();
 const extra=Object.keys(e.shares||e.inc||{}).filter(id=>!ms.some(x=>x.id===id)&&mem(id));
 const people=[...ms,...extra.map(mem)];
 if(e.paidBy&&!people.some(p=>p.id===e.paidBy)&&mem(e.paidBy))people.push(mem(e.paidBy));
 const items=(e.items||[]).map(normItem);
 const mode=draft?.mode||ex?.split?.mode||(items.length?'items':'shares');
 E={id:ex?.id||draft?.id||null,mode,photos:[...(e.photos||[])],items,orig:ex?[...(ex.photos||[])]:[],fresh:[],uploading:0,createdAt:ex?.createdAt||draft?.createdAt||null,createdBy:ex?.createdBy||draft?.createdBy||null,demo:!!(ex?.demo),
  vals:{shares:{},exact:{},percent:{}}};
 // Anteile gelten nur für diese Ausgabe und starten bei 1 pro Person
 people.forEach(p=>{E.vals.shares[p.id]='1'});
 if(draft?.vals&&typeof draft.vals.shares==='object')for(const k of ['shares','exact','percent'])Object.assign(E.vals[k],draft.vals[k]||{});
 else if(ex&&ex.split?.parts&&ex.split.mode!=='equal'){const key=vkey(ex.split.mode);for(const[k,v]of Object.entries(ex.split.parts))E.vals[key][k]=key==='exact'?fmtIn(v):fmtW(v)}
 const inc=draft?.inc||(ex?Object.fromEntries(Object.keys(ex.split?.parts||ex.shares||{}).map(k=>[k,true])):Object.fromEntries(ms.map(x=>[x.id,true])));
 const paid=e.paidBy||(m&&!m.archived?m.id:ms[0]?.id);
 const scan=S.canScan?`<div class="scan" id="scanBox"><label class="btn pri">${svg('scan')}<span>Bon scannen</span><input type="file" accept="image/*" id="scanIn" hidden></label><p id="scanTx">Foto vom Kassenbon – Händler, Betrag, Datum und Artikel werden automatisch erkannt. Bitte gerade und hell fotografieren.</p></div>`:'';
 openDlg(`<form class="sheet" data-form="exp" novalidate><header><h2>${E.id?'Ausgabe bearbeiten':'Neue Ausgabe'}</h2><button type="button" class="x" data-close aria-label="Schließen">×</button></header>
 ${scan}
 <label>Wofür?<input id="eTitle" value="${esc(e.title||'')}" placeholder="z. B. Wocheneinkauf Edeka" autocomplete="off"></label>
 <div class="row2"><label>Betrag (€)<input id="eAmt" inputmode="decimal" value="${esc(draft?draft.amt:(ex?fmtIn(ex.amount):''))}" placeholder="0,00" autocomplete="off"></label><label>Datum<input id="eDate" type="date" value="${esc(e.date||today())}"></label></div>
 <div class="row2"><label>Kategorie<select id="eCat">${CATS.map(c=>`<option value="${c.id}" ${c.id===(e.cat||'lebensmittel')?'selected':''}>${esc(c.n)}</option>`).join('')}</select></label>
 <label>Gruppe<select id="eGrp"><option value="">Keine Gruppe</option>${S.groups.map(g=>`<option value="${esc(g.id)}" ${g.id===(e.group??(ex?'':grp))?'selected':''}>${esc(g.name)}</option>`).join('')}</select></label></div>
 <label>Bezahlt von<select id="ePaid">${people.map(p=>`<option value="${esc(p.id)}" ${p.id===paid?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
 <fieldset id="eFs"><legend>Aufteilen auf</legend>
  <div class="seg" id="eMode">${MODES.map(([v,l])=>`<button type="button" data-mode="${v}">${l}</button>`).join('')}</div>
  <p class="muted small mhint" id="eHint"></p>
  <div id="eSplit">${people.map(p=>`<div class="srow"><label class="chk"><input type="checkbox" id="inc-${esc(p.id)}" data-m="${esc(p.id)}" ${inc[p.id]?'checked':''}>${av(p.id,'s')}<span>${esc(p.name)}</span></label><div class="stp"><button type="button" class="sb" data-step="-1" data-m="${esc(p.id)}" aria-label="Anteil ${esc(p.name)} verringern">−</button><input class="sv" id="sv-${esc(p.id)}" data-m="${esc(p.id)}" inputmode="decimal" aria-label="Wert für ${esc(p.name)}"><button type="button" class="sb" data-step="1" data-m="${esc(p.id)}" aria-label="Anteil ${esc(p.name)} erhöhen">+</button></div><span class="sres" id="sr-${esc(p.id)}"></span></div>`).join('')}</div>
  <p class="msg" id="eMsg"></p>
 </fieldset>
 <div class="eitems" id="eItems"></div>
 <label>Notizen<textarea id="eNotes" rows="3" placeholder="z. B. Geschenk für Opa, Garantie bis 2028, Restgeld bei Lena…">${esc(e.notes||'')}</textarea></label>
 ${S.assets?`<div><div style="font-weight:600;font-size:15px;margin-bottom:6px">Fotos</div><div class="ph" id="ePh"></div><label class="btn" style="display:inline-flex;margin:0 0 8px">${svg('cam')}<span>Foto hinzufügen</span><input type="file" accept="image/*" multiple id="phIn" hidden></label></div>`:'<p class="muted small">Fotos können nur Bearbeiter hochladen.</p>'}
 <footer>${E.id?`<button type="button" class="ghost danger" data-act="delexp" data-id="${esc(E.id)}">Löschen</button>`:''}<span></span><button type="button" class="ghost" data-close>Abbrechen</button><button class="pri" id="eSave">Speichern</button></footer></form>`);
 loadVals();drawPhotos();drawItems();updSplit();
 if(!E.id)setTimeout(()=>{if(!S.canScan)$('#eTitle')?.focus()},60);
}
const incIds=()=>[...dlg.querySelectorAll('#eSplit input[type=checkbox]')].filter(c=>c.checked).map(c=>c.dataset.m);
function storeVals(){const k=vkey(E.mode);if(k==='equal')return;dlg.querySelectorAll('#eSplit .sv').forEach(i=>{E.vals[k][i.dataset.m]=i.value})}
function loadVals(){const k=vkey(E.mode);dlg.querySelectorAll('#eSplit .sv').forEach(i=>{i.value=k==='equal'?'':(E.vals[k][i.dataset.m]??'')})}
function setMode(m){if(!E||m===E.mode)return;storeVals();E.mode=m;loadVals();updSplit();drawItems()}
function readParts(){
 const parts={};
 for(const id of incIds()){
  if(E.mode==='equal'){parts[id]=1;continue}
  const raw=$('#sv-'+CSS.escape(id)).value;
  if(E.mode==='exact')parts[id]=raw.trim()===''?0:parseAmt(raw);
  else if(E.mode==='percent')parts[id]=parseNum(raw);
  else parts[id]=raw.trim()===''?1:parseNum(raw);
 }
 return parts;
}
function computeSplit(total){
 const parts=readParts();
 if(E.mode==='items'){for(const k in parts)if(!(parts[k]>=0))return{err:'Anteile müssen Zahlen sein.'};return{...itemShares(total,E.items,parts,$('#ePaid').value),parts}}
 return{...shares(total,E.mode,parts),parts};
}
const HINTS={equal:'Alle Ausgewählten zahlen gleich viel.',shares:'Mehr Anteile = mehr zahlen, nur für diese Ausgabe. Beispiel: Mama 2, Papa 1, Jonas 1.',items:'Jeder Artikel wird auf die Personen verteilt, die du darunter auswählst – nach ihren Anteilen.',exact:'Trage für jede Person den genauen Betrag ein.',percent:'Trage für jede Person einen Prozentsatz ein (zusammen 100 %).'};
function updSplit(){
 if(!E)return;
 const fs=$('#eFs');fs.className='m-'+E.mode;
 dlg.querySelectorAll('#eMode button').forEach(b=>{b.classList.toggle('on',b.dataset.mode===E.mode);b.setAttribute('aria-pressed',b.dataset.mode===E.mode)});
 $('#eHint').textContent=HINTS[E.mode];
 const ph={exact:'0,00',percent:'%',shares:'1',items:'1'}[E.mode]||'';
 dlg.querySelectorAll('#eSplit .srow').forEach(r=>{const c=r.querySelector('input[type=checkbox]');r.classList.toggle('off',!c.checked);r.querySelectorAll('.sv,.sb').forEach(x=>{x.disabled=!c.checked});r.querySelector('.sv').placeholder=ph});
 const total=parseAmt($('#eAmt').value);
 const r=computeSplit(total);
 dlg.querySelectorAll('#eSplit .sres').forEach(s=>{const id=s.id.slice(3);s.textContent=r.s&&r.s[id]!=null&&total>0?eur(r.s[id]):'–'});
 const msg=$('#eMsg');
 if(r.err&&!(total>0)){msg.textContent=E.mode==='items'&&E.items.length?'Tipp: Betrag eingeben oder unten „Summe als Betrag übernehmen“.':'';msg.className='msg'}
 else if(r.err){msg.textContent=r.err;msg.className='msg bad'}
 else if(E.mode==='items'){msg.textContent=r.diff?`Passt. Differenz zur Artikelsumme (${eur(r.diff)}, z. B. Rabatt oder Pfand) wird anteilig verteilt.`:'Passt – Artikel ergeben genau den Betrag.';msg.className='msg ok'}
 else{const n=Object.keys(r.s).length;msg.textContent=E.mode==='equal'?`${eur(Math.floor(total/n))} pro Person (${n} ${n===1?'Person':'Personen'})`:'Passt – alles verteilt.';msg.className='msg ok'}
 updItemSum();
 return r;
}
function drawPhotos(){
 const el=$('#ePh');if(!el)return;
 el.innerHTML=E.photos.map((p,i)=>`<figure><img data-ph="${esc(p)}" alt="Foto" data-act="zoom"><button type="button" data-act="rmph" data-i="${i}" aria-label="Foto entfernen">×</button></figure>`).join('')+Array.from({length:E.uploading},()=>'<figure><span class="spin" style="color:var(--teal)"></span></figure>').join('');
}
function updItemSum(){
 const el=$('#eiSum');if(!el)return;
 const sum=E.items.reduce((s,i)=>s+i.price,0),total=parseAmt($('#eAmt').value);
 el.textContent=E.items.length?eur(sum):'';
 const b=$('#eiUse');if(b)b.hidden=!(E.items.length&&sum>0&&sum!==total);
}
function drawItems(){
 const el=$('#eItems');if(!el||!E)return;
 const inc=incIds(),payer=$('#ePaid').value,act=E.mode==='items';
 el.classList.toggle('off',!act);
 el.innerHTML=`<div class="ihead"><b>Artikel</b><span class="muted small">${E.items.length?'':'optional – zum Aufteilen einzelner Sachen'}</span><span class="isum" id="eiSum"></span></div>
 ${E.items.length&&!act?`<p class="muted small" style="margin:0 0 6px">Wähle oben „Artikel“, um nach einzelnen Artikeln aufzuteilen.</p>`:''}
 ${E.items.map((it,i)=>{
  const all=!it.who.length;
  const chips=inc.map(id=>{const on=it.on&&(all||it.who.includes(id));return`<button type="button" class="pchip ${on?'on':''}" style="--c:${esc(mColor(id))}" data-act="iwho" data-i="${i}" data-m="${esc(id)}" aria-pressed="${on}">${esc(mName(id))}</button>`}).join('');
  return`<div class="eit ${it.on?'':'out'}"><label class="ion" title="Mit aufteilen"><input type="checkbox" data-ion="${i}" ${it.on?'checked':''} aria-label="${esc(it.name||'Artikel')} mit aufteilen"></label>
  <input class="iname" data-iname="${i}" value="${esc(it.name)}" placeholder="Artikel" aria-label="Artikelname">
  <input class="iprice" data-iprice="${i}" value="${it.price?fmtIn(it.price):''}" inputmode="decimal" placeholder="0,00" aria-label="Preis">
  <button type="button" class="ix" data-act="rmitem" data-i="${i}" aria-label="Artikel entfernen">×</button>
  ${it.on?`<div class="iwho">${chips}${!all?`<button type="button" class="pchip all" data-act="iall" data-i="${i}">alle</button>`:''}</div>`:`<div class="ioutx">Nicht geteilt – zahlt ${esc(mName(payer))} selbst</div>`}</div>`}).join('')}
 <div class="ifoot"><button type="button" class="sm" data-act="additem">+ Artikel hinzufügen</button><button type="button" class="sm ghost" id="eiUse" data-act="useitemsum" hidden>Summe als Betrag übernehmen</button>${E.items.length?`<button type="button" class="sm ghost danger" data-act="clearitems">Alle entfernen</button>`:''}</div>`;
 updItemSum();
}
function readDraft(){
 if(!E||!$('#eTitle'))return null;
 storeVals();
 const inc={};dlg.querySelectorAll('#eSplit input[type=checkbox]').forEach(c=>{inc[c.dataset.m]=c.checked});
 return{id:E.id,title:$('#eTitle').value,amt:$('#eAmt').value,date:$('#eDate').value,cat:$('#eCat').value,group:$('#eGrp').value,paidBy:$('#ePaid').value,mode:E.mode,inc,vals:E.vals,notes:$('#eNotes').value,photos:E.photos,items:E.items,createdAt:E.createdAt,createdBy:E.createdBy};
}
async function saveExp(){
 const title=$('#eTitle').value.trim(),total=parseAmt($('#eAmt').value),date=$('#eDate').value;
 const msg=$('#eMsg');
 const fail=t=>{msg.textContent=t;msg.className='msg bad';msg.scrollIntoView({block:'center',behavior:'smooth'})};
 if(!title){$('#eTitle').focus();return toast('Bitte angeben, wofür das Geld war.')}
 if(!(total>0)){$('#eAmt').focus();return toast('Bitte einen gültigen Betrag eingeben.')}
 if(!/^\d{4}-\d\d-\d\d$/.test(date))return toast('Bitte ein Datum wählen.');
 if(E.uploading)return toast('Fotos werden noch hochgeladen…');
 const r=computeSplit(total);
 if(r.err)return fail(r.err);
 const now=new Date().toISOString();
 const id=E.id||S.db.collection('expenses').doc().id;
 const items=E.items.filter(i=>i.name||i.price).slice(0,80).map(i=>({name:i.name,price:i.price,on:i.on,who:i.who}));
 const doc={title:title.slice(0,120),amount:total,date,cat:$('#eCat').value,group:$('#eGrp').value||'',paidBy:$('#ePaid').value,
  split:{mode:E.mode,parts:Object.fromEntries(Object.entries(r.parts).map(([k,v])=>[k,E.mode==='equal'?1:v]))},shares:r.s,
  notes:$('#eNotes').value.trim().slice(0,4000),photos:E.photos,items,
  createdAt:E.createdAt||now,createdBy:E.createdBy||S.uid||'',updatedAt:now,updatedBy:S.uid||''};
 if(E.demo)doc.demo=true;
 $('#eSave').disabled=true;
 const removed=E.orig.filter(p=>!E.photos.includes(p));
 const ok=await put('expenses',id,doc);
 if(!ok){const b=$('#eSave');if(b)b.disabled=false;return}
 removed.forEach(p=>S.assets?.delete(p).catch(()=>{}));
 const wasNew=!E.id;E=null;closeDlg();toast(wasNew?'Ausgabe gespeichert.':'Änderungen gespeichert.');
}

/* images */
async function shrink(file,max=1600,q=.82){
 try{const bmp=await createImageBitmap(file);const s=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close?.();
  const b=await new Promise(r=>c.toBlob(r,'image/jpeg',q));return b||file}catch{return file}
}
async function upload(blob){
 if(!S.assets)return null;
 E&&(E.uploading++,drawPhotos());
 try{const a=await S.assets.upload(blob);E?.fresh.push(a.id);return a.id}catch(e){toast(/exceed|quota|too large/i.test(e?.message||'')?'Speicher für Fotos ist voll oder Datei zu groß.':'Foto konnte nicht hochgeladen werden.');return null}
 finally{if(E){E.uploading--;drawPhotos()}}
}
async function addPhotos(files){
 for(const f of files){const b=await shrink(f);const id=await upload(b);if(id&&E){E.photos.push(id);drawPhotos()}}
}
async function scanReceipt(file){
 const box=$('#scanBox'),tx=$('#scanTx');if(!box)return;
 box.classList.add('busy');tx.innerHTML='<span class="spin" style="color:var(--teal);vertical-align:-3px"></span> Bereite Texterkennung vor … (beim ersten Mal etwas länger)';
 const big=await shrink(file,2000,.85);
 const up=upload(big).then(id=>{if(id&&E){E.photos.push(id);drawPhotos()}});
 try{
  const r=await S.scan(big,pr=>{if(E&&tx)tx.innerHTML=`<span class="spin" style="color:var(--teal);vertical-align:-3px"></span> Lese den Bon … ${Math.round(pr*100)} %`});
  if(!E)return;
  if(!r||r.fehler){tx.textContent='Auf dem Foto wurde kein Betrag gefunden. Bitte näher, gerader und heller fotografieren – oder von Hand eintragen.';return}
  const sum=Math.round(Number(r.summe)*100);
  if(r.haendler)$('#eTitle').value=String(r.haendler).slice(0,120);
  if(sum>0)$('#eAmt').value=fmtIn(sum);
  if(typeof r.datum==='string'&&/^\d{4}-\d\d-\d\d$/.test(r.datum)&&r.datum<=today())$('#eDate').value=r.datum;
  if(CATS.some(c=>c.id===r.kategorie))$('#eCat').value=r.kategorie;
  if(Array.isArray(r.positionen))E.items=r.positionen.slice(0,80).map(p=>normItem({name:p?.name,price:Math.round(Number(p?.preis)*100)})).filter(p=>p.name&&p.price);
  if(E.items.length){storeVals();E.mode='items';loadVals()}
  if(r.hinweis){const n=$('#eNotes');n.value=(n.value?n.value+'\n':'')+String(r.hinweis).slice(0,300)}
  drawItems();updSplit();
  tx.textContent=`Erkannt: ${r.haendler||'Beleg'}${sum>0?' · '+eur(sum):''}${E.items.length?' · '+E.items.length+' Artikel':''}. Bitte kurz prüfen – Artikel kannst du unten einzeln aufteilen.`;
 }catch(e){
  if(!E)return;
  console.error(e);tx.textContent='Der Bon konnte nicht gelesen werden. Bitte von Hand eintragen.';
 }finally{box?.classList.remove('busy');await up}
}

/* ---------- actions ---------- */
async function addMembers(str){
 const names=str.split(',').map(s=>s.trim()).filter(Boolean);if(!names.length)return;
 let o=S.members.length;
 for(const n of names){const id='m-'+uid();await put('members',id,{name:n.slice(0,40),color:MCOL[o%MCOL.length],order:o,archived:false,createdAt:new Date().toISOString()});o++}
}
async function removeDemo(){
 if(!await ask('Beispieldaten entfernen?','Alle Beispiel-Einträge, -Mitglieder und -Gruppen werden gelöscht. Eure eigenen Einträge bleiben.','Entfernen',true))return;
 for(const c of['expenses','payments'])for(const x of S[c].filter(x=>x.demo))await del(c,x.id);
 const used=id=>S.expenses.some(e=>!e.demo&&(e.paidBy===id||e.shares?.[id]))||S.payments.some(p=>!p.demo&&(p.from===id||p.to===id));
 for(const m of S.members.filter(m=>m.demo&&!used(m.id)))await del('members',m.id);
 for(const g of S.groups.filter(g=>g.demo&&!S.expenses.some(e=>!e.demo&&e.group===g.id)))await del('groups',g.id);
 if(grp&&!S.groups.some(g=>g.id===grp))setGrp('');
 toast('Beispieldaten entfernt.');
}
function csvText(){
 const q=v=>{v=String(v??'');return/[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
 const rows=[['Datum','Typ','Titel','Kategorie','Gruppe','Betrag','Bezahlt von','Aufteilung','Notizen']];
 [...exps().map(e=>({...e,_t:'e'})),...pays().map(p=>({...p,_t:'p'}))].sort(sortNew).forEach(x=>{
  if(x._t==='e')rows.push([x.date,'Ausgabe',x.title,cat(x.cat).n,gName(x.group),fmtIn(x.amount),mName(x.paidBy),Object.entries(x.shares||{}).map(([k,v])=>mName(k)+': '+fmtIn(v)).join(', '),x.notes]);
  else rows.push([x.date,'Ausgleich',mName(x.from)+' an '+mName(x.to),'',gName(x.group),fmtIn(x.amount),mName(x.from),mName(x.to)+': '+fmtIn(x.amount),x.note]);
 });
 return{text:rows.map(r=>r.map(q).join(';')).join('\n'),n:rows.length-1};
}
function csv(){const{text,n}=csvText();navigator.clipboard.writeText(text).then(()=>toast(`${n} Zeilen kopiert – in Excel oder Sheets einfügen.`),()=>toast('Kopieren nicht möglich.'))}
function csvDl(){const{text}=csvText();const u=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download=`familienkasse-${today()}.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)}
function copy(t,msg){navigator.clipboard.writeText(t).then(()=>toast(msg),()=>toast('Kopieren nicht möglich.'))}
function setGrp(v){grp=v;ls.set('fk-grp',v);render()}

document.addEventListener('click',async ev=>{
 const t=ev.target.closest('[data-act],[data-close],[data-mode],[data-step]');if(!t)return;
 if(t.hasAttribute('data-close')){closeDlg();return}
 if(t.dataset.mode&&E){setMode(t.dataset.mode);return}
 if(t.dataset.step&&E){const i=$('#sv-'+CSS.escape(t.dataset.m));if(!i||i.disabled)return;const v=parseNum(i.value);const n=Math.max(0,(isFinite(v)?v:1)+ +t.dataset.step);i.value=fmtW(n);updSplit();return}
 const a=t.dataset.act,id=t.dataset.id;
 if(a==='new')editor(null);
 else if(a==='open')showDetail(id);
 else if(a==='edit'){const e=S.expenses.find(x=>x.id===id);if(e)editor(e)}
 else if(a==='openpay'){const p=S.payments.find(x=>x.id===id);if(p)payDlg(p)}
 else if(a==='settle')payDlg({from:t.dataset.f,to:t.dataset.t,amount:+t.dataset.a});
 else if(a==='pay'){const st=settle(balances())[0];payDlg(st||{from:active()[0]?.id,to:active()[1]?.id})}
 else if(a==='delexp'){
  const e=S.expenses.find(x=>x.id===id);if(!e)return;
  E=null;closeDlg();
  const copy=clean(e);delete copy.id;
  if(await del('expenses',id)){toast(`„${e.title}“ gelöscht.`,async()=>{await put('expenses',id,copy)});const tt=$('#toast');tt._done=()=>(copy.photos||[]).forEach(p=>S.assets?.delete(p).catch(()=>{}))}
 }
 else if(a==='delpay'){const p=S.payments.find(x=>x.id===id);if(!p)return;closeDlg();const copy=clean(p);delete copy.id;if(await del('payments',id))toast('Zahlung gelöscht.',()=>put('payments',id,copy))}
 else if(a==='undo'){const tt=$('#toast');const u=tt._u;tt._u=null;tt._done=null;tt.hidden=true;if(u){await u();toast('Wiederhergestellt.')}}
 else if(a==='range'){range=t.dataset.r;render()}
 else if(a==='zoom'){$('#lbImg').src=t.src;$('#lb').showModal()}
 else if(a==='lbclose')$('#lb').close();
 else if(a==='rmph'&&E){E.photos.splice(+t.dataset.i,1);drawPhotos()}
 else if(a==='additem'&&E){E.items.push(normItem({}));if(E.mode!=='items'){storeVals();E.mode='items';loadVals()}drawItems();updSplit();const ins=dlg.querySelectorAll('.iname');ins[ins.length-1]?.focus()}
 else if(a==='rmitem'&&E){E.items.splice(+t.dataset.i,1);drawItems();updSplit()}
 else if(a==='clearitems'&&E){E.items=[];if(E.mode==='items')setMode('shares');drawItems();updSplit()}
 else if(a==='useitemsum'&&E){const sum=E.items.reduce((s,i)=>s+i.price,0);if(sum>0){$('#eAmt').value=fmtIn(sum);updSplit()}}
 else if(a==='iall'&&E){E.items[+t.dataset.i].who=[];drawItems();updSplit()}
 else if(a==='iwho'&&E){const it=E.items[+t.dataset.i],inc=incIds(),m=t.dataset.m;
  let w=it.who.length?it.who.filter(k=>inc.includes(k)):[...inc];
  w=w.includes(m)?w.filter(k=>k!==m):[...w,m];
  if(!w.length){toast('Mindestens eine Person muss den Artikel teilen – oder den Haken links entfernen.');return}
  it.who=inc.every(k=>w.includes(k))?[]:w;drawItems();updSplit()}
 else if(a==='memopts')memDlg(id);
 else if(a==='claim'){closeDlg();const old=me();if(old)await patch('members',old.id,{userId:''});await patch('members',id,{userId:S.uid})}
 else if(a==='unclaim'){closeDlg();await patch('members',id,{userId:''})}
 else if(a==='renmem'){const m=mem(id);const n=await ask('Mitglied umbenennen','', 'Speichern',false,m?.name||'');if(n)await patch('members',id,{name:n.slice(0,40)})}
 else if(a==='arch'){if(await ask('Archivieren?',`${mName(id)} taucht bei neuen Ausgaben nicht mehr auf. Alte Einträge und offene Beträge bleiben erhalten.`,'Archivieren',true))await patch('members',id,{archived:true})}
 else if(a==='unarch'){closeDlg();await patch('members',id,{archived:false})}
 else if(a==='delmem'){if(await ask('Entfernen?',`${mName(id)} wird gelöscht.`,'Entfernen',true))await del('members',id)}
 else if(a==='rengrp'){const g=S.groups.find(x=>x.id===id);const n=await ask('Gruppe umbenennen','','Speichern',false,g?.name||'');if(n)await patch('groups',id,{name:n.slice(0,40)})}
 else if(a==='delgrp'){const n=S.expenses.filter(e=>e.group===id).length;
  if(!await ask('Gruppe löschen?',n?`Die ${n} Ausgaben dieser Gruppe bleiben erhalten und gehören danach zu keiner Gruppe.`:'Die Gruppe ist leer.','Löschen',true))return;
  for(const e of S.expenses.filter(e=>e.group===id))await patch('expenses',e.id,{group:''});
  for(const p of S.payments.filter(p=>p.group===id))await patch('payments',p.id,{group:''});
  await del('groups',id);if(grp===id)setGrp('')}
 else if(a==='csv')csv();
 else if(a==='csvdl')csvDl();
 else if(a==='guide'){guideKind=t.dataset.k;render()}
 else if(a==='copyinv')copy(S.hh?.invite_code||'','Einladungscode kopiert.');
 else if(a==='copylink')copy(`Komm in unsere Familienkasse!\n\nSo installierst du die App auf dem iPhone:\n${window.FKInstall?.text(location.origin+location.pathname)||location.origin+location.pathname}\n\nDann „Neu hier? Konto erstellen“ und diesen Einladungscode eingeben: ${S.hh?.invite_code||''}\n\nAndroid: Link in Chrome öffnen, oben rechts ⋮ → „App installieren“.`,'Einladung kopiert – jetzt per WhatsApp oder SMS schicken.');
 else if(a==='renhh'){const n=await ask('Familie umbenennen','','Speichern',false,S.hh?.name||'');if(n){try{S.hh=await S.B.renameHousehold(n.slice(0,40));render()}catch(e){toast(errMsg(e))}}}
 else if(a==='logout'){if(await ask('Abmelden?','Du kannst dich jederzeit wieder anmelden. Deine Daten bleiben gespeichert.','Abmelden'))S.B.signOut()}
 else if(a==='cleardemo')removeDemo();
});
document.addEventListener('submit',async ev=>{
 const f=ev.target,k=f.dataset.form;if(!k||k==='ask')return;ev.preventDefault();
 if(k==='addmem'){const i=f.querySelector('input');const v=i.value;i.value='';await addMembers(v)}
 else if(k==='addgrp'){const i=$('#newGrp');const n=i.value.trim();if(!n)return;i.value='';const id='g-'+uid();await put('groups',id,{name:n.slice(0,40),createdAt:new Date().toISOString()})}
 else if(k==='exp')saveExp();
 else if(k==='pay'){
  const from=$('#pFrom').value,to=$('#pTo').value,amount=parseAmt($('#pAmt').value),date=$('#pDate').value;
  const msg=$('#pMsg');
  if(from===to){msg.textContent='Von und An müssen verschiedene Personen sein.';return}
  if(!(amount>0)){msg.textContent='Bitte einen gültigen Betrag eingeben.';return}
  const id=f.dataset.id||S.db.collection('payments').doc().id;const old=S.payments.find(p=>p.id===id);
  const doc={from,to,amount,date:date||today(),group:$('#pGrp')?.value||'',note:$('#pNote').value.trim().slice(0,200),createdAt:old?.createdAt||new Date().toISOString(),createdBy:old?.createdBy||S.uid||''};
  if(old?.demo)doc.demo=true;
  if(await put('payments',id,doc)){closeDlg();toast(`${mName(from)} → ${mName(to)}: ${eur(amount)} eingetragen.`)}
 }
});
document.addEventListener('input',ev=>{
 const t=ev.target;
 if(t.id==='fq'){filt.q=t.value;drawList();return}
 if(E&&t.dataset.iname!=null){E.items[+t.dataset.iname].name=t.value.slice(0,80);return}
 if(E&&t.dataset.iprice!=null){const c=parseAmt(t.value);E.items[+t.dataset.iprice].price=isFinite(c)?c:0;updSplit();return}
 if(E&&dlg.contains(t)&&(t.id==='eAmt'||t.closest('#eSplit')))updSplit();
});
document.addEventListener('change',ev=>{
 const t=ev.target;
 if(t.id==='grp')setGrp(t.value);
 else if(t.id==='fcat'){filt.cat=t.value;drawList()}
 else if(t.id==='fmem'){filt.mem=t.value;drawList()}
 else if(t.id==='fmon'){filt.mon=t.value;drawList()}
 else if(t.id==='scanIn'&&t.files[0]){scanReceipt(t.files[0]);t.value=''}
 else if(t.id==='phIn'&&t.files.length){addPhotos([...t.files]);t.value=''}
 else if(t.dataset.ion!=null&&E){E.items[+t.dataset.ion].on=t.checked;drawItems();updSplit()}
 else if(t.id==='ePaid'&&E){updSplit();drawItems()}
 else if(E&&t.closest?.('#eSplit')){updSplit();drawItems()}
});
$('#lb').addEventListener('click',()=>$('#lb').close());

/* routing */
function route(){const h=location.hash.slice(1);view=['uebersicht','ausgaben','statistik','familie'].includes(h)?h:'uebersicht';render();scrollTo(0,0)}
addEventListener('hashchange',route);

/* ---------- boot ---------- */
function note(t){$('#note').hidden=!t;$('#noteTx').textContent=t||''}
const DRAFT='fk-draft';
function saveDraft(){const d=readDraft();try{d?sessionStorage.setItem(DRAFT,JSON.stringify(d)):sessionStorage.removeItem(DRAFT)}catch{}}
addEventListener('pagehide',saveDraft);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveDraft()});
function tryRestore(){
 if(pendingDraft&&S.loaded.members&&S.db&&!dlg.open){const d=pendingDraft;pendingDraft=null;try{sessionStorage.removeItem(DRAFT)}catch{}const ex=d.id?S.expenses.find(x=>x.id===d.id):null;editor(ex,d)}
}
async function start(){
 try{pendingDraft=JSON.parse(sessionStorage.getItem(DRAFT)||'null')}catch{}
 route();
 const B=await window.FKBackend.init();
 S.B=B;S.db=B.store;S.uid=B.uid;S.email=B.email;S.hh=B.household;S.assets=B.assets;S.scan=B.scan;S.canScan=true;
 B.onStatus(t=>note(t));
 ['members','groups','expenses','payments'].forEach(c=>{
  S.db.collection(c).onSnapshot(snap=>{
   S[c]=snap.docs.map(d=>({...d.data(),id:d.id}));
   if(!snap.metadata.fromCache)S.loaded[c]=1;
   render();tryRestore();
  });
 });
 render();
}
start().catch(e=>{console.error(e);note('Die App konnte nicht starten: '+(e?.message||e))});
}
