'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const H=require('../learning-history.js'),core=require('../script.js'),{randomUUID}=require('node:crypto');
const capture=(level,score,id='m1-l1')=>H.capture(id,level,score,core.courseLessons,()=>1796070000000,randomUUID);
test('history: completion render is stable, repeat and worse attempts have separate IDs',()=>{
 const g=new core.WordGame();g.start('m1-l1');assert.equal(capture('cards',g),null);
 g.phase='complete';g.firstTryCorrect=20;const first=capture('cards',g);assert.equal(first.total,20);
 assert.equal(capture('cards',g),first);assert.equal(H.valid(first,core.courseLessons),true);
 g.start('m1-l1');g.phase='complete';g.firstTryCorrect=5;g.errors=15;
 const worse=capture('cards',g);assert.notEqual(worse.id,first.id);assert.equal(worse.correct,5);
 const saved={...first,uid:'kid',accessVersion:3,confirmedAt:{server:true}};
 assert.equal(H.same(saved,first,'kid',3),true);assert.equal(H.same(saved,first,'kid',4),false);
 assert.equal(H.same({...saved,correct:19},first,'kid',3),false);
});
test('history: every lesson preserves sentence quotas and counts both clean stages, not only translation',()=>{
 for(const l of Object.values(core.courseLessons)){
  const sg=new core.SentenceGame(core.tasksFor(l.id),()=>.37),n=l.entries.length;
  assert.equal(sg.deck.filter(t=>t.translationLang==='ru').length,2);
  assert.equal(sg.deck.filter(t=>t.translationLang==='kk').length,n-2);
  for(let i=0;i<n;i++){
   if(i===0){sg.answer(sg.options.find(x=>x!==sg.task.answer));sg.advance();}
   sg.answer(sg.task.answer);sg.tiles.forEach(t=>sg.pick(t.id));sg.check();sg.advance();
  }
  assert.equal(sg.cleanSentences,n-1);const e=capture('sentences',sg,l.id);
  assert.equal(e.correct,n-1);assert.equal(e.total,n);assert.equal(e.errors,1);
 }
});
