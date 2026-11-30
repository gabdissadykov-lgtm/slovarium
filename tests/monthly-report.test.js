'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('../monthly-report.js'),core=require('../script.js');
const summary=(m,h=[],a=[],c=[])=>R.summarize(m,h,a,c,core.courseLessons,core.courseEntries);
const event=(id,completedAt,level='cards')=>({id,version:1,lesson:'m1-l1',module:1,level,total:level==='cards'?20:10,correct:level==='cards'?20:10,completedAt});
const ranked=(history,month='2025-02')=>R.bestModules(month,history,core.courseLessons,core.courseModules);
function attempt(lesson,level,correct,id,completedAt=Date.parse('2025-02-02T10:00:00Z')){
 const l=core.courseLessons[lesson];return {id,version:1,lesson,module:l.module,level,correct,clean:correct,total:l.entries.length*(level==='cards'?2:1),completedAt};
}
test('best modules: full module denominator, best monthly attempt only, both levels and exact sentence metric',()=>{
 const history=[attempt('m1-l1','cards',18,'a'),attempt('m1-l1','cards',5,'worse')];
 assert.deepEqual(ranked(history)[0],{module:1,name:core.courseModules[0].name,correct:18,total:270,covered:1,levels:18,percent:7});
 history.push({...attempt('m1-l1','sentences',2,'sentence'),firstTryCorrect:20});
 assert.equal(ranked(history)[0].correct,20);assert.equal(ranked(history)[0].covered,2);
 const previous=attempt('m1-l1','cards',20,'previous',Date.parse('2025-01-02T00:00:00Z'));
 assert.equal(ranked([...history,history[0],previous])[0].correct,20);
 const missing={...history[2]};delete missing.clean;assert.throws(()=>ranked([missing]),/Недостаточно/);
});
test('best modules: compare unrounded fractions before coverage and module number',()=>{
 const result=ranked([attempt('m1-l1','cards',18,'one'),attempt('m2-l1','cards',20,'two')]);
 assert.deepEqual(result.map(r=>r.percent),[7,7]);assert.deepEqual(result.map(r=>r.module),[2,1]);
 const lessons={a:{module:1,entries:Array(10)},b:{module:1,entries:Array(10)},c:{module:2,entries:Array(10)},d:{module:3,entries:Array(10)}};
 const make=(lesson,correct,id)=>({id,version:1,module:lessons[lesson].module,lesson,level:'cards',correct,total:20,completedAt:Date.parse('2025-02-02T10:00:00Z')});
 const tied=R.bestModules('2025-02',[make('a',10,'a'),make('c',5,'c'),make('d',5,'d')],lessons,[{id:1,name:'One'},{id:2,name:'Two'},{id:3,name:'Three'}]);
 assert.deepEqual(tied.map(r=>r.module),[2,3,1]);
});
test('best modules: all 86 lessons, sizes 9/10, full mastery, 0/1/2/3 leaders and zero-score coverage',()=>{
 const all=[];
 for(const l of Object.values(core.courseLessons))for(const level of ['cards','sentences'])all.push(attempt(l.id,level,l.entries.length*(level==='cards'?2:1),l.id+'_'+level));
 const top=ranked(all);assert.deepEqual(top.map(r=>r.module),[1,2,3]);assert.ok(top.every(r=>r.percent===100&&r.covered===r.levels&&r.correct===r.total));
 assert.deepEqual(ranked([]),[]);
 for(let n=1;n<=3;n++)assert.equal(ranked(all.filter(e=>e.module<=n)).length,n);
 for(const l of Object.values(core.courseLessons)){
  const r=ranked([attempt(l.id,'cards',0,'zero')])[0];assert.equal(r.correct,0);assert.equal(r.covered,1);assert.equal(r.percent,0);
 }
 assert.deepEqual(ranked(all,'2025-03'),[]);
});
test('calendar report: UTC+5 half-open boundaries, leap February, year rollover and invalid month',()=>{
 const p=R.period('2024-02');assert.equal(p.start,Date.parse('2024-01-31T19:00:00Z'));assert.equal(p.end,Date.parse('2024-02-29T19:00:00Z'));
 assert.equal((p.end-p.start)/86400000,29);assert.equal((R.period('2025-02').end-R.period('2025-02').start)/86400000,28);
 assert.equal(R.period('2026-12').end,R.period('2027-01').start);
 assert.equal(R.currentMonth(Date.parse('2026-12-31T19:00:00Z')),'2027-01');
 assert.equal(R.dayKey(Date.parse('2026-11-30T19:00:00Z')),'2026-12-01');
 for(const s of ['2026-00','2026-13','junk','26-11','1969-12'])assert.throws(()=>R.period(s));
 const h=[event('before',p.start-1),event('start',p.start),event('end',p.end-1),event('after',p.end)];
 assert.equal(summary('2024-02',h).cards,2);assert.equal(summary('2024-02',h).days,2);
});
test('calendar report: worse repetitions count, unique lessons/days do not, awards and oral checks stay separate',()=>{
 const date=Date.parse('2025-02-01T20:00:00Z'),h=[event('a',date),{...event('b',date),correct:5},event('c',date+86400000,'sentences')];
 const awards=[{version:1,id:'words_m1-r001',kind:'words',entry:'m1-r001',completedAt:date},{version:1,id:'sentences_m1-r002',kind:'sentences',entry:'m1-r002',completedAt:date}];
 const checks=[{id:'oral',status:'completed',completedAt:date},{id:'waiting',status:'waiting',completedAt:date},{id:'old',status:'completed'}];
 assert.deepEqual(summary('2025-02',[...h,h[0]],[...awards,awards[0]],[...checks,checks[0]]),{days:2,cards:2,sentences:1,cardLessons:1,sentenceLessons:1,wordAwards:1,sentenceAwards:1,oralChecks:1});
 assert.equal(summary('2025-02',[],awards,checks).days,0);
 assert.deepEqual(summary('2025-03',h,awards,checks),{days:0,cards:0,sentences:0,cardLessons:0,sentenceLessons:0,wordAwards:0,sentenceAwards:0,oralChecks:0});
 assert.throws(()=>summary('2025-02',[{...h[0],total:500}]),/неполные/);
});
