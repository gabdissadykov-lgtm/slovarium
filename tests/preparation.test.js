'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const prep=require('../preparation.js'),core=require('../script.js');
function storage(){const map=new Map();return {map,getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};}
class Element{
 constructor(){this.events={};this.children=[];this.dataset={};this.hidden=false;this.attributes={};this.value='';this._text='';this.classList={toggle(){}};}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}set textContent(v){this._text=v;this.children=[];}
 append(...c){this.children.push(...c);}replaceChildren(...c){this._text='';this.children=c;}setAttribute(k,v){this.attributes[k]=v;}removeAttribute(k){delete this.attributes[k];}
 addEventListener(k,fn){this.events[k]=fn;}removeEventListener(k,fn){if(this.events[k]===fn)delete this.events[k];}focus(){}querySelectorAll(){return this.children;}click(){if(!this.disabled)this.events.click?.();}
}
function session(store=storage()){
 const e={};for(const [,id]of fs.readFileSync('index.html','utf8').matchAll(/id="([^"]+)"/g)){e[id]=new Element();e[id].id=id;}
 const window={localStorage:store,addEventListener(){},removeEventListener(){},clearTimeout(){}};
 const context={window,document:{addEventListener(){},removeEventListener(){},getElementById:id=>e[id],createElement:()=>new Element(),createTextNode:t=>{const x=new Element();x.textContent=t;return x;}}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('review.js','utf8'),context);vm.runInContext(fs.readFileSync('preparation.js','utf8'),context);vm.runInContext(fs.readFileSync('script.js','utf8'),context);
 return {e,store};
}
test('local preparation is independent per word/sentence, persists self-assessment and tolerates unavailable storage',()=>{
 const s=storage(),a=new prep.LocalPreparation(s,core.courseEntries);a.set('words','m1-r001',true);a.set('sentences','m1-r001',false);assert.equal(a.getKnown('words','m1-r001'),true);assert.equal(a.getKnown('sentences','m1-r001'),false);
 const b=new prep.LocalPreparation(s,core.courseEntries);assert.equal(b.getKnown('words','m1-r001'),true);a.set('words','invalid',true);assert.equal(Object.keys(a.state).length,2);assert.equal(s.map.size,1);
 const denied=new prep.LocalPreparation({getItem(){throw Error();},setItem(){throw Error();}},core.courseEntries);denied.set('words','m1-r001',true);assert.equal(denied.saved,false);assert.match(denied.message,/не сохранены/);assert.equal(denied.getKnown('words','m1-r001'),true);
});
test('dictionary shows one word from each lesson, remembers selection and leaves sentence preparation functional',()=>{
 const {e,store}=session();
 for(let i=0;i<9;i++){e.modules.children[i].click();const lesson=Object.values(core.courseLessons).find(l=>l.module===i+1);assert.equal(e['material-lesson'].value,lesson.id);assert.deepEqual(e['dictionary-list'].children.map(r=>r.dataset.entry),lesson.entries.slice(0,1).map(x=>x.id));assert.equal(e['material-card'].hidden,true);e['back-modules'].click();}
 e.modules.children[0].click();e['material-lesson'].value='m1-l2';e['material-lesson'].events.change();e['module-materials'].click();e['module-materials'].click();assert.equal(e['material-lesson'].value,'m1-l2');
 e['back-modules'].click();e.modules.children[1].click();e['material-lesson'].value='m2-l8';e['material-lesson'].events.change();assert.equal(e['dictionary-list'].children.length,1);assert.equal(e['dictionary-position'].textContent,'1 из 9');e['back-modules'].click();e.modules.children[0].click();assert.equal(e['material-lesson'].value,'m1-l2');
 e['material-kind'].value='sentences';e['material-kind'].events.change();e['material-reveal'].click();assert.match(e['material-card'].textContent,/Қазақша:/);assert.match(e['material-card'].textContent,/Русский:/);assert.equal(e['dictionary-list'].hidden,true);assert.equal(e['material-build'].hidden,false);e['material-pool'].children[0].click();assert.equal(e['material-answer'].children.length,1);e['material-clear'].click();assert.equal(e['material-answer'].children.length,0);
 e['material-known'].click();assert.equal(e['material-known'].attributes['aria-pressed'],'true');assert.equal(JSON.parse(store.getItem(prep.key))['sentences_m1-r011'].known,true);
 assert.equal(new core.SlovariWallet(store).balance,0);assert.deepEqual(JSON.parse(store.getItem(core.courseStorageKey)).results,{});
});
test('dictionary masks any two languages, reveals one entry only, resets on lesson change and never writes results',()=>{
 const {e,store}=session();e.modules.children[0].click();
 const cells=()=>e['dictionary-list'].children.map(r=>r.children[0].children);
 for(const lang of ['en','kk','ru']){e['dictionary-mask-'+lang].click();assert.equal(e['dictionary-mask-'+lang].attributes['aria-pressed'],'true');const idx=['en','kk','ru'].indexOf(lang),first=cells()[0][idx];assert.match(first.textContent,/Показать/);if(lang==='en')assert.doesNotMatch(first.textContent,/bathroom|bɑ/);first.children[1].click();assert.match(first.textContent,new RegExp(core.courseLessons['m1-l1'].entries[0][lang].word));e['dictionary-next'].click();assert.match(cells()[0][idx].textContent,/Показать/);e['dictionary-prev'].click();e['dictionary-mask-'+lang].click();}
 e['dictionary-mask-kk'].click();e['dictionary-mask-ru'].click();assert.equal(e['dictionary-mask-en'].disabled,true);e['dictionary-mask-en'].click();assert.equal(e['dictionary-mask-en'].attributes['aria-pressed'],'false');
 cells()[0][1].children[1].click();e['material-lesson'].value='m1-l2';e['material-lesson'].events.change();assert.match(cells()[0][1].textContent,/Показать/);
 assert.equal(new core.SlovariWallet(store).balance,0);assert.deepEqual(JSON.parse(store.getItem(core.courseStorageKey)).results,{});assert.equal(store.getItem(prep.key),null);
});
test('study keeps old self-assessment and difficulties without exposing manual repeat controls',()=>{
 const R=require('../review.js'),s=storage(),old=new prep.LocalPreparation(s,core.courseEntries);old.set('words','m1-r001',true);
 const r=new R.LocalReview(s,core.courseEntries);r.send(R.event('words','m1-r001','legacy','manual','manual'));const before=s.getItem(R.key);
 const {e,store}=session(s);e.modules.children[0].click();assert.equal(e['dictionary-list'].children.length,1);assert.equal(e['material-repeat'],undefined);assert.equal(e['dictionary-filter'],undefined);assert.equal(e['module-practice'],undefined);
 assert.ok(e['dictionary-list'].children.every(row=>row.children.length===2));e['practice-start'].click();assert.match(e['lesson-mode'].textContent,/Тренировка/);e['back-home'].click();assert.equal(e['materials-panel'].hidden,false);assert.equal(store.getItem(R.key),before);
 assert.equal(new prep.LocalPreparation(store,core.courseEntries).getKnown('words','m1-r001'),true);assert.equal(new core.SlovariWallet(store).balance,0);
});
test('training uses the study lesson/kind and returns to it; whole module requests a specific lesson',()=>{
 const {e}=session();e.modules.children[0].click();e['material-lesson'].value='m1-l2';e['material-lesson'].events.change();e['material-kind'].value='sentences';e['material-kind'].events.change();
 e['practice-start'].click();assert.equal(e['back-home'].textContent,'К выбору урока');assert.match(e['lesson-mode'].textContent,/Тренировка · без монет/);e['back-home'].click();
 assert.equal(e['material-lesson'].value,'m1-l2');assert.equal(e['material-kind'].value,'sentences');assert.equal(e['material-build'].hidden,false);assert.equal(e['module-materials'].attributes['aria-pressed'],'true');
 e['material-lesson'].value='';e['material-lesson'].events.change();assert.equal(e['practice-start'].disabled,true);e['study-read'].click();assert.equal(e['study-session'].hidden,false);assert.match(e['practice-selection'].textContent,/Для тренировки выбери урок/);
});

function answerCards(e,lesson){
 for(let i=0;i<lesson.entries.length;i++){
  const item=lesson.entries.find(x=>x[e.word.lang].word===e.word.textContent&&x[e.word.lang].example===e.example.textContent);assert.ok(item);
  for(let j=0;j<2;j++){const button=e.options.children.find(b=>b.textContent===item[b.lang].word+(item[b.lang].ipa?` /${item[b.lang].ipa}/`:''));assert.ok(button);button.click();}e.advance.click();
 }
}
test('practice mistakes and sample answers never pay or record; a fresh check can earn the original reward once',()=>{
 const {e,store}=session();e.modules.children[0].click();e['module-materials'].click();e['material-kind'].value='words';e['material-kind'].events.change();e['practice-start'].click();assert.match(e['lesson-mode'].textContent,/без монет/);
 const entry=core.courseLessons['m1-l1'].entries.find(x=>x[e.word.lang].word===e.word.textContent&&x[e.word.lang].example===e.example.textContent);e.options.children.find(b=>b.textContent!==entry[b.lang].word+(entry[b.lang].ipa?` /${entry[b.lang].ipa}/`:'' )).click();e.advance.click();
 for(let i=0;i<10;i++){e['practice-help'].click();assert.equal(e.options.hidden,true);e.advance.click();}
 assert.match(e['complete-note'].textContent,/10/);assert.equal(new core.SlovariWallet(store).balance,0);assert.deepEqual(JSON.parse(store.getItem(core.courseStorageKey)).results,{});
 e['practice-to-check'].click();assert.match(e['lesson-mode'].textContent,/Проверка/);answerCards(e,core.courseLessons['m1-l1']);assert.equal(new core.SlovariWallet(store).balance,100);assert.equal(JSON.parse(store.getItem(core.courseStorageKey)).results['m1-l1'].cards.errors,0);
 e.restart.click();answerCards(e,core.courseLessons['m1-l1']);assert.equal(new core.SlovariWallet(store).balance,100);
});
test('sentence practice is available without a card threshold, samples allow completion and exact 8/2 and 7/2 quotas persist',()=>{
 for(const id of ['m1-l1','m2-l8']){
  const {e,store}=session(),lesson=core.courseLessons[id];e.modules.children[lesson.module-1].click();e['module-materials'].click();e['material-lesson'].value=id;e['material-lesson'].events.change();e['material-kind'].value='sentences';e['material-kind'].events.change();e['practice-start'].click();const counts={kk:0,ru:0};
  for(let i=0;i<lesson.entries.length;i++){e['practice-help'].click();assert.equal(e['translation-completed'].hidden,false);counts[e['translation-completed'].lang]++;e['sentence-advance'].click();}
  assert.equal(counts.kk,lesson.entries.length-2);assert.equal(counts.ru,2);assert.equal(new core.SlovariWallet(store).balance,0);assert.deepEqual(JSON.parse(store.getItem(core.courseStorageKey)).results,{});assert.equal(e['to-sentences'].hidden,true);
 }
});
test('practice can stop early, repeat cleanly and return to check without carrying errors or help',()=>{
 const {e,store}=session();e.modules.children[0].click();e['module-materials'].click();e['practice-start'].click();e['practice-help'].click();e['practice-stop'].click();assert.match(e['complete-title'].textContent,/завершена/);assert.match(e.progress.textContent,/1 из 10/);e.restart.click();assert.match(e['lesson-mode'].textContent,/Тренировка/);e['practice-stop'].click();assert.match(e['complete-note'].textContent,/0/);e['practice-to-check'].click();assert.equal(e['practice-actions'].hidden,true);assert.equal(e['practice-help-text'].hidden,true);assert.deepEqual(JSON.parse(store.getItem(core.courseStorageKey)).results,{});
});

test('parent preparation summary labels self-assessment, lists separate kinds and contains no training controls',()=>{
 const store=new prep.LocalPreparation(storage(),core.courseEntries);store.set('words','m1-r001',true);store.set('sentences','m1-r002',true);const container=new Element();prep.renderSummary({createElement:()=>new Element()},container,store,core.courseModules,core.courseEntries);
 assert.match(container.textContent,/Самооценка ребёнка/);assert.match(container.children[3].children[0].textContent,/слова: 1\/90 · предложения: 1\/90/);assert.equal(container.children.filter(c=>c.textContent==='Учиться').length,0);assert.equal(Object.keys(store.state).length,2);
});

test('three main sections explain study, coin rewards and automatic mistakes in order',()=>{
 const html=fs.readFileSync('index.html','utf8'),nav=html.match(/<div id="module-menu" class="module-tabs"[\s\S]*?<\/div>/)[0];
 assert.deepEqual([...nav.matchAll(/<button id="([^"]+)"/g)].map(m=>m[1]),['module-materials','module-check','module-review']);
 assert.match(nav,/Учи и тренируйся/);assert.match(nav,/Пройди проверку — получи монеты/);assert.match(nav,/Работа над ошибками/);assert.doesNotMatch(html,/id="material-repeat"|id="dictionary-filter"|Повторить позже/);
});


test('026 opens only the three-action menu, separates sections and resets entry after reload',()=>{
 const {e,store}=session();e.modules.children[0].click();
 const menu=()=>{assert.equal(e['module-menu'].hidden,false);for(const id of ['materials-panel','review-panel','checkpoint-panel','course-lessons','module-section-heading'])assert.equal(e[id].hidden,true,id);};
 menu();
 for(const [button,panel]of [['module-materials','materials-panel'],['module-check','course-lessons'],['module-review','review-panel']]){
  e[button].click();assert.equal(e['module-menu'].hidden,true);assert.equal(e[panel].hidden,false);assert.equal(e['module-section-heading'].hidden,false);
  e['back-module-menu'].click();menu();assert.equal(e['catalog-title'].textContent,core.courseModules[0].name);
 }
 e['module-materials'].click();e['practice-start'].click();e['back-home'].click();assert.equal(e['materials-panel'].hidden,false);assert.equal(e['module-menu'].hidden,true);
 const restored=session(store).e;assert.equal(restored['module-menu'].hidden,false);assert.equal(restored['materials-panel'].hidden,true);
 e['back-module-menu'].click();e['back-modules'].click();e.modules.children[1].click();menu();
});

 test('028 starts tasks directly and keeps reading separate with one return per screen',()=>{
 const {e,store}=session();e.modules.children[0].click();e['module-materials'].click();
 assert.equal(e['module-section-title'].textContent,'УЧИ и ТРЕНИРУЙСЯ');
 assert.equal(e['study-selection'].hidden,false);assert.equal(e['study-session'].hidden,true);
 assert.equal(e['back-modules'].hidden,true);assert.equal(e['back-module-menu'].hidden,false);assert.equal(e['study-read'].textContent,'Посмотреть слова');
 e['material-lesson'].value='m1-l2';e['material-lesson'].events.change();
 e['material-kind'].value='sentences';e['material-kind'].events.change();e['study-read'].click();
 assert.equal(e['study-selection'].hidden,true);assert.equal(e['study-session'].hidden,false);
 assert.equal(e['back-modules'].hidden,true);assert.equal(e['back-module-menu'].hidden,true);assert.equal(e['study-read'].textContent,'Посмотреть предложения');
 assert.match(e['study-session-title'].textContent,/Home & Away.*Модуль 1.*Урок 2.*Предложения/);
 e['study-back'].click();assert.equal(e['study-session'].hidden,true);assert.equal(e['material-lesson'].value,'m1-l2');assert.equal(e['material-kind'].value,'sentences');
 e['practice-start'].click();assert.equal(e.lesson.hidden,false);assert.equal(e['back-home'].textContent,'К выбору урока');e['back-home'].click();assert.equal(e['study-session'].hidden,true);
 e['practice-start'].click();assert.equal(e['back-home'].hidden,false);e['practice-stop'].click();assert.equal(e['back-home'].hidden,true);assert.equal(e['complete-home'].textContent,'К выбору урока');e['complete-home'].click();assert.equal(e['study-selection'].hidden,false);assert.equal(e['material-lesson'].value,'m1-l2');assert.equal(e['material-kind'].value,'sentences');
 e['back-module-menu'].click();assert.equal(e['back-modules'].hidden,false);
 assert.equal(new core.SlovariWallet(store).balance,0);
 const restored=session(store).e;assert.equal(restored['study-session'].hidden,true);
 const html=fs.readFileSync('index.html','utf8'),selection=html.split('<div id="study-selection">')[1].split('<section id="study-session"')[0];
 assert.doesNotMatch(html,/practice-exercise|К заданиям с подсказками/);assert.match(selection,/word-carousel/);assert.doesNotMatch(selection,/material-card|material-filter-label/);assert.match(selection,/Начать тренировку<\/button><\/div>$/);
 });


test('029 inline carousel loops, handles directional gestures, resets lesson and starts training',()=>{
 const {e,store}=session();e.modules.children[0].click();e['module-materials'].click();
 assert.equal(e['word-carousel'].hidden,true);e['study-read'].click();
 assert.equal(e['word-carousel'].hidden,false);assert.equal(e['study-selection'].hidden,false);assert.equal(e['study-session'].hidden,true);
 const position=()=>e['dictionary-position'].textContent;
 const word=()=>e['dictionary-list'].children[0];
 assert.equal(position(),'1 из 10');for(const lang of ['en','kk','ru'])assert.match(word().textContent,new RegExp(core.courseLessons['m1-l1'].entries[0][lang].word));
 e['dictionary-prev'].click();assert.equal(position(),'10 из 10');e['dictionary-next'].click();assert.equal(position(),'1 из 10');
 function swipe(dx,dy=0,target={}){e['dictionary-list'].events.pointerdown({pointerId:1,clientX:100,clientY:100,target});e['dictionary-list'].events.pointerup({pointerId:1,clientX:100+dx,clientY:100+dy});}
 swipe(-80);assert.equal(position(),'2 из 10');e['study-read'].click();assert.equal(position(),'2 из 10');
 swipe(80);assert.equal(position(),'1 из 10');swipe(-20);swipe(-60,100);assert.equal(position(),'1 из 10');
 swipe(-80,0,{closest:()=>true});assert.equal(position(),'1 из 10');
 e['dictionary-list'].events.pointerdown({pointerId:1,clientX:100,clientY:100});e['dictionary-list'].events.pointercancel();e['dictionary-list'].events.pointerup({pointerId:1,clientX:0,clientY:100});assert.equal(position(),'1 из 10');
 e['dictionary-next'].click();e['material-lesson'].value='m1-l2';e['material-lesson'].events.change();assert.equal(position(),'1 из 10');assert.equal(word().dataset.entry,core.courseLessons['m1-l2'].entries[0].id);
 e['material-lesson'].value='';e['material-lesson'].events.change();assert.equal(position(),'1 из 90');assert.equal(e['practice-start'].disabled,true);e['dictionary-prev'].click();assert.equal(position(),'90 из 90');
 e['material-lesson'].value='m1-l2';e['material-lesson'].events.change();e['dictionary-next'].click();e['practice-start'].click();assert.equal(e.lesson.hidden,false);assert.match(e['lesson-mode'].textContent,/Тренировка/);e['back-home'].click();assert.equal(e['material-lesson'].value,'m1-l2');
 e['material-kind'].value='sentences';e['material-kind'].events.change();assert.equal(e['word-carousel'].hidden,true);e['study-read'].click();assert.equal(e['study-session'].hidden,false);
 assert.equal(session(store).e['word-carousel'].hidden,true);assert.equal(new core.SlovariWallet(store).balance,0);
 const html=fs.readFileSync('index.html','utf8');assert.ok(html.indexOf('id="study-read"')<html.indexOf('id="word-carousel"'));assert.ok(html.indexOf('id="word-carousel"')<html.indexOf('id="practice-start"'));
});
