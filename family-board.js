/* Family-only daily results derived from immutable dated lesson history. */
(function(root){
 'use strict';
 const offset=5*60*60*1000;
 const dayKey=ms=>new Date(ms+offset).toISOString().slice(0,10);
 function bounds(day){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||Number(day.slice(0,4))<1970)throw Error('Выберите дату');
  const start=Date.parse(day+'T00:00:00+05:00');
  if(!Number.isFinite(start)||dayKey(start)!==day)throw Error('Выберите дату');
  return {start,end:start+86400000};
 }
 function completions(history,lessons,modules){
  const first=new Map(),seen=new Set();
  for(const e of history){
   if(seen.has(e.id))continue;seen.add(e.id);
   const lesson=lessons[e.lesson],n=lesson?.entries.length,total=e.level==='cards'?n*2:n;
   if(e.version!==1||!lesson||e.module!==lesson.module||!['cards','sentences'].includes(e.level)||e.total!==total||!Number.isInteger(e.correct)||e.correct<0||e.correct>total||!Number.isSafeInteger(e.completedAt)||e.completedAt<=0)throw Error('История содержит неполные данные');
   if(e.level==='cards'&&e.correct<Math.ceil(total*.8))continue;
   const key=e.lesson+'_'+e.level;first.set(key,Math.min(first.get(key)??Infinity,e.completedAt));
  }
  const result=[];
  for(const module of modules){
   const all=Object.values(lessons).filter(l=>l.module===module.id),dates=[];
   for(const lesson of all)for(const level of ['cards','sentences'])dates.push(first.get(lesson.id+'_'+level));
   if(dates.length&&dates.every(Number.isSafeInteger))result.push({module:module.id,completedAt:Math.max(...dates)});
  }
  return result;
 }
 function rank(day,participants){
  bounds(day);
  const rows=participants.map(p=>({id:p.id,name:p.name,firstCompletedAt:p.firstCompletedAt,
   count:new Set(p.modules.filter(m=>dayKey(m.completedAt)===day).map(m=>m.module)).size,place:null}));
  rows.sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ru')||a.id.localeCompare(b.id));
  let previous=-1,place=0;
  rows.forEach((row,i)=>{if(row.count!==previous)place=i+1;if(row.count&&rows.length>1)row.place=place;previous=row.count;});
  return rows;
 }
 function mount({F,db,family,core,getChildren,isCurrent,getFamilyReady,now=Date.now}){
  const preview=root.SlovariumCards?.attach('family-board');
  const $=id=>root.document.getElementById(id),states=new Map(),excluded=new Set();
  let visible=false,stopped=false,day=dayKey(now()),followToday=true;
  const children=()=>getChildren().filter(c=>!c.deleting),selected=()=>children().filter(c=>!excluded.has(c.id));
  const current=()=>visible&&!stopped&&isCurrent();
  function dispose(s){s.active=false;s.metaStop?.();s.historyStop?.();}
  function clearStates(){for(const s of states.values())dispose(s);states.clear();}
  function draw(){
   if(!current())return;
   const list=$('family-board-results');list.replaceChildren();
   const people=selected(),today=dayKey(now());$('family-board-date').max=today;
   $('family-board-period').textContent=(day===today?'Успехи за сегодня · ':'Успехи за день · ')+day.split('-').reverse().join('.');
   if(!people.length){preview?.update(null);$('family-board-status').textContent=getFamilyReady()?'Выберите участников своей семьи.':'Загружаем список семьи…';return;}
   const error=people.some(p=>states.get(p.id)?.error),ready=navigator.onLine&&getFamilyReady()&&people.every(p=>{const s=states.get(p.id);return s?.metaReady&&s?.queryReady&&!s.error;});
   $('family-board-status').textContent=ready?'Все результаты подтверждены сервером.':error?'Не удалось загрузить все результаты. Места пока неизвестны. Проверьте связь и нажмите «Обновить».':!navigator.onLine?'Нет связи. Места и итоги неизвестны до подтверждения сервера.':'Проверяем результаты всех участников. Места пока неизвестны.';
   let ranked;
   try{ranked=ready?rank(day,people.map(p=>({...p,firstCompletedAt:states.get(p.id).start,modules:completions(states.get(p.id).events,core.courseLessons,core.courseModules)}))):people;}
   catch{ $('family-board-status').textContent='История содержит неполные данные. Места и итоги неизвестны.';ranked=null; }
   if(!ranked){preview?.update(null);return;}
   if(!ready)preview?.update(null);
   if(ready)preview?.update({kind:'challenge',day,rows:ranked,order:people.map(p=>p.id)});
   for(const row of ranked){
    const card=root.document.createElement('article'),title=root.document.createElement('h2'),score=root.document.createElement('p'),note=root.document.createElement('p');
    card.className='family-board-card';title.textContent=row.name;
    score.textContent=!ready?'Ждём подтверждения результатов':!row.count?'Пока нет завершённых модулей':`${row.place?row.place+' место · ':''}Модулей: ${row.count}`;
    note.className='muted';const start=states.get(row.id)?.start;
    note.textContent=Number.isSafeInteger(start)?`Данные с ${dayKey(start).split('-').reverse().join('.')}.`:'История ещё не началась.';
    if(!ready)note.textContent='Итоги ещё не подтверждены.';
    card.append(title,score,note);list.append(card);
   }
  }
  function controls(){
   const box=$('family-board-participants');box.replaceChildren();
   const people=children(),ids=new Set(people.map(p=>p.id));for(const id of excluded)if(!ids.has(id))excluded.delete(id);
   for(const child of people){
    const label=root.document.createElement('label'),input=root.document.createElement('input'),name=root.document.createElement('span');
    input.type='checkbox';input.checked=!excluded.has(child.id);name.textContent=child.name+(child.archived?' · скрытый профиль':'');
    input.onchange=()=>{if(input.checked)excluded.delete(child.id);else excluded.add(child.id);reconcile();};label.append(input,name);box.append(label);
   }
  }
  function subscribe(child){
   const s={active:true,metaReady:false,queryReady:false,events:[],start:null,error:false,metaStop:null,historyStop:null,queryVersion:0};states.set(child.id,s);
   const alive=()=>current()&&s.active&&states.get(child.id)===s;
   const base=['families',family,'children',child.id];
   s.metaStop=F.onSnapshot(F.doc(db,...base,'historyMeta','current'),{includeMetadataChanges:true},snap=>{
    if(!alive())return;
    s.metaReady=!snap.metadata?.fromCache&&!snap.metadata?.hasPendingWrites;
    if(!s.metaReady){draw();return;}
    if(!snap.exists()){++s.queryVersion;s.historyStop?.();s.historyStop=null;s.start=null;s.events=[];s.queryReady=true;s.error=false;draw();return;}
    const data=snap.data(),start=data.firstCompletedAt;
    if(data.version!==1||!Number.isSafeInteger(start)||start<=0){s.error=true;s.queryReady=false;draw();return;}
    if(s.start===start&&s.historyStop&&!s.error){draw();return;}
    s.historyStop?.();s.start=start;s.queryReady=false;s.error=false;s.events=[];
    const queryVersion=++s.queryVersion;
    if(start>=bounds(day).end){s.historyStop=null;s.queryReady=true;draw();return;}
    s.historyStop=F.onSnapshot(F.query(F.collection(db,...base,'learningHistory'),F.where('completedAt','>=',start),F.where('completedAt','<',bounds(day).end)),{includeMetadataChanges:true},events=>{
     if(!alive()||s.queryVersion!==queryVersion)return;
     s.queryReady=!events.metadata?.fromCache&&!events.metadata?.hasPendingWrites;s.error=false;
     if(s.queryReady)s.events=events.docs.map(d=>({...d.data(),id:d.id}));draw();
    },()=>{if(alive()&&s.queryVersion===queryVersion){s.error=true;s.queryReady=false;draw();}});
    draw();
   },()=>{if(alive()){s.error=true;s.metaReady=false;draw();}});
  }
  function reconcile(){
   if(!current())return;
   const people=selected(),ids=new Set(people.map(p=>p.id));
   for(const [id,s]of states)if(!ids.has(id)){dispose(s);states.delete(id);}
   for(const p of people)if(!states.has(p.id))subscribe(p);draw();
  }
  function restart(){if(!current())return;clearStates();reconcile();}
  function tick(){
   if(!current())return;
   const today=dayKey(now());$('family-board-date').max=today;
   if(followToday&&day!==today){day=today;$('family-board-date').value=day;restart();}else draw();
  }
  const dateChange=()=>{
   const value=$('family-board-date').value;
   try{bounds(value);if(value>dayKey(now()))throw Error();day=value;followToday=day===dayKey(now());restart();}
   catch{$('family-board-date').value=day;}
  };
  $('family-board-date').onchange=dateChange;
  $('family-board-today').onclick=()=>{day=dayKey(now());followToday=true;$('family-board-date').value=day;restart();};
  $('family-board-refresh').onclick=restart;
  const network=()=>{if(current())restart();},visibility=()=>{if(root.document.visibilityState!=='hidden')tick();};
  root.addEventListener('online',network);root.addEventListener('offline',network);root.document.addEventListener?.('visibilitychange',visibility);
  const timer=setInterval(tick,30000);
  return {
   open(){if(stopped||!isCurrent())return;visible=true;if(followToday)day=dayKey(now());$('family-board-date').value=day;controls();reconcile();},
   refreshChildren(){if(current()){controls();reconcile();}},
   close(){preview?.clear();visible=false;clearStates();$('family-board-results').replaceChildren();$('family-board-participants').replaceChildren();$('family-board-status').textContent='';$('family-board-period').textContent='';},
   stop(){stopped=true;this.close();clearInterval(timer);root.removeEventListener('online',network);root.removeEventListener('offline',network);root.document.removeEventListener?.('visibilitychange',visibility);$('family-board-date').onchange=null;$('family-board-today').onclick=null;$('family-board-refresh').onclick=null;}
  };
 }
 const api={dayKey,bounds,completions,rank,mount};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SlovariumFamilyBoard=api;
})(typeof window!=='undefined'?window:globalThis);
