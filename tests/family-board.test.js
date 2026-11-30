'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const B=require('../family-board.js'),core=require('../script.js');
const stamp=Date.parse('2026-11-30T10:00:00Z');
function moduleEvents(module,time=stamp,prefix='attempt'){
 return Object.values(core.courseLessons).filter(l=>l.module===module).flatMap(l=>['cards','sentences'].map(level=>({id:prefix+'_'+l.id+'_'+level,version:1,module,lesson:l.id,level,total:l.entries.length*(level==='cards'?2:1),correct:level==='cards'?Math.ceil(l.entries.length*2*.8):0,completedAt:time})));
}
test('family board: complete themes only, 80% for every card lesson and completion of all sentence lessons',()=>{
 for(const module of core.courseModules){
  const events=moduleEvents(module.id),lesson=events.find(e=>e.level==='cards'&&e.total===18)||events[0];
  assert.equal(B.completions(events,core.courseLessons,core.courseModules).length,1);
  assert.deepEqual(B.completions(events.slice(1),core.courseLessons,core.courseModules),[]);
  const low=events.map(e=>e===lesson?{...e,correct:e.correct-1}:e);
  assert.deepEqual(B.completions(low,core.courseLessons,core.courseModules),[]);
 }
});
test('family board: first qualifying dates, accumulated days, repeats, out-of-order synchronization and no duplicate modules',()=>{
 const events=moduleEvents(1),last=events.at(-1);last.completedAt=stamp+86400000;
 const repeat=moduleEvents(1,stamp+172800000,'repeat');
 let done=B.completions([...repeat,...events,events[0]],core.courseLessons,core.courseModules);
 assert.deepEqual(done,[{module:1,completedAt:stamp+86400000}]);
 const earlier={...last,id:'late-earlier',completedAt:stamp};done=B.completions([...events,earlier],core.courseLessons,core.courseModules);
 assert.deepEqual(done,[{module:1,completedAt:stamp}]);
 assert.equal(B.rank('2026-12-01',[{id:'a',name:'A',modules:done}])[0].count,0);
});
test('family board: shared places 1/1/3, zero and single participant, selection, stable name/id ties',()=>{
 const mods=n=>Array.from({length:n},(_,i)=>({module:i+1,completedAt:stamp}));
 const people=[{id:'a',name:'Әлия',modules:mods(2)},{id:'b',name:'Дана',modules:mods(1)},{id:'c',name:'Асан',modules:mods(1)},{id:'z',name:'Ноль',modules:[]}];
 let ranked=B.rank('2026-11-30',people);assert.deepEqual(ranked.map(r=>r.place),[1,2,2,null]);
 people[1].modules=mods(2);ranked=B.rank('2026-11-30',people);assert.deepEqual(ranked.map(r=>r.place),[1,1,3,null]);
 assert.equal(B.rank('2026-11-30',[people[0]])[0].place,null);assert.deepEqual(B.rank('2026-11-30',[]),[]);
 assert.deepEqual(B.rank('2026-11-30',[{id:'b',name:'Same',modules:mods(1)},{id:'a',name:'Same',modules:mods(1)}]).map(r=>r.id),['a','b']);
 assert.equal(B.rank('2026-12-01',people).every(r=>r.count===0&&r.place===null),true);
 assert.equal(B.bounds('2026-12-01').start,Date.parse('2026-11-30T19:00:00Z'));
 assert.throws(()=>B.bounds('2026-02-30'));assert.equal(B.dayKey(Date.parse('2026-11-30T19:00:00Z')),'2026-12-01');
});
function harness(kids=[{id:'a',name:'Әлия'},{id:'b',name:'Дана'}]){
 class Element{constructor(){this.children=[];this.hidden=false;this.textContent='';this.value='';}append(...v){this.children.push(...v);}replaceChildren(...v){this.children=v;}}
 const elements=new Map(),el=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
 const listeners=[],events={},control={kids,ready:true,clock:stamp,tick:null,current:true};
 const F={doc:(db,...p)=>({path:p.join('/')}),collection:(db,...p)=>({path:p.join('/')}),where:(field,op,value)=>({field,op,value}),query:(r,...filters)=>({...r,filters}),onSnapshot(ref,options,callback,error){const l={ref,callback,error,active:true};listeners.push(l);return ()=>l.active=false;}};
 const context={document:{getElementById:el,createElement:()=>new Element(),addEventListener:(key,fn)=>events[key]=fn,removeEventListener:(key)=>delete events[key]},navigator:{onLine:true},addEventListener:(key,fn)=>events[key]=fn,removeEventListener:(key)=>delete events[key],setInterval:fn=>{control.tick=fn;return 1;},clearInterval(){control.tick=null;}};context.window=context;
 vm.runInNewContext(fs.readFileSync('family-board.js','utf8'),context);
 const board=context.SlovariumFamilyBoard.mount({F,db:{},family:'parent',core,getChildren:()=>control.kids,isCurrent:()=>control.current,getFamilyReady:()=>control.ready,now:()=>control.clock});
 const latest=(child,collection)=>listeners.filter(l=>l.active&&l.ref.path===`families/parent/children/${child}/${collection}`).at(-1);
 const meta=(child,start=stamp,metadata={fromCache:false,hasPendingWrites:false})=>latest(child,'historyMeta/current').callback({exists:()=>start!==null,data:()=>({version:1,firstCompletedAt:start}),metadata});
 const history=(child,data=[],metadata={fromCache:false,hasPendingWrites:false},listener=latest(child,'learningHistory'))=>listener.callback({docs:data.map(e=>({id:e.id,data:()=>e})),metadata});
 const scores=()=>el('family-board-results').children.map(c=>c.children[1].textContent);
 return {board,el,meta,history,latest,listeners,events,context,control,scores};
}
test('family board subscriptions: all participants confirmed, cache/error blocking, zero/one selection and removed profiles',()=>{
 const h=harness();h.board.open();h.meta('a');h.meta('b',null);h.history('a',moduleEvents(1));
 assert.match(h.el('family-board-status').textContent,/подтверждены/);assert.ok(h.scores().some(s=>s.includes('1 место')));
 h.history('a',moduleEvents(1),{fromCache:true});assert.ok(h.scores().every(s=>s.includes('Ждём')));
 h.latest('a','learningHistory').error(Error('network'));assert.match(h.el('family-board-status').textContent,/Не удалось/);
 h.history('a',moduleEvents(1));h.control.ready=false;h.board.refreshChildren();assert.ok(h.scores().every(s=>s.includes('Ждём')));
 h.control.ready=true;h.board.refreshChildren();
 const choice=h.el('family-board-participants').children[1].children[0];choice.checked=false;choice.onchange();
 assert.deepEqual(h.scores(),['Модулей: 1']);assert.equal(h.latest('b','historyMeta/current'),undefined);
 h.control.kids=[{id:'a',name:'Әлия'},{id:'c',name:'New'}];h.board.refreshChildren();assert.ok(h.scores().every(s=>s.includes('Ждём')));h.meta('c',null);
 h.control.kids=[];h.board.refreshChildren();assert.equal(h.el('family-board-results').children.length,0);assert.match(h.el('family-board-status').textContent,/Выберите/);
 h.board.stop();assert.equal(h.listeners.filter(l=>l.active).length,0);assert.equal(h.control.tick,null);
});
test('family board: midnight, historical date, offline and callbacks from replaced ranges cannot leak old places',()=>{
 const h=harness([{id:'a',name:'A'}]);h.board.open();h.meta('a',stamp);const old=h.latest('a','learningHistory');
 h.meta('a',stamp-86400000);h.history('a',moduleEvents(1),undefined,old);assert.ok(h.scores().every(s=>s.includes('Ждём')));
 h.history('a',moduleEvents(1));assert.deepEqual(h.scores(),['Модулей: 1']);
 h.context.navigator.onLine=false;h.events.offline();assert.match(h.el('family-board-status').textContent,/Нет связи/);
 h.context.navigator.onLine=true;h.events.online();h.meta('a');h.history('a',moduleEvents(1));
 h.control.clock=Date.parse('2026-11-30T19:00:00Z');h.control.tick();assert.equal(h.el('family-board-date').value,'2026-12-01');
 h.meta('a');h.history('a',moduleEvents(1));assert.deepEqual(h.scores(),['Пока нет завершённых модулей']);
 h.el('family-board-date').value='2026-11-30';h.el('family-board-date').onchange();h.meta('a');h.history('a',moduleEvents(1));
 h.control.clock+=86400000;h.events.visibilitychange();assert.equal(h.el('family-board-date').value,'2026-11-30');
 const last=h.latest('a','learningHistory');h.board.close();h.history('a',moduleEvents(1),undefined,last);assert.equal(h.el('family-board-results').children.length,0);assert.equal(h.listeners.filter(l=>l.active).length,0);h.board.stop();
});
