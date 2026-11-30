/* Module checkpoints: fixed plans, immutable outcomes, no per-item rewards. */
(function(root){
'use strict';
const key='slovarium.checkpoint.v1';
const freshAccess=()=>({version:1,legacy:false,unlocked:1,lastAttempt:''});
const accessOf=p=>p?.checkpointAccess||{version:1,legacy:true,unlocked:9,lastAttempt:''};
function validAccess(a){return a&&a.version===1&&typeof a.legacy==='boolean'&&Number.isInteger(a.unlocked)&&a.unlocked>=1&&a.unlocked<=9&&(!a.legacy||a.unlocked===9)&&typeof a.lastAttempt==='string';}
function available(access,module){return Number.isInteger(module)&&module>=1&&module<=9&&module<=access.unlocked;}
function shuffled(list,random=Math.random){const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function makePlan(module,entries,review,random=Math.random){
 const all=entries.filter(e=>e.moduleId===module),n=Math.min(20,all.length);if(!n)throw Error('Модуль не найден');
 function pick(kind){const R=root.SlovariumReview||(typeof require==='function'?require('./review.js'):null),priority=R?R.choose(review||{},entries,module,kind,n,random):[];return shuffled([...priority,...shuffled(all.filter(e=>!priority.includes(e.id)).map(e=>e.id),random)].slice(0,n),random);}
 return {wordIds:pick('words'),sentenceIds:pick('sentences'),sources:Array.from({length:n},()=>['en','kk','ru'][Math.floor(random()*3)]),reverse:Array.from({length:n},()=>random()<.5),russianPositions:shuffled(Array.from({length:n},(_,i)=>i),random).slice(0,Math.round(n*.2))};
}
function validPlan(plan,module,entries){
 const all=entries.filter(e=>e.moduleId===module).map(e=>e.id),n=Math.min(20,all.length),unique=(a,allow,count)=>Array.isArray(a)&&a.length===count&&new Set(a).size===a.length&&a.every(v=>allow.includes(v));
 return Boolean(n&&plan&&Object.keys(plan).length===5&&unique(plan.wordIds,all,n)&&unique(plan.sentenceIds,all,n)&&Array.isArray(plan.sources)&&plan.sources.length===n&&plan.sources.every(v=>['en','kk','ru'].includes(v))&&Array.isArray(plan.reverse)&&plan.reverse.length===n&&plan.reverse.every(v=>typeof v==='boolean')&&unique(plan.russianPositions,Array.from({length:n},(_,i)=>i),Math.round(n*.2)));
}
function eligible(results,lessons,module){const all=Object.values(lessons).filter(l=>l.module===module);return all.length>0&&all.every(l=>results[l.id]?.signature===l.signature&&results[l.id]?.cards&&results[l.id]?.sentences?.format===2);}
function begin(module,plan){return {version:1,module,plan,status:'active',step:0,cleanWords:0,cleanSentences:0,errors:0,helped:0,revealed:0};}
function total(a){return a.plan.wordIds.length+a.plan.sentenceIds.length;}
function validOutcome(e){return e&&typeof e.clean==='boolean'&&Number.isSafeInteger(e.errors)&&e.errors>=0&&e.errors<=1000000&&typeof e.helped==='boolean'&&typeof e.revealed==='boolean'&&(!e.clean||(e.errors===0&&!e.helped&&!e.revealed))&&(!e.revealed||e.helped);}
function answer(a,e){
 const words=e.step<a.plan.wordIds.length,kind=words?'words':'sentences',entry=words?a.plan.wordIds[e.step]:a.plan.sentenceIds[e.step-a.plan.wordIds.length];
 if(a.status!=='active'||e.step!==a.step||e.kind!==kind||e.entry!==entry||!validOutcome(e))throw Error('Задание итоговой проверки уже изменилось');
 return {...a,step:a.step+1,cleanWords:a.cleanWords+(words&&e.clean?1:0),cleanSentences:a.cleanSentences+(!words&&e.clean?1:0),errors:a.errors+e.errors,helped:a.helped+(e.helped?1:0),revealed:a.revealed+(e.revealed?1:0)};
}
function passed(a){return a.status==='completed'&&a.cleanWords>=Math.ceil(a.plan.wordIds.length*.8)&&a.cleanSentences>=Math.ceil(a.plan.sentenceIds.length*.8);}
function clean(a){return passed(a)&&a.plan.wordIds.length===20&&a.plan.sentenceIds.length===20&&a.cleanWords===20&&a.cleanSentences===20&&a.errors===0&&a.helped===0&&a.revealed===0;}
function finish(a,abort=false){if(a.status!=='active')return a;if(!abort&&a.step!==total(a))throw Error('Сначала заверши обе части');return {...a,status:abort?'aborted':'completed'};}
function advanceAccess(access,a,id){if(!available(access,a.module))throw Error('Сначала заверши предыдущий модуль');return {...access,unlocked:passed(a)?Math.max(access.unlocked,Math.min(9,a.module+1)):access.unlocked,lastAttempt:id};}
function id(){return root.crypto?.randomUUID?.()||`c${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;}
class LocalCheckpoint{
 constructor(storage,entries,lessons,wallet,courseKey,walletKey){this.storage=storage;this.entries=entries;this.lessons=lessons;this.wallet=wallet;this.listeners=new Set();this.attempts={};this.access=freshAccess();this.blocked=false;this.saved=false;this.raw=null;
  try{this.raw=storage?.getItem(key)||null;if(this.raw){const value=JSON.parse(this.raw);if(value.version!==1||!validAccess(value.access)||!value.attempts||typeof value.attempts!=='object')throw Error();this.access=value.access;this.attempts=value.attempts;for(const a of Object.values(this.attempts)){if(!validPlan(a.plan,a.module,entries)||!['active','completed','aborted'].includes(a.status)||!Array.isArray(a.answers))throw Error();let check=begin(a.module,a.plan);for(const e of a.answers)check=answer(check,e);check=finish(check,a.status==='aborted'||a.status==='active');for(const k of ['step','cleanWords','cleanSentences','errors','helped','revealed'])if(a[k]!==check[k])throw Error();}}
   else if(storage?.getItem(courseKey)!==null&&storage?.getItem(courseKey)!==undefined||storage?.getItem(walletKey)!==null&&storage?.getItem(walletKey)!==undefined)this.access={version:1,legacy:true,unlocked:9,lastAttempt:''};
   const attempts={...this.attempts};for(const [i,a]of Object.entries(attempts))if(a.status==='active')attempts[i]={...a,status:'aborted'};
   this.commit(attempts,this.access);this.reconcile();
  }catch{this.blocked=true;this.saved=false;}
 }
 commit(attempts,access=this.access){if(this.blocked)return false;try{if(!this.storage||this.storage.getItem(key)!==this.raw)throw Error();const raw=JSON.stringify({version:1,access,attempts});this.storage.setItem(key,raw);this.raw=raw;this.attempts=attempts;this.access=access;this.saved=true;return true;}catch{this.saved=false;this.blocked=true;return false;}}
 create(module,plan,results){if(this.blocked||!available(this.access,module)||!eligible(results,this.lessons,module)||!validPlan(plan,module,this.entries))return null;const aid=id(),a={...begin(module,plan),answers:[]};if(!this.commit({...this.attempts,[aid]:a}))return null;this.emit();return aid;}
 record(aid,e){const a=this.attempts[aid];if(!a||e.step<a.step)return false;try{const next={...answer(a,e),answers:[...a.answers,e]};const ok=this.commit({...this.attempts,[aid]:next});this.emit();return ok;}catch{return false;}}
 complete(aid,abort=false){const a=this.attempts[aid];if(!a)return false;try{const next=finish(a,abort),access=abort?this.access:advanceAccess(this.access,next,aid);if(!this.commit({...this.attempts,[aid]:next},access))return false;this.reconcile();this.emit();return true;}catch{return false;}}
 reconcile(){for(const [aid,a]of Object.entries(this.attempts))if(clean(a))this.wallet.checkpointBonus?.(a.module,aid);}
 get message(){return this.blocked?'Итог не сохранён. Проверь хранилище и обнови страницу.':this.saved?'Итоги сохранены в этом браузере':'Сохранение итогов недоступно';}
 watch(fn){this.listeners.add(fn);return ()=>this.listeners.delete(fn);}emit(){for(const fn of this.listeners)fn();}
}
function summary(doc,box,store,modules){box.replaceChildren();const add=(p,t,text)=>{const e=doc.createElement(t);e.textContent=text;p.append(e);return e;};add(box,'h2','Итоги модулей');add(box,'p',store.message);for(const m of modules){const d=doc.createElement('details');add(d,'summary',`${m.name} · ${available(store.access,m.id)?'открыт':'закрыт'}`);for(const [aid,a]of Object.entries(store.attempts).filter(([,a])=>a.module===m.id)){add(d,'p',`Слова ${a.cleanWords}/${a.plan.wordIds.length} · предложения ${a.cleanSentences}/${a.plan.sentenceIds.length} · ${a.status==='active'?'Не завершена':a.status==='aborted'?'Прервана':passed(a)?'Пройдена':'Нужно повторить'}${clean(a)?' · чистая попытка':''}`);}box.append(d);}}
const api={key,freshAccess,accessOf,validAccess,available,makePlan,validPlan,eligible,begin,total,validOutcome,answer,passed,clean,finish,advanceAccess,id,LocalCheckpoint,summary};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SlovariumCheckpoint=api;
})(typeof window==='undefined'?globalThis:window);
