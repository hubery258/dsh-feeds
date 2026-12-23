import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FeedService } from '../feeds-core.js';
import { createHarness, sample, text } from './client-harness.mjs';

async function fixture(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rss-favorites-'));
  t.after(() => fs.rm(dataDir, { recursive: true, force: true }));
  const service = new FeedService({ dataDir });
  service.state.feeds = [{ id: 'f', url: 'https://example.org/feed', title: 'Example', category: 'Tech',
    items: [{ id: 'old', title: 'Old article', published: 1, bodyHtml: '<p>Original cached body</p>' }], saved: {}, read: {} }];
  service.loaded = true;
  return service;
}

test('favorite reason survives reload, refresh, OPML replacement and is searchable', async t => {
  const service = await fixture(t);
  await service.saveItems({ ids: ['old'], saved: true, note: '  Useful counterargument  ' });
  const reloaded = new FeedService({ dataDir: service.dataDir });
  await reloaded.load();
  assert.equal(reloaded.queryItems({ savedOnly: true, query: 'counterargument' }).items[0].note, 'Useful counterargument');
  reloaded.refreshOne = async feed => { feed.items = [{ id: 'new', title: 'New article' }]; feed.everFetched = true; };
  await reloaded.refresh();
  assert.equal(reloaded.findItem('old').item.bodyHtml, '<p>Original cached body</p>');
  const opml = path.join(service.dataDir, 'import.opml');
  await fs.writeFile(opml, '<opml><body><outline text="Example" xmlUrl="https://example.org/feed"/></body></opml>');
  await reloaded.importOpml(opml, { mode: 'replace' });
  assert.equal(reloaded.queryItems({ savedOnly: true }).items[0].note, 'Useful counterargument');
});

test('failed note write rolls back and retry persists the note', async t => {
  const service = await fixture(t);
  await service.saveItems({ ids: ['old'], note: 'Original reason' });
  const save = service.save.bind(service);
  service.save = async () => { throw new Error('disk full'); };
  await assert.rejects(service.saveItems({ ids: ['old'], note: 'New reason' }), /disk full/);
  assert.equal(service.queryItems({ savedOnly: true }).items[0].note, 'Original reason');
  service.save = save;
  await service.saveItems({ ids: ['old'], note: 'New reason' });
  assert.equal(service.queryItems({ savedOnly: true }).items[0].note, 'New reason');
  await assert.rejects(service.saveItems({ ids: ['old'], note: 'x'.repeat(2001) }), /2000/);
  await service.saveItems({ ids: ['old'], saved: false });
  assert.equal(service.queryItems({ savedOnly: true }).total, 0);
  assert.deepEqual(service.state.feeds[0].notes, {});
});

test('a note saved during an in-flight refresh remains on the retained favorite', async t => {
  const service = await fixture(t);
  await service.saveItems({ ids: ['old'], note: 'Before refresh' });
  let release;
  service.refreshOne = async feed => { await new Promise(resolve => { release = resolve; }); feed.items = []; };
  const refreshing = service.refresh();
  await service.saveItems({ ids: ['old'], note: 'Written while refreshing' });
  release();
  await refreshing;
  assert.equal(service.queryItems({ savedOnly: true }).items[0].note, 'Written while refreshing');
});

test('category filtering stays in navigation and focus mode hides the header', async t => {
  const harness = createHarness({ snapshot: sample, prefs: { readMode: 'manual' }, helpers: {
    loadArticle: async () => ({ ok: true, value: { item: sample.items[0], feed: {}, content: 'Body', contentKind: 'article' } }),
  } });
  t.after(() => harness.dispose());
  await harness.flush();
  assert.equal(harness.find(node => node.props.className === 'dsh-feeds-filters').length, 0);
  const categories = harness.find(node => node.props.className === 'dsh-feeds-navCategory');
  categories[0].props.onClick({ preventDefault() {} });
  await harness.flush();
  assert.equal(harness.find(node => node.type === 'h1')[0].props.children, 'Tech');
  await harness.click('Article A');
  await harness.click('专注阅读');
  assert.equal(harness.find(node => node.props.className === 'dsh-feeds-header').length, 0);
  assert.equal(harness.find(node => node.props.className === 'dsh-feeds-nav').length, 0);
  await harness.click('退出专注');
  assert.equal(harness.find(node => node.props.className === 'dsh-feeds-header').length, 1);
});

test('favorite note editor submits a reason and reports a failed save', async t => {
  let reject = true;
  const writes = [];
  const article = { ...sample.items[0], saved: true, note: 'Old note' };
  const snapshot = { ...sample, items: [article], stats: { ...sample.stats, saved: 1 } };
  const harness = createHarness({ snapshot, prefs: { readMode: 'manual' }, helpers: {
    loadArticle: async () => ({ ok: true, value: { item: article, feed: {}, content: 'Body', contentKind: 'article' } }),
    saveItems: async (ids, saved, note) => {
      writes.push({ ids, saved, note });
      return reject ? { ok: false, error: { message: 'Disk full' } } : { ok: true };
    },
  } });
  t.after(() => harness.dispose());
  await harness.flush();
  await harness.click('Article A');
  harness.find(node => node.type === 'textarea')[0].props.onChange({ target: { value: 'New reason' } });
  await harness.flush();
  await harness.find(node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  await harness.flush();
  assert.ok(harness.text().includes('Disk full'));
  reject = false;
  await harness.find(node => node.type === 'form')[0].props.onSubmit({ preventDefault() {} });
  await harness.flush();
  assert.equal(writes.at(-1).note, 'New reason');
  assert.ok(harness.find(node => node.props.className === 'dsh-feeds-favoriteExcerpt').some(node => text(node) === 'New reason'));
});
