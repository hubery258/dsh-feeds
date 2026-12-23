import test from 'node:test';
import assert from 'node:assert/strict';
import {createHarness,sample,text} from './client-harness.mjs';

const nav=h=>h.find(node=>node.type==='nav'&&String(node.props.className).includes('dsh-feeds-nav'));
const helpers={loadArticle:async id=>({ok:true,value:{item:sample.items.find(item=>item.id===id),feed:{},content:'Reading body',contentKind:'article'}})};
async function key(h,key,extra={}){h.listeners.get('keydown')({key,target:{tagName:'DIV'},preventDefault(){},...extra});await h.flush();}

test('the explicit button and B toggle the wide sidebar and preserve the desktop preference',async t=>{
  const h=createHarness({snapshot:sample,prefs:{readMode:'manual'}});t.after(()=>h.dispose());await h.flush();
  assert.equal(nav(h).length,1);await h.click('收起订阅侧栏');assert.equal(nav(h).length,0);
  const prefs=JSON.parse(h.storage.get('dsh-feeds:prefs:v1'));assert.equal(prefs.navHidden,true);
  const restored=createHarness({snapshot:sample,prefs});t.after(()=>restored.dispose());await restored.flush();assert.equal(nav(restored).length,0);
  await key(h,'b');assert.equal(nav(h).length,1);assert.equal(JSON.parse(h.storage.get('dsh-feeds:prefs:v1')).navHidden,false);
});

test('navigation in focus mode is a drawer; Escape closes it before leaving reading focus',async t=>{
  const h=createHarness({snapshot:sample,prefs:{readMode:'manual',selectedItem:sample.items[0]},helpers});t.after(()=>h.dispose());await h.flush();
  await key(h,'f');assert.equal(nav(h).length,0);
  await key(h,'b');assert.equal(nav(h).length,1);assert.equal(nav(h)[0].props.role,'dialog');
  assert.equal(h.find(node=>node.props.className==='dsh-feeds-header').length,0);
  await key(h,'ArrowRight');assert.equal(text(h.find(node=>node.props.className==='dsh-feeds-paneTitle')[0]),'Article A');
  await key(h,'Escape');assert.equal(nav(h).length,0);assert.equal(h.find(node=>node.props.className==='dsh-feeds-header').length,0);
  await key(h,'Escape');assert.equal(nav(h).length,1);assert.equal(h.find(node=>node.props.className==='dsh-feeds-header').length,1);
});

test('failed feeds still provide usable source filtering',async t=>{
  const queries=[];
  const failed={...sample,stats:{...sample.stats,failed:2},categories:sample.categories.map(group=>({...group,feeds:group.feeds.map(feed=>({...feed,error:'HTTP 503'}))}))};
  const h=createHarness({snapshot:failed,loadItems:async query=>{queries.push(query);return {ok:true,value:{items:sample.items,total:2,nextCursor:null}};}});
  t.after(()=>h.dispose());await h.flush();await h.click('收起订阅侧栏');await key(h,'b');
  h.find(node=>node.props['data-feed-id']==='f2')[0].props.onClick();await h.flush();
  assert.equal(queries.at(-1).feedId,'f2');assert.equal(nav(h).length,1);
});

test('an article query failure does not remove navigation and switching sources can recover',async t=>{
  const h=createHarness({snapshot:sample,loadItems:async query=>query.feedId?{ok:true,value:{items:[sample.items[0]],total:1,nextCursor:null}}:{ok:false}});
  t.after(()=>h.dispose());await h.flush();assert.equal(nav(h).length,1);
  h.find(node=>node.props['data-feed-id']==='f1')[0].props.onClick();await h.flush();
  assert.equal(h.find(node=>node.props.className==='dsh-feeds-rowTitle').length,1);
});

test('cold metadata failure keeps a sidebar shell with a retry instead of disabling the toggle',async t=>{
  const h=createHarness({snapshot:sample,virtualTime:true,helpers:{loadSnapshot:async()=>({ok:false})}});
  t.after(()=>h.dispose());await h.flush();await h.advance(6200);
  assert.equal(nav(h).length,1);assert.match(h.text(),/订阅信息尚未加载/);
  assert.ok(h.find(node=>node.type==='button'&&text(node)==='重试',nav(h)[0]).length);
  await h.click('收起订阅侧栏');assert.equal(nav(h).length,0);await key(h,'b');assert.equal(nav(h).length,1);
});

test('cached navigation and article remain usable when metadata is unavailable, then recover on polling',async t=>{
  let offline=true;const queries=[];
  const h=createHarness({snapshot:sample,navigation:sample,virtualTime:true,prefs:{selectedItem:sample.items[0],readMode:'manual'},
    loadItems:async query=>{queries.push(query);return {ok:true,value:{items:sample.items,total:2,nextCursor:null}};},
    helpers:{...helpers,loadSnapshot:async()=>offline?{ok:false}:{ok:true,value:sample}},
  });t.after(()=>h.dispose());await h.flush();await h.advance(6200);
  assert.equal(nav(h).length,1);assert.match(h.text(),/保留上次导航数据/);
  assert.equal(text(h.find(node=>node.props.className==='dsh-feeds-paneTitle')[0]),'Article A');
  h.find(node=>node.props['data-feed-id']==='f2')[0].props.onClick();await h.flush();assert.equal(queries.at(-1).feedId,'f2');
  offline=false;await h.advance(6000);assert.doesNotMatch(h.text(),/保留上次导航数据/);assert.equal(nav(h).length,1);
});

test('navigation cache stores metadata, never article bodies, and ignores corrupt cached JSON',async t=>{
  const h=createHarness({snapshot:sample});t.after(()=>h.dispose());await h.flush();
  const cached=JSON.parse(h.storage.get('dsh-feeds:navigation:v1'));
  assert.deepEqual(cached.items,[]);assert.equal(cached.categories.length,2);assert.equal(cached.refreshing,false);
  assert.equal(JSON.stringify(cached).includes('Alpha summary'),false);
  const corrupt=createHarness({snapshot:sample,navigation:'{bad json',virtualTime:true});t.after(()=>corrupt.dispose());await corrupt.flush();
  assert.equal(nav(corrupt).length,1);
});

test('a successful metadata retry also reloads a previously failed article query',async t=>{
  let offline=true,queries=0;
  const h=createHarness({snapshot:sample,navigation:sample,virtualTime:true,
    helpers:{loadSnapshot:async()=>offline?{ok:false}:{ok:true,value:sample}},
    loadItems:async()=>{queries++;return offline?{ok:false}:{ok:true,value:{items:sample.items,total:2,nextCursor:null}};},
  });t.after(()=>h.dispose());await h.flush();await h.advance(6200);
  assert.equal(h.find(node=>node.props.className==='dsh-feeds-rowTitle').length,0);
  offline=false;await h.advance(6000);
  assert.ok(queries>=2);assert.equal(h.find(node=>node.props.className==='dsh-feeds-rowTitle').length,2);
});

test('the sidebar shortcut can be rebound without a B alias or typing interference',async t=>{
  const h=createHarness({snapshot:sample,prefs:{shortcuts:{navigation:'Ctrl+Shift+n'}}});t.after(()=>h.dispose());await h.flush();
  await key(h,'b');assert.equal(nav(h).length,1);
  await key(h,'n',{ctrlKey:true,shiftKey:true,target:{tagName:'INPUT'}});assert.equal(nav(h).length,1);
  await key(h,'n',{ctrlKey:true,shiftKey:true});assert.equal(nav(h).length,0);
});
