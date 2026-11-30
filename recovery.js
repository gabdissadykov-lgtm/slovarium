/* Versioned oral evidence and two-stage word retakes. No local balance is trusted. */
(function(root){
'use strict';
const langs=['en','kk','ru'];
const validOp=o=>Boolean(o&&/^[A-Za-z0-9-]{1,80}$/.test(o.id)&&(['finish','abort'].includes(o.type)||o.type==='answer'&&[0,1].includes(o.step)||o.type==='start'&&/^m[1-9]-r\d{3}$/.test(o.entry)&&Number.isSafeInteger(o.generation)&&o.generation>0&&langs.includes(o.source)&&Array.isArray(o.targets)&&o.targets.length===2&&new Set([o.source,...o.targets]).size===3&&o.targets.every(l=>langs.includes(l))));
function service({F,db,family,child,role,core,model,wallet,review,progress,expected,isCurrent,enqueue,setOpen=()=>{},onError,onChange}){
 const base=['families',family,'children',child],ref=(name,id)=>F.doc(db,...base,name,id),profile=F.doc(db,...base),listeners=new Set(),pending=new Map(),done=new Set();
 let stopped=false,processing=false,current=null;
 const api={events:{},checks:{},seen:false,confirmed:false,review:()=>review?.state||{},results:()=>progress.results,watch(fn){listeners.add(fn);return ()=>listeners.delete(fn);}};
 function emit(){for(const fn of listeners)fn();onChange();}
 async function create(id,topic,tasks){
  if(role!=='parent'||!isCurrent()||!navigator.onLine)throw Error('Для проверки нужны родитель и связь с сервером');
  const entries=[...new Set(tasks.map(t=>t.entry))];
  await F.runTransaction(db,async tx=>{
   const [p,live]=await Promise.all([tx.get(profile),tx.get(ref('checkLive','current'))]);if(!p.exists())throw Error('Профиль не найден');model.requireActive(p.data(),expected);
   if(live.exists()&&['waiting','active'].includes(live.data().status))throw Error('Сначала завершите текущую проверку');
   const sequence=(p.data().oralSequence||0)+1,w=p.data().wallet;
   if(w.version===1&&w.exchanges.length)throw Error('Дождитесь обновления кошелька и повторите.');
   const s={id,topic,tasks,entries,sequence,accessVersion:expected,reviewVersion:1,rewardVersion:1,createdAt:new Date().toISOString(),status:'waiting',step:0,grades:[]};
   for(let index=0;index<entries.length;index++){const entry=entries[index];tx.set(ref('oralItems',id+'_'+entry),{check:id,entry,index,sequence,generation:model.recoveryState(w,entry).generation,paid:w.words.includes(entry),accessVersion:expected});}
   tx.set(ref('checks',id),s);tx.set(ref('checkLive','current'),root.SlovariumOral.publicState(s));tx.update(profile,{oralSequence:sequence,lastOral:id});
  });
 }
 async function assess(s,entry){
  const id='a_'+s.id+'_'+entry;
  await F.runTransaction(db,async tx=>{
   const [p,previous,c,item]=await Promise.all([tx.get(profile),tx.get(ref('rewardEvents',id)),tx.get(ref('checks',s.id)),tx.get(ref('oralItems',s.id+'_'+entry))]);
   if(!p.exists())throw Error('Профиль не найден');model.requireActive(p.data(),expected);if(previous.exists())return;
   if(!c.exists()||!item.exists()||c.data().status!=='completed'||c.data().rewardVersion!==1)throw Error('Проверка ещё не завершена');
   const check={...c.data(),id:s.id},lock=item.data(),confirmed=check.grades[lock.index*2]===0&&check.grades[lock.index*2+1]===0;
   const w=p.data().wallet,next=model.assessWord(w,lock,check,confirmed,id);
   tx.set(ref('rewardEvents',id),{type:'assess',source:s.id,entry,generation:lock.generation,returned:next.returned-(w.returned||0),restored:0,accessVersion:expected,updatedAt:F.serverTimestamp()});
   tx.update(profile,{wallet:next,activity:true});
  });
 }
 async function process(){
  if(processing||stopped||!isCurrent()||role!=='parent'||!navigator.onLine)return;processing=true;
  try{for(const s of pending.values()){if(done.has(s.id))continue;for(const entry of s.entries){if(stopped||!isCurrent())return;await assess(s,entry);}done.add(s.id);}}
  catch(e){if(isCurrent())onError(e);}finally{processing=false;}
 }
 api.archive=async()=>{const names=role==='parent'?['checks','oralItems','rewardEvents','wordRetakes','wordRetakeAnswers']:['rewardEvents','wordRetakes','wordRetakeAnswers'];const out={};for(const name of names){const snap=await F.getDocsFromServer(F.collection(db,...base,name));out[name]=Object.fromEntries(snap.docs.map(d=>[d.id,d.data()]));}return out;};
 api.retry=process;
 api.create=create;
 api.completed=s=>{if(s.rewardVersion!==1||s.status!=='completed'||!Array.isArray(s.entries)||stopped)return;pending.set(s.id,s);api.checks[s.id]=s;emit();void process();};
 api.observe=e=>{
  if(role!=='child'||!isCurrent()||stopped||e.kind!=='words')return;
  if(e.type==='start'){
   if(current)enqueue({type:'abort',id:current.id});current=null;setOpen('');const r=model.recoveryState(wallet.state,e.entry);
   if(!api.confirmed||!r.revoked)return;
   const id=(root.crypto||crypto).randomUUID();current={id,entry:e.entry,generation:r.generation,step:0};setOpen(id);
   enqueue({type:'start',id,entry:e.entry,generation:r.generation,source:e.source,targets:e.targets});
  }else if(current&&current.entry===e.entry){
   if(e.type==='bad'){enqueue({type:'abort',id:current.id});current=null;setOpen('');}
   else if(e.type==='stage'&&e.clean&&e.step===current.step){enqueue({type:'answer',id:current.id,step:e.step});current.step++;if(current.step===2){enqueue({type:'finish',id:current.id});current=null;setOpen('');}}
  }
 };
 api.save=async op=>{
  if(!validOp(op))throw Error('Неверная пересдача');
  await F.runTransaction(db,async tx=>{
   const [p,snap]=await Promise.all([tx.get(profile),tx.get(ref('wordRetakes',op.id))]);if(!p.exists())throw Error('Профиль не найден');model.requireActive(p.data(),expected);
   const w=p.data().wallet;
   if(op.type==='start'){
    if(snap.exists())return;const r=model.recoveryState(w,op.entry);if(!r.revoked||r.generation!==op.generation)return;
    tx.set(ref('wordRetakes',op.id),{entry:op.entry,generation:op.generation,source:op.source,targets:op.targets,step:0,status:'active',accessVersion:expected,updatedAt:F.serverTimestamp()});return;
   }
   if(!snap.exists()||snap.data().status!=='active')return;const a=snap.data();
   if(op.type==='answer'){
    const ar=ref('wordRetakeAnswers',op.id+'_'+op.step),answer=await tx.get(ar);if(answer.exists())return;if(a.step!==op.step)return;
    tx.set(ar,{attempt:op.id,step:op.step,entry:a.entry,target:a.targets[op.step],clean:true,accessVersion:expected,updatedAt:F.serverTimestamp()});
    tx.update(ref('wordRetakes',op.id),{step:a.step+1,updatedAt:F.serverTimestamp()});return;
   }
   const state=model.recoveryState(w,a.entry),restore=op.type==='finish'&&a.step===2&&state.revoked&&state.generation===a.generation;
   if(restore){
    const id='r_'+op.id,event=await tx.get(ref('rewardEvents',id));if(event.exists())return;
    const next=model.restoreWord(w,a.entry,a.generation,id);
    tx.set(ref('rewardEvents',id),{type:'restore',source:op.id,entry:a.entry,generation:a.generation,returned:0,restored:10,accessVersion:expected,updatedAt:F.serverTimestamp()});tx.update(profile,{wallet:next,activity:true});
   }
   tx.update(ref('wordRetakes',op.id),{status:restore?'completed':'aborted',updatedAt:F.serverTimestamp()});
  });
 };
 const stop=F.onSnapshot(F.collection(db,...base,'rewardEvents'),{includeMetadataChanges:true},snap=>{if(stopped||!isCurrent())return;if(snap.metadata?.hasPendingWrites){api.seen=false;emit();return;}api.events=Object.fromEntries(snap.docs.map(d=>[d.id,d.data()]));api.seen=!snap.metadata?.fromCache&&!snap.metadata?.hasPendingWrites;emit();},e=>{if(isCurrent())onError(e);});
 const network=()=>{if(navigator.onLine)void process();};root.addEventListener('online',network);
 api.stop=()=>{stopped=true;current=null;stop();root.removeEventListener('online',network);listeners.clear();};
 return api;
}
const api={validOp,service};if(typeof module!=='undefined')module.exports=api;else root.SlovariumRecovery=api;
})(typeof window==='undefined'?globalThis:window);
