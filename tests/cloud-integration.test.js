'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=require('../script.js'),model=require('../cloud-model.js');
class Element{
 constructor(){this.hidden=false;this.children=[];this.value='';this.files=[];this.textContent='';this.attributes={};}
 setAttribute(name,value){this.attributes[name]=String(value);}
 addEventListener(name,fn){this[name]=fn;}append(...items){this.children.push(...items);}replaceChildren(...items){this.children=items;}focus(){}scrollIntoView(){}removeAttribute(name){delete this.attributes[name];}removeEventListener(){}click(){if(!this.disabled)return this.onclick?.();}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function settle(){for(let i=0;i<12;i++)await tick();}

test('paid hints: two devices, duplicate/lost acknowledgement, F5, offline, balance race and parent migration',async()=>{
 const back=backend(),family='hint-parent',child='hint-child',uid='hint-device-123456789012345',path=`families/${family}/children/${child}`;
 let w=model.emptyWallet();for(const e of core.courseEntries.slice(0,3))w=model.addReward(w,'words',e.id);
 back.docs.set(path,{name:'Әлия',wallet:w,activity:true});back.docs.set('devices/'+uid,{family,child});
 const first=await session(back,{uid,isAnonymous:true}),second=await session(back,{uid,isAnonymous:true}),entry=core.courseEntries[0].id;
 await Promise.all([first.active.wallet.buyHint(entry,'kk',1),second.active.wallet.buyHint(entry,'kk',1)]);await settle();
 assert.equal(first.active.wallet.balance,25);assert.equal(second.active.wallet.balance,25);assert.equal(Object.keys(back.docs.get(path).wallet.hints).length,1);
 back.controls.loseNextAck=true;assert.equal(await first.active.wallet.buyHint(entry,'kk',2),false);await settle();assert.equal(first.active.wallet.balance,20);
 const fresh=await session(back,{uid,isAnonymous:true},{local:first.local});assert.equal(fresh.active.wallet.balance,20);
 assert.equal(await fresh.active.wallet.buyHint(entry,'kk',2),true);await settle();assert.equal(fresh.active.wallet.balance,20);
 fresh.context.navigator.onLine=false;assert.equal(await fresh.active.wallet.buyHint(entry,'kk',3),false);assert.equal(back.docs.get(path).wallet.spent,10);
 fresh.context.navigator.onLine=true;
 const ss=storage();ss.setItem('slovarium.selectedChild',child);const parent=await session(back,{uid:family,isAnonymous:false},{session:ss});
 assert.equal(await parent.active.wallet.buyHint(entry,'kk',3),false);
 const race=await Promise.all([fresh.active.wallet.buyHint(entry,'kk',3),parent.active.wallet.exchange(20)]);await settle();
 assert.equal(race[0],true);assert.equal(race[1],false);assert.equal(fresh.active.wallet.balance,15);
 assert.equal(await parent.active.wallet.exchange(15),true);await settle();assert.equal(fresh.active.wallet.balance,0);
 assert.equal(await fresh.active.wallet.buyHint(entry,'kk',4),false);assert.equal(fresh.active.wallet.balance,0);
 assert.equal(await fresh.active.wallet.buyHint(entry,'kk',3),true);assert.equal(fresh.active.wallet.balance,0);
 const legacy=model.exchange(w,30,'2026-11-27T10:00:00.000Z');legacy.words.push(core.courseEntries[3].id);
 back.docs.set(path,{name:'Әлия',wallet:legacy,activity:true});back.notify();await settle();
 assert.equal(await fresh.active.wallet.buyHint(entry,'ru',1),false);assert.match(fresh.active.wallet.message,/родител/);
 const reopened=await session(back,{uid:family,isAnonymous:false},{session:ss});await settle();assert.equal(back.docs.get(path).wallet.version,2);
 assert.equal(await fresh.active.wallet.buyHint(entry,'ru',1),true);await settle();assert.equal(reopened.active.wallet.balance,5);
 back.docs.set(path,{...back.docs.get(path),archived:true,accessVersion:1});back.notify();await settle();
 assert.equal(await fresh.active.wallet.buyHint(entry,'kk',4),false);
});
function storage(){const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k),get length(){return map.size;},key:i=>[...map.keys()][i]??null,map};}
test('family board: two parent sessions update without F5, whole modules once, participant selection and subscription cleanup',async()=>{
 const back=backend(),family='board-parent',stamp=Date.now();
 const events=(module,prefix)=>Object.values(core.courseLessons).filter(l=>l.module===module).flatMap(l=>['cards','sentences'].map(level=>({id:prefix+'_'+l.id+'_'+level,version:1,module,lesson:l.id,level,total:l.entries.length*(level==='cards'?2:1),correct:level==='cards'?Math.ceil(l.entries.length*2*.8):0,completedAt:stamp})));
 const base=id=>`families/${family}/children/${id}`;
 for(const [id,name]of [['a','Әлия'],['b','Дана']]){back.docs.set(base(id),{name,wallet:model.emptyWallet(),activity:false});back.docs.set(base(id)+'/historyMeta/current',{version:1,firstCompletedAt:stamp});for(const e of events(1,id).slice(0,-1))back.docs.set(base(id)+'/learningHistory/'+e.id,e);}
 const first=await session(back,{uid:family,isAnonymous:false}),second=await session(back,{uid:family,isAnonymous:false});
 first.elements['family-board-open'].onclick();second.elements['family-board-open'].onclick();await settle();
 const scores=s=>s.elements['family-board-results'].children.map(c=>c.children[1].textContent);
 assert.equal(first.elements['family-board-view'].hidden,false);assert.ok(scores(first).every(s=>s==='Пока нет завершённых модулей'));
 for(const id of ['a','b']){const e=events(1,id).at(-1);back.docs.set(base(id)+'/learningHistory/'+e.id,e);}back.notify();await settle();
 assert.deepEqual(scores(first),scores(second));assert.ok(scores(first).every(s=>s.includes('1 место')));
 for(const e of events(2,'a2'))back.docs.set(base('a')+'/learningHistory/'+e.id,e);back.notify();await settle();
 assert.deepEqual(scores(first),['1 место · Модулей: 2','2 место · Модулей: 1']);assert.deepEqual(scores(first),scores(second));
 for(const e of events(1,'repeat'))back.docs.set(base('a')+'/learningHistory/'+e.id,e);back.notify();await settle();assert.equal(scores(first)[0],'1 место · Модулей: 2');
 const check=first.elements['family-board-participants'].children[1].children[0];check.checked=false;check.onchange();await settle();assert.deepEqual(scores(first),['Модулей: 2']);assert.equal(scores(second).length,2);
 first.context.window.SlovariumUI.open('settings-view');second.context.window.SlovariumUI.open('settings-view');await settle();
 assert.equal(back.listeners.filter(l=>l.ref.path.includes('/learningHistory')||l.ref.path.includes('/historyMeta')).length,0);
 assert.equal(back.docs.get(base('a')).wallet.words.length,0);assert.equal(back.docs.get(base('b')).wallet.words.length,0);
});
test('monthly report: parent selected child, period queries, stale cache, error without false zero, F5 and delayed response isolation',async()=>{
 const back=backend(),family='monthly-parent',path=`families/${family}/children/one`,date=Date.parse('2025-02-01T20:00:00Z');
 back.docs.set(path,{name:'Әлия',wallet:model.emptyWallet(),activity:false});back.docs.set(`families/${family}/children/two`,{name:'Дана',wallet:model.emptyWallet(),activity:false});
 for(const [id,correct]of [['a',20],['b',5]])back.docs.set(path+'/learningHistory/'+id,{version:1,lesson:'m1-l1',module:1,level:'cards',correct,total:20,completedAt:date});
 back.docs.set(path+'/historyMeta/current',{version:1,firstCompletedAt:date});
 back.docs.set(path+'/awardHistory/words_m1-r001',{version:1,kind:'words',entry:'m1-r001',completedAt:date});
 back.docs.set(path+'/checks/old',{createdAt:'2025-02-01',status:'completed',reviewVersion:0,grades:[],topic:'old'});
 back.docs.set(path+'/checks/new',{createdAt:'2025-02-01',status:'completed',completedAt:date,reviewVersion:0,grades:[],topic:'new'});
 const parent=await session(back,{uid:family,isAnonymous:false});await openChild(parent,'Әлия');
 buttonIn(parent.elements['child-profile-actions'],'Прогресс за месяц').click();await settle();
 assert.equal(parent.elements['monthly-view'].hidden,false);assert.equal(parent.elements['monthly-child-name'].textContent,'Әлия');
 const requests=[];back.controls.onQuery=ref=>requests.push(ref);
 parent.elements['monthly-month'].value='2025-02';parent.elements['monthly-month'].onchange();await settle();
 const counts=()=>parent.elements['monthly-metrics'].children.map(c=>c.children[1].textContent);
 assert.deepEqual(counts(),['1','2','0','1','0','1','0','1']);
 assert.equal(parent.elements['monthly-best'].hidden,false);assert.equal(parent.elements['monthly-best-list'].children.length,1);
 assert.equal(parent.elements['monthly-best-list'].children[0].children[1].textContent,'7%');
 assert.match(parent.elements['monthly-best-list'].children[0].children[2].textContent,/1 из 18/);
 assert.ok(requests.every(r=>r.filters?.length===2&&r.filters[0].op==='>='&&r.filters[1].op==='<'));
 assert.match(parent.elements['monthly-history-note'].textContent,/02.02.2025/);
 back.controls.onQuery=()=>{throw Error('offline');};parent.elements['monthly-refresh'].onclick();await settle();
 assert.match(parent.elements['monthly-status'].textContent,/снимок/);assert.equal(counts()[1],'2');
 assert.equal(parent.elements['monthly-best-list'].children[0].children[1].textContent,'7%');
 parent.elements['monthly-month'].value='2025-01';parent.elements['monthly-month'].onchange();await settle();
 assert.equal(counts().length,0);assert.match(parent.elements['monthly-status'].textContent,/неизвестен/);
 assert.equal(parent.elements['monthly-best'].hidden,true);assert.equal(parent.elements['monthly-best-list'].children.length,0);
 back.controls.onQuery=null;
 const fresh=await session(back,{uid:family,isAnonymous:false},{session:parent.sessionStore});await openChild(fresh,'Әлия');
 buttonIn(fresh.elements['child-profile-actions'],'Прогресс за месяц').click();await settle();assert.equal(fresh.elements['monthly-month'].value,'2025-01');
 assert.equal(fresh.elements['monthly-metrics'].children[0].children[1].textContent,'0');
 let release;const delayed=new Promise(resolve=>release=resolve);
 back.controls.onQuery=ref=>ref.path.endsWith('/learningHistory')&&ref.filters?.[0].value===Date.parse('2025-01-31T19:00:00Z')?delayed:undefined;
 fresh.elements['monthly-month'].value='2025-02';fresh.elements['monthly-month'].onchange();await settle();
 fresh.elements['monthly-month'].value='2025-03';fresh.elements['monthly-month'].onchange();await settle();
 release();await settle();assert.equal(fresh.elements['monthly-month'].value,'2025-03');assert.equal(fresh.elements['monthly-metrics'].children[1].children[1].textContent,'0');
 const delayedAgain=new Promise(resolve=>release=resolve);back.controls.onQuery=ref=>ref.path.startsWith(path+'/learningHistory')?delayedAgain:undefined;
 fresh.elements['monthly-month'].value='2025-02';fresh.elements['monthly-month'].onchange();await settle();
 fresh.context.window.SlovariumUI.open('settings-view');await openChild(fresh,'Дана');buttonIn(fresh.elements['child-profile-actions'],'Прогресс за месяц').click();await settle();
 release();await settle();assert.equal(fresh.elements['monthly-child-name'].textContent,'Дана');assert.equal(fresh.elements['monthly-metrics'].children[1].children[1].textContent,'0');
 assert.match(fresh.elements['monthly-best-list'].children[0].textContent,/нет завершённых/);
});
test('dated first awards: duplicate/lost acknowledgement and offline F5 never duplicate or backdate old rewards',async()=>{
 const back=backend(),family='award-parent',child='kid',uid='award-device',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'Awards',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 const kid=await session(back,{uid,isAnonymous:true});back.controls.loseNextAck=true;kid.active.wallet.reward('words','m1-r001');await settle();
 const event=structuredClone(back.docs.get(path+'/awardHistory/words_m1-r001'));assert.ok(event.completedAt);
 kid.events.online();await settle();kid.active.wallet.reward('words','m1-r001');await settle();
 assert.deepEqual(back.docs.get(path+'/awardHistory/words_m1-r001'),event);
 kid.context.navigator.onLine=false;kid.active.wallet.reward('sentences','m1-r002');await settle();
 const key=[...kid.local.map.keys()].find(k=>k.startsWith('slovarium.pending:')),queued=JSON.parse(kid.local.getItem(key));const stamp=queued.rewards[0].completedAt;
 const fresh=await session(back,{uid,isAnonymous:true},{local:kid.local});await settle();assert.equal(back.docs.get(path+'/awardHistory/sentences_m1-r002').completedAt,stamp);
 fresh.context.navigator.onLine=false;fresh.active.wallet.reward('words','m1-r003');await settle();
 const old=JSON.parse(fresh.local.getItem(key));delete old.rewards[0].completedAt;fresh.local.setItem(key,JSON.stringify(old));
 await session(back,{uid,isAnonymous:true},{local:fresh.local});await settle();assert.ok(back.docs.get(path).wallet.words.includes('m1-r003'));assert.equal(back.docs.has(path+'/awardHistory/words_m1-r003'),false);
});
test('learning history: worse repeats, repeated render, offline F5, lost ack and earlier completion metadata',async()=>{
 const back=backend(),family='history-parent',child='history-child',uid='history-device',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'History',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 const first=await session(back,{uid,isAnonymous:true});
 const game=new core.WordGame();game.start('m1-l1');game.phase='complete';game.firstTryCorrect=20;
 first.active.progress.record('m1-l1','cards',game);await settle();
 const history=()=>[...back.docs].filter(([p])=>p.startsWith(path+'/learningHistory/'));
 assert.equal(history().length,1);const original=history()[0];
 first.active.progress.record('m1-l1','cards',game);await settle();assert.equal(history().length,1);
 first.context.navigator.onLine=false;game.start('m1-l1');game.phase='complete';game.firstTryCorrect=10;game.errors=10;
 first.active.progress.record('m1-l1','cards',game);await settle();assert.equal(history().length,1);
 const pending=JSON.parse([...first.local.map.values()].find(v=>v.includes('"history":[')));assert.equal(pending.history.length,1);
 // An earlier offline completion must move the start marker back without changing an existing event.
 const key=[...first.local.map.keys()].find(k=>k.startsWith('slovarium.pending:'));
 pending.history[0].completedAt=original[1].completedAt-86400000;first.local.setItem(key,JSON.stringify(pending));
 back.controls.onCommit=writes=>{if(writes.some(([ref])=>ref.path.includes('/learningHistory/'))){back.controls.loseNextAck=true;back.controls.onCommit=null;}};
 const fresh=await session(back,{uid,isAnonymous:true},{local:first.local});await settle();assert.equal(history().length,2);
 fresh.events.online();await settle();assert.equal(history().length,2);
 assert.equal(JSON.parse(fresh.local.getItem(key)).history.length,0);
 assert.deepEqual(back.docs.get(original[0]),original[1]);
 assert.equal(back.docs.get(path+'/historyMeta/current').firstCompletedAt,pending.history[0].completedAt);
 assert.equal(fresh.active.progress.results['m1-l1'].cards.firstTryCorrect,20);
 assert.equal(back.docs.get(path).wallet.words.length,0);
});
function backend(){
 const docs=new Map(),listeners=[],controls={batch:0,failBatchAt:0,onQuery:null};let serial=Promise.resolve(),nextDoc=0;
 const snap=ref=>({id:ref.path.split('/').at(-1),ref,exists:()=>docs.has(ref.path),metadata:{fromCache:false,hasPendingWrites:false},data:()=>structuredClone(docs.get(ref.path))});
 const get=(ref)=>ref.type==='collection'?{docs:[...docs.keys()].filter(k=>k.startsWith(ref.path+'/')&&k.split('/').length===ref.path.split('/').length+1).map(path=>snap({path})).filter(d=>!ref.filters||ref.filters.every(f=>f.op==='>='?d.data()[f.field]>=f.value:f.op==='<'?d.data()[f.field]<f.value:d.data()[f.field]===f.value)).slice(0,ref.max??Infinity)}:snap(ref);
 const notify=()=>listeners.slice().forEach(l=>queueMicrotask(()=>{if(listeners.includes(l))l.fn(get(l.ref));}));
 const api={getFirestore:()=>({}),doc:(_, ...path)=>{const p=_.path?_.path+'/'+(path[0]||'session-'+(++nextDoc)):path.join('/');return {type:'doc',path:p,id:p.split('/').at(-1)};},collection:(_, ...path)=>({type:'collection',path:path.join('/')}),where:(field,op,value)=>({field,op,value}),limit:max=>({max}),query:(ref,...filters)=>({...ref,filters:filters.filter(f=>f.field),max:filters.find(f=>f.max)?.max}),
  async getDocFromServer(ref){return get(ref);},
  async getDocsFromServer(ref){const result=get(ref);await controls.onQuery?.(ref,result);return result;},
  writeBatch(){const refs=[];return {delete:ref=>refs.push(ref),async commit(){controls.batch++;if(controls.batch===controls.failBatchAt)throw Object.assign(Error('Сбой сети'),{code:'unavailable'});for(const ref of refs)docs.delete(ref.path);notify();}};},
  serverTimestamp:()=>({server:true}),Timestamp:{fromDate:d=>d.toISOString()},
  onSnapshot(ref,options,callback){const fn=typeof options==='function'?options:callback;const l={ref,fn};listeners.push(l);queueMicrotask(()=>fn(get(ref)));return ()=>listeners.splice(listeners.indexOf(l),1);},
  runTransaction(db,fn){const task=serial.then(async()=>{const writes=[];const tx={get:async ref=>snap(ref),set:(ref,value)=>writes.push([ref,value]),update:(ref,value)=>writes.push([ref,{...docs.get(ref.path),...value}]),delete:ref=>writes.push([ref,null])};await fn(tx);controls.onCommit?.(writes);for(const [ref,value]of writes){if(value===null)docs.delete(ref.path);else docs.set(ref.path,structuredClone(value));}notify();if(controls.loseNextAck){controls.loseNextAck=false;throw Object.assign(Error('Нет подтверждения'),{code:'unavailable'});}});serial=task.catch(()=>{});return task;},
  async addDoc(ref,value){const id='kid'+(docs.size+1),path=ref.path+'/'+id;docs.set(path,structuredClone(value));notify();return {id,path};},
  async updateDoc(ref,value){docs.set(ref.path,{...docs.get(ref.path),...value});notify();}
 };
 return {docs,api,notify,controls,listeners};
}
async function session(back,user,options={}){
 const elements={};for(const [,id]of fs.readFileSync('index.html','utf8').matchAll(/id="([^"]+)"/g))elements[id]=new Element();
 const local=options.local||storage(),sessionStore=options.session||storage(),events={};let mounted;
 const auth={currentUser:user};
 const A={getAuth:()=>auth,browserLocalPersistence:{},setPersistence:async()=>{},onAuthStateChanged:(auth,fn)=>queueMicrotask(()=>fn(auth.currentUser)),signOut:async()=>{auth.currentUser=null;},GoogleAuthProvider:class{}};
 const walletElement=new Element();
 const context={console,structuredClone,queueMicrotask,TextEncoder,Blob,URL,crypto:require('node:crypto').webcrypto,setTimeout:()=>0,setInterval:()=>0,clearInterval(){},navigator:{onLine:true},localStorage:local,sessionStorage:sessionStore,
  location:{protocol:'https:',reload(){context.reloads++;}},reloads:0,
  MutationObserver:class{observe(){}},
  document:{querySelectorAll:()=>[],getElementById:id=>elements[id],querySelector:()=>walletElement,createElement:()=>new Element()},
  __app:{initializeApp:()=>({})},__auth:A,__firestore:back.api};
 context.window={crypto:context.crypto,SlovariumOnline:true,SlovariumFirebaseConfig:{},SlovariumCloudModel:model,SlovariumCore:{...core,mount:x=>{mounted=x;x.repaint=()=>{};x.dispose=()=>{x.disposed=true;};context.window.SlovariumUI.setReady();context.window.SlovariumUI.open('learning');}},addEventListener:(k,fn)=>{const prior=events[k];events[k]=()=>{prior?.();fn();};},removeEventListener:()=>{},confirm:()=>true};
 context.window.document=context.document;
 const uiSource=fs.readFileSync('script.js','utf8');vm.runInNewContext(uiSource.slice(uiSource.indexOf('function initializeInterface()'),uiSource.indexOf('\nfunction mount(online='))+'\nwindow.SlovariumUI=initializeInterface();',context);
 vm.runInNewContext(fs.readFileSync('learning-history.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('report-cards.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('monthly-report.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('family-board.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('review.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('checkpoint.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('oral-check.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('recovery.js','utf8'),context);
 let source=fs.readFileSync('cloud.js','utf8');
 for(const [name,key]of [['app','__app'],['auth','__auth'],['firestore','__firestore']])source=source.replace(`import('https://www.gstatic.com/firebasejs/13.4.0/firebase-${name}.js')`,`Promise.resolve(${key})`);
 vm.runInNewContext(source,context);await settle();
 return {elements,context,local,sessionStore,events,get active(){return mounted;}};
}
test('online child: pending pairing, parent attachment, replay on two devices and offline queue retry',async()=>{
 const back=backend(),family='parent-uid',child='child-1',uid='anonymous-uid-123456789012345';
 back.docs.set(`families/${family}/children/${child}`,{name:'Алия',wallet:model.emptyWallet(),activity:false});
 const first=await session(back,{uid,isAnonymous:true});assert.equal(first.active,undefined);assert.equal(first.elements['device-code'].textContent,uid);
 back.docs.set('devices/'+uid,{family,child});back.notify();await settle();assert.ok(first.active);assert.equal(first.active.role,'child');
 const id=core.courseEntries[0].id;first.active.wallet.reward('words',id);await settle();assert.equal(first.active.wallet.balance,10);assert.equal(first.active.wallet.saved,true);
 const second=await session(back,{uid,isAnonymous:true});assert.equal(second.active.wallet.balance,10);second.active.wallet.reward('words',id);await settle();assert.equal(first.active.wallet.balance,10);
 first.context.navigator.onLine=false;first.events.offline();first.active.wallet.reward('sentences',id);assert.equal(first.active.wallet.balance,10);assert.equal(first.active.wallet.saved,false);
 assert.ok([...first.local.map.values()].some(v=>v.includes('sentences')));
 first.context.navigator.onLine=true;first.events.online();await settle();assert.equal(first.active.wallet.balance,30);assert.equal(second.active.wallet.balance,30);
 assert.equal(await first.active.wallet.exchange(30),false);assert.equal(first.active.wallet.balance,30);
});
test('online parent: isolated profile data, full exchange, stale amount and retained history',async()=>{
 const back=backend(),family='parent-uid',child='child-1';let w=model.addReward(model.emptyWallet(),'words',core.courseEntries[0].id);
 back.docs.set(`families/${family}/children/${child}`,{name:'Алия',wallet:w,activity:true});
 const sess=storage();sess.setItem('slovarium.selectedChild',child);
 const parent=await session(back,{uid:family,isAnonymous:false},{session:sess});assert.equal(parent.active.wallet.balance,10);assert.equal(parent.active.role,'parent');
 assert.equal(await parent.active.wallet.exchange(20),false);await settle();assert.equal(parent.active.wallet.balance,10);
 assert.equal(await parent.active.wallet.exchange(10),true);await settle();assert.equal(parent.active.wallet.balance,0);assert.equal(parent.active.wallet.earned,10);
 const saved=back.docs.get(`families/${family}/children/${child}`);assert.equal(saved.wallet.words.length,1);assert.equal(saved.wallet.exchanges.length,1);
 assert.ok(back.docs.has(`families/${family}/children/${child}/exchanges/0`));
 assert.equal(await parent.active.wallet.exchange(10),false);
});
test('Firestore allowed-ID expression matches exactly all 829 course entries',()=>{
 const rules=fs.readFileSync('firestore.rules','utf8'),expression=rules.match(/return id.matches\('([^']+)'\)/)[1],re=new RegExp('^(?:'+expression+')$');
 const expected=new Set(core.courseEntries.map(e=>e.id));let actual=0;
 for(let module=1;module<=9;module++)for(let row=0;row<=999;row++){
  const id=`m${module}-r${String(row).padStart(3,'0')}`;assert.equal(re.test(id),expected.has(id),id);if(re.test(id))actual++;
 }
 assert.equal(actual,829);assert.equal(re.test('m1-r001-extra'),false);
});
test('online import: empty profile only, one family fingerprint and no loss on replay',async()=>{
 const back=backend(),family='parent-uid';
 for(const child of ['first','second'])back.docs.set(`families/${family}/children/${child}`,{name:child,wallet:model.emptyWallet(),activity:false});
 const firstSelection=storage();firstSelection.setItem('slovarium.selectedChild','first');
 const first=await session(back,{uid:family,isAnonymous:false},{session:firstSelection});await openChild(first,'first');
 const id=core.courseEntries[0].id,lesson=core.courseLessons['m1-l1'];
 const value={format:'slovarium-backup',version:1,wallet:{version:1,words:[id],sentences:[id],exchanges:[{amount:10,date:'2026-11-27T10:00:00.000Z'}]},course:{version:2,results:{'m1-l1':{signature:lesson.signature,cards:{firstTryCorrect:20,errors:0,total:20}}}}};
 const file={size:1000,text:async()=>JSON.stringify(value)};
 first.elements['import-file'].files=[file];await first.elements['import-file'].onchange();assert.equal(first.elements['import-preview'].hidden,false);
 await first.elements['import-confirm'].onclick();await settle();assert.equal(first.active.wallet.balance,20);assert.equal(first.active.wallet.earned,30);
 assert.equal(back.docs.get(`families/${family}/children/first/results/m1-l1`).cards.firstTryCorrect,20);
 const secondSelection=storage();secondSelection.setItem('slovarium.selectedChild','second');
 const second=await session(back,{uid:family,isAnonymous:false},{session:secondSelection});await openChild(second,'second');
 second.elements['import-file'].files=[file];await second.elements['import-file'].onchange();await second.elements['import-confirm'].onclick();await settle();
 assert.equal(second.active.wallet.balance,0);assert.match(second.elements['account-status'].textContent,/уже перенесена/);
 assert.equal(back.docs.get(`families/${family}/children/first`).wallet.exchanges.length,1);
});

function buttonIn(root,label){
 if(root.textContent===label&&root.onclick)return root;
 for(const child of root.children||[]){const found=buttonIn(child,label);if(found)return found;}
}

async function openChild(parent,name,container='family-children'){
 const row=parent.elements[container].children.find(r=>r.children[0].children[0].textContent===name);assert.ok(row,'Child row exists: '+name);
 buttonIn(row,'Открыть профиль').click();await settle();
}
function deletionSteps(parent,name){parent.elements['participant-delete-next'].click();parent.elements['participant-delete-name'].value=name;parent.elements['participant-delete-name'].oninput();}
async function confirmDeletion(parent,name){deletionSteps(parent,name);await parent.elements['participant-confirm'].click();await settle();}

test('deletion: rename and cancel preserve data; permanent delete cleans all pages, devices, queues and import links',async()=>{
 const back=backend(),family='parent-uid',child='child-1',uid='anonymous-uid-123456789012345';
 const path=`families/${family}/children/${child}`,wallet=model.addReward(model.emptyWallet(),'words',core.courseEntries[0].id);
 back.docs.set(path,{name:'Алия',wallet,activity:true});back.docs.set(path+'/results/m1-l1',{signature:'test'});
 back.docs.set(path+'/preparation/words_m1-r001',{kind:'words',entry:'m1-r001',known:true,accessVersion:0});
 back.docs.set(path+'/learningHistory/h-example',{version:1});back.docs.set(path+'/historyMeta/current',{version:1});
 back.docs.set(path+'/awardHistory/words_m1-r001',{version:1});
 for(let i=0;i<205;i++)back.docs.set(path+'/exchanges/'+i,{amount:1});
 back.docs.set('devices/'+uid,{family,child});back.docs.set(`families/${family}/imports/fingerprint`,{child,createdAt:'date'});
 const other={name:'Другой ребёнок',wallet:model.emptyWallet(),activity:false};back.docs.set(`families/${family}/children/other`,other);
 back.docs.set('families/other-family/children/child-1',other);
 const local=storage();local.setItem(`slovarium.pending:old:${family}:${child}:v9`,'obsolete');local.setItem(`slovarium.pending:old:${family}:other`,'keep');local.setItem(`slovarium.pending:old:other-family:${child}`,'keep');
 const parent=await session(back,{uid:family,isAnonymous:false},{local}),kid=await session(back,{uid,isAnonymous:true});
 kid.context.navigator.onLine=false;kid.active.wallet.reward('sentences',core.courseEntries[0].id);
 await openChild(parent,'Алия');buttonIn(parent.elements['child-profile-actions'],'Изменить имя').click();parent.elements['participant-name'].value='  Әлия  ';
 await parent.elements['participant-rename-form'].onsubmit({preventDefault(){}});await settle();assert.equal(back.docs.get(path).name,'Әлия');assert.deepEqual(back.docs.get(path).wallet,model.migrateWallet(wallet));
 buttonIn(parent.elements['child-profile-actions'],'Удалить ребёнка').click();parent.elements['participant-cancel'].click();await parent.elements['participant-confirm'].click();assert.ok(back.docs.has(path));
 buttonIn(parent.elements['child-profile-actions'],'Удалить ребёнка').click();await confirmDeletion(parent,'Әлия');
 assert.equal(back.docs.has(path),false);assert.ok(![...back.docs.keys()].some(k=>k.startsWith(path+'/')));
 assert.deepEqual(back.docs.get('devices/'+uid),{family:'',child:''});assert.deepEqual(back.docs.get(`families/${family}/imports/fingerprint`),{used:true});
 assert.deepEqual(back.docs.get(`families/${family}/children/other`),other);assert.deepEqual(back.docs.get('families/other-family/children/child-1'),other);
 assert.equal(kid.active.wallet.blocked,true);assert.ok(![...kid.local.map.keys()].some(k=>model.profileQueueKey(k,family,child)));
 assert.ok(![...local.map.keys()].some(k=>model.profileQueueKey(k,family,child)));assert.equal(local.map.size,2);
 kid.context.navigator.onLine=true;kid.events.online();await settle();assert.equal(back.docs.has(path),false);
 assert.ok(back.controls.batch>=4);assert.equal(parent.elements['archived-children'].children.length,0);
});
test('deletion: deleting the open and last child closes the exercise without interrupting cleanup; same name creates a fresh ID',async()=>{
 const back=backend(),family='parent-uid',child='child-1',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'Алия',wallet:model.addReward(model.emptyWallet(),'words',core.courseEntries[0].id),activity:true});back.docs.set(path+'/results/m1-l1',{signature:'test'});
 const selection=storage();selection.setItem('slovarium.selectedChild',child);
 const parent=await session(back,{uid:family,isAnonymous:false},{session:selection}),oldWallet=parent.active.wallet;
 await openChild(parent,'Алия');buttonIn(parent.elements['child-profile-actions'],'Удалить ребёнка').click();await confirmDeletion(parent,'Алия');
 assert.equal(oldWallet.blocked,true);assert.equal(await oldWallet.exchange(10),false);assert.equal(parent.context.reloads,0);assert.equal(selection.getItem('slovarium.selectedChild'),null);
 assert.equal(back.docs.has(path),false);assert.equal(parent.elements['participants-empty'].hidden,false);assert.equal(parent.elements['home'].hidden,true);
 back.docs.set('devices/new-device-123456789012345',{family:'',child:''});parent.elements['child-device-code'].value='new-device-123456789012345';
 parent.elements['child-name'].value='Алия';parent.elements['child-create-form'].onsubmit({preventDefault(){}});await settle();
 const childDocs=[...back.docs.entries()].filter(([k])=>k.startsWith(`families/${family}/children/`));assert.equal(childDocs.length,1);assert.notEqual(childDocs[0][0],path);assert.equal(model.balance(childDocs[0][1].wallet),0);
});
test('deletion: offline confirmation does nothing; partial failure stays locked and can resume after a fresh session',async()=>{
 const back=backend(),family='parent-uid',child='child-1',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'Алия',wallet:model.emptyWallet(),activity:false});back.docs.set(path+'/results/m1-l1',{signature:'test'});back.docs.set(path+'/exchanges/0',{amount:1});
 const parent=await session(back,{uid:family,isAnonymous:false});parent.context.navigator.onLine=false;
 await openChild(parent,'Алия');buttonIn(parent.elements['child-profile-actions'],'Удалить ребёнка').click();deletionSteps(parent,'Алия');await parent.elements['participant-confirm'].click();assert.equal(back.docs.get(path).deleting,undefined);
 parent.context.navigator.onLine=true;back.controls.failBatchAt=2;await parent.elements['participant-confirm'].click();await settle();
 assert.equal(back.docs.get(path).deleting,true);assert.equal(back.docs.get(path).accessVersion,1);assert.equal(back.docs.has(path+'/results/m1-l1'),false);assert.equal(back.docs.has(path+'/exchanges/0'),true);
 assert.match(parent.elements['account-status'].textContent,/не завершено/);assert.equal(parent.elements['family-children'].children.length,0);
 const afterRefresh=await session(back,{uid:family,isAnonymous:false});assert.equal(afterRefresh.active,undefined);
 back.controls.failBatchAt=0;await openChild(afterRefresh,'Алия','deleting-children');buttonIn(afterRefresh.elements['child-profile-actions'],'Продолжить удаление').click();await confirmDeletion(afterRefresh,'Алия');assert.equal(back.docs.has(path),false);assert.equal(afterRefresh.elements['deleting-children'].children.length,0);
});
test('deletion: archived profiles delete permanently; repeated workers do not touch a rebound device or another profile',async()=>{
 const back=backend(),family='parent-uid',child='child-1',path=`families/${family}/children/${child}`,uid='anonymous-uid-123456789012345';
 back.docs.set(path,{name:'Алия',wallet:model.emptyWallet(),activity:false,archived:true,accessVersion:3});
 const other={name:'Другой',wallet:model.emptyWallet(),activity:false};back.docs.set(`families/${family}/children/other`,other);back.docs.set('devices/'+uid,{family,child,accessVersion:3});
 back.controls.onQuery=(ref,snap)=>{if(ref.path==='devices'&&snap.docs.length){back.docs.set('devices/'+uid,{family,child:'other',accessVersion:0});back.controls.onQuery=null;}};
 const first=await session(back,{uid:family,isAnonymous:false}),second=await session(back,{uid:family,isAnonymous:false});
 await openChild(first,'Алия','archived-children');await openChild(second,'Алия','archived-children');buttonIn(first.elements['child-profile-actions'],'Удалить ребёнка').click();buttonIn(second.elements['child-profile-actions'],'Удалить ребёнка').click();deletionSteps(first,'Алия');deletionSteps(second,'Алия');
 await Promise.all([first.elements['participant-confirm'].click(),second.elements['participant-confirm'].click()]);await settle();
 assert.equal(back.docs.has(path),false);assert.deepEqual(back.docs.get('devices/'+uid),{family,child:'other',accessVersion:0});assert.deepEqual(back.docs.get(`families/${family}/children/other`),other);
 assert.equal(buttonIn(first.elements['archived-children'],'Вернуть в участники'),undefined);
});
test('deletion: child cannot start cleanup even if a parent confirmation is forced',async()=>{
 const back=backend(),family='parent-uid',child='child-1',uid='anonymous-uid-123456789012345',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'Алия',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 const kid=await session(back,{uid,isAnonymous:true});await kid.elements['participant-confirm'].click();assert.ok(back.docs.has(path));assert.equal(back.docs.get(path).deleting,undefined);
});

test('oral readiness: waiting after confirmation, stale clicks, rejected write, lost acknowledgement and F5 preserve access',async()=>{
 const back=backend(),family='ready-parent',child='ready-child',uid='ready-anonymous-device-123456',path=`families/${family}/children/${child}`,live=path+'/checkLive/current';
 back.docs.set(path,{name:'Тест',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 back.docs.set(live,{session:'ready-check',status:'waiting',step:0,total:10,ready:false,prompt:'house',from:'en',to:'kk',word:1});
 const first=await session(back,{uid,isAnonymous:true}),second=await session(back,{uid,isAnonymous:true});
 const start=s=>s.elements['check-current'].children.find(e=>e.textContent==='Начать');
 const button=start(first),stale=start(second);assert.ok(button);assert.ok(stale);
 back.controls.onCommit=writes=>{if(writes.some(([ref])=>ref.path===live))throw Object.assign(Error('Rejected ready write'),{code:'permission-denied'});};
 await button.click();await settle();
 assert.equal(first.active.disposed,undefined);assert.equal(first.elements['profile-button'].textContent,'Тест');assert.equal(back.docs.get(live).ready,false);assert.ok(start(first));
 assert.match(first.elements['check-status'].textContent,/Не удалось сохранить действие/);
 let readyWrites=0;back.controls.onCommit=writes=>{for(const [ref,value]of writes)if(ref.path===live){assert.equal(back.docs.get(live).ready,false,'repeat must not write ready again');assert.equal(value.ready,true);readyWrites++;}};
 back.controls.loseNextAck=true;await start(first).click();await settle();
 assert.equal(back.docs.get(live).ready,true);assert.equal(start(first),undefined);assert.match(first.elements['check-current'].children[0].textContent,/Ждём начала/);
 await stale.click();await settle();assert.equal(readyWrites,1);assert.equal(second.active.disposed,undefined);assert.equal(start(second),undefined);
 const fresh=await session(back,{uid,isAnonymous:true},{local:first.local});assert.equal(start(fresh),undefined);assert.match(fresh.elements['check-current'].children[0].textContent,/Ждём начала/);
 back.docs.set(live,{...back.docs.get(live),session:'new-invitation',ready:false});back.notify();await settle();await stale.click();await settle();assert.equal(back.docs.get(live).ready,false);assert.match(second.elements['check-status'].textContent,/Приглашение изменилось/);
 back.docs.set(path,{...back.docs.get(path),archived:true,accessVersion:1});back.notify();await settle();assert.equal(fresh.active.disposed,true);assert.equal(fresh.elements['profile-button'].textContent,'Доступ отключён');
});

test('oral: two independent sessions, invitation, readiness, duplicate grade, F5, offline, history and profile cleanup',async()=>{
 const back=backend(),family='oral-parent',child='oral-child',uid='oral-anonymous-device-123456';
 back.docs.set(`families/${family}/children/${child}`,{name:'Әлия',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 back.docs.set(`families/${family}/children/${child}/results/m1-l1`,{signature:core.courseLessons['m1-l1'].signature,cards:{firstTryCorrect:20,errors:0,total:20}});
 const parent=await session(back,{uid:family,isAnonymous:false},{session:(()=>{const s=storage();s.setItem('slovarium.selectedChild',child);return s;})()}),kid=await session(back,{uid,isAnonymous:true});
 const e=parent.elements;e['check-topic'].value='1';e['check-count'].value='5';e['check-language'].value='en';
 e['check-form'].onsubmit({preventDefault(){}});await settle();
 const live=`families/${family}/children/${child}/checkLive/current`,state=()=>back.docs.get(live);
 assert.equal(state().status,'waiting');assert.equal(state().total,10);assert.equal(state().answer,undefined);
 const click=async(s,label)=>{const b=s.elements['check-current'].children.find(e=>e.textContent===label);assert.ok(b,label);await b.click();await settle();};
 await click(kid,'Начать');assert.equal(state().ready,true);await click(parent,'Начать проверку');assert.equal(state().status,'active');
 const grade=e['check-current'].children.find(e=>e.textContent==='Подтвердил');grade.click();grade.click();await settle();assert.equal(state().step,1);
 const secondParent=await session(back,{uid:family,isAnonymous:false},{session:parent.sessionStore});
 const b1=e['check-current'].children.find(e=>e.textContent==='Подтвердил'),b2=secondParent.elements['check-current'].children.find(e=>e.textContent==='Подтвердил');
 await Promise.all([b1.click(),b2.click()]);await settle();assert.equal(state().step,2);
 const fresh=await session(back,{uid,isAnonymous:true});assert.equal(fresh.elements['check-current'].children[1].textContent,state().prompt);
 parent.context.navigator.onLine=false;parent.events.offline();await click(parent,'Подтвердил');assert.equal(state().step,2);
 parent.context.navigator.onLine=true;parent.events.online();await settle();
 for(let i=2;i<10;i++)await click(parent,i===2?'Не подтвердил':'Подтвердил');
 assert.equal(state().status,'completed');const saved=[...back.docs.entries()].find(([p])=>p.includes('/checks/'))[1];assert.equal(saved.grades.length,10);assert.ok(Number.isSafeInteger(saved.completedAt));
 const difficult=saved.tasks[2].entry,reviewPath=`families/${family}/children/${child}/review/words_${difficult}`;assert.ok(back.docs.has(reviewPath));assert.equal(back.docs.get(reviewPath).reasons[0],'oral');assert.equal(back.docs.get(reviewPath).failures,1);
 assert.ok(e['check-report'].children.some(e=>e.textContent==='Не подтвердил: 1'));
 assert.equal(back.docs.get(`families/${family}/children/${child}`).wallet.returned,0);assert.equal(back.docs.get(`families/${family}/children/${child}`).wallet.words.length,0);
 await openChild(parent,'Әлия');buttonIn(e['child-profile-actions'],'Удалить ребёнка').click();await confirmDeletion(parent,'Әлия');
 assert.ok(![...back.docs.keys()].some(p=>p.startsWith(`families/${family}/children/${child}/`)));
});

test('one form: invalid, missing, bound and offline codes never create a profile; double submit links once',async()=>{
 const back=backend(),family='parent-uid',uid='free-device-123456789012345';
 const parent=await session(back,{uid:family,isAnonymous:false});
 const form=parent.elements['child-create-form'],name=parent.elements['child-name'],code=parent.elements['child-device-code'];
 const submit=()=>form.onsubmit({preventDefault(){}});
 const profiles=()=>[...back.docs.keys()].filter(k=>k.startsWith(`families/${family}/children/`));
 name.value='Әлия';code.value='bad';submit();await settle();assert.equal(profiles().length,0);assert.equal(name.value,'Әлия');
 code.value=uid;submit();await settle();assert.equal(profiles().length,0);assert.match(parent.elements['account-status'].textContent,/Код не найден/);
 back.docs.set('devices/'+uid,{family:'',child:''});parent.context.navigator.onLine=false;submit();await settle();assert.equal(profiles().length,0);assert.equal(code.value,uid);
 parent.context.navigator.onLine=true;submit();submit();await settle();
 assert.equal(profiles().length,1);const id=profiles()[0].split('/').at(-1);
 assert.equal(back.docs.get('devices/'+uid).child,id);assert.equal(back.docs.get(profiles()[0]).name,'Әлия');assert.equal(name.value,'');assert.equal(code.value,'');assert.equal(parent.elements['child-connect-submit'].disabled,false);
 name.value='Другой ребёнок';code.value=uid;submit();await settle();assert.equal(profiles().length,1);assert.equal(name.value,'Другой ребёнок');assert.equal(back.docs.get('devices/'+uid).child,id);
 const other='other-device-123456789012345';back.docs.set('devices/'+other,{family:'other-family',child:'foreign'});code.value=other;submit();await settle();assert.equal(profiles().length,1);assert.equal(back.docs.get('devices/'+other).child,'foreign');
});
test('one form: lost server acknowledgement survives reload and retries the same profile',async()=>{
 const back=backend(),family='parent-uid',uid='retry-device-123456789012345',local=storage();
 back.docs.set('devices/'+uid,{family:'',child:''});
 const first=await session(back,{uid:family,isAnonymous:false},{local});
 first.elements['child-name'].value='Әлия';first.elements['child-device-code'].value=uid;back.controls.loseNextAck=true;
 first.elements['child-create-form'].onsubmit({preventDefault(){}});await settle();
 assert.equal(first.elements['child-name'].value,'Әлия');assert.ok(local.getItem('slovarium.connectChild:'+family));
 const id=back.docs.get('devices/'+uid).child;
 const retry=await session(back,{uid:family,isAnonymous:false},{local});retry.elements['child-name'].value='Әлия';retry.elements['child-device-code'].value=uid;
 retry.elements['child-create-form'].onsubmit({preventDefault(){}});await settle();
 assert.equal([...back.docs.keys()].filter(k=>k.startsWith(`families/${family}/children/`)).length,1);assert.equal(back.docs.get('devices/'+uid).child,id);assert.equal(retry.elements['child-name'].value,'');assert.equal(local.getItem('slovarium.connectChild:'+family),null);
});
test('one form: two parents racing for one code create one child and cannot move a bound device',async()=>{
 const back=backend(),family='parent-uid',uid='race-device-123456789012345';back.docs.set('devices/'+uid,{family:'',child:''});
 const a=await session(back,{uid:family,isAnonymous:false}),b=await session(back,{uid:family,isAnonymous:false});
 for(const parent of [a,b]){parent.elements['child-name'].value='Әлия';parent.elements['child-device-code'].value=uid;parent.elements['child-create-form'].onsubmit({preventDefault(){}});}
 await settle();const docs=[...back.docs.keys()].filter(k=>k.startsWith(`families/${family}/children/`));assert.equal(docs.length,1);assert.equal(back.docs.get('devices/'+uid).child,docs[0].split('/').at(-1));
 const other='other-child';back.docs.set(`families/${family}/children/${other}`,{name:'Другой',wallet:model.emptyWallet(),activity:false});
 const selected=storage();selected.setItem('slovarium.selectedChild',other);const c=await session(back,{uid:family,isAnonymous:false},{session:selected});
 c.elements['device-input'].value=uid;c.elements['device-pair-form'].onsubmit({preventDefault(){}});await settle();assert.notEqual(back.docs.get('devices/'+uid).child,other);
});

test('compact cabinet and profile: no tools under list, no reload on switching, correct header and old game disabled',async()=>{
 const back=backend(),family='parent-uid';
 for(const [id,name,words] of [['one','Әлия',['m1-r001']],['two','Яссауи',[]]])back.docs.set(`families/${family}/children/${id}`,{name,wallet:{...model.emptyWallet(),words},activity:false});
 const parent=await session(back,{uid:family,isAnonymous:false,displayName:'Гани'}),e=parent.elements;
 assert.equal(e['profile-button'].textContent,'Гани');assert.equal(e['header-balance'].hidden,true);assert.equal(e['profile-tools'].hidden,true);assert.equal(e['oral-check'].hidden,true);
 for(const row of e['family-children'].children){assert.equal(row.children.length,2);assert.equal(row.children[1].textContent,'Открыть профиль');assert.equal(buttonIn(row,'Удалить ребёнка'),undefined);}
 await openChild(parent,'Әлия');const first=parent.active;
 assert.equal(e['child-profile-view'].hidden,false);assert.equal(e['settings-view'].hidden,true);assert.equal(e['child-profile-title'].textContent,'Әлия');assert.equal(e['profile-button'].textContent,'Әлия');assert.equal(e['balance-short'].textContent,'10 $lovari');assert.equal(e['profile-tools'].hidden,false);
 e['profile-cabinet-return'].click();assert.equal(e['child-profile-view'].hidden,true);assert.equal(e['settings-view'].hidden,false);assert.equal(e['profile-tools'].hidden,true);assert.equal(e['oral-check'].hidden,true);assert.equal(e['profile-button'].textContent,'Гани');assert.equal(e['header-balance'].hidden,true);
 await openChild(parent,'Яссауи');assert.equal(parent.context.reloads,0);assert.equal(first.disposed,true);assert.equal(first.wallet.blocked,true);assert.equal(e['child-profile-title'].textContent,'Яссауи');assert.equal(e['profile-button'].textContent,'Яссауи');assert.equal(e['balance-short'].textContent,'0 $lovari');
 first.wallet.reward('words','m1-r002');first.progress.record('m1-l1','cards',{total:20,firstTryCorrect:20,errors:0});await settle();assert.equal(back.docs.get(`families/${family}/children/two`).wallet.words.length,0);assert.equal(back.docs.has(`families/${family}/children/two/results/m1-l1`),false);
 back.notify();await settle();assert.equal(e['child-profile-view'].hidden,false);
 e['profile-cabinet-return'].click();back.notify();await settle();assert.equal(e['settings-view'].hidden,false);assert.equal(e['profile-tools'].hidden,true);assert.equal(e['header-balance'].hidden,true);
});
test('deletion guard: first click, wrong name, cancellation, switching and remote rename never delete',async()=>{
 const back=backend(),family='parent-uid';for(const [id,name] of [['one','Әлия'],['two','Яссауи']])back.docs.set(`families/${family}/children/${id}`,{name,wallet:model.emptyWallet(),activity:false});
 const parent=await session(back,{uid:family,isAnonymous:false}),e=parent.elements;
 await openChild(parent,'Әлия');buttonIn(e['child-profile-actions'],'Удалить ребёнка').click();assert.equal(e['participant-confirmation'].hidden,false);assert.equal(e['participant-confirm'].hidden,true);await e['participant-confirm'].onclick();assert.ok(back.docs.has(`families/${family}/children/one`));
 e['participant-delete-next'].click();e['participant-delete-name'].value='Алия';e['participant-delete-name'].oninput();assert.equal(e['participant-confirm'].disabled,true);await e['participant-confirm'].onclick();assert.ok(back.docs.has(`families/${family}/children/one`));
 e['participant-cancel'].click();assert.equal(e['participant-delete-name'].value,'');assert.equal(e['participant-confirmation'].hidden,true);
 buttonIn(e['child-profile-actions'],'Удалить ребёнка').click();deletionSteps(parent,'Әлия');assert.equal(e['participant-confirm'].disabled,false);
 e['profile-cabinet-return'].click();await openChild(parent,'Яссауи');await e['participant-confirm'].onclick();assert.equal(e['participant-confirmation'].hidden,true);assert.ok(back.docs.has(`families/${family}/children/one`));assert.ok(back.docs.has(`families/${family}/children/two`));
 buttonIn(e['child-profile-actions'],'Удалить ребёнка').click();deletionSteps(parent,'Яссауи');back.docs.get(`families/${family}/children/two`).name='Новое имя';back.notify();await settle();await e['participant-confirm'].onclick();assert.ok(back.docs.has(`families/${family}/children/two`));assert.equal(e['participant-confirmation'].hidden,true);
});

test('switching child during exchange keeps the transaction on its original profile',async()=>{
 const back=backend(),family='parent-uid';
 for(const [id,name] of [['one','Әлия'],['two','Яссауи']])back.docs.set(`families/${family}/children/${id}`,{name,wallet:model.addReward(model.emptyWallet(),'words','m1-r001'),activity:true});
 const parent=await session(back,{uid:family,isAnonymous:false});await openChild(parent,'Әлия');const first=parent.active;
 const exchange=first.wallet.exchange(10);parent.elements['profile-cabinet-return'].click();await openChild(parent,'Яссауи');await exchange;await settle();
 assert.equal(model.balance(back.docs.get(`families/${family}/children/one`).wallet),0);assert.equal(model.balance(back.docs.get(`families/${family}/children/two`).wallet),10);assert.equal(parent.context.reloads,0);
});

test('switching child cancels an unfinished backup preview instead of importing into the next child',async()=>{
 const back=backend(),family='parent-uid';for(const [id,name] of [['one','Әлия'],['two','Яссауи']])back.docs.set(`families/${family}/children/${id}`,{name,wallet:model.emptyWallet(),activity:false});
 const parent=await session(back,{uid:family,isAnonymous:false});await openChild(parent,'Әлия');let finish;
 const file={size:100,text:()=>new Promise(resolve=>{finish=resolve;})};parent.elements['import-file'].files=[file];const read=parent.elements['import-file'].onchange();
 parent.elements['profile-cabinet-return'].click();await openChild(parent,'Яссауи');finish(JSON.stringify({format:'slovarium-backup',version:1,wallet:model.emptyWallet(),course:{version:2,results:{}}}));await read;
 assert.equal(parent.elements['import-preview'].hidden,true);await parent.elements['import-confirm'].onclick();await settle();assert.equal(back.docs.get(`families/${family}/children/two`).imported,undefined);
});

test('parent profile is observation-only: no learning action, no answer recording or educational rewards',async()=>{
 const back=backend(),family='parent-uid',child='one',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'Әлия',wallet:model.emptyWallet(),activity:false});
 const parent=await session(back,{uid:family,isAnonymous:false,displayName:'Гани'});await openChild(parent,'Әлия');
 assert.equal(buttonIn(parent.elements['child-profile-actions'],'Учиться'),undefined);assert.equal(parent.elements['app-nav'].hidden,true);
 parent.context.window.SlovariumUI.open('learning');assert.equal(parent.elements.learning.hidden,true);assert.equal(parent.elements['child-profile-view'].hidden,false);
 parent.active.wallet.reward('words','m1-r001');parent.active.progress.record('m1-l1','cards',{total:20,firstTryCorrect:20,errors:0});await settle();
 assert.equal(back.docs.get(path).wallet.words.length,0);assert.equal(back.docs.has(path+'/results/m1-l1'),false);
 buttonIn(parent.elements['child-profile-actions'],'Прогресс').click();assert.equal(parent.elements['progress-view'].hidden,false);
});

test('preparation marks: offline queue, two devices, separate records, loss of acknowledgement and parent read-only',async()=>{
 const back=backend(),family='parent-uid',child='child-1',path=`families/${family}/children/${child}`,uid='anonymous-uid-123456789012345';back.docs.set(path,{name:'Әлия',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 const a=await session(back,{uid,isAnonymous:true}),b=await session(back,{uid,isAnonymous:true});
 a.context.navigator.onLine=false;a.active.preparation.set('words','m1-r001',true);assert.match(a.active.preparation.message,/Нет сети/);assert.equal(back.docs.has(path+'/preparation/words_m1-r001'),false);
 b.active.preparation.set('sentences','m1-r002',true);await settle();a.context.navigator.onLine=true;a.events.online();await settle();
 assert.equal(a.active.preparation.getKnown('sentences','m1-r002'),true);assert.equal(b.active.preparation.getKnown('words','m1-r001'),true);assert.equal(back.docs.get(path).wallet.words.length,0);assert.equal(back.docs.get(path).activity,false);
 back.controls.loseNextAck=true;a.active.preparation.set('words','m1-r001',false);await settle();assert.match(a.active.preparation.message,/ожидают/);a.events.online();await settle();assert.equal(back.docs.get(path+'/preparation/words_m1-r001').known,false);
 const parent=await session(back,{uid:family,isAnonymous:false});await openChild(parent,'Әлия');assert.equal(parent.active.preparation.getKnown('sentences','m1-r002'),true);parent.active.preparation.set('sentences','m1-r002',false);await settle();assert.equal(back.docs.get(path+'/preparation/sentences_m1-r002').known,true);
});
test('preparation queues survive F5, reject invalid entries and cannot be sent after access revocation',async()=>{
 const back=backend(),family='parent-uid',child='child-1',path=`families/${family}/children/${child}`,uid='anonymous-uid-123456789012345',local=storage();back.docs.set(path,{name:'Әлия',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 const a=await session(back,{uid,isAnonymous:true},{local});a.context.navigator.onLine=false;a.active.preparation.set('words','fake',true);a.active.preparation.set('words','m1-r001',true);
 const reload=await session(back,{uid,isAnonymous:true},{local});await settle();assert.equal(back.docs.get(path+'/preparation/words_m1-r001').known,true);assert.equal(back.docs.has(path+'/preparation/words_fake'),false);
 reload.context.navigator.onLine=false;reload.active.preparation.set('sentences','m1-r001',true);back.docs.set(path,{...back.docs.get(path),archived:true,accessVersion:1});back.notify();await settle();reload.context.navigator.onLine=true;reload.events.online();await settle();assert.equal(back.docs.has(path+'/preparation/sentences_m1-r001'),false);
});

test('review: independent devices, one success per session, lost acknowledgement, F5 queue, stale cycle and revocation',async()=>{
 const R=require('../review.js'),back=backend(),family='review-parent',child='child',uid='review-device-123456789012345',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'Әлия',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 const a=await session(back,{uid,isAnonymous:true}),b=await session(back,{uid,isAnonymous:true});
 const event=(ss,type='bad',reason='error',cycle='')=>R.event('words','m1-r001',ss,type,reason,cycle);
 a.active.review.send(event('initial'));await settle();const cycle=back.docs.get(path+'/review/words_m1-r001').cycle;
 await Promise.all([a.active.review.send(event('one','ok','success',cycle)),b.active.review.send(event('one','ok','success',cycle))]);await settle();assert.equal(back.docs.get(path+'/review/words_m1-r001').successes.length,1);
 back.controls.loseNextAck=true;b.active.review.send(event('two','ok','success',cycle));await settle();assert.equal(back.docs.get(path+'/review/words_m1-r001').successes.length,2);assert.match(b.active.review.message,/ожидает/);b.events.online();await settle();assert.equal(back.docs.get(path+'/review/words_m1-r001').successes.length,2);
 a.context.navigator.onLine=false;a.active.review.send(event('late','ok','success',cycle));b.active.review.send(event('newbad'));await settle();a.context.navigator.onLine=true;a.events.online();await settle();assert.equal(back.docs.get(path+'/review/words_m1-r001').successes.length,0);
 a.context.navigator.onLine=false;a.active.review.send(R.event('sentences','m1-r002','offline','bad','help'));const reload=await session(back,{uid,isAnonymous:true},{local:a.local});await settle();assert.ok(back.docs.has(path+'/review/sentences_m1-r002'));
 assert.equal(model.balance(back.docs.get(path).wallet),0);assert.equal(back.docs.has(path+'/results/m1-l1'),false);
 const parent=await session(back,{uid:family,isAnonymous:false});await openChild(parent,'Әлия');assert.equal(parent.active.review.send(event('forged','ok','success',cycle)),false);
 const old=reload.active.review;reload.context.navigator.onLine=false;old.send(R.event('words','m1-r003','revoked','bad','error'));back.docs.set(path,{...back.docs.get(path),archived:true,accessVersion:1});back.notify();await settle();reload.context.navigator.onLine=true;reload.events.online();await settle();assert.equal(back.docs.has(path+'/review/words_m1-r003'),false);assert.equal(old.send(event('after')),false);
});

test('review journal: draining events arriving during flush, oral recovery after F5, no legacy migration and full deletion',async()=>{
 const R=require('../review.js'),back=backend(),family='review-oral-parent',child='child',uid='review-oral-device-1234567890',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'Әлия',wallet:model.emptyWallet(),activity:false});back.docs.set('devices/'+uid,{family,child});
 const a=await session(back,{uid,isAnonymous:true});for(let i=0;i<12;i++)a.active.review.send(R.event('words',core.courseEntries[i].id,'burst','bad','error'));await settle();assert.equal([...back.docs.keys()].filter(p=>p.startsWith(path+'/review/')).length,12);assert.doesNotMatch(a.active.review.message,/ожидает/);
 back.docs.set(path+'/checks/current-v019',{id:'current-v019',topic:'test',createdAt:'2026-11-28',reviewVersion:1,status:'completed',step:2,tasks:[{entry:'m1-r020'},{entry:'m1-r021'}],grades:[1,2]});
 back.docs.set(path+'/checks/legacy',{id:'legacy',topic:'test',createdAt:'2026-11-27',status:'completed',step:1,tasks:[{entry:'m1-r022'}],grades:[2]});
 const selected=storage();selected.setItem('slovarium.selectedChild',child);const parent=await session(back,{uid:family,isAnonymous:false},{session:selected});await settle();assert.equal(back.docs.get(path+'/review/words_m1-r020').failures,1);assert.equal(back.docs.get(path+'/review/words_m1-r021').failures,1);assert.equal(back.docs.has(path+'/review/words_m1-r022'),false);
 const reload=await session(back,{uid:family,isAnonymous:false},{session:selected});await settle();assert.equal(back.docs.get(path+'/review/words_m1-r020').failures,1);
 await openChild(reload,'Әлия');buttonIn(reload.elements['child-profile-actions'],'Удалить ребёнка').click();await confirmDeletion(reload,'Әлия');assert.ok(![...back.docs.keys()].some(p=>p.startsWith(path+'/')));
});

test('checkpoint cloud: concurrent clean attempts grant one bonus, offline finish waits for server',async()=>{
 const C=require('../checkpoint.js'),back=backend(),family='cp-parent',child='cp-child',uid='cp-device',path=`families/${family}/children/${child}`;
 back.docs.set(path,{name:'Әлия',wallet:model.emptyWallet(),activity:true,checkpointAccess:C.freshAccess()});back.docs.set('devices/'+uid,{family,child});
 const results=Object.fromEntries(Object.values(core.courseLessons).filter(l=>l.module===1).map(l=>[l.id,{signature:l.signature,cards:{},sentences:{format:2}}]));
 const first=await session(back,{uid,isAnonymous:true}),second=await session(back,{uid,isAnonymous:true});
 for(const s of [first,second]){s.context.navigator.onLine=false;const plan=C.makePlan(1,core.courseEntries,{}),id=s.active.checkpoint.create(1,plan,results);assert.ok(id);for(let step=0;step<40;step++)assert.ok(s.active.checkpoint.record(id,{step,kind:step<20?'words':'sentences',entry:step<20?plan.wordIds[step]:plan.sentenceIds[step-20],clean:true,errors:0,helped:false,revealed:false}));assert.ok(s.active.checkpoint.complete(id));assert.equal(s.active.wallet.balance,0);assert.equal(s.active.checkpoint.access.unlocked,1);}
 for(const s of [first,second]){s.context.navigator.onLine=true;s.events.online();}for(let i=0;i<100;i++)await settle();
 assert.equal(back.docs.get(path).wallet.bonuses.length,1);assert.equal(back.docs.get(path).wallet.bonuses[0],1);assert.equal(back.docs.get(path).checkpointAccess.unlocked,2);assert.equal(first.active.wallet.balance,200);assert.equal(second.active.wallet.balance,200);
});

test('021 oral UI, one refund per word, debt, two-device retake, replay, stale generation and F5 archive',async()=>{
 const back=backend(),family='recovery-parent',child='recovery-child',uid='recovery-device-123456789012345',path=`families/${family}/children/${child}`,entry=core.courseEntries[0].id;
 let w=model.buyHint(model.addReward(model.emptyWallet(),'words',entry),entry,'kk',1);
 back.docs.set(path,{name:'Әлия',wallet:w,activity:true});back.docs.set('devices/'+uid,{family,child});
 const ss=storage();ss.setItem('slovarium.selectedChild',child);
 const parent=await session(back,{uid:family,isAnonymous:false},{session:ss}),kid=await session(back,{uid,isAnonymous:true});
 const oral=require('../oral-check'),tasks=oral.plan(core.courseEntries.slice(0,1),5,'en');
 await parent.active.recovery.create('assessment-one','Module 1',tasks);await settle();
 const click=async(s,text)=>{const b=s.elements['check-current'].children.find(x=>x.textContent===text);assert.ok(b,text);await b.onclick();await settle();};
 await click(kid,'Начать');await click(parent,'Начать проверку');
 await click(parent,'Не подтвердил');assert.equal(back.docs.get(path).wallet.returned,undefined);
 await click(parent,'Не подтвердил');await settle();
 w=back.docs.get(path).wallet;assert.equal(w.returned,10);assert.equal(model.withheld(w),5);assert.equal(model.balance(w),0);assert.equal(w.words.length,1);
 assert.equal(back.docs.get(path+'/rewardEvents/a_assessment-one_'+entry).returned,10);
 const s=back.docs.get(path+'/checks/assessment-one');parent.active.recovery.completed(s);await settle();assert.equal(back.docs.get(path).wallet.returned,10);
 const kid2=await session(back,{uid,isAnonymous:true});
 const start={kind:'words',entry,type:'start',source:'en',targets:['kk','ru']},stage=step=>({kind:'words',entry,type:'stage',step,clean:true});
 kid.active.recovery.observe(start);kid2.active.recovery.observe(start);
 kid.active.recovery.observe(stage(0));kid2.active.recovery.observe(stage(0));
 kid.context.navigator.onLine=false;kid.events.offline();kid.active.recovery.observe(stage(1));
 kid2.active.recovery.observe(stage(1));await settle();
 assert.equal(back.docs.get(path).wallet.restored,10);assert.equal(model.balance(back.docs.get(path).wallet),5);
 kid.context.navigator.onLine=true;kid.events.online();await settle();
 assert.equal(back.docs.get(path).wallet.restored,10);assert.equal(model.recoveryState(back.docs.get(path).wallet,entry).generation,2);
 const reopened=await session(back,{uid:family,isAnonymous:false},{session:ss});await settle();assert.equal(back.docs.get(path).wallet.returned,10);assert.equal(back.docs.get(path).wallet.restored,10);
 const archive=await reopened.active.recovery.archive();assert.ok(archive.checks['assessment-one']);assert.equal(Object.keys(archive.rewardEvents).length,2);
 await reopened.active.recovery.create('assessment-two','Module 1',tasks);await settle();
 const c=back.docs.get(path+'/checks/assessment-two');back.docs.set(path+'/checks/assessment-two',{...c,status:'completed',step:2,grades:[0,1]});back.notify();await settle();
 assert.equal(back.docs.get(path).wallet.returned,20);assert.equal(model.withheld(back.docs.get(path).wallet),5);
 kid.active.recovery.observe(start);kid.active.recovery.observe({kind:'words',entry,type:'bad',reason:'help'});kid.active.recovery.observe(stage(0));kid.active.recovery.observe(stage(1));await settle();assert.equal(back.docs.get(path).wallet.restored,10);
 back.controls.loseNextAck=true;kid.active.recovery.observe(start);kid.active.recovery.observe(stage(0));kid.active.recovery.observe(stage(1));await settle();kid.events.online();await settle();assert.equal(back.docs.get(path).wallet.restored,20);
 assert.equal(await kid.active.wallet.buyHint(entry,'kk',2),true);await settle();assert.equal(model.balance(back.docs.get(path).wallet),0);
 assert.equal(back.docs.get(path).wallet.words.length,1);assert.equal(back.docs.get(path).wallet.bonuses.length,0);
});

test('021 retake F5 aborts partial card, preserves queued finish, blocks revoked device and exchange race conserves debt',async()=>{
 const back=backend(),family='retake-parent',child='retake-child',uid='retake-device-123456789012345',path=`families/${family}/children/${child}`,entry=core.courseEntries[0].id;
 let w=model.addReward(model.emptyWallet(),'words',entry);w=model.assessWord(w,{entry,paid:true,generation:0},{id:'first',sequence:1},false,'a_first');
 back.docs.set(path,{name:'Демо',wallet:w,activity:true,oralSequence:1,lastOral:'first'});back.docs.set('devices/'+uid,{family,child});
 const a=await session(back,{uid,isAnonymous:true}),start={kind:'words',entry,type:'start',source:'en',targets:['kk','ru']},stage=step=>({kind:'words',entry,type:'stage',step,clean:true});
 a.active.recovery.observe(start);a.active.recovery.observe(stage(0));await settle();
 const partial=[...back.docs.entries()].find(([p])=>p.includes('/wordRetakes/'))[0];assert.equal(back.docs.get(partial).step,1);
 const b=await session(back,{uid,isAnonymous:true},{local:a.local});await settle();assert.equal(back.docs.get(partial).status,'aborted');assert.equal(back.docs.get(path).wallet.restored,0);
 b.active.recovery.observe(start);await settle();b.context.navigator.onLine=false;b.events.offline();b.active.recovery.observe(stage(0));b.active.recovery.observe(stage(1));
 const c=await session(back,{uid,isAnonymous:true},{local:b.local});await settle();assert.equal(back.docs.get(path).wallet.restored,10);assert.equal(c.active.wallet.balance,10);
 const ss=storage();ss.setItem('slovarium.selectedChild',child);const parent=await session(back,{uid:family,isAnonymous:false},{session:ss}),tasks=require('../oral-check').plan(core.courseEntries.slice(0,1),5,'en');
 await parent.active.recovery.create('race-refund','Module 1',tasks);await settle();
 const doc=back.docs.get(path+'/checks/race-refund'),finished={...doc,status:'completed',step:2,grades:[0,1]};back.docs.set(path+'/checks/race-refund',finished);
 await Promise.all([parent.active.wallet.exchange(10),parent.active.recovery.completed(finished)]);back.notify();await settle();
 w=back.docs.get(path).wallet;assert.equal(w.returned,20);assert.equal(w.restored,10);assert.equal(w.words.length,1);assert.equal(model.balance(w),0);assert.equal(model.withheld(w),w.spent);
 c.active.recovery.observe(start);await settle();c.context.navigator.onLine=false;c.events.offline();c.active.recovery.observe(stage(0));c.active.recovery.observe(stage(1));
 back.docs.set(path,{...back.docs.get(path),archived:true,accessVersion:1});back.notify();await settle();c.context.navigator.onLine=true;c.events.online();await settle();assert.equal(back.docs.get(path).wallet.restored,10);assert.equal(c.active.wallet.blocked,true);
});
