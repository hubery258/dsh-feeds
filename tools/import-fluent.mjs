import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { FeedService, stableId, MAX_ITEMS_PER_FEED, stripHtml, BODY_HTML_LIMIT } from '../feeds-core.js';

if(process.argv.includes('--help')){
  console.log('Usage: node tools/import-fluent.mjs [ABSOLUTE_FLUENT_READER_DIR] [ABSOLUTE_NEW_DATA_DIR]\nReads config.json and fluent-reader.db without modifying Fluent Reader. Refuses an existing target state.json. Windows Store path is auto-detected only when LOCALAPPDATA exists.');
  process.exit(0);
}
const defaultReader=process.env.LOCALAPPDATA?path.join(process.env.LOCALAPPDATA,'Packages/25286HaoyuanLiu.FluentReader_5bmsqm5p4m2q6/LocalCache/Roaming/fluent-reader'):null;
const readerHome=process.argv[2]??defaultReader;
const dataDir=process.argv[3]??path.join(os.homedir(),'.dsh','rss-reader');
if(!readerHome||!path.isAbsolute(readerHome)||!path.isAbsolute(dataDir))throw new Error('Pass absolute source and new target directory paths; use --help for details.');
const {DatabaseSync}=await import('node:sqlite');
await fs.mkdir(dataDir, { recursive: true });
const statePath = path.join(dataDir, 'state.json');
try {
  await fs.access(statePath);
  throw new Error('目标目录已经有阅读数据，请选择一个新的数据目录，避免覆盖阅读状态。');
} catch (error) { if (error.code !== 'ENOENT') throw error; }

const config = JSON.parse(await fs.readFile(path.join(readerHome, 'config.json'), 'utf8'));
const database = new DatabaseSync(path.join(readerHome, 'fluent-reader.db'), { readOnly: true });
let sources;
let items;
try {
  database.exec('BEGIN');
  sources = database.prepare('SELECT sid, name, url, lastFetched FROM sources WHERE hidden=0 ORDER BY sid').all();
  items = database.prepare(`WITH ranked AS (
    SELECT *, row_number() OVER (PARTITION BY source ORDER BY date DESC,_id DESC) AS rank
    FROM items WHERE hidden=0
  ) SELECT * FROM ranked WHERE rank <= ? OR starred=1 ORDER BY date DESC`).all(MAX_ITEMS_PER_FEED);
  database.exec('COMMIT');
} finally { database.close(); }

const grouped = new Map();
for (const group of config.sourceGroups ?? []) {
  for (const sid of group.sids ?? []) if (!grouped.has(sid)) grouped.set(sid, group.name);
}
const feeds = sources.map(source => {
  const feedId = stableId(source.url);
  const read = {};
  const saved = {};
  const recent = items.filter(item => item.source === source.sid).map(item => {
    const id = stableId(`${feedId}\u0000${item.guid || item.link || item.title}`);
    if (item.hasRead) read[id] = 1;
    if (item.starred) saved[id] = 1;
    return {
      id, guid: item.guid || item.link, title: item.title, link: item.link,
      summary: stripHtml(item.snippet || item.content, 500), author: item.creator || null,
      bodyHtml: (item.content || '').slice(0, BODY_HTML_LIMIT), published: item.date, fetchedAt: item.fetchedDate,
    };
  });
  return { id: feedId, url: source.url, title: source.name, site: '', category: grouped.get(source.sid) || '未分类',
    addedAt: Date.now(), items: recent, read, saved, fetchedAt: source.lastFetched || null, everFetched: true, error: null };
});
const state = { version: 1, categories: [...new Set(feeds.map(feed => feed.category))], feeds,
  importedAt: Date.now(), opmlTitle: 'Fluent Reader', lastRefreshAt: null };
await fs.writeFile(statePath, JSON.stringify(state), { flag: 'wx', mode: 0o600 });
const service = new FeedService({ dataDir });
await service.load();
console.log(JSON.stringify({ dataDir, ...service.snapshot({ includeItems: false }).stats }));
