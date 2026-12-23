import test from 'node:test';
import assert from 'node:assert/strict';
import {createHarness,sample,text} from './client-harness.mjs';

const helpers = {loadArticle:async id=>({ok:true,value:{item:sample.items.find(item=>item.id===id),feed:{},content:'Readable body',contentKind:'article'}})};
async function setup(t,prefs={}) {
  const h=createHarness({snapshot:sample,virtualTime:true,prefs:{readMode:'manual',selectedItem:sample.items[0],...prefs},helpers});
  t.after(()=>h.dispose());await h.flush();return h;
}
async function press(h,key,extra={}) {
  let prevented=false;
  h.listeners.get('keydown')({key,target:{tagName:'DIV'},preventDefault(){prevented=true;},...extra});
  await h.flush();return prevented;
}
const title=h=>text(h.find(n=>n.props.className==='dsh-feeds-paneTitle')[0]);
const binding=(h,action)=>h.find(n=>n.type==='button'&&n.props['aria-label']===`设置「${action}」快捷键`)[0];
async function record(h,action,key,extra={}) {
  binding(h,action).props.onClick();await h.flush();
  binding(h,action).props.onKeyDown({key,preventDefault(){},stopPropagation(){},...extra});await h.flush();
}

test('up/down scroll the reader while left/right navigate articles, including focus mode',async t=>{
  const h=await setup(t);const reader=h.nodes.get('dsh-feeds-paneScroll');
  reader.scrollTop=100;
  assert.equal(await press(h,'ArrowDown'),true);
  assert.equal(title(h),'Article A');assert.ok(reader.scrollTop>100);
  const afterDown=reader.scrollTop;await press(h,'ArrowUp');assert.ok(reader.scrollTop<afterDown);
  await press(h,'f');assert.equal(h.find(n=>n.props.className==='dsh-feeds-header').length,0);
  await press(h,'ArrowRight');assert.equal(title(h),'Article B');
  await press(h,'ArrowLeft');assert.equal(title(h),'Article A');
  await press(h,'Escape');assert.ok(h.find(n=>n.props.className==='dsh-feeds-header').length);
  assert.equal(title(h),'Article A');
  await press(h,'Escape');assert.equal(h.find(n=>n.props.className==='dsh-feeds-paneTitle').length,0);
});

test('page keys target the article and arrow keys scroll the list when no article is open',async t=>{
  const h=await setup(t);const reader=h.nodes.get('dsh-feeds-paneScroll');reader.scrollTop=1000;reader.clientHeight=800;
  await press(h,'PageDown');assert.equal(reader.scrollTop,1680);
  await press(h,'PageUp');assert.equal(reader.scrollTop,1000);
  await press(h,'Escape');const list=h.nodes.get('dsh-feeds-listPane');list.scrollTop=100;
  await press(h,'ArrowDown');assert.ok(list.scrollTop>100);
  assert.equal(h.find(n=>n.props.className==='dsh-feeds-paneTitle').length,0);
});

test('custom chords replace defaults, persist across reload, and can be disabled and reset',async t=>{
  const h=await setup(t);await h.click('键盘快捷键');
  assert.ok(h.find(n=>n.props.role==='dialog').length);
  await record(h,'下一篇','n',{ctrlKey:true,shiftKey:true});
  const prefs=JSON.parse(h.storage.get('dsh-feeds:prefs:v1'));
  assert.equal(prefs.shortcuts.next,'Ctrl+Shift+n');
  await press(h,'Escape');await press(h,'ArrowRight');assert.equal(title(h),'Article A');
  await press(h,'n',{ctrlKey:true,shiftKey:true});assert.equal(title(h),'Article B');
  const restored=await setup(t,{...prefs,selectedItem:sample.items[0]});
  await press(restored,'n',{ctrlKey:true,shiftKey:true});assert.equal(title(restored),'Article B');
  await h.click('键盘快捷键');await h.click('停用「下一篇」快捷键');
  await press(h,'Escape');await press(h,'ArrowLeft');
  await press(h,'n',{ctrlKey:true,shiftKey:true});assert.equal(title(h),'Article A');
  await h.click('键盘快捷键');await h.click('恢复默认');await press(h,'Escape');
  await press(h,'ArrowRight');assert.equal(title(h),'Article B');
});

test('conflicts are visible, never overwrite a binding, and released keys can be reassigned',async t=>{
  const h=await setup(t);await h.click('键盘快捷键');
  await record(h,'下一篇','ArrowDown');assert.match(h.text(),/已用于「向下滚动」/);
  assert.equal(JSON.parse(h.storage.get('dsh-feeds:prefs:v1')).shortcuts.next,'ArrowRight');
  await h.click('停用「向下滚动」快捷键');await record(h,'下一篇','ArrowDown');
  assert.equal(JSON.parse(h.storage.get('dsh-feeds:prefs:v1')).shortcuts.next,'ArrowDown');
  await press(h,'Escape');await press(h,'ArrowDown');assert.equal(title(h),'Article B');
});

test('recording cancels with Escape and settings never execute reader shortcuts',async t=>{
  const h=await setup(t);await h.click('键盘快捷键');
  binding(h,'下一篇').props.onClick();await h.flush();await press(h,'Escape');
  assert.equal(h.find(n=>n.props.role==='dialog').length,1);
  await press(h,'ArrowRight');await press(h,'s');assert.equal(title(h),'Article A');
  assert.equal(JSON.parse(h.storage.get('dsh-feeds:prefs:v1')).shortcuts.next,'ArrowRight');
  await press(h,'Escape');assert.equal(h.find(n=>n.props.role==='dialog').length,0);
});

test('typing, IME composition, outside panels, and hidden views never trigger reader keys',async t=>{
  const h=await setup(t);
  for(const target of [{tagName:'INPUT'},{tagName:'TEXTAREA'},{tagName:'SELECT'},{tagName:'DIV',isContentEditable:true}]){
    assert.equal(await press(h,'ArrowRight',{target}),false);
  }
  await press(h,'ArrowRight',{isComposing:true});await press(h,'ArrowRight',{keyCode:229});
  await press(h,'ArrowRight',{defaultPrevented:true});assert.equal(title(h),'Article A');
  const root=h.find(n=>String(n.props.className).startsWith('dsh-feeds-root '))[0].props.ref.current;
  root.contains=target=>target.inside===true;
  assert.equal(await press(h,'ArrowRight'),false);assert.equal(title(h),'Article A');
  root.getClientRects=()=>[];
  await press(h,'ArrowRight',{target:{tagName:'DIV',inside:true}});assert.equal(title(h),'Article A');
});

test('held navigation keys do not skip articles, while held scrolling keys keep scrolling',async t=>{
  const h=await setup(t);await press(h,'ArrowRight',{repeat:true});assert.equal(title(h),'Article A');
  const reader=h.nodes.get('dsh-feeds-paneScroll');reader.scrollTop=100;
  await press(h,'ArrowDown',{repeat:true});assert.ok(reader.scrollTop>100);
});

test('save and read bindings invoke the same host actions as the reading buttons',async t=>{
  const saves=[],marks=[];
  const h=createHarness({snapshot:sample,virtualTime:true,prefs:{readMode:'manual',selectedItem:sample.items[0]},helpers:{...helpers,
    saveItems:async(ids,saved)=>{saves.push({ids:Array.from(ids),saved});return {ok:true};},
    markItems:async(ids,read)=>{marks.push({ids:Array.from(ids),read});return {ok:true};},
  }});t.after(()=>h.dispose());await h.flush();
  await press(h,'s');await press(h,'m');
  assert.equal(saves.length,1);assert.equal(saves[0].saved,true);assert.deepEqual(saves[0].ids,['i1']);
  assert.equal(marks.length,1);assert.deepEqual(marks[0].ids,['i1']);
});
