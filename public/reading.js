(() => {
const root=document.getElementById("reading-root");
if(!root)return;
if(!document.querySelector('link[href="/reading.css"]')){const l=document.createElement("link");l.rel="stylesheet";l.href="/reading.css";document.head.append(l);}
if("serviceWorker" in navigator)navigator.serviceWorker.register("/reading-sw.js").catch(()=>{});
const dbp=new Promise((resolve,reject)=>{const r=indexedDB.open("family-reading",1);r.onupgradeneeded=()=>r.result.createObjectStore("state");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
async function store(key,value){const db=await dbp;return new Promise((resolve,reject)=>{const tx=db.transaction("state",value===undefined?"readonly":"readwrite");const s=tx.objectStore("state");const r=value===undefined?s.get(key):s.put(value,key);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);});}
let scope=root.dataset.scope||localStorage.getItem("reading-active"), snapshot=null, pending=[], busy=false, message="", year="", selected="", readerId="";
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
function button(text,fn){const b=el("button",text);b.type="button";b.onclick=fn;return b;}
function field(label,input){input.setAttribute("aria-label",label);const l=el("label",label);l.append(input);return l;}
function level(m){return !m?0:m<=15?1:m<=30?2:m<=60?3:m<=120?4:5;}
setInterval(()=>{if(snapshot&&snapshot.today!==today()){selected="";render();}},30000);
async function persist(){await store(scope,{snapshot,pending});}
function civilToday(){return new Intl.DateTimeFormat("en-CA",{timeZone:snapshot?.timeZone||"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).reduce((a,p)=>(a[p.type]=p.value,a),{});}
function today(){const d=civilToday();return d.year+"-"+d.month+"-"+d.day;}
function library(me){const books=[...(me.books||[])];for(const title of [me.book,...me.days.map(d=>d.book)])if(title&&!books.some(b=>b.title===title))books.push({title,finished:false});return books;}
function render(){
if(snapshot)snapshot.today=today();
root.replaceChildren(el("h1","Lectura familiar"));
if(!snapshot){root.append(el("p","Abrí Lectura con conexión para preparar el acceso sin conexión."));return;}
const me=snapshot.readers.find(r=>r.memberId===snapshot.memberId);
if(!me)return;
const status=el("p",message||(pending.length?"Cambios pendientes de sincronización":""),"reading-muted");status.setAttribute("role","status");root.append(status);
const card=el("section",null,"reading-card");card.append(el("h2","Mi lectura"));
const books=library(me);
function saveLibrary(list,book){enqueue({kind:"library",books:list,book,version:me.version});}
const form=el("form"), book=el("input");book.maxLength=200;book.placeholder="Nombre del libro";book.required=true;
const save=el("button","Agregar libro");save.type="submit";form.append(field("Nuevo libro",book),save);
form.onsubmit=e=>{e.preventDefault();const title=book.value.trim();if(!title||books.some(b=>b.title===title))return;saveLibrary([...books,{title,finished:false}],title);};card.append(form);
const list=el("details");list.append(el("summary","Mis libros"));
for(const item of books){const row=el("p",item.title+(item.finished?" · Terminado":""));row.append(button(item.finished?"Retomar":"Terminar",()=>{const next=books.map(b=>b.title===item.title?{...b,finished:!b.finished}:b);saveLibrary(next,!item.finished&&me.book===item.title?"":me.book||item.title);}));list.append(row);}card.append(list);
const date=el("input");date.type="date";date.max=snapshot.today;date.value=selected||snapshot.today;
const heading=el("h3",date.value===snapshot.today?"Hoy · "+snapshot.today:"Registro del "+date.value);card.append(heading);
const picker=el("details");picker.append(el("summary","Registrar otro día"),field("Fecha anterior",date));picker.open=!!selected&&selected!==snapshot.today;card.append(picker);
const bookSelect=el("select");
const minutes=el("select");for(let i=15;i<=180;i+=5){const o=el("option",i+" min");o.value=i;minutes.append(o);}
function fill(){const d=me.days.find(d=>d.date===date.value);minutes.value=String(d?.minutes||15);
bookSelect.replaceChildren();const last=[...me.days].filter(x=>x.minutes>0).sort((a,b)=>b.date.localeCompare(a.date))[0];const titles=[...new Set([d?.book,last?.book,me.book,...books.filter(b=>!b.finished).map(b=>b.title)].filter(Boolean))];
for(const title of titles){const o=el("option",title);o.value=title;bookSelect.append(o);}bookSelect.value=d?.book||titles[0]||"";existing.textContent=d?"Ya registrado · Podés editarlo":"";submit.textContent=d?"Guardar cambios":"Registrar lectura";}
date.onchange=()=>{selected=date.value;fill();};
const record=el("form");record.append(field("Libro",bookSelect),field("Tiempo leído",minutes));
for(const n of [15,30,45,60])record.append(button(n+" min",()=>{minutes.value=String(n);}));
const existing=el("p");record.append(existing);
const submit=el("button","Registrar lectura");submit.type="submit";record.append(submit,button("No leí",()=>saveDay(0)));
function saveDay(m){if(!date.value||date.value>snapshot.today|| (m&&!bookSelect.value)){message="Guardá un libro y elegí una fecha válida.";render();return;}const d=me.days.find(d=>d.date===date.value);selected="";enqueue({kind:"day",date:date.value,minutes:m,book:m?bookSelect.value:"",version:d?.version||0});}
fill();record.onsubmit=e=>{e.preventDefault();saveDay(Number(minutes.value));};card.append(record);root.append(card);
year=year||snapshot.today.slice(0,4);
const ys=el("select");const years=new Set([snapshot.today.slice(0,4),String(Number(snapshot.today.slice(0,4))-1),...snapshot.readers.flatMap(r=>r.days.map(d=>d.date.slice(0,4)))]);for(const y of [...years].sort().reverse()){const o=el("option",y);o.value=y;ys.append(o);}ys.value=year;ys.onchange=()=>{year=ys.value;render();};root.append(field("Año",ys));
const readers=[me,...snapshot.readers.filter(r=>r!==me)];
if(!readers.some(r=>r.memberId===readerId))readerId=me.memberId;
const section=el("section",null,"reading-card");section.append(el("h2","Actividad de lectura"));
const tabs=el("div",null,"reading-members");tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Integrante");
const content=el("div");let position=null;
function draw(){
const r=readers.find(x=>x.memberId===readerId)||me;
tabs.replaceChildren();
for(const person of readers){const tab=button(person===me?"Yo":person.name,()=>{position=content.querySelector(".reading-scroll")?.scrollLeft??null;readerId=person.memberId;chosen="";draw();});tab.setAttribute("aria-pressed",String(person.memberId===readerId));tabs.append(tab);}
content.replaceChildren();
const days=r.days.filter(d=>d.date.startsWith(year)), total=days.reduce((a,d)=>a+d.minutes,0);
content.append(el("h3",r===me?"Mi actividad":r.name),el("p",r.book||"Sin libro actual"),el("p",new Set(days.filter(d=>d.minutes>0).map(d=>d.date)).size+" días leídos · "+Math.floor(total/60)+" h "+total%60+" min"));
const wrap=el("div",null,"reading-chart"), weekdays=el("div",null,"reading-weekdays");
for(const day of ["L","M","X","J","V","S","D"])weekdays.append(el("span",day));
const scroll=el("div",null,"reading-scroll"), inner=el("div",null,"reading-chart-inner"), months=el("div",null,"reading-months"), grid=el("div",null,"reading-grid");
const detail=el("p","Elegí un día para ver su detalle.","reading-muted");detail.setAttribute("role","status");
const start=new Date(year+"-01-01T12:00:00Z");start.setUTCDate(start.getUTCDate()-((start.getUTCDay()+6)%7));
const end=new Date(year+"-12-31T12:00:00Z"), count=Math.ceil((end-start)/86400000)+1;
const monthNames=["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
for(let m=0;m<12;m++){const first=new Date(Date.UTC(Number(year),m,1,12));const label=el("span",monthNames[m]);label.style.gridColumn=String(Math.floor((first-start)/604800000)+1);months.append(label);}
for(let i=0;i<count;i++){const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);const key=d.toISOString().slice(0,10), entry=days.find(x=>x.date===key);
if(!key.startsWith(year)){grid.append(el("span","","reading-blank"));continue;}
const label=key+" · "+(key>snapshot.today?"Futuro":entry?(entry.minutes?entry.book+" · "+entry.minutes+" min":"No leí"):"Sin registro");
const cell=button("",()=>{detail.textContent=label;if(r===me&&key<=snapshot.today){detail.append(button("Editar día",()=>{selected=key;render();root.querySelector('input[type="date"]').focus();}));}});
cell.className="reading-cell";cell.dataset.level=level(entry?.minutes);if(key>snapshot.today)cell.classList.add("reading-future");if(entry&&entry.minutes===0)cell.classList.add("reading-rest");if(key===snapshot.today)cell.classList.add("reading-today");cell.title=label;cell.setAttribute("aria-label",label);grid.append(cell);
}
inner.append(months,grid);scroll.append(inner);wrap.append(weekdays,scroll);content.append(wrap,detail);
content.append(el("p","Sin registro · No leí · 15 min · 30 min · 60 min · 120 min · Más de 120 min","reading-muted"));
requestAnimationFrame(()=>{if(position!==null)scroll.scrollLeft=position;else if(year===snapshot.today.slice(0,4)){const todayCell=grid.querySelector(".reading-today");if(todayCell)scroll.scrollLeft=todayCell.offsetLeft-grid.offsetLeft-scroll.clientWidth/2;}});
}
section.append(tabs,content);root.append(section);draw();
}
function apply(op){const me=snapshot.readers.find(r=>r.memberId===snapshot.memberId);if(op.kind==="book"||op.kind==="library"){if(op.books)me.books=op.books;me.book=op.book;me.version=op.version+1;}else{me.days=me.days.filter(d=>d.date!==op.date);me.days.push({date:op.date,minutes:op.minutes,book:op.book,version:op.version+1});}}
let saving=Promise.resolve();
let savingNow=false;
function enqueue(op){if(savingNow)return;savingNow=true;saving=saving.then(async()=>{pending.push(op);apply(op);await persist();message="";render();void sync();}).catch(()=>{message="No se pudo guardar en este dispositivo.";render();}).finally(()=>{savingNow=false;});}
async function sync(){
if(busy||!scope||!navigator.onLine)return;
busy=true;
try{
const res=await fetch("/api/reading",{cache:"no-store"});if(!res.ok)throw Error();const remote=await res.json();if(remote.scope!==scope){message="Iniciá sesión con el perfil correspondiente.";render();return;}
while(pending.length){
const op=pending[0];const response=await fetch("/api/reading",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...op,scope})});
if(response.status===409){
const latest=await (await fetch("/api/reading",{cache:"no-store"})).json();if(latest.scope!==scope)throw Error();Object.assign(remote,latest);
const current=remote.readers.find(r=>r.memberId===remote.memberId);const value=(op.kind==="book"||op.kind==="library")?current:current.days.find(d=>d.date===op.date);
if(value&&value.version===op.version+1&&value.book===op.book&&(op.kind!=="library"||JSON.stringify(value.books)===JSON.stringify(op.books))&&(op.kind==="book"||op.kind==="library"||value.minutes===op.minutes)){pending.shift();await store(scope,{snapshot,pending});continue;}
message="Hay un conflicto con otro dispositivo. Revisá los cambios pendientes.";render();const box=el("section",null,"reading-card");box.append(el("p","Servidor: "+JSON.stringify(value||null)),el("p","Este dispositivo: "+JSON.stringify(op)),button("Conservar servidor",async()=>{pending.shift();snapshot=remote;await persist();await sync();}),button("Conservar este dispositivo",async()=>{op.version=value?.version||0;snapshot=remote;apply(op);await persist();await sync();}));root.prepend(box);return;
}
if(!response.ok)throw Error();pending.shift();await store(scope,{snapshot,pending});
}
const fresh=await (await fetch("/api/reading",{cache:"no-store"})).json();if(fresh.scope!==scope)throw Error();snapshot=fresh;for(const op of pending)apply(op);message="";await persist();render();
}catch{message=pending.length?"Guardado en este dispositivo. Se sincronizará al recuperar conexión.":"Sin conexión.";render();}finally{busy=false;}
}
(async()=>{try{if(!scope){render();return;}const cached=await store(scope);if(cached){snapshot=cached.snapshot;pending=cached.pending||[];}if(root.dataset.scope)localStorage.setItem("reading-active",scope);render();await sync();}catch{root.append(el("p","No se pudo abrir el almacenamiento local."));}})();
window.addEventListener("online",sync);document.addEventListener("visibilitychange",()=>{if(!document.hidden)void sync();});
})();
