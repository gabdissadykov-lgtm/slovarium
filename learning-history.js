/* Dated ordinary lesson completions. No wallet operations. */
(function(root){
 'use strict';
 const captures=new WeakMap();
 const idPattern=/^h-[a-f0-9-]{36}$/;
 function valid(e,lessons){
  const l=lessons[e?.lesson],n=l?.entries.length;
  return Boolean(l&&Object.keys(e).length===11&&e.version===1&&idPattern.test(e.id)&&e.module===l.module&&
   e.signature===l.signature&&['cards','sentences'].includes(e.level)&&
   e.total===(e.level==='cards'?n*2:n)&&Number.isInteger(e.correct)&&e.correct>=0&&e.correct<=e.total&&
   Number.isInteger(e.clean)&&e.clean===e.correct&&Number.isInteger(e.errors)&&e.errors>=e.total-e.correct&&
   Number.isSafeInteger(e.completedAt)&&e.completedAt>0);
 }
 function capture(lesson,level,score,lessons,now=Date.now,uuid=()=>root.crypto.randomUUID()){
  if(score?.phase!=='complete'||!Array.isArray(score.deck)||!lessons[lesson])return null;
  const previous=captures.get(score.deck);if(previous)return previous.lesson===lesson&&previous.level===level?previous:null;
  const l=lessons[lesson],correct=level==='cards'?score.firstTryCorrect:score.cleanSentences;
  const e={version:1,id:'h-'+uuid(),lesson,module:l.module,level,signature:l.signature,
   correct,total:l.entries.length*(level==='cards'?2:1),clean:correct,errors:score.errors,completedAt:now()};
  if(!valid(e,lessons))return null;captures.set(score.deck,Object.freeze(e));return e;
 }
 function same(saved,event,uid,accessVersion){
  return saved.uid===uid&&saved.accessVersion===accessVersion&&Object.entries(event).every(([k,v])=>k==='id'||saved[k]===v);
 }
 const api={valid,capture,same};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.SlovariumHistory=api;
})(typeof window!=='undefined'?window:globalThis);
