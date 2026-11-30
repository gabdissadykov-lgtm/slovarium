/* Parent-only calendar report. Reads confirmed events; never writes learning data. */
(function(root){
 'use strict';
 const offset=5*60*60*1000;
 const dayKey=ms=>new Date(ms+offset).toISOString().slice(0,10);
 const currentMonth=(now=Date.now())=>dayKey(now).slice(0,7);
 function period(month){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||Number(month.slice(0,4))<1970)throw Error('Выберите календарный месяц');
  const [y,m]=month.split('-').map(Number);
  return {start:Date.UTC(y,m-1,1)-offset,end:Date.UTC(y,m,1)-offset};
 }
 function summarize(month,history,awards,checks,lessons,entries){
  const {start,end}=period(month),inside=e=>Number.isSafeInteger(e.completedAt)&&e.completedAt>=start&&e.completedAt<end;
  const result={days:0,cards:0,sentences:0,cardLessons:0,sentenceLessons:0,wordAwards:0,sentenceAwards:0,oralChecks:0};
  const days=new Set(),cardLessons=new Set(),sentenceLessons=new Set(),seen=new Set();
  for(const e of history){
   if(!inside(e)||seen.has(e.id))continue;seen.add(e.id);
   const l=lessons[e.lesson],n=l?.entries.length,total=e.level==='cards'?n*2:n;
   if(e.version!==1||!l||e.module!==l.module||!['cards','sentences'].includes(e.level)||e.total!==total||!Number.isInteger(e.correct)||e.correct<0||e.correct>total)throw Error('История занятий содержит неполные данные');
   days.add(dayKey(e.completedAt));
   if(e.level==='cards'){result.cards++;cardLessons.add(e.lesson);}else{result.sentences++;sentenceLessons.add(e.lesson);}
  }
  seen.clear();const known=new Set(entries.map(e=>e.id));
  for(const e of awards){
   if(!inside(e)||seen.has(e.id))continue;seen.add(e.id);
   if(e.version!==1||!['words','sentences'].includes(e.kind)||!known.has(e.entry)||e.id!==e.kind+'_'+e.entry)throw Error('История наград содержит неполные данные');
   if(e.kind==='words')result.wordAwards++;else result.sentenceAwards++;
  }
  seen.clear();for(const e of checks)if(inside(e)&&e.status==='completed'&&!seen.has(e.id)){seen.add(e.id);result.oralChecks++;}
  return {...result,days:days.size,cardLessons:cardLessons.size,sentenceLessons:sentenceLessons.size};
 }
 function bestModules(month,history,lessons,modules){
  const {start,end}=period(month),best=new Map(),seen=new Set();
  for(const e of history){
   if(!Number.isSafeInteger(e.completedAt)||e.completedAt<start||e.completedAt>=end||seen.has(e.id))continue;
   seen.add(e.id);
   const lesson=lessons[e.lesson],n=lesson?.entries.length,total=e.level==='cards'?n*2:n;
   const correct=e.level==='cards'?e.correct:e.clean;
   if(e.version!==1||!lesson||e.module!==lesson.module||!['cards','sentences'].includes(e.level)||e.total!==total||!Number.isInteger(correct)||correct<0||correct>total||(e.level==='sentences'&&e.correct!==correct))throw Error('Недостаточно данных для расчёта освоения');
   const key=e.lesson+'_'+e.level;
   if(!best.has(key)||best.get(key).correct<correct)best.set(key,{module:e.module,correct});
  }
  const ranked=[];
  for(const module of modules){
   const all=Object.values(lessons).filter(l=>l.module===module.id),results=[...best.values()].filter(r=>r.module===module.id);
   if(!results.length)continue;
   const total=all.reduce((sum,l)=>sum+l.entries.length*3,0),correct=results.reduce((sum,r)=>sum+r.correct,0);
   ranked.push({module:module.id,name:module.name,correct,total,covered:results.length,levels:all.length*2,percent:Math.round(correct/total*100)});
  }
  return ranked.sort((a,b)=>b.correct*a.total-a.correct*b.total||b.covered*a.levels-a.covered*b.levels||a.module-b.module).slice(0,3);
 }
 function mount({F,db,family,child,core,isCurrent,getName,storage}){
  const preview=root.SlovariumCards?.attach('monthly');
  const $=id=>root.document.getElementById(id),cache=new Map(),storageKey=`slovarium.reportMonth:${family}:${child}`;
  let visible=false,stopped=false,request=0,month=currentMonth();
  try{const saved=storage?.getItem(storageKey);if(saved){period(saved);if(saved<=currentMonth())month=saved;}}catch{}
  const collection=name=>F.collection(db,'families',family,'children',child,name);
  const rows=snap=>snap.docs.map(d=>({...d.data(),id:d.id}));
  function clear(){ preview?.clear(); $('monthly-metrics').replaceChildren();$('monthly-best-list').replaceChildren();$('monthly-best').hidden=true;$('monthly-period-note').textContent='';$('monthly-history-note').textContent=''; }
  function draw(data,stale=false){
   clear();const box=$('monthly-metrics');
   const labels={days:'Дней с занятиями',cards:'Прохождений карточек',sentences:'Прохождений предложений',cardLessons:'Разных уроков карточек',sentenceLessons:'Разных уроков предложений',wordAwards:'Первых наград за слова',sentenceAwards:'Первых наград за предложения',oralChecks:'Очных проверок'};
   for(const [key,label]of Object.entries(labels)){
    const item=root.document.createElement('div'),term=root.document.createElement('dt'),value=root.document.createElement('dd');
    term.textContent=label;value.textContent=String(data.summary[key]);item.append(term,value);box.append(item);
   }
   $('monthly-best').hidden=false;
   const leaders=$('monthly-best-list');
   if(!data.best.length){const empty=root.document.createElement('p');empty.textContent='За этот месяц пока нет завершённых занятий';leaders.append(empty);}
   for(const module of data.best){
    const item=root.document.createElement('article'),title=root.document.createElement('h3'),score=root.document.createElement('p'),coverage=root.document.createElement('p');
    item.className='monthly-best-card';title.textContent=module.name;score.className='monthly-best-score';score.textContent=`${module.percent}%`;
    coverage.textContent=`Пройдено уровней уроков: ${module.covered} из ${module.levels}. Успешных ответов: ${module.correct} из ${module.total}.`;
    item.append(title,score,coverage);leaders.append(item);
   }
   const notes=[];if(month===currentMonth())notes.push('Месяц ещё идёт.');
   if(!data.summary.cards&&!data.summary.sentences)notes.push('За этот месяц пока нет завершённых занятий.');
   $('monthly-period-note').textContent=notes.join(' ');
   const first=data.firstCompletedAt;
   $('monthly-history-note').textContent=Number.isSafeInteger(first)?`История обычных занятий: данные с ${dayKey(first).split('-').reverse().join('.')}.`:'История обычных занятий пока не началась.';
   if(Number.isSafeInteger(first)&&first>period(month).start)$('monthly-history-note').textContent+=' История выбранного месяца неполная.';
   preview?.update({kind:'month',month,name:getName(),summary:data.summary,best:data.best,notes:[...notes,$('monthly-history-note').textContent,...(stale?['Нет свежих данных. Снимок может быть неполным.']:[])]});
   $('monthly-status').textContent=stale?'Нет свежих данных. Показан ранее загруженный снимок; он может быть неполным. Проверьте связь и нажмите «Обновить».':`Данные подтверждены сервером. Обновлено ${new Date(data.loadedAt).toLocaleString('ru-RU',{timeZone:'Asia/Aqtau'})}.`;
  }
  async function load(){
   if(stopped||!visible||!isCurrent())return;
   const ticket=++request,requestedMonth=month;clear();$('monthly-status').textContent='Загружаем отчёт…';
   $('monthly-child-name').textContent=getName();
   try{
    const {start,end}=period(month);
    const range=name=>F.query(collection(name),F.where('completedAt','>=',start),F.where('completedAt','<',end));
    const [history,awards,checks,meta]=await Promise.all([
     F.getDocsFromServer(range('learningHistory')),F.getDocsFromServer(range('awardHistory')),F.getDocsFromServer(range('checks')),
     F.getDocFromServer(F.doc(db,'families',family,'children',child,'historyMeta','current'))
    ]);
    if(stopped||!visible||ticket!==request||!isCurrent()||requestedMonth!==month)return;
    const events=rows(history);
    const data={summary:summarize(month,events,rows(awards),rows(checks),core.courseLessons,core.courseEntries),best:bestModules(month,events,core.courseLessons,core.courseModules),firstCompletedAt:meta.exists()?meta.data().firstCompletedAt:null,loadedAt:Date.now()};
    cache.set(month,data);draw(data);
   }catch(e){
    if(stopped||!visible||ticket!==request||!isCurrent()||requestedMonth!==month)return;
    if(cache.has(month))draw(cache.get(month),true);
    else{clear();$('monthly-status').textContent='Не удалось загрузить отчёт. Итог неизвестен. Проверьте связь и нажмите «Обновить».';}
   }
  }
  $('monthly-month').onchange=()=>{
   try{period($('monthly-month').value);if($('monthly-month').value>currentMonth())throw Error();month=$('monthly-month').value;try{storage?.setItem(storageKey,month);}catch{}void load();}
   catch{++request;clear();$('monthly-month').value=month;$('monthly-status').textContent='Выберите текущий или прошедший месяц.';}
  };
  $('monthly-refresh').onclick=()=>void load();
  const network=()=>{if(visible)void load();};root.addEventListener('online',network);root.addEventListener('offline',network);
  return {
   open(){if(stopped||!isCurrent())return;visible=true;$('monthly-month').value=month;$('monthly-month').max=currentMonth();void load();},
   close(){visible=false;++request;clear();$('monthly-child-name').textContent='';$('monthly-status').textContent='';},
   stop(){stopped=true;this.close();cache.clear();$('monthly-month').onchange=null;$('monthly-refresh').onclick=null;root.removeEventListener('online',network);root.removeEventListener('offline',network);}
  };
 }
 const api={dayKey,currentMonth,period,summarize,bestModules,mount};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SlovariumMonthly=api;
})(typeof window!=='undefined'?window:globalThis);
