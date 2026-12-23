import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

if (!process.env.npm_execpath) throw new Error('Run with npm run package:check');
const [packed] = JSON.parse(execFileSync(process.execPath,[process.env.npm_execpath,'pack','--dry-run','--json','--ignore-scripts'],{encoding:'utf8'}));
const files = new Set(packed.files.map(file=>file.path));
for (const required of ['LICENSE','UPSTREAM.md','THIRD_PARTY_NOTICES.md','README.md','SECURITY.md','CONTRACT.md','reading-assistant.js','reading-storage.js','index.js','client.js','feeds-core.js','cordis.patch.yml','locale/zh.json','locale/en.json']) {
  if (!files.has(required)) throw new Error(`Required package file missing: ${required}`);
}
for (const file of files) {
  if (/(?:^|\/)(?:\.internal|\.git|\.env(?:\..*)?|state\.json(?:\..*)?|model-requests|reading-cache|reading-settings\.json|last-boot\.json|node_modules|test-results\.txt)(?:\/|$)/.test(file)) throw new Error(`Private/development data in package: ${file}`);
}
const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
if (!pkg.private || pkg.license!=='MIT' || !pkg.upstreamRepository) throw new Error('Missing fork attribution or accidental publication guard');
if ([pkg.repository?.url,pkg.bugs?.url,pkg.homepage].some(url=>typeof url==='string'&&url.includes('github.com/michaelfeng/dsh-feeds'))) throw new Error('Fork support/publication URLs must not impersonate the upstream project');
if (packed.unpackedSize>16*1024*1024) throw new Error('Unexpected package growth; inspect contents before release');
console.log(`Package audit passed: ${files.size} files, ${(packed.unpackedSize/1024).toFixed(1)} KiB, MIT/upstream attribution retained.`);
