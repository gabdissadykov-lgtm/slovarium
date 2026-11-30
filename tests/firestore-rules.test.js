'use strict';
// Run only against a local demo emulator loaded with this repository's rules.
const {test}=require('node:test'),assert=require('node:assert/strict');
const host=process.env.FIRESTORE_EMULATOR_HOST;
test('Firestore Rules: family isolation, archived reads/writes, generation revocation, permanent deletion and atomic batches',{skip:!host},async()=>{
 assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/,'Only an isolated local emulator is allowed');
 const project='demo-slovarium-rules',base=`http://${host}/v1/projects/${project}/databases/(default)/documents`;
 const parent='rules-parent',other='rules-other',child='rules-child',device='rules-anonymous-device';
 const profile=`families/${parent}/children/${child}`,devicePath=`devices/${device}`;
 function value(x){if(x===null)return {nullValue:null};if(Array.isArray(x))return {arrayValue:{values:x.map(value)}};if(typeof x==='object')return {mapValue:{fields:fields(x)}};if(typeof x==='boolean')return {booleanValue:x};if(typeof x==='number')return {integerValue:String(x)};return {stringValue:x};}
 function fields(x){return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,value(v)]));}
 function token(uid,provider){const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);return encode({alg:'none',typ:'JWT'})+'.'+encode({iss:`https://securetoken.google.com/${project}`,aud:project,iat:now,exp:now+3600,sub:uid,user_id:uid,auth_time:now,firebase:{identities:{},sign_in_provider:provider}})+'.';}
 const owner={uid:parent,provider:'google.com'},kid={uid:device,provider:'anonymous'},stranger={uid:other,provider:'google.com'};
 async function request(path,method,body,user){const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+token(user.uid,user.provider)}:{})},...(body?{body:JSON.stringify(body)}:{})});const text=await response.text();return {status:response.status,text};}
 const read=(path,user)=>request('/'+path,'GET',null,user);
 const write=(path,data,user,patch=false)=>request('/'+path+(patch?'?'+Object.keys(data).map(k=>'updateMask.fieldPaths='+encodeURIComponent(k)).join('&'):''),'PATCH',{fields:fields(data)},user);
 const ok=r=>assert.ok(r.status>=200&&r.status<300,r.status+' '+r.text);
 const denied=r=>assert.equal(r.status,403,r.text);
 // Clean only this named demo database. This endpoint never contacts production.
 const cleared=await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`,{method:'DELETE'});assert.ok(cleared.ok);
 const wallet={version:1,words:[],sentences:[],exchanges:[]};
 const checkpointAccess={version:1,legacy:false,unlocked:1,lastAttempt:''};
 ok(await write(profile,{name:'Әлия',wallet,checkpointAccess,activity:false},owner));
 denied(await write(`families/${parent}/children/invalid`,{name:'X',wallet,activity:false,archived:true,accessVersion:1},owner));
 ok(await write(devicePath,{family:'',child:''},kid));
 ok(await write(devicePath,{family:parent,child},owner,true)); // Legacy generation zero.
 ok(await read(profile,kid));denied(await read(profile,stranger));denied(await read(profile));
 denied(await write(profile,{name:'Hacked'},kid,true));denied(await write(profile,{archived:true,accessVersion:1},kid,true));
 denied(await write(profile,{name:'Hacked'},stranger,true));
 // New child and device binding commit atomically; an occupied code cannot be moved.
 const freshUid='new-anonymous-device-123456789',freshKid={uid:freshUid,provider:'anonymous'},freshProfile=`families/${parent}/children/atomic-child`;
 ok(await write('devices/'+freshUid,{family:'',child:''},freshKid));
 const createAndPair=(profilePath,uid,user)=>request(':commit','POST',{writes:[
  {update:{name:`projects/${project}/databases/(default)/documents/${profilePath}`,fields:fields({name:'Әлия',wallet,checkpointAccess,activity:false,archived:false,accessVersion:0})},currentDocument:{exists:false}},
  {update:{name:`projects/${project}/databases/(default)/documents/devices/${uid}`,fields:fields({family:parent,child:profilePath.split('/').at(-1),accessVersion:0})},currentDocument:{exists:true}}
 ]},user);
 denied(await createAndPair(freshProfile,freshUid,kid));
 denied(await createAndPair(freshProfile,freshUid,stranger));
 assert.equal((await read(freshProfile,owner)).status,404);
 ok(await createAndPair(freshProfile,freshUid,owner));ok(await read(freshProfile,freshKid));
 const orphan=`families/${parent}/children/should-not-exist`;
 denied(await createAndPair(orphan,freshUid,owner));assert.equal((await read(orphan,owner)).status,404);
 denied(await write('devices/'+freshUid,{family:parent,child:'missing-profile',accessVersion:0},owner));
 denied(await write('devices/'+freshUid,{family:other,child:'atomic-child',accessVersion:0},stranger));
 denied(await write('devices/'+freshUid,{family:parent,child:'atomic-child',accessVersion:1},owner));
 // A new empty device can still attach to an existing active profile.
 const extraUid='extra-anonymous-device-123456789';ok(await write('devices/'+extraUid,{family:'',child:''},{uid:extraUid,provider:'anonymous'}));
 ok(await write('devices/'+extraUid,{family:parent,child:'atomic-child',accessVersion:0},owner));
 // Hint payments are append-only wallet operations with fixed price and nonnegative balance.
 const hintModel=require('../cloud-model.js');
 let hw=hintModel.addReward(hintModel.emptyWallet(),'words','m1-r001');
 ok(await write(freshProfile,{wallet:hw,activity:true},freshKid,true));
 const paid=hintModel.buyHint(hw,'m1-r001','kk',1);
 denied(await write(freshProfile,{wallet:{...paid,spent:0},activity:true},freshKid,true));
 denied(await write(freshProfile,{wallet:paid,activity:true},kid,true));
 ok(await write(freshProfile,{wallet:paid,activity:true},freshKid,true));
 ok(await write(freshProfile,{wallet:paid,activity:true},freshKid,true)); // replay cannot charge twice
 denied(await write(freshProfile,{wallet:{...paid,spent:10},activity:true},freshKid,true));
 denied(await write(freshProfile,{wallet:{...paid,hints:{}},activity:true},freshKid,true));
 denied(await write(freshProfile,{wallet:{...paid,hints:{...paid.hints,'m1-r001_kk_2':{entry:'m1-r001',lang:'kk',position:2}}},activity:true},freshKid,true));
 hw=hintModel.buyHint(paid,'m1-r001','kk',2);ok(await write(freshProfile,{wallet:hw,activity:true},freshKid,true));
 denied(await write(freshProfile,{wallet:{...hintModel.buyHint(hintModel.addReward(hw,'words','m1-r002'),'m1-r001','kk',3),words:hw.words},activity:true},freshKid,true));
 const rewarded2=hintModel.addReward(hw,'words','m1-r002');ok(await write(freshProfile,{wallet:rewarded2,activity:true},freshKid,true));
 const exchanged2=hintModel.exchange(rewarded2,10,'2026-11-28T10:00:00.000Z');
 denied(await write(freshProfile,{wallet:exchanged2,activity:true},freshKid,true));
 ok(await write(freshProfile,{wallet:exchanged2},owner,true));
 // Child cannot manufacture the initial spent total from arbitrary legacy exchanges.
 const legacyHint=hintModel.exchange(hintModel.addReward(hintModel.emptyWallet(),'words','m1-r001'),10,'2026-11-28T10:00:00.000Z');
 ok(await write(freshProfile,{wallet:legacyHint},owner,true));
 denied(await write(freshProfile,{wallet:hintModel.migrateWallet(legacyHint),activity:true},freshKid,true));
 ok(await write(freshProfile,{wallet:hintModel.migrateWallet(legacyHint)},owner,true));
 // 020: every answer and final bonus/access must be atomic and immutable.
 const C=require('../checkpoint.js'),core=require('../script.js'),M=require('../cloud-model.js');
 const cp=`families/${parent}/children/checkpoint-child`,cu='checkpoint-device',ck={uid:cu,provider:'anonymous'};
 ok(await write(cp,{name:'Checkpoint',wallet,checkpointAccess,activity:false},owner));
 denied(await write(`families/${parent}/children/bypass-old-client`,{name:'Bypass',wallet,activity:false},owner));
 ok(await write('devices/'+cu,{family:'',child:''},ck));ok(await write('devices/'+cu,{family:parent,child:'checkpoint-child',accessVersion:0},owner));
 const cw=(path,data,mask,timed=true)=>({update:{name:`projects/${project}/databases/(default)/documents/${path}`,fields:fields(data)},...(mask?{updateMask:{fieldPaths:Object.keys(data)}}:{}),...(timed?{updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}:{})});
 const cb=(writes,user=ck)=>request(':commit','POST',{writes},user);
 let a=C.begin(1,C.makePlan(1,core.courseEntries,{})),aid='attempt-one';
 const ad=x=>({...x,accessVersion:0});
 denied(await cb([cw(cp+'/checkpoints/'+aid,ad(a))])); // ordinary lessons required
 denied(await write(cp,{checkpointAccess:{...checkpointAccess,unlocked:9}},owner,true));
 denied(await write(cp,{wallet:M.checkpointBonus(wallet,1,aid),activity:true},ck,true));
 denied(await write(cp,{wallet:M.addReward(wallet,'words','m2-r091'),activity:true},ck,true));
 let study={words:[],sentences:[]};
 for(const l of Object.values(core.courseLessons).filter(l=>l.module===1)){
  const n=l.entries.length,score={firstTryCorrect:n*2,errors:0,total:n*2};
  ok(await cb([cw(cp+'/results/'+l.id,{signature:l.signature,cards:score,sentences:null},false,false),cw(cp,{activity:true},true,false)]));
  ok(await cb([cw(cp+'/moduleStudy/1',{words:[...study.words,l.id],sentences:study.sentences,lastLesson:l.id,accessVersion:0})]));
  ok(await cb([cw(cp+'/results/'+l.id,{signature:l.signature,cards:score,sentences:{...score,format:2,englishFirstTry:n,translationFirstTry:n}},false,false)]));
  study={words:[...study.words,l.id],sentences:[...study.sentences,l.id]};
  ok(await cb([cw(cp+'/moduleStudy/1',{...study,lastLesson:l.id,accessVersion:0})]));
 }
 const corrupt={...a,plan:{...a.plan,wordIds:Array(20).fill(a.plan.wordIds[0])}};
 denied(await cb([cw(cp+'/checkpoints/bad-plan',ad(corrupt))]));
 denied(await cb([cw(cp+'/checkpoints/'+aid,ad(a))],owner));
 ok(await cb([cw(cp+'/checkpoints/'+aid,ad(a))]));
 denied(await cb([cw(cp+'/checkpoints/'+aid,ad({...a,status:'completed'}))]));
 for(let step=0;step<40;step++){
  const e={attempt:aid,step,kind:step<20?'words':'sentences',entry:step<20?a.plan.wordIds[step]:a.plan.sentenceIds[step-20],clean:true,errors:0,helped:false,revealed:false,accessVersion:0};
  const next=C.answer(a,e),answerPath=cp+'/checkpointAnswers/'+aid+'_'+step;
  if(step===0){denied(await cb([cw(answerPath,e)]));denied(await cb([cw(cp+'/checkpoints/'+aid,ad(next))]));denied(await cb([cw(answerPath,{...e,clean:true,helped:true}),cw(cp+'/checkpoints/'+aid,ad(next))]));}
  ok(await cb([cw(answerPath,e),cw(cp+'/checkpoints/'+aid,ad(next))]));
  if(step===0)denied(await cb([cw(answerPath,e),cw(cp+'/checkpoints/'+aid,ad(next))]));a=next;
 }
 const done=C.finish(a),bw=M.checkpointBonus(wallet,1,aid),accessDone=C.advanceAccess(checkpointAccess,done,aid);
 denied(await cb([cw(cp+'/checkpoints/'+aid,ad(done))]));
 denied(await write(cp,{checkpointAccess:accessDone,wallet:bw,activity:true},ck,true));
 ok(await cb([cw(cp+'/checkpoints/'+aid,ad(done)),cw(cp,{checkpointAccess:accessDone,wallet:bw,activity:true},true,false)]));
 denied(await cb([cw(cp+'/checkpoints/'+aid,ad(done)),cw(cp,{checkpointAccess:accessDone,wallet:bw,activity:true},true,false)]));
 denied(await write(cp,{wallet:{...bw,bonuses:[1,2]},activity:true},owner,true));
 const paidBonus=M.buyHint(bw,'m1-r001','kk',0);ok(await write(cp,{wallet:paidBonus,activity:true},ck,true));
 ok(await write(cp,{wallet:M.addReward(paidBonus,'words','m2-r091'),activity:true},ck,true));
 denied(await read(cp+'/checkpoints/'+aid,stranger));
 denied(await cb([cw(cp+'/checkpoints/'+aid,ad({...done,status:'active'}))]));

 // Review events and materialized summaries must commit together with an exact transition.
 const review=require('../review.js');let rs=null;
 const reviewPath=freshProfile+'/review/words_m1-r001';
 async function reviewWrite(e,user=freshKid,edit=x=>x,failed=false){
  const eid=review.eventId(e),next=review.transition(rs,e,failed),version=0;
  const ev={...e,revision:next.revision,accessVersion:version},summary={...next,accessVersion:version};delete summary.updatedAt;
  const result=await request(':commit','POST',{writes:[
   {update:{name:`projects/${project}/databases/(default)/documents/${freshProfile}/reviewEvents/${eid}`,fields:fields(ev)},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]},
   {update:{name:`projects/${project}/databases/(default)/documents/${reviewPath}`,fields:fields(edit(summary))},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}
  ]},user);if(result.status===200)rs=summary;return result;
 }
 const reviewEvent=(session,type='bad',reason='error',cycle=rs?.cycle||'',oralIndex=-1)=>review.event('words','m1-r001',session,type,reason,cycle,oralIndex);
 const initialReview=reviewEvent('initial');
 denied(await reviewWrite(reviewEvent('no-cycle','ok','success')));denied(await reviewWrite(reviewEvent('no-cycle-practice','practice','practice')));
 denied(await reviewWrite(initialReview,stranger));denied(await reviewWrite(initialReview,owner));
 denied(await reviewWrite(initialReview,freshKid,x=>({...x,successes:['forged','forged2']})));
 ok(await reviewWrite(initialReview));const oldReviewCycle=rs.cycle;
 ok(await read(reviewPath,freshKid));ok(await read(reviewPath,owner));denied(await read(reviewPath,kid));denied(await read(reviewPath,stranger));
 denied(await write(reviewPath,{successes:['forged']},freshKid,true));
 const eventPath=freshProfile+'/reviewEvents/'+review.eventId(initialReview);
 denied(await write(eventPath,{reason:'help'},freshKid,true));denied(await request('/'+eventPath,'DELETE',null,freshKid));denied(await request('/'+eventPath,'DELETE',null,owner));
 ok(await reviewWrite(reviewEvent('one','ok','success')));assert.equal(rs.successes.length,1);
 denied(await reviewWrite(reviewEvent('one','ok','success'))); // actual client treats existing event as a no-op
 ok(await reviewWrite(reviewEvent('two','ok','success')));assert.equal(rs.successes.length,2);
 ok(await reviewWrite(reviewEvent('reset','bad','help')));assert.equal(rs.successes.length,0);
 ok(await reviewWrite(reviewEvent('late','ok','success',oldReviewCycle)));assert.equal(rs.successes.length,0);
 // A bad event in the same session prevents a later fake clean success.
 const failedSame=reviewEvent('same');ok(await reviewWrite(failedSame));
 const sameOk=reviewEvent('same','ok','success');
 denied(await reviewWrite(sameOk)); // helper falsely assumes no prior failure; the rules catch it
 ok(await reviewWrite(sameOk,freshKid,x=>x,true));assert.equal(rs.successes.length,0);
 // A different clean session remains valid.
 ok(await reviewWrite(reviewEvent('after','ok','success')));assert.equal(rs.successes.length,1);
 const activeCycle=rs.cycle;ok(await reviewWrite(reviewEvent('manual','manual','manual')));assert.equal(rs.cycle,activeCycle);assert.equal(rs.successes.length,1);
 // Parents can only add oral evidence tied to a completed v019 check and the actual task index.
 const checkId='review-oral';ok(await write(freshProfile+'/checks/'+checkId,{id:checkId,reviewVersion:1,status:'completed',tasks:[{entry:'m1-r001'}],grades:[2]},owner));
 denied(await reviewWrite(reviewEvent(checkId,'bad','oral','',0),freshKid));
 denied(await reviewWrite(reviewEvent(checkId,'bad','oral','',1),owner));
 ok(await reviewWrite(reviewEvent(checkId,'bad','oral','',0),owner));assert.equal(rs.successes.length,0);
 ok(await write(freshProfile,{archived:true,accessVersion:1},owner,true));denied(await read(reviewPath,freshKid));denied(await reviewWrite(reviewEvent('revoked')));
 ok(await write(freshProfile,{deleting:true,archived:true,accessVersion:2},owner,true));
 denied(await request('/'+eventPath,'DELETE',null,stranger));ok(await request('/'+eventPath,'DELETE',null,owner));ok(await request('/'+reviewPath,'DELETE',null,owner));
 // Self-assessment is isolated, typed, versioned and cannot change rewards/results.
 const markPath=profile+'/preparation/words_m1-r001';
 const mark={kind:'words',entry:'m1-r001',known:true,accessVersion:0};
 const markWrite=(path,data,user)=>request(':commit','POST',{writes:[{update:{name:`projects/${project}/databases/(default)/documents/${path}`,fields:fields(data)},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}]},user);
 ok(await markWrite(markPath,mark,kid));ok(await read(markPath,kid));ok(await read(markPath,owner));
 denied(await read(markPath,stranger));denied(await read(markPath));denied(await markWrite(markPath,mark,owner));
 denied(await markWrite(markPath,{...mark,known:'yes'},kid));denied(await markWrite(markPath,{...mark,wallet},kid));denied(await markWrite(markPath,{...mark,accessVersion:9},kid));
 denied(await markWrite(profile+'/preparation/words_fake',{...mark,entry:'fake'},kid));denied(await markWrite(profile+'/preparation/sentences_m1-r001',mark,kid));
 denied(await write(markPath,{...mark,updatedAt:'fake-clock'},kid));
 ok(await markWrite(profile+'/preparation/sentences_m1-r001',{...mark,kind:'sentences',known:false},kid));
 denied(await request('/'+markPath,'DELETE',null,kid));denied(await request('/'+markPath,'DELETE',null,owner));
 // Oral checks: private plans, minimal current prompt, readiness-only child writes.
 const oralPrivate=profile+'/checks/session',oralLive=profile+'/checkLive/current';
 const invitation={session:'session',status:'waiting',step:0,total:10,ready:false,prompt:'house',from:'en',to:'kk',word:1};
 ok(await write(oralPrivate,{tasks:[{answer:'үй'}],grades:[]},owner));
 ok(await write(oralLive,invitation,owner));
 ok(await read(oralLive,kid));denied(await read(oralPrivate,kid));denied(await read(profile+'/checks',kid));
 denied(await read(oralLive,stranger));denied(await read(oralPrivate,stranger));denied(await read(oralLive));
 denied(await write(oralPrivate,{grades:[0]},kid,true));denied(await write(oralLive,{step:1},kid,true));
 denied(await write(oralLive,{ready:true,prompt:'cheat'},kid,true));
 ok(await write(oralLive,{ready:true},kid,true));
 denied(await write(oralLive,{ready:false},kid,true));
 ok(await write(oralLive,{status:'active'},owner,true));denied(await write(oralLive,{ready:true},kid,true));
 denied(await write(oralLive,{step:2},stranger,true));
 const rewarded={...wallet,words:['m1-r001']};
 ok(await write(profile,{wallet:rewarded,activity:true},kid,true));
 const score={signature:'rules-test',cards:{total:20,firstTryCorrect:20,errors:0}};
 ok(await write(profile+'/results/m1-l1',score,kid));
 ok(await write(profile+'/exchanges/0',{amount:1,at:'test'},owner));
 denied(await write(profile+'/exchanges/1',{amount:1,at:'test'},kid));
 denied(await write(profile,{archived:true},owner,true)); // Archive must revoke generation atomically.
 ok(await write(profile,{archived:true,accessVersion:1},owner,true));
 ok(await read(profile,owner));ok(await read(profile+'/results/m1-l1',owner));denied(await read(markPath,kid));denied(await markWrite(markPath,mark,kid));
 denied(await read(oralLive,kid));denied(await write(oralLive,{step:1},owner,true));
 denied(await read(profile,kid));denied(await read(profile+'/results/m1-l1',kid));denied(await read(profile+'/exchanges/0',kid));
 denied(await write(profile,{wallet:{...rewarded,words:['m1-r001','m1-r002']},activity:true},kid,true));
 denied(await write(profile+'/results/m1-l2',score,kid));denied(await write(profile+'/results/m1-l2',score,owner));
 denied(await write(profile+'/exchanges/1',{amount:1},owner));
 denied(await write(profile,{wallet},owner,true));denied(await write(devicePath,{family:parent,child,accessVersion:1},owner,true));
 denied(await write(profile,{archived:false,accessVersion:0},owner,true));
 ok(await write(profile,{archived:false,accessVersion:1},owner,true));
 denied(await read(profile,kid)); // Restoring does not revive legacy devices.
 denied(await write(devicePath,{family:parent,child},owner)); // An old client cannot rebind without the new generation.
 ok(await write(devicePath,{family:parent,child,accessVersion:1},owner,true));
 ok(await read(profile,kid));ok(await read(profile+'/results',kid));
 denied(await write(profile,{wallet:{...rewarded,words:['m1-r001','m1-r001']},activity:true},kid,true));
 denied(await write(profile,{accessVersion:0},kid,true));denied(await write(profile,{accessVersion:0},owner,true));
 const after=JSON.parse((await read(profile,owner)).text);assert.equal(after.fields.wallet.mapValue.fields.words.arrayValue.values.length,1);
 // Archiving and mutating a result in one batch is forbidden for the parent too.
 const batch=await request(':commit','POST',{writes:[
  {update:{name:`projects/${project}/databases/(default)/documents/${profile}`,fields:fields({archived:true,accessVersion:2})},updateMask:{fieldPaths:['archived','accessVersion']}},
  {update:{name:`projects/${project}/databases/(default)/documents/${profile}/results/m1-l2`,fields:fields(score)}}
 ]},owner);denied(batch);
 assert.equal(JSON.parse((await read(profile,owner)).text).fields.archived.booleanValue,false);
 // Archived profile state and balances cannot be destroyed by DELETE.
 denied(await request('/'+profile,'DELETE',null,owner));
 ok(await write(profile,{name:'Әлия Новый'},owner,true));ok(await read(profile,kid));
 // Permanent deletion: only a locked profile permits cleanup, and a lock cannot be undone.
 denied(await request('/'+oralPrivate,'DELETE',null,owner));
 const fingerprint=`families/${parent}/imports/opaque-fingerprint`;
 ok(await write(fingerprint,{child,createdAt:'test'},owner));
 denied(await write(fingerprint,{used:true},owner));
 denied(await request('/'+profile+'/results/m1-l1','DELETE',null,owner));
 denied(await write(profile,{deleting:true,archived:true,accessVersion:2},kid,true));
 denied(await write(profile,{deleting:true,archived:true,accessVersion:1},owner,true));
 const invalidLock=await request(':commit','POST',{writes:[
  {update:{name:`projects/${project}/databases/(default)/documents/${profile}`,fields:fields({deleting:true,archived:true,accessVersion:2})},updateMask:{fieldPaths:['deleting','archived','accessVersion']}},
  {update:{name:`projects/${project}/databases/(default)/documents/${profile}/results/m1-l2`,fields:fields(score)}}
 ]},owner);denied(invalidLock);
 ok(await write(profile,{deleting:true,archived:true,accessVersion:2},owner,true));
 denied(await read(oralLive,kid));denied(await write(oralPrivate,{grades:[1]},owner,true));
 ok(await request('/'+markPath,'DELETE',null,owner));ok(await request('/'+profile+'/preparation/sentences_m1-r001','DELETE',null,owner));
 ok(await request('/'+oralPrivate,'DELETE',null,owner));ok(await request('/'+oralLive,'DELETE',null,owner));
 denied(await read(profile,kid));denied(await read(profile+'/results',kid));
 denied(await write(profile,{deleting:false,archived:false,accessVersion:2},owner,true));
 denied(await write(profile,{name:'Restored'},owner,true));
 denied(await write(profile,{wallet},owner,true));
 denied(await write(profile+'/results/m1-l2',score,owner));
 denied(await write(profile+'/exchanges/1',{amount:1},owner));
 denied(await write(`families/${parent}/imports/late-import`,{child,createdAt:'late'},owner));
 denied(await write(devicePath,{family:parent,child,accessVersion:2},owner,true));
 denied(await request('/'+profile+'/results/m1-l1','DELETE',null,kid));
 denied(await request('/'+profile+'/results/m1-l1','DELETE',null,stranger));
 denied(await write(fingerprint,{used:true,child},owner));
 ok(await write(fingerprint,{used:true},owner));
 assert.deepEqual(JSON.parse((await read(fingerprint,owner)).text).fields,{used:{booleanValue:true}});
 ok(await request(':commit','POST',{writes:[
  {delete:`projects/${project}/databases/(default)/documents/${profile}/results/m1-l1`},
  {delete:`projects/${project}/databases/(default)/documents/${profile}/exchanges/0`}
 ]},owner));
 ok(await write(devicePath,{family:'',child:''},owner));
 denied(await request('/'+profile,'DELETE',null,stranger));
 ok(await request('/'+profile,'DELETE',null,owner));
 assert.equal((await read(profile,owner)).status,404);
 assert.equal(JSON.parse((await read(profile+'/results',owner)).text).documents,undefined);
 assert.equal(JSON.parse((await read(profile+'/exchanges',owner)).text).documents,undefined);
 denied(await write(profile,{wallet:rewarded,activity:true},kid,true));
 denied(await write(profile+'/results/m1-l1',score,kid));
 ok(await write(`families/${parent}/children/new-child`,{name:'Әлия Новый',wallet,checkpointAccess,activity:false},owner));
 denied(await read(`families/${parent}/children/new-child`,kid));

});
