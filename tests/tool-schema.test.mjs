import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../index.js';

async function harness(t, state) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'feeds-tool-'));
  const cleanups = [];
  if (state) await fs.writeFile(path.join(dir, 'state.json'), JSON.stringify(state));
  let tool;
  t.after(async () => {
    for (const cleanup of cleanups.reverse()) { try { cleanup(); } catch { /* ignore */ } }
    await fs.rm(dir, { recursive: true, force: true });
  });
  apply({
    connection: null,
    get: () => undefined,
    tools: { register(definition) { tool = definition; return () => {}; } },
    effect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') cleanups.push(cleanup); return () => {}; },
  }, { dataDir: dir, refreshMinutes: 0 });
  assert.ok(tool, 'tool registered');
  return tool;
}

test('article tool returns explicit coverage and continues through every page', async t => {
  const html = Array.from({ length: 35 }, (_, index) => `<p>Section ${index} ${'Long article text. '.repeat(55)}</p>`).join('') + '<p>FINAL_SECTION_MARKER</p>';
  const tool = await harness(t, { lastRefreshAt: Date.now(), feeds: [{ id: 'f', url: 'https://example.org/feed', title: 'Feed', items: [
    { id: 'long', title: 'Long essay', link: 'https://example.org/long', bodyHtml: html },
    { id: 'excerpt', title: 'Only a snippet', summary: 'The only available introduction.' },
    { id: 'empty', title: 'Empty', summary: '<div> </div>', bodyHtml: '<div> </div>' },
  ] }] });
  assert.ok(tool.parameters.properties.cursor);
  const first = await tool.execute({ action: 'article', itemId: 'long' });
  assert.equal(first.hasMore, true);
  assert.equal(first.content.length, 12000);
  assert.equal(first.truncated, false);
  assert.match(tool.output.render({ action: 'article' }, first)[0].text, /尚有后续内容/);
  let all = first.content;
  let page = first;
  while (page.hasMore) {
    page = await tool.execute({ action: 'article', itemId: 'long', cursor: page.nextCursor });
    all += page.content;
  }
  assert.equal(all.length, first.totalChars);
  assert.match(all, /FINAL_SECTION_MARKER/);
  assert.equal(page.nextCursor, null);
  const excerpt = await tool.execute({ action: 'article', itemId: 'excerpt' });
  assert.equal(excerpt.contentKind, 'summary');
  assert.match(tool.output.render({ action: 'article' }, excerpt)[0].text, /原文正文尚未取得/);
  const empty = await tool.execute({ action: 'article', itemId: 'empty' });
  assert.equal(empty.content, '');
  assert.match(tool.output.render({ action: 'article' }, empty)[0].text, /未取得正文/);
});

test('the tool schema declares every management parameter the executor reads', async t => {
  const tool = await harness(t);
  const props = tool.parameters.properties;
  for (const name of ['action', 'name', 'newName', 'moveTo', 'op', 'mode', 'url', 'title', 'category', 'feedId', 'path']) {
    assert.ok(props[name], `missing parameter ${name}`);
  }
  for (const action of ['update', 'category', 'import', 'add', 'remove']) {
    assert.ok(tool.parameters.properties.action.enum.includes(action), `missing action ${action}`);
  }
  assert.equal(tool.parameters.additionalProperties, false);
});

test('category create/rename/delete work through the declared name parameter', async t => {
  const tool = await harness(t);
  const created = await tool.execute({ action: 'category', op: 'create', name: 'Research' });
  assert.equal(created.created, true);
  const renamed = await tool.execute({ action: 'category', op: 'rename', name: 'Research', newName: 'Reading' });
  assert.equal(renamed.renamed, true);
  const deleted = await tool.execute({ action: 'category', op: 'delete', name: 'Reading' });
  assert.equal(deleted.deleted, true);
  await assert.rejects(tool.execute({ action: 'category', op: 'create' }), /category name/i);
});

test('digest can order unread articles oldest-first within its explicit time window',async t=>{
  const at=Date.now();
  const tool=await harness(t,{lastRefreshAt:at,feeds:[{id:'f',title:'Feed',url:'https://example.org/feed',read:{read:1},items:[
    {id:'new',title:'Newest',published:at-1000},{id:'old',title:'Oldest',published:at-3000},{id:'read',title:'Already read',published:at-4000},
  ]}]});
  const result=await tool.execute({action:'digest',sortOrder:'oldest',unreadOnly:true,sinceHours:1});
  assert.deepEqual(result.items.map(item=>item.id),['old','new']);
  assert.deepEqual(tool.parameters.properties.sortOrder.enum,['newest','oldest']);
});

test('update and category validation errors carry feeds/* codes', async t => {
  const tool = await harness(t);
  await assert.rejects(tool.execute({ action: 'update', feedId: 'missing', title: 'x' }), (error) => error.code === 'feeds/not-found');
  await assert.rejects(tool.execute({ action: 'category', op: 'rename', name: 'nope', newName: 'x' }), (error) => error.code === 'feeds/not-found');
});
