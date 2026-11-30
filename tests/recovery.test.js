'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../cloud-model'),core=require('../script'),oral=require('../oral-check');
const entry=core.courseEntries[0].id;
const item=(w)=>({entry,paid:w.words.includes(entry),generation:M.recoveryState(w,entry).generation});
const check=(sequence)=>({id:'check-'+sequence,sequence});
test('recovery wallet: available, debt, future reward, bonus, restore and repeated cycles preserve history',()=>{
 let w=M.addReward(M.emptyWallet(),'words',entry);w=M.buyHint(w,entry,'kk',1);assert.equal(M.balance(w),5);
 const original=w,lock=item(w);w=M.assessWord(w,lock,check(1),false,'a_1');
 assert.equal(M.balance(w),0);assert.equal(M.withheld(w),5);assert.equal(M.earned(w),10);assert.equal(w.spent,5);
 const again=M.assessWord(w,lock,check(2),false,'a_2');assert.equal(again.returned,10);
 assert.equal(M.addReward(w,'words',entry),w);assert.throws(()=>M.buyHint(w,entry,'kk',2));
 const restored=M.restoreWord(w,entry,1,'r_1');assert.equal(M.balance(restored),5);assert.equal(M.withheld(restored),0);assert.equal(restored.restored,10);assert.equal(restored.words.length,1);
 assert.equal(M.restoreWord(restored,entry,1,'r_duplicate').restored,10);
 const stale=M.assessWord(restored,lock,check(3),false,'a_stale');assert.equal(stale.returned,10);
 const earlier=M.assessWord(stale,item(stale),check(1),false,'a_earlier');assert.equal(earlier.returned,10);
 const newer=M.assessWord(stale,item(stale),check(4),false,'a_new');assert.equal(newer.returned,20);assert.equal(M.recoveryState(newer,entry).generation,3);
 const reward=M.addReward(w,'sentences',entry);assert.equal(M.balance(reward),15);assert.equal(M.withheld(reward),0);
 const bonus=M.checkpointBonus(w,1,'checkpoint');assert.equal(bonus.version,4);assert.equal(M.balance(bonus),195);assert.equal(bonus.returned,10);
 assert.deepEqual(original.words,w.words);assert.deepEqual(original.hints,w.hints);
 for(const value of [w,restored,again,stale,newer,reward,bonus]){const local=new core.SlovariWallet({getItem:()=>JSON.stringify(value)});assert.equal(local.blocked,false);assert.equal(local.balance,M.balance(value));}
});
test('unpaid, parent confirmation ordering and legacy migration never invent reward or rewrite exchange history',()=>{
 let w=M.assessWord(M.emptyWallet(),{entry,paid:false,generation:0},check(2),false,'a_2');assert.equal(w.returned,0);
 w=M.assessWord(w,item(w),check(3),true,'a_3');assert.equal(M.recoveryState(w,entry).confirmed,true);
 w=M.assessWord(w,item(w),check(1),false,'a_1');assert.equal(M.recoveryState(w,entry).confirmed,true);assert.equal(w.returned,0);
 w=M.addReward(w,'words',entry);assert.equal(M.balance(w),10);
 const spent=M.exchange(M.addReward(M.emptyWallet(),'words',entry),10,'2026-11-30T10:00:00Z');
 const migrated=M.recoveryWallet(spent);assert.equal(migrated.spent,10);assert.deepEqual(migrated.exchanges,spent.exchanges);assert.equal(M.balance(migrated),0);
});
test('oral selection: disjoint hard/studied pools, shortage, odd preference, stable two-translation format',()=>{
 const entries=core.courseEntries.slice(0,20),review={};for(const e of entries.slice(0,8))review['words_'+e.id]={cycle:'c',successes:[],reasons:['error']};
 const results={'m1-l1':{cards:{}},'m1-l2':{cards:{}}},hard=new Set(entries.slice(0,8).map(e=>e.id));
 for(const count of [5,10,15]){const selected=oral.selectedEntries(entries,count,review,results,core.courseLessons,()=>0.4);assert.equal(selected.length,count);assert.equal(new Set(selected.map(e=>e.id)).size,count);assert.equal(selected.filter(e=>hard.has(e.id)).length,Math.ceil(count/2));}
 const short=oral.selectedEntries(entries,15,{}, {'m1-l1':{cards:{}}},core.courseLessons);assert.equal(short.length,10);
 assert.equal(oral.selectedEntries(entries,5,{}, {},core.courseLessons).length,0);
 const tasks=oral.plan(entries.slice(0,3),5,'random');assert.equal(tasks.length,6);assert.equal(new Set(tasks.map(t=>t.entry)).size,3);
});

test('ordinary game emits exactly two clean stages with fixed directions and errors invalidate independent completion',()=>{
 const events=[],paid=[],g=new core.WordGame(()=>0.4,(kind,id)=>paid.push([kind,id]),e=>events.push(e));g.start('m1-l1');
 const start=events[0];assert.equal(start.type,'start');assert.equal(new Set([start.source,...start.targets]).size,3);
 const entry=g.entry.id;g.answer(entry);g.answer(entry);g.answer(entry);
 assert.deepEqual(events.filter(e=>e.type==='stage').map(e=>e.step),[0,1]);assert.equal(paid.length,1);
 g.advance();g.answer(g.options.find(e=>e.id!==g.entry.id).id);g.advance();g.answer(g.entry.id);g.answer(g.entry.id);
 assert.equal(events.filter(e=>e.type==='complete').at(-1).clean,false);assert.equal(paid.length,1);
});
