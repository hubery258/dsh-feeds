import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FeedService, extractArticle, fetchArticle, BODY_HTML_LIMIT, parseFeed } from '../feeds-core.js';
import { ReadingAssistant, AI_TEXT_LIMIT, TRANSLATION_BATCH_LIMIT, translationUnits } from '../reading-assistant.js';

async function directory(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rss-long-read-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  return folder;
}

function longArticle() {
  const blocks = Array.from({ length: 60 }, (_, index) => ({ type: 'paragraph', text: `第${index}段。${'这是一段原文。'.repeat(170)}` }));
  blocks[30].text += 'MIDDLE_REVERSAL_MARKER';
  blocks.at(-1).text += 'LAST_CONCLUSION_MARKER';
  return { item: { id: 'long', title: '长文后半部分推翻了开头的结论' }, contentKind: 'article', truncated: false,
    blocks, content: blocks.map(block => block.text).join('\n\n') };
}

test('long summary stays within the restored budget and labels limited coverage', async t => {
  const dataDir = await directory(t);
  const article = longArticle();
  const calls = [];
  const assistant = new ReadingAssistant({ dataDir, generate: async request => {
    calls.push(request);
    return { summary: '依据开头部分生成的摘要，后文尚未读取。', language: '中文' };
  } });
  t.after(() => assistant.dispose());
  await assistant.request(article, { start: true });
  await assistant.queue;
  const result = await assistant.request(article);
  const segments = calls.filter(call => call.kind === 'summary');
  assert.equal(result.status, 'ready');
  assert.equal(segments.length, 1);
  assert.equal(segments[0].input.text, article.content.slice(0, AI_TEXT_LIMIT));
  assert.equal(segments[0].input.limited, true);
  assert.equal(result.summaryChars, AI_TEXT_LIMIT);
  assert.equal(result.limited, true);
  assert.equal(result.translationChars, 0);
  assert.equal(result.summarySampled, false);
  const count = calls.length;
  const reloaded = new ReadingAssistant({ dataDir, generate: async () => { throw new Error('cached summary should be reused'); } });
  t.after(() => reloaded.dispose());
  assert.equal((await reloaded.request(article, { start: true })).summary, result.summary);
  await reloaded.queue;
  assert.equal(calls.length, count);
});

test('completed summary is reused when translation resumes after a model failure', async t => {
  const dataDir = await directory(t);
  const blocks = Array.from({ length: 15 }, (_, index) => ({ type: 'paragraph', text: `Paragraph ${index}. ${'Original words. '.repeat(140)}` }));
  const article = { item: { id: 'translation', title: 'Translation' }, contentKind: 'article', blocks,
    content: blocks.map(block => block.text).join('\n\n') };
  const first = new ReadingAssistant({ dataDir, generate: async request => {
    if (request.kind === 'translation') throw new Error('temporary model error');
    return { summary: '已完成的摘要', language: '英语' };
  } });
  await first.request(article, { start: true });
  await first.queue;
  assert.equal((await first.request(article)).status, 'error');
  first.dispose();
  const resumedCalls = [];
  const resumed = new ReadingAssistant({ dataDir, generate: async request => {
    resumedCalls.push(request);
    return { translations: request.input.units.map(unit => ({ id: unit.id, text: '中文译文' })) };
  } });
  t.after(() => resumed.dispose());
  await resumed.request(article, { start: true, retry: true });
  await resumed.queue;
  assert.equal((await resumed.request(article)).status, 'ready');
  assert.ok(resumedCalls.every(call => call.kind === 'translation'));
  assert.equal(resumedCalls.reduce((total, call) => total + call.input.units.reduce((length, unit) => length + unit.text.length, 0), 0), blocks.reduce((total, block) => total + block.text.trim().length, 0));
  assert.ok(resumedCalls.every(call => call.input.units.reduce((length, unit) => length + unit.text.length, 0) <= TRANSLATION_BATCH_LIMIT));
  assert.equal((await resumed.request(article)).translations['14:0'], '中文译文');
  assert.ok(resumedCalls[0].input.context.followingText.includes('Paragraph'));
  assert.ok(resumedCalls[1].input.context.precedingText.includes('Paragraph'));
  assert.match(resumedCalls[1].input.context.previousTranslation, /中文译文/);
  assert.equal((await resumed.request(article)).summary, '已完成的摘要');
});

test('ordinary article is translated together with no per-paragraph requests', async t => {
  const dataDir = await directory(t);
  const blocks = Array.from({ length: 25 }, (_, index) => ({ type: 'paragraph', text: `Paragraph ${index}: she returns to the same idea and calls it a quiet tool.` }));
  const article = { item: { id: 'ordinary', title: 'A quiet tool' }, blocks, content: blocks.map(block => block.text).join('\n\n') };
  const calls = [];
  const assistant = new ReadingAssistant({ dataDir, generate: async request => {
    calls.push(request);
    return request.kind === 'summary' ? { summary: '摘要' } : { translations: request.input.units.map(unit => ({ id: unit.id, text: '她再次谈到这个想法，称之为安静的工具。' })) };
  } });
  t.after(() => assistant.dispose());
  await assistant.request(article, { start: true });
  await assistant.queue;
  const translationCalls = calls.filter(call => call.kind === 'translation');
  assert.equal(translationCalls.length, 1);
  assert.deepEqual(translationCalls[0].input.units, translationUnits(blocks));
  assert.equal((await assistant.request(article)).completed, 25);
});

test('a ready v3 cache resumes later paragraphs and preserves earlier paid work', async t => {
  const dataDir = await directory(t);
  const blocks = Array.from({ length: 8 }, (_, index) => ({ type: 'paragraph', text: `Paragraph ${index}. ${'Original words. '.repeat(300)}` }));
  const article = { item: { id: 'legacy', title: 'Cached long article' }, blocks, content: blocks.map(block => block.text).join('\n\n') };
  const initial = new ReadingAssistant({ dataDir, generate: async () => { throw new Error('unexpected generation'); } });
  const job = await initial.request(article);
  Object.assign(job, { status: 'ready', summary: '已缓存摘要', translations: { '0:0': '既有译文一', '1:0': '既有译文二' }, total: 2, completed: 2 });
  await initial.save(job.key, job);
  initial.dispose();
  const calls = [];
  const resumed = new ReadingAssistant({ dataDir, generate: async request => {
    calls.push(request);
    return { translations: request.input.units.map(unit => ({ id: unit.id, text: '后续译文' })) };
  } });
  t.after(() => resumed.dispose());
  await resumed.request(article, { start: true });
  await resumed.queue;
  const result = await resumed.request(article);
  assert.equal(result.status, 'ready');
  assert.equal(result.total, 8);
  assert.equal(result.completed, 8);
  assert.equal(result.summary, '已缓存摘要');
  assert.equal(result.translations['0:0'], '既有译文一');
  assert.equal(result.translations['7:0'], '后续译文');
  assert.ok(calls.every(call => call.kind === 'translation'));
  assert.ok(calls.flatMap(call => call.input.units).every(unit => !['0:0', '1:0'].includes(unit.id)));
  assert.match(calls[0].input.context.previousTranslation, /既有译文二/);
});

test('an oversized paragraph retains every character and resumes cached fragments after failure', async t => {
  const dataDir = await directory(t);
  const text = 'English words and a continuing argument. '.repeat(1000) + '😀 END';
  const article = { item: { id: 'giant', title: 'One huge paragraph' }, content: text };
  const firstCalls = [];
  const first = new ReadingAssistant({ dataDir, generate: async request => {
    if (request.kind === 'summary') return { summary: '缓存摘要' };
    firstCalls.push(request);
    if (firstCalls.length === 2) throw new Error('temporary failure');
    return { translations: request.input.units.map(unit => ({ id: unit.id, text: '第一部分译文' })) };
  } });
  await first.request(article, { start: true });
  await first.queue;
  assert.equal((await first.request(article)).status, 'error');
  first.dispose();
  const resumedCalls = [];
  const resumed = new ReadingAssistant({ dataDir, generate: async request => {
    resumedCalls.push(request);
    return { translations: request.input.units.map(unit => ({ id: unit.id, text: '后续部分译文' })) };
  } });
  t.after(() => resumed.dispose());
  await resumed.request(article, { start: true, retry: true });
  await resumed.queue;
  const result = await resumed.request(article);
  assert.equal(result.status, 'ready');
  assert.equal(result.completed, 1);
  assert.match(result.translations['0:0'], /^第一部分译文\n后续部分译文/);
  const processedUnits = [firstCalls[0], ...resumedCalls].flatMap(call => call.input.units);
  assert.equal(processedUnits.map(unit => unit.text).join(''), text);
  assert.ok(processedUnits.every(unit => unit.text.length <= TRANSLATION_BATCH_LIMIT));
  assert.match(resumedCalls[0].input.context.previousTranslation, /第一部分译文/);
  assert.deepEqual(result.translationParts, {});
});

test('continuation rejects changed content and malformed or mismatched cursors', async () => {
  const service = new FeedService({ dataDir: '/unused' });
  service.state.feeds = [{ id: 'f', title: 'Feed', items: [{ id: 'a', bodyHtml: '<p>' + 'Original '.repeat(2000) + '</p>' }, { id: 'b', bodyHtml: '<p>Other article.</p>' }] }];
  const first = await service.getArticlePage('a');
  await assert.rejects(service.getArticlePage('b', { cursor: first.nextCursor }), /不匹配/);
  await assert.rejects(service.getArticlePage('a', { cursor: 'null' }), /无效|不匹配/);
  service.state.feeds[0].items[0].bodyHtml = '<p>' + 'Changed '.repeat(2000) + '</p>';
  service.articleCache.clear();
  await assert.rejects(service.getArticlePage('a', { cursor: first.nextCursor }), /正文已更新/);
});

test('empty HTML stays empty and short teaser content attempts original-page extraction', async () => {
  assert.equal(extractArticle('<div> </div>').content, '');
  let fetched = 0;
  const service = new FeedService({ dataDir: '/unused', fetchImpl: async () => {
    fetched++;
    return new Response('<article><p>' + 'Original full article. '.repeat(1000) + '</p><p>ENDING_MARKER</p></article>', { headers: { 'content-type': 'text/html' } });
  } });
  service.state.feeds = [{ id: 'f', title: 'Aeon', items: [{ id: 'a', link: 'https://example.org/story', bodyHtml: '<p>Introduction. Read on Aeon</p>' }] }];
  const article = await service.getArticle('a');
  assert.equal(fetched, 1);
  assert.equal(article.contentSource, 'web');
  assert.match(article.content, /ENDING_MARKER/);
  assert.equal(article.truncated, false);
  const empty = await fetchArticle('https://example.org/empty', async () => new Response('<div> </div>', { headers: { 'content-type': 'text/plain' } }));
  assert.equal(empty.content, '');
});

test('feed storage bounds carry explicit truncation metadata', () => {
  const parsed = parseFeed(`<rss><channel><item><title>Large</title><content:encoded><![CDATA[<p>${'x'.repeat(BODY_HTML_LIMIT + 100)}</p>]]></content:encoded></item></channel></rss>`, { url: 'https://example.org/rss' });
  assert.equal(parsed.items[0].bodyHtml.length, BODY_HTML_LIMIT);
  assert.equal(parsed.items[0].bodyTruncated, true);
});
