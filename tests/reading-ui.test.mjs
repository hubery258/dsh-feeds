import test from 'node:test';
import assert from 'node:assert/strict';
import {createHarness,sample,text} from './client-harness.mjs';
const loadArticle=async id=>({ok:true,value:{item:sample.items.find(item=>item.id===id),feed:{},content:'Original body',contentKind:'article'}});

test('rapid navigation starts only the current article and releases the closed view',async t=>{
  const calls=[],controls=[];
  const h=createHarness({snapshot:sample,virtualTime:true,prefs:{readMode:'manual'},helpers:{loadArticle,
    loadAnalysis:async(id,start,retry,signal,options)=>{calls.push({id,start,options});return {ok:true,value:{key:id,status:'idle',translations:{}}};},
    controlAnalysis:async payload=>{controls.push(payload);return {ok:true,value:{}};},
  }});t.after(()=>h.dispose());await h.flush();await h.click('Article A');await h.click('Article B');await h.advance(350);
  assert.deepEqual(calls.filter(call=>call.start).map(call=>call.id),['i2']);
  assert.ok(controls.some(control=>control.action==='release'));assert.ok(calls.at(-1).options.owner);
  assert.equal(calls.at(-1).options.foreground,true);
});

test('pause and resume buttons call the reading control protocol and preserve summary',async t=>{
  const calls=[],controls=[],job={key:'key',status:'running',summary:'已有摘要',translations:{},completed:0,total:1};
  const h=createHarness({snapshot:sample,virtualTime:true,prefs:{selectedItem:sample.items[0],readMode:'manual'},helpers:{loadArticle,
    loadAnalysis:async(id,start,retry,signal,options)=>{calls.push({start,options});return {ok:true,value:{...job}};},
    controlAnalysis:async payload=>{controls.push(payload);return {ok:true,value:{job:{...job,status:'paused'}}};},
  }});t.after(()=>h.dispose());await h.flush();await h.click('暂停');assert.match(h.text(),/已有摘要/);assert.match(h.text(),/已暂停/);
  await h.click('继续生成');await h.advance(350);
  assert.equal(controls[0].action,'pause');assert.ok(calls.some(call=>call.start&&call.options.resume));
});

test('cache cleanup requires an explicit second click and calls only generated-data cleanup',async t=>{
  const controls=[],info={settings:{diagnostics:false,cacheDays:30},cache:{count:2},logs:{count:0}};
  const h=createHarness({snapshot:sample,virtualTime:true,prefs:{selectedItem:sample.items[0],readMode:'manual'},helpers:{loadArticle,
    loadAnalysis:async()=>({ok:true,value:{key:'key',status:'ready',summary:'摘要',translations:{}}}),
    controlAnalysis:async payload=>{controls.push(payload);return {ok:true,value:info};},
  }});t.after(()=>h.dispose());await h.flush();
  const storage=h.find(node=>node.type==='details'&&typeof node.props.onToggle==='function'&&text(node).includes('缓存与诊断'))[0];
  storage.props.onToggle({currentTarget:{open:true}});await h.flush();await h.click('清理 AI 缓存');
  assert.equal(controls.filter(control=>control.action==='clear-cache').length,0);
  await h.click('确认清理');assert.equal(controls.filter(control=>control.action==='clear-cache').length,1);
});
