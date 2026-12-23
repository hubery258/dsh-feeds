import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ReadingAssistant,createHostGenerator} from '../reading-assistant.js';
import {ReadingStorage} from '../reading-storage.js';

const article=(id='a')=>({item:{id,title:`Article ${id}`},contentKind:'article',truncated:false,blocks:[{type:'paragraph',text:'Original English paragraph.'}],content:'Original English paragraph.'});
const reply=request=>request.kind==='summary'?{summary:'摘要',language:'英语'}:{translations:request.input.units.map(unit=>({id:unit.id,text:'译文'}))};
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
async function directory(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'rss-control-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;}

test('current article preempts a running request even if provider cancellation is slow',async t=>{
  const dataDir=await directory(t),started=deferred(),calls=[];
  const assistant=new ReadingAssistant({dataDir,generate:async request=>{
    calls.push(request);if(request.input.title==='Article a'){started.resolve();return new Promise(()=>{});}return reply(request);
  }});t.after(()=>assistant.dispose());
  const first=await assistant.request(article('a'),{start:true,foreground:true,owner:'view-a'});await started.promise;
  await assistant.request(article('b'),{start:true,foreground:true,owner:'view-b'});await assistant.queue;
  assert.equal((await assistant.request(article('a'))).status,'paused');
  assert.equal((await assistant.request(article('b'))).status,'ready');
  assert.ok(calls[0].signal.aborted);assert.equal(calls.filter(call=>call.input.title==='Article a').length,1);
  assert.equal(assistant.pending.has(first.key),false);
});

test('manual pause/cancel preserves paid summary, resume does not regenerate it',async t=>{
  const dataDir=await directory(t),translation=deferred();let blocked=true,summaries=0;
  const assistant=new ReadingAssistant({dataDir,generate:async request=>{
    if(request.kind==='summary')summaries++;
    if(request.kind==='translation'&&blocked){translation.resolve();return new Promise(()=>{});}return reply(request);
  }});t.after(()=>assistant.dispose());
  const job=await assistant.request(article(),{start:true});await translation.promise;
  await assistant.control({action:'pause',key:job.key});await assistant.queue;
  assert.equal((await assistant.request(article(),{start:true})).status,'paused');
  await assistant.control({action:'cancel',key:job.key});assert.equal((await assistant.request(article(),{start:true})).status,'cancelled');
  blocked=false;await assistant.request(article(),{start:true,resume:true});await assistant.queue;
  assert.equal(summaries,1);assert.equal((await assistant.request(article())).status,'ready');
});

test('cancelled queued work never calls a model and released owners cannot start late',async t=>{
  const dataDir=await directory(t),started=deferred(),finish=deferred(),calls=[];
  const assistant=new ReadingAssistant({dataDir,generate:async request=>{calls.push(request.input.title);if(request.input.title==='Article a'){started.resolve();await finish.promise;}return reply(request);}});t.after(()=>assistant.dispose());
  await assistant.request(article('a'),{start:true});await started.promise;
  const queued=await assistant.request(article('b'),{start:true});await assistant.control({action:'cancel',key:queued.key});
  await assistant.control({action:'release',owner:'gone'});await assistant.request(article('c'),{start:true,owner:'gone',foreground:true});
  finish.resolve();await assistant.queue;
  assert.ok(calls.every(title=>title==='Article a'));assert.equal((await assistant.request(article('b'))).status,'cancelled');
});

test('a lost view lease pauses abandoned generation',async t=>{
  const dataDir=await directory(t),started=deferred();
  const assistant=new ReadingAssistant({dataDir,leaseMs:35,generate:async()=>{started.resolve();return new Promise(()=>{});}});t.after(()=>assistant.dispose());
  await assistant.request(article(),{start:true,owner:'lost-view'});await started.promise;
  await new Promise(resolve=>setTimeout(resolve,75));await assistant.queue;
  const job=await assistant.request(article());assert.equal(job.status,'paused');assert.equal(job.pauseReason,'expired');
});

test('model identity separates caches and an in-flight job keeps its captured model',async t=>{
  const dataDir=await directory(t),calls=[];let selected='model-a';
  const generate=async request=>{calls.push(request.modelIdentity.model);return reply(request);};
  generate.identity=()=>({provider:'fixture',model:selected});
  const assistant=new ReadingAssistant({dataDir,generate});t.after(()=>assistant.dispose());
  const a=await assistant.request(article(),{start:true});selected='model-b';await assistant.queue;
  assert.deepEqual(calls,['model-a','model-a']);
  const b=await assistant.request(article(),{start:true});await assistant.queue;assert.notEqual(a.key,b.key);
  selected='model-a';assert.equal((await assistant.request(article())).status,'ready');assert.equal(calls.length,4);
});

test('unversioned legacy results are readable but never attributed to the selected model',async t=>{
  const dataDir=await directory(t),value=article();
  const key=createHash('sha256').update(JSON.stringify([3,value.item.id,value.item.title,value.blocks,value.contentKind,value.truncated])).digest('hex');
  const storage=new ReadingStorage(dataDir);
  await storage.save(key,{key,status:'ready',summary:'旧摘要',translations:{'0:0':'旧译文'},completed:1,total:1});
  let calls=0;const assistant=new ReadingAssistant({dataDir,storage,generate:async request=>{calls++;return reply(request);}});t.after(()=>assistant.dispose());
  const result=await assistant.request(value,{start:true});await assistant.queue;
  assert.equal(result.status,'legacy');assert.equal(result.model,null);assert.equal(result.summary,'旧摘要');assert.equal(calls,0);
  await assistant.request(value,{start:true,force:true,resume:true});await assistant.queue;
  assert.equal((await assistant.request(value)).status,'ready');assert.equal(calls,2);
});

test('clear cache stops pending work and leaves subscription data untouched',async t=>{
  const dataDir=await directory(t),started=deferred();await fs.writeFile(path.join(dataDir,'state.json'),'PRIVATE_SUBSCRIPTIONS');
  const assistant=new ReadingAssistant({dataDir,generate:async()=>{started.resolve();return new Promise(()=>{});}});t.after(()=>assistant.dispose());
  await assistant.request(article(),{start:true});await started.promise;
  const result=await assistant.control({action:'clear-cache'});
  assert.equal(result.cache.count,0);assert.equal(await fs.readFile(path.join(dataDir,'state.json'),'utf8'),'PRIVATE_SUBSCRIPTIONS');
  assert.equal(assistant.jobs.size,0);
});

test('diagnostic logging defaults off; enabled logs capture replies and clearing does not recreate them',async t=>{
  const dataDir=await directory(t),storage=new ReadingStorage(dataDir);
  const gate=deferred(),started=deferred();let hold=false;
  const ctx={get:name=>name==='llm'?{async *stream(){if(hold){started.resolve();await gate.promise;}yield {type:'text-delta',index:0,text:'{"summary":"结果"}'};yield {type:'finish',reason:{kind:'stop'}};}}:{currentSelection:()=>({provider:'fixture',model:'model'})}};
  const generate=createHostGenerator(ctx,dataDir,storage);
  const request={system:'Summary',input:{text:'ARTICLE_TEXT'},maxTokens:100,signal:new AbortController().signal,kind:'summary'};
  assert.equal((await generate(request)).summary,'结果');assert.equal((await storage.status()).logs.count,0);
  await storage.configure({diagnostics:true});await generate(request);
  let files=await fs.readdir(storage.logDir);const record=JSON.parse(await fs.readFile(path.join(storage.logDir,files[0]),'utf8'));
  assert.match(JSON.stringify(record),/ARTICLE_TEXT/);assert.match(record.response,/结果/);
  hold=true;const running=generate(request);await started.promise;await storage.prune({clearLogs:true});gate.resolve();await running;
  assert.equal((await storage.status()).logs.count,0);
});

test('retention removes expired/overflow files, ignores symlinks, and honors active caches',async t=>{
  const dataDir=await directory(t),storage=new ReadingStorage(dataDir),key='a'.repeat(64),protectedKey='b'.repeat(64);
  await storage.save(key,{old:true});await storage.save(protectedKey,{active:true});
  const old=new Date(Date.now()-40*86400000);
  for(const id of [key,protectedKey])await fs.utimes(path.join(storage.cacheDir,id+'.json'),old,old);
  assert.equal(await storage.read(key),null);
  await storage.prune({protectedKeys:new Set([protectedKey])});assert.equal((await storage.status()).cache.count,1);
  for(let index=0;index<202;index++)await storage.save(index.toString(16).padStart(64,'0'),{index});
  await storage.prune();assert.equal((await storage.status()).cache.count,200);
  await assert.rejects(storage.configure({cacheDays:0}),/1–365/);
  await assert.rejects(storage.save('../outside',{}),/Invalid cache/);
  const outside=path.join(dataDir,'outside');await fs.mkdir(outside);await fs.writeFile(path.join(outside,'keep.json'),'keep');
  await fs.symlink(path.join(outside,'keep.json'),path.join(storage.cacheDir,'f'.repeat(64)+'.json'),process.platform==='win32'?'file':undefined).catch(error=>{if(error.code!=='EPERM')throw error;});
  await storage.prune({clearCache:true});assert.equal(await fs.readFile(path.join(outside,'keep.json'),'utf8'),'keep');
});

test('concurrent settings updates preserve independent fields and survive restart',async t=>{
  const dataDir=await directory(t),storage=new ReadingStorage(dataDir);
  await Promise.all([storage.configure({diagnostics:true}),storage.configure({cacheDays:7})]);
  assert.deepEqual(await new ReadingStorage(dataDir).load(),{diagnostics:true,cacheDays:7});
});
