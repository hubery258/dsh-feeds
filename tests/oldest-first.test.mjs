import test from 'node:test';
import assert from 'node:assert/strict';
import {FeedService} from '../feeds-core.js';
import {createHarness,sample,text} from './client-harness.mjs';

function fixture(count=905){
  const service=new FeedService({dataDir:'/unused'});
  service.state.feeds=Array.from({length:5},(_,feed)=>({id:`f${feed}`,title:`Source ${feed}`,category:feed%2?'Other':'Reading',url:`https://example.org/${feed}`,read:{},saved:{},items:[]}));
  for(let index=count-1;index>=0;index--){
    const feed=service.state.feeds[index%5],id=`id${String(index).padStart(4,'0')}`;
    feed.items.push({id,title:`Article ${index}`,summary:'A cached article',published:1700000000000+index,link:`https://example.org/${index}`});
    if(index%5===0)feed.read[id]=1;
    if(index%7===0)feed.saved[id]=1;
  }
  return service;
}

test('oldest-first starts at the earliest unread item across the complete cached store',()=>{
  const service=fixture();
  const newest=service.queryItems({unreadOnly:true,limit:80});
  assert.equal(newest.items[0].id,'id0904');
  const oldest=service.queryItems({unreadOnly:true,sortOrder:'oldest',limit:80});
  assert.equal(oldest.items[0].id,'id0001');assert.equal(oldest.sortOrder,'oldest');
  assert.equal(oldest.total,724);assert.equal(oldest.items.at(-1).id,'id0099');
  assert.ok(!newest.items.some(item=>item.id===oldest.items[0].id));
});

test('ascending keyset pagination has no gaps when earlier rows are marked read',async()=>{
  const service=fixture(137);service.save=async()=>{};
  const first=service.queryItems({sortOrder:'oldest',unreadOnly:true,limit:13});
  await service.mark({ids:first.items.map(item=>item.id),unread:false});
  service.state.feeds[1].items.push({id:'later',title:'Later arrival',published:1700000009999});
  const collected=[...first.items];let cursor=first.nextCursor;
  while(cursor){const page=service.queryItems({sortOrder:'oldest',unreadOnly:true,limit:13,cursor});collected.push(...page.items);cursor=page.nextCursor;}
  const expected=Array.from({length:137},(_,index)=>index).filter(index=>index%5!==0).map(index=>`id${String(index).padStart(4,'0')}`);
  assert.deepEqual(collected.map(item=>item.id),[...expected,'later']);assert.equal(new Set(collected.map(item=>item.id)).size,collected.length);
});

test('ties, fetch-time fallback and undated articles have deterministic ordering in both directions',()=>{
  const service=fixture(0);service.state.feeds[0].items=[
    {id:'c',published:100},{id:'a',published:200},{id:'b',published:100},
    {id:'d',published:null,fetchedAt:150},{id:'u'},{id:'v',published:0,fetchedAt:0},
  ];
  assert.deepEqual(service.queryItems({sortOrder:'oldest'}).items.map(item=>item.id),['b','c','d','a','u','v']);
  assert.deepEqual(service.queryItems().items.map(item=>item.id),['a','d','c','b','v','u']);
  let cursor;const seen=[];
  do{const page=service.queryItems({sortOrder:'oldest',limit:1,cursor});seen.push(...page.items.map(item=>item.id));cursor=page.nextCursor;}while(cursor);
  assert.deepEqual(seen,['b','c','d','a','u','v']);
});

test('source, category, saved and unread filters are applied to the full ascending result',()=>{
  const service=fixture(101);
  const result=service.queryItems({sortOrder:'oldest',category:'Reading',savedOnly:true,unreadOnly:true,query:'Article',limit:2});
  assert.deepEqual(result.items.map(item=>item.id),['id0007','id0014']);assert.ok(result.total>2);
  const scoped=service.queryItems({sortOrder:'oldest',feedId:'f3',unreadOnly:true,limit:2});
  assert.deepEqual(scoped.items.map(item=>item.id),['id0003','id0008']);
});

test('cursors reject a changed sort direction and legacy cursors remain newest-only',()=>{
  const service=fixture(12),first=service.queryItems({limit:2}),oldest=service.queryItems({sortOrder:'oldest',limit:2});
  assert.throws(()=>service.queryItems({cursor:first.nextCursor,sortOrder:'oldest'}),/sort order/);
  assert.throws(()=>service.queryItems({cursor:oldest.nextCursor}),/sort order/);
  const legacy=Buffer.from(JSON.stringify(JSON.parse(Buffer.from(first.nextCursor,'base64url').toString()).slice(0,2))).toString('base64url');
  assert.deepEqual(service.queryItems({cursor:legacy,limit:2}).items.map(item=>item.id),service.queryItems({cursor:first.nextCursor,limit:2}).items.map(item=>item.id));
  assert.throws(()=>service.queryItems({cursor:legacy,sortOrder:'oldest'}),/sort order/);
  assert.throws(()=>service.queryItems({sortOrder:'sideways'}),error=>error.code==='feeds/invalid-request');
});

const titles=h=>h.find(node=>node.props.className==='dsh-feeds-rowTitle').map(text);
const select=h=>h.find(node=>node.type==='select'&&node.props['aria-label']==='文章顺序')[0];
async function changeOrder(h,value){select(h).props.onChange({currentTarget:{value}});await h.flush();}
const loadArticle=async id=>({ok:true,value:{item:sample.items.find(item=>item.id===id),feed:{},content:'Cached body',contentKind:'article'}});
const page=query=>({ok:true,value:{items:query.sortOrder==='oldest'?[...sample.items].reverse():sample.items,total:2,nextCursor:null}});

test('reader order persists through reload and article navigation follows the chosen order',async t=>{
  const queries=[];const h=createHarness({snapshot:sample,prefs:{readMode:'manual',unreadOnly:true},loadItems:async query=>{queries.push(query);return page(query);},helpers:{loadArticle}});
  t.after(()=>h.dispose());await h.flush();assert.deepEqual(titles(h),['Article A','Article B']);
  h.nodes.get('dsh-feeds-listPane').scrollTop=500;await changeOrder(h,'oldest');
  assert.deepEqual(titles(h),['Article B','Article A']);assert.equal(queries.at(-1).sortOrder,'oldest');assert.equal(queries.at(-1).unreadOnly,true);
  assert.equal(h.nodes.get('dsh-feeds-listPane').scrollTop,0);
  const prefs=JSON.parse(h.storage.get('dsh-feeds:prefs:v1'));assert.equal(prefs.sortOrder,'oldest');
  const restored=createHarness({snapshot:sample,prefs,loadItems:async query=>page(query)});t.after(()=>restored.dispose());await restored.flush();assert.deepEqual(titles(restored),['Article B','Article A']);
  for(const expected of ['Article B','Article A']){h.listeners.get('keydown')({key:'ArrowRight',target:{tagName:'DIV'},preventDefault(){}});await h.flush();assert.equal(text(h.find(node=>node.props.className==='dsh-feeds-paneTitle')[0]),expected);}
});

test('switching order discards an old in-flight load-more result and its cursor',async t=>{
  let resolveOld;const queries=[];
  const h=createHarness({snapshot:sample,loadItems:async query=>{queries.push(query);if(query.cursor)return new Promise(resolve=>resolveOld=resolve);return query.sortOrder==='oldest'?page(query):{ok:true,value:{items:[sample.items[0]],total:3,nextCursor:'old-cursor'}};}});
  t.after(()=>h.dispose());await h.flush();const pending=h.click('加载更多');await h.flush();await changeOrder(h,'oldest');
  assert.equal(queries.at(-1).cursor,undefined);resolveOld({ok:true,value:{items:[{...sample.items[0],id:'stale',title:'Stale append'}],total:3,nextCursor:null}});await pending;await h.flush();
  assert.deepEqual(titles(h),['Article B','Article A']);assert.doesNotMatch(h.text(),/Stale append/);
});

test('ascending order uses an unfolded timeline even when source grouping was saved',async t=>{
  const items=Array.from({length:6},(_,index)=>({...sample.items[0],id:`a${index}`,title:`Update ${index}`,published:Date.now()-index*1000}));
  const snapshot={...sample,items};
  const h=createHarness({snapshot,prefs:{layoutVersion:2,groupBySource:true,sortOrder:'oldest'},loadItems:async query=>({ok:true,value:{items:query.sortOrder==='oldest'?[...items].reverse():items,total:6,nextCursor:null}})});
  t.after(()=>h.dispose());await h.flush();assert.equal(titles(h).length,6);assert.equal(titles(h)[0],'Update 5');
  await changeOrder(h,'newest');assert.equal(titles(h).length,3);assert.equal(JSON.parse(h.storage.get('dsh-feeds:prefs:v1')).groupBySource,true);
});

test('failed order reload never shows the previous direction under the new selection',async t=>{
  const h=createHarness({snapshot:sample,loadItems:async query=>query.sortOrder==='oldest'?{ok:false}:page(query)});t.after(()=>h.dispose());await h.flush();
  await changeOrder(h,'oldest');assert.equal(select(h).props.value,'oldest');assert.deepEqual(titles(h),[]);
  assert.ok(h.find(node=>node.props.role==='alert').length);
});
