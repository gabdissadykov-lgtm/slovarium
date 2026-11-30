/* Shared pure operations: browser and Node tests use the same rules. */
(function(root){
'use strict';
const emptyWallet=()=>({version:1,words:[],sentences:[],exchanges:[]});
const earned=w=>w.words.length*10+w.sentences.length*20+(w.bonuses?.length||0)*200;
const netEarned=w=>earned(w)-(w.returned||0)+(w.restored||0);
const spent=w=>w.version>=2?w.spent:w.exchanges.reduce((sum,e)=>sum+e.amount,0);
const balance=w=>Math.max(0,netEarned(w)-spent(w));
const withheld=w=>Math.max(0,spent(w)-netEarned(w));
const migrateWallet=w=>w.version>=2?w:{...w,version:2,spent:w.exchanges.reduce((sum,e)=>sum+e.amount,0),hints:{},lastHint:''};
const hintKey=(entry,lang,position)=>`${entry}_${lang}_${position}`;
function buyHint(w,entry,lang,position){
 if(!/^m[1-9]-r\d{3}$/.test(entry)||!['kk','ru'].includes(lang)||!Number.isInteger(position)||position<0||position>199)throw Error('Неверная подсказка');
 const next=migrateWallet(w),key=hintKey(entry,lang,position);
 if(Object.hasOwn(next.hints,key))return next;
 if(balance(next)<5)throw Error('Для подсказки нужно 5 словари');
 return {...next,spent:next.spent+5,lastHint:key,hints:{...next.hints,[key]:{entry,lang,position}}};
}
function bonusWallet(w){const n=migrateWallet(w);return n.version>=3?n:{...n,version:3,bonuses:[],lastBonusAttempt:''};}
function checkpointBonus(w,module,attempt){if(!Number.isInteger(module)||module<1||module>9||typeof attempt!=='string'||!attempt)throw Error('Invalid bonus');const n=bonusWallet(w);return n.bonuses.includes(module)?n:{...n,bonuses:[...n.bonuses,module],lastBonusAttempt:attempt};}
function recoveryState(w,entry){return w.recoveries?.[entry]||{generation:0,revoked:false,confirmed:false,check:'',sequence:0};}
function recoveryWallet(w){const n=bonusWallet(w);return n.version===4?n:{...n,version:4,returned:0,restored:0,recoveries:{},lastRecovery:''};}
function assessWord(w,item,check,confirmed,event){
 const n=recoveryWallet(w),old=recoveryState(n,item.entry);
 const revoke=check.sequence>old.sequence&&!confirmed&&item.paid&&n.words.includes(item.entry)&&item.generation===old.generation&&!old.revoked;
 const state={...old,...(check.sequence>old.sequence?{confirmed,check:check.id,sequence:check.sequence}:{}),...(revoke?{generation:old.generation+1,revoked:true}:{})};
 return {...n,returned:n.returned+(revoke?10:0),recoveries:{...n.recoveries,[item.entry]:state},lastRecovery:event};
}
function restoreWord(w,entry,generation,event){
 const n=recoveryWallet(w),old=recoveryState(n,entry);
 if(!old.revoked||old.generation!==generation)return n;
 return {...n,restored:n.restored+10,recoveries:{...n.recoveries,[entry]:{...old,generation:old.generation+1,revoked:false}},lastRecovery:event};
}
function addReward(w,kind,id){
 if(!['words','sentences'].includes(kind))throw Error('Неверный тип награды');
 return w[kind].includes(id)?w:{...w,[kind]:[...w[kind],id]};
}
function exchange(w,expected,date){
 if(balance(w)<=0||balance(w)!==expected)throw Error('Баланс изменился. Проверьте сумму и подтвердите обмен заново.');
 return {...w,...(w.version>=2?{spent:w.spent+expected}:{}),exchanges:[...w.exchanges,{amount:expected,date}]};
}
function better(old,candidate){
 return !old||candidate.firstTryCorrect>old.firstTryCorrect||candidate.firstTryCorrect===old.firstTryCorrect&&candidate.errors<old.errors;
}
function mergeResults(old,next){
 const result={...old};
 for(const level of ['cards','sentences','legacySentences'])if(next[level]&&better(result[level],next[level]))result[level]=next[level];
 return {...result,signature:next.signature};
}
const accessVersion=profile=>profile.accessVersion??0;
const isActive=profile=>Boolean(profile)&&profile.archived!==true&&profile.deleting!==true;
function requireActive(profile,expectedVersion=accessVersion(profile||{})){
 if(!isActive(profile)||accessVersion(profile)!==expectedVersion)throw Error('Доступ к профилю отключён. Обратитесь к родителю.');
 return profile;
}
function participantName(value){
 const name=typeof value==='string'?value.trim():'';
 if(!name||name.length>40)throw Error('Введите имя от 1 до 40 символов');
 return name;
}
function archiveParticipant(profile,archived){
 if(profile.deleting===true)throw Error('Удаление профиля уже началось');
 if(typeof archived!=='boolean')throw Error('Неверное состояние участника');
 if((profile.archived===true)===archived)return profile;
 return {...profile,archived,accessVersion:accessVersion(profile)+(archived?1:0)};
}
function beginDeletion(profile){
 return profile.deleting===true?profile:{...profile,deleting:true,archived:true,accessVersion:accessVersion(profile)+1};
}
function profileQueueKey(key,family,child){
 return key.startsWith('slovarium.pending:')&&key.replace(/:v\d+$/,'').endsWith(`:${family}:${child}`);
}
const api={emptyWallet,earned,netEarned,balance,withheld,spent,recoveryState,recoveryWallet,assessWord,restoreWord,migrateWallet,bonusWallet,checkpointBonus,hintKey,buyHint,addReward,exchange,better,mergeResults,accessVersion,isActive,requireActive,participantName,archiveParticipant,beginDeletion,profileQueueKey};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.SlovariumCloudModel=api;
})(typeof window==='undefined'?globalThis:window);
