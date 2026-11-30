'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../report-cards.js');
const source={kind:'challenge',day:'2026-11-30',order:['b','a','z'],rows:[{id:'a',name:'Әлия әғқңөұүһі',count:2,place:1},{id:'b',name:'Асан',count:2,place:1},{id:'z',name:'Дана',count:0,place:null}]};
test('card snapshot: source immutable, anonymous order stable across ranking, equal and zero places retained',()=>{
 const before=JSON.stringify(source),m=C.model(source,true);assert.equal(JSON.stringify(source),before);
 assert.deepEqual(m.rows.map(r=>r.name),['Участник 2','Участник 1','Участник 3']);assert.deepEqual(m.rows.map(r=>r.place),[1,1,null]);assert.match(m.rows[2].value,/Пока нет/);
 assert.equal(C.model(source,false).rows[0].name,'Әлия әғқңөұүһі');assert.throws(()=>C.model({...source,rows:[]}));
});
test('card series: every participant and long name survives pagination without shrinking or cropping',()=>{
 const rows=Array.from({length:40},(_,i)=>({name:'Участник '+i+' '+('Әғқңөұүһі '.repeat(i===0?90:2)),value:'Модулей: 2',place:1}));
 const pages=C.paginate({rows},t=>t.length*18);assert.ok(pages.length>1);assert.ok(pages.every(p=>p.reduce((n,r)=>n+r.height,0)<=430));
 for(const row of rows){const parts=pages.flat().filter(r=>r.name===row.name);assert.ok(parts.length);assert.equal(parts.flatMap(r=>r.lines).join('').replace(/ /g,''),row.name.replace(/ /g,''));}
});
test('monthly card: real metrics, partial/stale notes, zero leaders, anonymous child',()=>{
 const m=C.model({kind:'month',month:'2026-11',name:'Имя',summary:{days:2,cards:3,sentences:1},best:[],notes:['Данные с 10.11.2026.','Нет свежих данных.']},true);
 assert.equal(m.rows[0].name,'Ребёнок');assert.deepEqual(m.rows.slice(1).map(r=>r.value),['2','3','1']);assert.equal(m.notes.length,2);
});
test('PNG preview lifecycle: immutable snapshot, update warning, privacy rebuild, blocked source and cleanup',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),els=new Map();let serial=0;
 const ctx=new Proxy({measureText:t=>({width:t.length*18})},{get:(o,k)=>k in o?o[k]:()=>{}});
 class Element{constructor(){this.children=[];this.textContent='';this.checked=false;}append(e){this.children.push(e);}replaceChildren(){this.children=[];}getContext(){return ctx;}toDataURL(type){assert.equal(type,'image/png');assert.equal(this.width,1080);assert.equal(this.height,1440);return 'data:image/png;base64,'+(++serial);}}
 const el=id=>{if(!els.has(id))els.set(id,new Element());return els.get(id);};const window={document:{getElementById:el,createElement:()=>new Element()}};
 vm.runInNewContext(fs.readFileSync('report-cards.js','utf8'),{window});const p=window.SlovariumCards.attach('test');
 assert.equal(el('test-cards-open').disabled,true);p.update(source);el('test-cards-open').onclick();
 assert.equal(el('test-cards-panel').hidden,false);const image=el('test-cards-images').children[0].src;
 const changed=structuredClone(source);changed.rows[0].count=3;p.update(changed);assert.equal(el('test-cards-images').children[0].src,image);assert.match(el('test-cards-status').textContent,/изменились/);
 el('test-cards-hide').checked=true;el('test-cards-hide').onchange();assert.notEqual(el('test-cards-images').children[0].src,image);
 p.update(null);assert.equal(el('test-cards-open').disabled,true);assert.equal(el('test-cards-images').children.length,0);
 p.clear();assert.equal(el('test-cards-panel').hidden,true);assert.equal(el('test-cards-images').children.length,0);
});
