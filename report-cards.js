/* Local PNG previews. No requests, storage or learning writes. */
(function(root){
 'use strict';
 const W=1080,H=1440,font='Arial, sans-serif',blue='#173feb',ink='#101a46';
 const copy=v=>JSON.parse(JSON.stringify(v));
 function wrap(text,max,measure){
  const lines=[];let line='';
  for(const char of String(text)){if(char==='\n'){lines.push(line);line='';continue;}if(line&&measure(line+char)>max){const space=line.lastIndexOf(' ');if(space>0){lines.push(line.slice(0,space));line=line.slice(space+1);}else{lines.push(line);line='';}}line+=char;}
  if(line||!lines.length)lines.push(line);return lines;
 }
 function model(source,hidden=false,now=Date.now()){
  const s=copy(source),day=new Date(now+18000000).toISOString().slice(0,10);
  if(s.kind==='month')return {title:'Итоги месяца',period:new Date(s.month+'-15T00:00:00Z').toLocaleDateString('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'}),subtitle:'Результаты занятий',rows:[{name:hidden?'Ребёнок':s.name,value:'Участник'},{name:'Дней с занятиями',value:String(s.summary.days)},{name:'Прохождений карточек',value:String(s.summary.cards)},{name:'Прохождений предложений',value:String(s.summary.sentences)},...s.best.map(m=>({name:m.name,value:m.percent+'%',detail:`Освоение · уровней ${m.covered} из ${m.levels}`}))],notes:s.notes};
  if(s.kind!=='challenge'||!s.rows.length)throw Error('Нет подтверждённых участников');
  const names=new Map(s.order.map((id,i)=>[id,'Участник '+(i+1)]));
  return {title:'Семейный челлендж',period:s.day.split('-').reverse().join('.'),subtitle:s.day===day?'УСПЕХИ ЗА СЕГОДНЯ':'УСПЕХИ ЗА ДЕНЬ',rows:s.rows.map(r=>({name:hidden?names.get(r.id):r.name,value:r.count?'Модулей: '+r.count:'Пока нет модулей',place:r.place,detail:r.firstCompletedAt?'Данные с '+new Date(r.firstCompletedAt+18000000).toISOString().slice(0,10).split('-').reverse().join('.'):'История ещё не началась.'})),notes:['Только подтверждённая датированная история.']};
 }
 function paginate(m,measure){
  const rows=m.rows.flatMap(r=>{const lines=wrap(r.name,600,measure),parts=[];for(let i=0;i<lines.length;i+=6)parts.push({...r,lines:lines.slice(i,i+6)});return parts;}),pages=[];let page=[],height=0;
  for(const r of rows){const h=72+r.lines.length*40+(r.detail?30:0);if(height+h>430&&page.length){pages.push(page);page=[];height=0;}page.push({...r,height:h});height+=h;}
  if(page.length)pages.push(page);return pages;
 }
 function render(source,hidden=false,doc=root.document){
  const m=model(source,hidden),probe=doc.createElement('canvas').getContext('2d');probe.font='bold 34px '+font;
  const pages=paginate(m,t=>probe.measureText(t).width);
  return pages.map((rows,index)=>{
   const canvas=doc.createElement('canvas');canvas.width=W;canvas.height=H;const c=canvas.getContext('2d');
   function box(x,y,w,h,color){c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,24);c.fill();}
   function text(t,x,y,size=34,color=ink,align='left'){c.fillStyle=color;c.font=`bold ${size}px ${font}`;c.textAlign=align;c.fillText(t,x,y);}
   c.fillStyle='#fff8ed';c.fillRect(0,0,W,H);
   // Open book and trophy are native vector shapes, never borrowed sample pixels.
   function path(points,fill,stroke=ink){c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.closePath();c.fillStyle=fill;c.fill();c.strokeStyle=stroke;c.lineWidth=5;c.stroke();}
   function star(x,y,r){const p=[];for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rr=i%2?r*.45:r;p.push([x+Math.cos(a)*rr,y+Math.sin(a)*rr]);}path(p,'#ffc62e','#ffc62e');}
   function book(x,y,scale=1){c.save();c.translate(x,y);c.scale(scale,scale);path([[-90,28],[-77,-28],[-12,-18],[0,-7],[12,-18],[77,-28],[90,28],[0,42]],blue);path([[-76,-38],[-28,-30],[0,-10],[0,34],[-32,14],[-82,8]],'#ffdc7c');path([[76,-38],[28,-30],[0,-10],[0,34],[32,14],[82,8]],'#bfdcff');c.restore();}
   book(540,107,.85);star(165,140,24);star(915,245,21);
   text('СЛОВАРИУМ',540,207,72,ink,'center');text('Английский · Қазақша · Русский',540,255,30,ink,'center');
   text(m.title==='Семейный челлендж'?'Семейный':m.title,540,344,68,ink,'center');
   if(m.title==='Семейный челлендж')text('челлендж',540,418,68,ink,'center');
   box(240,452,600,70,blue);text(m.period,540,500,38,'#fff','center');
   c.strokeStyle='#e8a500';c.lineWidth=15;c.beginPath();c.arc(481,570,28,0,Math.PI*2);c.stroke();c.beginPath();c.arc(599,570,28,0,Math.PI*2);c.stroke();
   path([[486,540],[594,540],[582,587],[560,609],[520,609],[498,587]],'#ffcf35','#e5a100');box(530,602,20,28,'#ffc62e');box(498,630,84,18,ink);star(540,565,18);book(775,591,.7);box(226,581,108,22,blue);box(212,607,120,22,'#ff756d');star(377,578,18);star(685,574,17);
   const sub=wrap(m.subtitle,900,t=>{c.font='bold 34px '+font;return c.measureText(t).width;});let y=690;
   for(const line of sub){text(line,540,y,34,ink,'center');y+=40;}
   y=Math.max(744,y+12);
   for(const r of rows){box(80,y,920,r.height-12,'#ffecd3');let x=108;
    if(r.place){box(100,y+16,70,62,r.place===1?'#e9a600':r.place===2?blue:'#fa746b');text(String(r.place),135,y+59,36,'#fff','center');x=190;}
    for(let i=0;i<r.lines.length;i++)text(r.lines[i],x,y+42+i*40,34);
    box(690,y+48+r.lines.length*40-38,292,46,'#dceaff');text(r.value,970,y+42+r.lines.length*40,30,blue,'right');
    if(r.detail)text(r.detail,108,y+r.height-32,24);y+=r.height;
   }
   let ny=1275;const notes=wrap((m.notes||[]).join(' '),920,t=>{c.font='bold 22px '+font;return c.measureText(t).width;});
   for(const line of notes){text(line,80,ny,22);ny+=27;}
   text('Учимся вместе. Растём каждый день.',540,1195,30,ink,'center');text(`${index+1} из ${pages.length}`,540,1230,22,ink,'center');
   return {url:canvas.toDataURL('image/png'),alt:`${m.title}, ${m.period}, ${index+1} из ${pages.length}`,width:W,height:H};
  });
 }
 function filename(source,index){return `slovarium-${source.kind==='month'?'month':'challenge'}-${source.kind==='month'?source.month:source.day}-${String(index+1).padStart(2,'0')}.png`;}
 function plainText(source,hidden){const m=model(source,hidden);return ['СЛОВАРИУМ · '+m.title,m.period,m.subtitle,...m.rows.map(r=>[r.place?r.place+' место':'',r.name,r.value,r.detail].filter(Boolean).join(' · ')),...(m.notes||[]),'Учимся вместе. Растём каждый день.'].join('\n');}
 function pngBlob(url){const bytes=root.atob(url.split(',')[1]);return new root.Blob([Uint8Array.from(bytes,c=>c.charCodeAt(0))],{type:'image/png'});}
 function attach(prefix){
  const $=suffix=>root.document.getElementById(prefix+'-cards-'+suffix);
  let source=null,fingerprint='',snapshot='',opened=false,pages=[],frozen=null,text='',generation=0,busy=false;
  const buttons=['download','all','copy','share','text'];
  function controls(){const ready=Boolean(source&&pages.length&&snapshot===fingerprint&&!busy);$('actions').hidden=!pages.length;for(const key of buttons)$(key).disabled=!ready;$('page').disabled=!ready;}
  function discard(){++generation;busy=false;pages=[];frozen=null;text='';snapshot='';$('images').replaceChildren();$('page').replaceChildren();controls();}
  function clear(){source=null;fingerprint='';opened=false;discard();$('open').disabled=true;$('panel').hidden=true;$('status').textContent='';}
  function prepare(){if(!source)return;discard();try{
   const prepared=render(source,$('hide').checked);frozen=copy(source);text=plainText(frozen,$('hide').checked);
   pages=prepared.map((page,index)=>({...page,blob:pngBlob(page.url),name:filename(frozen,index)}));
   for(const [index,page]of pages.entries()){
    const img=root.document.createElement('img');img.src=page.url;img.alt=page.alt;img.width=W;img.height=H;$('images').append(img);
    const option=root.document.createElement('option');option.value=String(index);option.textContent=`Карточка ${index+1} из ${pages.length}`;$('page').append(option);
   }
   $('page').value='0';snapshot=fingerprint;$('all').textContent=`Скачать все (${pages.length})`;
   $('status').textContent=`Карточек: ${pages.length}. PNG 1080 × 1440. Выберите карточку для копирования или скачивания.`;
  }catch{discard();$('status').textContent='Не удалось подготовить карточку. Попробуйте обновить предпросмотр.';}controls();}
  function ready(){return opened&&source&&pages.length&&snapshot===fingerprint&&!busy;}
  function selected(){return pages[Number($('page').value)]||pages[0];}
  function download(page){const a=root.document.createElement('a');a.href=page.url;a.download=page.name;root.document.body.append(a);try{a.click();}finally{a.remove();}}
  function save(all){if(!ready())return;try{for(const page of all?pages:[selected()])download(page);$('status').textContent=all?'Передано браузеру файлов: '+pages.length+'. Если браузер заблокировал несколько загрузок, скачайте карточки по одной.':'Карточка передана браузеру для скачивания. Проверьте «Загрузки».';}catch{$('status').textContent='Браузер не начал скачивание. Попробуйте скачать выбранную карточку ещё раз.';}}
  function perform(action,success){
   if(!ready())return;const ticket=++generation;busy=true;controls();
   let pending;try{pending=action();}catch(e){pending=Promise.reject(e);}
   Promise.resolve(pending).then(()=>{if(ticket===generation&&opened&&snapshot===fingerprint)$('status').textContent=success;},e=>{if(ticket===generation&&opened&&snapshot===fingerprint)$('status').textContent=e?.name==='AbortError'?'Отправка отменена. Карточки можно скачать.':'Действие недоступно или не разрешено. Скачайте PNG и отправьте вручную.';}).finally(()=>{if(ticket===generation){busy=false;controls();}});
  }
  $('download').onclick=()=>save(false);$('all').onclick=()=>save(true);
  $('copy').onclick=()=>perform(()=>{
   if(!root.isSecureContext||!root.ClipboardItem||!root.navigator?.clipboard?.write)throw Error('unsupported');
   return root.navigator.clipboard.write([new root.ClipboardItem({'image/png':selected().blob})]);
  },'Карточка скопирована как PNG-изображение.');
  $('text').onclick=()=>perform(()=>{if(!root.isSecureContext||!root.navigator?.clipboard?.writeText)throw Error('unsupported');return root.navigator.clipboard.writeText(text);},'Текст скопирован.');
  $('share').onclick=()=>perform(()=>{
   if(!root.isSecureContext||!root.File||!root.navigator?.share||!root.navigator?.canShare)throw Error('unsupported');
   const files=pages.map(p=>new root.File([p.blob],p.name,{type:'image/png'}));
   if(!root.navigator.canShare({files}))throw Error('unsupported');
   return root.navigator.share({files,title:'Словариум'});
  },'Карточки переданы выбранному приложению. Завершите публикацию в нём.');
  $('open').onclick=()=>{if(!source)return;opened=true;$('panel').hidden=false;prepare();};$('refresh').onclick=prepare;$('hide').onchange=()=>{if(opened)prepare();};
  $('close').onclick=()=>{opened=false;discard();$('panel').hidden=true;};clear();
  return {clear,update(value){source=value?copy(value):null;fingerprint=JSON.stringify(source);$('open').disabled=!source;if(!source){discard();$('status').textContent='Нет подтверждённых данных для карточки.';}else if(opened&&snapshot!==fingerprint){++generation;busy=false;$('status').textContent='Данные изменились. Обновите карточку перед дальнейшим использованием.';}controls();}};
 }
 const api={wrap,model,paginate,render,filename,plainText,attach};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SlovariumCards=api;
})(typeof window!=='undefined'?window:globalThis);
