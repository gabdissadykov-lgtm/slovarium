'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=require('../script.js'),C=require('../checkpoint.js');
function storage(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};}
class Element{
 constructor(){this.events={};this.children=[];this.dataset={};this.hidden=false;this.attributes={};this.value='';this._text='';this.classList={toggle(){}};}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}set textContent(v){this._text=v;this.children=[];}
 append(...c){this.children.push(...c);}replaceChildren(...c){this._text='';this.children=c;}setAttribute(k,v){this.attributes[k]=v;}removeAttribute(k){delete this.attributes[k];}
 addEventListener(k,fn){this.events[k]=fn;}removeEventListener(k,fn){if(this.events[k]===fn)delete this.events[k];}focus(){}querySelectorAll(){return this.children;}click(){if(!this.disabled)this.events.click?.();}
}
function mounted(store=storage()){
 const e={};for(const [,id]of fs.readFileSync('index.html','utf8').matchAll(/id="([^"]+)"/g)){e[id]=new Element();e[id].id=id;}
 const window={localStorage:store,addEventListener(){},removeEventListener(){},clearTimeout(){}};
 const context={window,document:{addEventListener(){},removeEventListener(){},getElementById:id=>e[id],createElement:()=>new Element(),createTextNode:t=>{const x=new Element();x.textContent=t;return x;}}};vm.createContext(context);
 for(const f of ['cloud-model.js','checkpoint.js','review.js','preparation.js','script.js'])vm.runInContext(fs.readFileSync(f,'utf8'),context);return {e,store,context};
}
function word(e,wrong=false){const item=core.courseEntries.find(x=>x[e.word.lang].word===e.word.textContent&&x[e.word.lang].example===e.example.textContent);for(let j=0;j<2;j++){const correct=item[e.options.children[0].lang].word+(item[e.options.children[0].lang].ipa?' /'+item[e.options.children[0].lang].ipa+'/':'');const b=e.options.children.find(b=>wrong?b.textContent!==correct:b.textContent===correct);b.click();if(wrong)return;}e.advance.click();}

test('mounted checkpoint: 20 words and 20 assisted sentences, no ordinary rewards, preserved results and F5',()=>{
 const st=storage(),p=new core.CourseProgress(st);
 for(const l of Object.values(core.courseLessons).filter(l=>l.module===1)){const n=l.entries.length;p.record(l.id,'cards',{phase:'complete',firstTryCorrect:n*2,errors:0});p.record(l.id,'sentences',{phase:'complete',firstTryCorrect:n*2,errors:0,englishFirstTry:n,translationFirstTry:n});}
 const before=JSON.stringify(p.results),{e}=mounted(st);e.modules.children[0].click();e['module-check'].click();assert.equal(e['checkpoint-start'].disabled,false);e['checkpoint-start'].click();
 for(let i=0;i<20;i++)word(e);
 assert.match(e['complete-title'].textContent,/Слова завершены/);e['checkpoint-next'].click();
 for(let i=0;i<20;i++){e['practice-help'].click();e['sentence-advance'].click();}
 assert.match(e['complete-title'].textContent,/Нужно повторить/);assert.equal(new core.SlovariWallet(st).balance,0);assert.equal(JSON.stringify(new core.CourseProgress(st).results),before);
 const saved=JSON.parse(st.getItem(C.key));assert.equal(Object.values(saved.attempts)[0].step,40);assert.equal(Object.values(saved.attempts)[0].cleanWords,20);assert.equal(Object.values(saved.attempts)[0].cleanSentences,0);mounted(st);assert.equal(Object.values(JSON.parse(st.getItem(C.key)).attempts)[0].status,'completed');
});
test('mounted clean checkpoint grants 200 once, opens next module, keeps ordinary lesson results and exact 16/4',()=>{
 const st=storage(),p=new core.CourseProgress(st);for(const l of Object.values(core.courseLessons).filter(l=>l.module===1)){const n=l.entries.length;p.record(l.id,'cards',{phase:'complete',firstTryCorrect:n*2,errors:0});p.record(l.id,'sentences',{phase:'complete',firstTryCorrect:n*2,errors:0,englishFirstTry:n,translationFirstTry:n});}
 const {e}=mounted(st);e.modules.children[0].click();e['module-check'].click();e['checkpoint-start'].click();for(let i=0;i<20;i++)word(e);e['checkpoint-next'].click();const counts={kk:0,ru:0};
 for(let i=0;i<20;i++){const t=core.assemblyTasks.find(t=>t.text===e['sentence-text'].textContent&&e['sentence-options'].children.some(b=>b.textContent===t.answer));assert.ok(t);e['sentence-options'].children.find(b=>b.textContent===t.answer).click();const lang=e['translation-pool'].lang;counts[lang]++;for(const word of core.sentenceWords(t.translations[lang].text))e['translation-pool'].children.find(b=>core.wordKey(b.textContent)===core.wordKey(word)).click();e['translation-check'].click();e['sentence-advance'].click();}
 assert.deepEqual(counts,{kk:16,ru:4});assert.match(e['complete-title'].textContent,/пройден/);assert.equal(new core.SlovariWallet(st).balance,200);assert.equal(JSON.parse(st.getItem(C.key)).access.unlocked,9); // seeded historical local profile retains all modules
 mounted(st);assert.equal(new core.SlovariWallet(st).balance,200);
});
