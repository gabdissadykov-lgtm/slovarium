'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('../monthly-report.js'),core=require('../script.js');
const summary=(m,h=[],a=[],c=[])=>R.summarize(m,h,a,c,core.courseLessons,core.courseEntries);
const event=(id,completedAt,level='cards')=>({id,version:1,lesson:'m1-l1',module:1,level,total:level==='cards'?20:10,correct:level==='cards'?20:10,completedAt});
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
