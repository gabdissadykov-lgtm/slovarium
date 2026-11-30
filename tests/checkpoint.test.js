'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../checkpoint.js'),core=require('../script.js'),M=require('../cloud-model.js');
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};};
const results=()=>Object.fromEntries(Object.values(core.courseLessons).filter(l=>l.module===1).map(l=>[l.id,{signature:l.signature,cards:{},sentences:{format:2}}]));
function outcomes(a,words=20,sentences=20){return [...a.plan.wordIds,...a.plan.sentenceIds].map((entry,step)=>({step,entry,kind:step<20?'words':'sentences',clean:step<20?step<words:step-20<sentences,errors:(step<20?step<words:step-20<sentences)?0:1,helped:false,revealed:false}));}
test('checkpoint: fixed unique module plans, difficult entries prioritized, 16/4 and ordinary 8/2,7/2',()=>{
 for(let m=1;m<=9;m++){const p=C.makePlan(m,core.courseEntries,{});assert.ok(C.validPlan(p,m,core.courseEntries));assert.equal(p.russianPositions.length,4);assert.equal(new Set(p.wordIds).size,20);assert.equal(C.validPlan({...p,wordIds:Array(20).fill(p.wordIds[0])},m,core.courseEntries),false);}
 for(const l of Object.values(core.courseLessons)){const sg=new core.SentenceGame(core.tasksFor(l.id));assert.equal(sg.deck.filter(t=>t.translationLang==='ru').length,2);assert.equal(sg.deck.filter(t=>t.translationLang==='kk').length,l.entries.length-2);}
});
test('checkpoint: separate 80% boundaries, no combining attempts, immutable completed history and ordered answers',()=>{
 for(const [w,s,pass]of [[15,20,false],[20,15,false],[16,16,true],[20,20,true]]){let a=C.begin(1,C.makePlan(1,core.courseEntries,{}));assert.throws(()=>C.finish(a));for(const e of outcomes(a,w,s))a=C.answer(a,e);a=C.finish(a);assert.equal(C.passed(a),pass);assert.equal(C.clean(a),w===20&&s===20);assert.throws(()=>C.answer(a,outcomes(a)[0]));}
 let a=C.begin(1,C.makePlan(1,core.courseEntries,{}));assert.throws(()=>C.answer(a,{...outcomes(a)[0],helped:true}));assert.throws(()=>C.answer(a,outcomes(a)[1]));
});
test('checkpoint: local F5 recovers unpaid bonus once, old/new access, interrupted attempts and stale tabs',()=>{
 const st=storage(),wallet=new core.SlovariWallet(st),local=new C.LocalCheckpoint(st,core.courseEntries,core.courseLessons,wallet,core.courseStorageKey,core.walletStorageKey);
 assert.equal(local.access.unlocked,1);assert.equal(local.create(2,C.makePlan(2,core.courseEntries,{}),results()),null);
 const id=local.create(1,C.makePlan(1,core.courseEntries,{}),results());assert.ok(id);for(const e of outcomes(local.attempts[id]))assert.ok(local.record(id,e));
 const pay=wallet.checkpointBonus;wallet.checkpointBonus=()=>false;assert.ok(local.complete(id));assert.equal(wallet.balance,0);wallet.checkpointBonus=pay;
 const reloaded=new C.LocalCheckpoint(st,core.courseEntries,core.courseLessons,wallet,core.courseStorageKey,core.walletStorageKey);assert.equal(wallet.balance,200);assert.equal(reloaded.access.unlocked,2);reloaded.reconcile();assert.equal(wallet.balance,200);
 const id2=reloaded.create(1,C.makePlan(1,core.courseEntries,{}),results());assert.ok(id2);const again=new C.LocalCheckpoint(st,core.courseEntries,core.courseLessons,wallet,core.courseStorageKey,core.walletStorageKey);assert.equal(again.attempts[id2].status,'aborted');assert.equal(reloaded.record(id2,outcomes(reloaded.attempts[id2])[0]),false);
 const old=storage();old.setItem(core.courseStorageKey,'{}');assert.equal(new C.LocalCheckpoint(old,core.courseEntries,core.courseLessons,new core.SlovariWallet(old),core.courseStorageKey,core.walletStorageKey).access.unlocked,9);
});
test('checkpoint bonus survives migration, hint payment, exchange and replay',()=>{let w=M.addReward(M.emptyWallet(),'words','m1-r001');w=M.buyHint(w,'m1-r001','kk',0);w=M.checkpointBonus(w,1,'a');assert.equal(M.balance(w),205);w=M.exchange(w,205,'2026-11-30T00:00:00Z');assert.equal(M.balance(M.checkpointBonus(w,1,'b')),0);assert.equal(M.balance(M.checkpointBonus(w,2,'c')),200);});
