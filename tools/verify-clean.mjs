import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

if(!process.env.npm_execpath)throw new Error('Run npm run verify:clean');
const source=fileURLToPath(new URL('..',import.meta.url));
const tempRoot=path.resolve(os.tmpdir());
const work=await fs.mkdtemp(path.join(tempRoot,'dsh-feeds-release-check-'));
const checkout=path.join(work,'source'),consumer=path.join(work,'consumer');
const run=(args,cwd)=>execFileSync(process.execPath,[process.env.npm_execpath,...args],{cwd,encoding:'utf8',maxBuffer:16*1024*1024});
try{
  const names=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:source,encoding:'utf8'}).split('\0').filter(Boolean);
  for(const name of names){
    const target=path.resolve(checkout,name);
    if(!target.startsWith(checkout+path.sep))throw new Error('Source path escaped temporary checkout');
    const from=path.join(source,name),info=await fs.lstat(from);
    if(!info.isFile()||info.isSymbolicLink())continue;
    await fs.mkdir(path.dirname(target),{recursive:true});await fs.copyFile(from,target);
  }
  console.log('Clean checkout: installing exactly the lockfile dependency set.');
  console.log(run(['ci','--ignore-scripts','--no-audit','--no-fund'],checkout).trim());
  const verified=run(['run','verify'],checkout);
  console.log(verified.split('\n').filter(line=>/tests |pass |fail |Package audit/.test(line)).join('\n'));
  const [packed]=JSON.parse(run(['pack','--json','--ignore-scripts'],checkout));
  await fs.mkdir(consumer);await fs.writeFile(path.join(consumer,'package.json'),JSON.stringify({name:'dsh-feeds-consumer-check',private:true,type:'module'}));
  console.log(run(['install','--ignore-scripts','--no-audit','--no-fund',path.join(checkout,packed.filename)],consumer).trim());
  execFileSync(process.execPath,['--input-type=module','-e',"const plugin=await import('dsh-feeds');if(typeof plugin.apply!=='function')throw new Error('Missing plugin entry point');"],{cwd:consumer,encoding:'utf8'});
  const installed=JSON.parse(await fs.readFile(path.join(consumer,'node_modules/dsh-feeds/package.json'),'utf8'));
  console.log(`Clean source verification and tgz consumer import passed: ${installed.version}. No DSH profile or personal data was modified.`);
}finally{
  const resolved=path.resolve(work);
  if(path.dirname(resolved)!==tempRoot||!path.basename(resolved).startsWith('dsh-feeds-release-check-'))throw new Error('Unsafe temporary cleanup target');
  await fs.rm(resolved,{recursive:true,force:true});
}
