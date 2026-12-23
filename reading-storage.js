import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const STORAGE_DEFAULTS = Object.freeze({ diagnostics: false, cacheDays: 30 });
const DAY = 86400000;
const CACHE_NAME = /^[a-f0-9]{64}\.json$/;
const LOG_NAME = /^\d+-[a-f0-9-]{36}\.json$/;

/** All maintenance is confined to generated files, never state.json or subscriptions. */
export class ReadingStorage {
  constructor(dataDir, { now = Date.now } = {}) {
    this.root = path.resolve(dataDir);
    this.cacheDir = path.join(this.root, 'reading-cache');
    this.logDir = path.join(this.root, 'model-requests');
    this.settingsPath = path.join(this.root, 'reading-settings.json');
    this.now = now;
    this.settings = { ...STORAGE_DEFAULTS };
    this.loaded = null;
    this.maintenance = Promise.resolve();
    this.settingsChanges = Promise.resolve();
  }

  async load() {
    this.loaded ??= (async () => {
      try {
        const value = JSON.parse(await fs.readFile(this.settingsPath, 'utf8'));
        this.settings = { diagnostics: value.diagnostics === true,
          cacheDays: Number.isInteger(value.cacheDays) && value.cacheDays >= 1 && value.cacheDays <= 365 ? value.cacheDays : 30 };
      } catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
    })();
    await this.loaded;
    return { ...this.settings };
  }

  async write(target, value) {
    const parent=path.dirname(target);
    if(![this.root,this.cacheDir,this.logDir].includes(parent))throw new Error('Invalid generated-data write');
    await fs.mkdir(path.dirname(target), { recursive: true });
    const directory=await fs.lstat(parent);
    if(parent!==this.root&&directory.isSymbolicLink())throw new Error('Generated-data directory must not be a symlink');
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
      await fs.rename(temporary, target);
    } finally { await fs.rm(temporary, { force: true }); }
  }

  configure(value) {
    const operation=this.settingsChanges.then(async()=>{
    await this.load();
    if (value.cacheDays !== undefined && (!Number.isInteger(value.cacheDays) || value.cacheDays < 1 || value.cacheDays > 365)) throw Object.assign(new Error('cacheDays must be 1–365'), { code: 'feeds/invalid-request' });
    if (value.diagnostics !== undefined && typeof value.diagnostics !== 'boolean') throw Object.assign(new Error('diagnostics must be a boolean'), { code: 'feeds/invalid-request' });
    const next = { ...this.settings, ...(value.cacheDays !== undefined ? {cacheDays:value.cacheDays} : {}), ...(value.diagnostics !== undefined ? {diagnostics:value.diagnostics} : {}) };
    await this.write(this.settingsPath, next);
    this.settings = next;
    return { ...next };
    });
    this.settingsChanges=operation.catch(()=>{});
    return operation;
  }

  async files(directory, pattern) {
    // Reject substituted directories/symlinks, and operate only on direct regular children.
    if (![this.cacheDir, this.logDir].includes(directory) || path.dirname(directory) !== this.root) throw new Error('Invalid generated-data directory');
    try {
      const stat = await fs.lstat(directory);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Generated-data directory must be a real directory');
      const names = await fs.readdir(directory);
      const rows = [];
      for (const name of names.filter(name => pattern.test(name))) {
        const file = path.resolve(directory, name);
        if (path.dirname(file) !== directory) throw new Error('Invalid generated-data path');
        try {
          const info = await fs.lstat(file);
          if (info.isFile() && !info.isSymbolicLink()) rows.push({ file, name, size: info.size, time: info.mtimeMs });
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      return rows.sort((a,b) => b.time-a.time || a.name.localeCompare(b.name));
    } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  }

  async read(key) {
    if (!CACHE_NAME.test(`${key}.json`)) throw new Error('Invalid cache key');
    await this.load();
    try {
      const directory=await fs.lstat(this.cacheDir);
      if(directory.isSymbolicLink()||!directory.isDirectory())throw new Error('Generated-data directory must be a real directory');
      const target = path.join(this.cacheDir, `${key}.json`);
      const info = await fs.lstat(target);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 8*1024*1024 || this.now()-info.mtimeMs > this.settings.cacheDays*DAY) return null;
      return JSON.parse(await fs.readFile(target, 'utf8'));
    } catch (error) { if (error.code === 'ENOENT' || error instanceof SyntaxError) return null; throw error; }
  }

  async save(key, value) {
    if (!CACHE_NAME.test(`${key}.json`)) throw new Error('Invalid cache key');
    await this.write(path.join(this.cacheDir, `${key}.json`), value);
  }

  async status() {
    await this.load();
    const [cache, logs] = await Promise.all([this.files(this.cacheDir,CACHE_NAME), this.files(this.logDir,LOG_NAME)]);
    const stats = files => ({ count: files.length, bytes: files.reduce((sum,file)=>sum+file.size,0) });
    return { settings: { ...this.settings }, cache: stats(cache), logs: stats(logs), limits: {cacheEntries:200,cacheBytes:64*1024*1024,logDays:7,logEntries:100,logBytes:8*1024*1024} };
  }

  prune({ clearCache = false, clearLogs = false, protectedKeys = new Set() } = {}) {
    const operation = this.maintenance.then(async () => {
      await this.load();
      for (const [directory, pattern, age, maxCount, maxBytes, clear] of [
        [this.cacheDir,CACHE_NAME,this.settings.cacheDays*DAY,200,64*1024*1024,clearCache],
        [this.logDir,LOG_NAME,7*DAY,100,8*1024*1024,clearLogs],
      ]) {
        let count=0,bytes=0;
        for (const file of await this.files(directory,pattern)) {
          const protectedFile = directory === this.cacheDir && protectedKeys.has(file.name.slice(0,-5));
          count++;bytes+=file.size;
          if (!protectedFile && (clear || this.now()-file.time>age || count>maxCount || bytes>maxBytes)) await fs.rm(file.file,{force:true});
        }
      }
    });
    this.maintenance = operation.catch(()=>{});
    return operation;
  }

  async trace(record) {
    await this.load();
    if (!this.settings.diagnostics) return null;
    const target = path.join(this.logDir, `${this.now()}-${randomUUID()}.json`);
    await this.write(target, record);
    await this.prune();
    return target;
  }
}
