import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {extractArticle} from '../feeds-core.js';
import {ReadingAssistant} from '../reading-assistant.js';
import {createHarness,sample,text} from './client-harness.mjs';

const html='<article><p>Read the <a href="/paper">study</a>.</p><ul><li><a href="https://arxiv.org/abs/2507.09089">Open-source productivity study</a></li><li><a href="/2025-12-19-prepare-for-that-world.html">Prepare for That Stupid World</a></li></ul><table><tr><th>Source</th></tr><tr><td><a href="/evidence">Evidence</a></td></tr></table></article>';
const article=()=>({item:sample.items[0],feed:{},contentKind:'article',...extractArticle(html,{url:'https://ploum.net/story.html'})});

test('list citations retain distinct absolute destinations through nested inline HTML',()=>{
  const result=extractArticle('<ol><li>See <a href="/one"><em>reference</em></a>.</li><li><a href="../two?a=1&amp;b=2">reference</a></li><li>Plain text</li></ol>',{url:'https://example.org/posts/article'});
  const list=result.blocks[0];
  assert.deepEqual(list.items,['See reference.','reference','Plain text']);
  assert.deepEqual(list.itemLinks,[[{text:'reference',href:'https://example.org/one'}],[{text:'reference',href:'https://example.org/two?a=1&b=2'}],[]]);
  assert.equal(list.ordered,true);
});

test('table and Markdown list/table links survive extraction',()=>{
  const table=article().blocks.find(block=>block.type==='table');
  assert.deepEqual(table.cellLinks,[ [[]], [[{text:'Evidence',href:'https://ploum.net/evidence'}]] ]);
  const md=extractArticle('- [A reference](/list)\n\n| Source |\n| --- |\n| [Table reference](/table) |',{url:'https://example.org/story'});
  assert.equal(md.blocks.find(block=>block.type==='list').itemLinks[0][0].href,'https://example.org/list');
  assert.equal(md.blocks.find(block=>block.type==='table').cellLinks[1][0][0].href,'https://example.org/table');
});

test('unsafe and missing link destinations remain plain text in lists and tables',()=>{
  const result=extractArticle('<ul><li><a href="javascript:alert(1)">Bad</a> <a>Missing</a> <a href="/ok">Good</a></li></ul><table><tr><td><a href="data:text/html,bad">Bad</a> <a>Missing</a></td></tr></table>',{url:'https://example.org/story'});
  assert.deepEqual(result.blocks[0].itemLinks,[[{text:'Good',href:'https://example.org/ok'}]]);
  assert.equal(result.blocks[1].cellLinks,undefined);
});

test('reader renders original paragraph/list/table links as actual safe anchors',async t=>{
  const value=article();
  const h=createHarness({snapshot:sample,prefs:{selectedItem:sample.items[0],readMode:'manual'},helpers:{loadArticle:async()=>({ok:true,value})}});
  t.after(()=>h.dispose());await h.flush();
  const body=h.find(node=>String(node.props.className).includes('dsh-feeds-readingBody'))[0];
  const links=h.find(node=>node.type==='a',body);
  assert.deepEqual(links.map(link=>link.props.href),['https://ploum.net/paper','https://arxiv.org/abs/2507.09089','https://ploum.net/2025-12-19-prepare-for-that-world.html','https://ploum.net/evidence']);
  assert.equal(text(links[1]),'Open-source productivity study');
  assert.ok(links.every(link=>link.props.target==='_blank'&&link.props.rel==='noopener noreferrer'));
});

test('whole-link translated citations keep their original URL without another model request',async t=>{
  const value=article();let calls=0;
  const h=createHarness({snapshot:sample,prefs:{selectedItem:sample.items[0],readMode:'manual'},helpers:{
    loadArticle:async()=>({ok:true,value}),loadAnalysis:async()=>{calls++;return {ok:true,value:{status:'ready',summary:'摘要',language:'英语',translations:{'0:0':'请阅读研究。','1:0':'开源生产力研究','1:1':'为那个愚蠢的世界做准备','2:1':'证据'}}};},
  }});t.after(()=>h.dispose());await h.flush();
  const translated=h.find(node=>node.props['data-reading-translation']);
  const links=translated.flatMap(node=>h.find(child=>child.type==='a',node));
  assert.deepEqual(links.map(link=>[text(link),link.props.href]),[
    ['开源生产力研究','https://arxiv.org/abs/2507.09089'],
    ['为那个愚蠢的世界做准备','https://ploum.net/2025-12-19-prepare-for-that-world.html'],
    ['证据','https://ploum.net/evidence'],
  ]);
  assert.equal(calls,1);
});

test('untrusted rich link metadata is filtered before rendering, including item alignment',async t=>{
  const value={...article(),blocks:[{type:'list',items:['','Safe','Unsafe'],itemLinks:[[],[{text:'Safe',href:'https://example.org/safe'}],[{text:'Unsafe',href:'javascript:alert(1)'}]]},
    {type:'table',rows:[[],['Safe cell','Unsafe cell']],cellLinks:[[],[[{text:'Safe cell',href:'https://example.org/cell'}],[{text:'Unsafe cell',href:'data:text/html,bad'}]]]}]};
  const h=createHarness({snapshot:sample,prefs:{selectedItem:sample.items[0],readMode:'manual'},helpers:{loadArticle:async()=>({ok:true,value})}});
  t.after(()=>h.dispose());await h.flush();
  const body=h.find(node=>String(node.props.className).includes('dsh-feeds-readingBody'))[0];
  assert.deepEqual(h.find(node=>node.type==='a',body).map(link=>[text(link),link.props.href]),[['Safe','https://example.org/safe'],['Safe cell','https://example.org/cell']]);
});

test('adding source link metadata reuses existing summaries and translations from local.5',async t=>{
  const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),'rss-links-cache-'));
  t.after(()=>fs.rm(dataDir,{recursive:true,force:true}));
  const current=article();
  const legacy={...current,blocks:current.blocks.map(({itemLinks,cellLinks,...block})=>block)};
  const first=new ReadingAssistant({dataDir,generate:async request=>request.kind==='summary'?{summary:'已缓存摘要'}:{translations:request.input.units.map(unit=>({id:unit.id,text:'已有译文'}))}});
  await first.request(legacy,{start:true});await first.queue;
  const old=await first.request(legacy);first.dispose();
  const resumed=new ReadingAssistant({dataDir,generate:async()=>{throw new Error('must reuse paid work');}});
  t.after(()=>resumed.dispose());
  const result=await resumed.request(current,{start:true});await resumed.queue;
  assert.notEqual(result.key,old.key);assert.equal(result.status,'ready');
  assert.equal(result.summary,old.summary);assert.deepEqual(result.translations,old.translations);
  assert.equal((await resumed.request(current)).status,'ready');
});
