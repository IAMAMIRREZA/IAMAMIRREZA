#!/usr/bin/env node
/** Conservative code-only upgrade. Defaults to preview; keeps data and signing keys. */
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {snapshot,runtimeFiles} from './data-doctor.mjs';
const args=process.argv.slice(2);const get=k=>{const i=args.indexOf(k);return i<0?null:args[i+1]};
const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const ROOTS=new Set(['public','worker','install','tools','native','mobile']);
const BLOCK=new Set(['.secret','data.json','uploads','.env','release.keystore','keystore.properties','local.properties','node_modules','.gradle','build','dist','backups','recovery-original','release','.git']);
function candidates(root,dir=''){
 const list=[];
 for(const e of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
  if(BLOCK.has(e.name)||e.name.endsWith('.apk')||e.name.endsWith('.zip')||e.name.endsWith('.log'))continue;
  const rel=path.join(dir,e.name);
  if(!dir&&e.isDirectory()&&!ROOTS.has(e.name))continue;
  if(e.isSymbolicLink())throw new Error('Source contains a symlink: '+rel);
  if(e.isDirectory())list.push(...candidates(root,rel));
  else if(e.isFile())list.push(rel);
 }
 return list;
}
try{
 const srcArg=get('--source'),dstArg=get('--target');
 if(!srcArg||!dstArg)throw new Error('Usage: node tools/safe-upgrade.mjs --source NEW_APP --target INSTALLED_APP [--apply --server-stopped]');
 const src=fs.realpathSync(srcArg),dst=fs.realpathSync(dstArg);
 if(src===dst||src.startsWith(dst+path.sep)||dst.startsWith(src+path.sep))throw new Error('Source and target must be separate, non-nested directories.');
 if(!fs.existsSync(path.join(src,'server.js'))||!fs.existsSync(path.join(dst,'server.js')))throw new Error('Both directories must be application roots containing server.js.');
 const files=candidates(src).sort();
 for(const rel of files){let probe=path.join(dst,rel);while(probe!==dst){if(fs.existsSync(probe)&&fs.lstatSync(probe).isSymbolicLink())throw new Error('Target symlink refused: '+rel);probe=path.dirname(probe);}}
 const changed=files.filter(rel=>!fs.existsSync(path.join(dst,rel))||digest(path.join(src,rel))!==digest(path.join(dst,rel)));
 if(!args.includes('--apply')){console.log(JSON.stringify({mode:'preview',filesToUpdate:changed.length,data:'Not touched',signingKeys:'Not touched',instructions:'Stop the server, then repeat with --apply --server-stopped.'},null,2));process.exit(0);}
 if(!args.includes('--server-stopped'))throw new Error('Stop the installed server before applying and explicitly pass --server-stopped.');
 // Snapshot data before copying a single code file. External MESSENGER_DATA_DIR
 // is also supported; the environment must match the installed service.
 const data=process.env.MESSENGER_DATA_DIR?fs.realpathSync(process.env.MESSENGER_DATA_DIR):dst;
 const before=Object.fromEntries(runtimeFiles(data).map(rel=>[rel,digest(path.join(data,rel))]));
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const backup=dst+'.upgrade-backups/'+stamp;fs.mkdirSync(backup,{recursive:true,mode:0o700});
 if(fs.existsSync(path.join(data,'data.json')))snapshot(data,path.join(backup,'data'));
 else if(Object.keys(before).length)throw new Error('Partial runtime data found without data.json. Refusing ambiguous upgrade.');
 const originals=[];const added=[];
 for(const rel of changed){const to=path.join(dst,rel);if(fs.existsSync(to)){const b=path.join(backup,'code',rel);fs.mkdirSync(path.dirname(b),{recursive:true});fs.copyFileSync(to,b);originals.push(rel);}else added.push(rel);}
 fs.writeFileSync(path.join(backup,'ROLLBACK.json'),JSON.stringify({originals,added,createdAt:new Date().toISOString()},null,2));
 try{
  for(const rel of changed){const to=path.join(dst,rel),tmp=to+'.upgrade-'+process.pid;fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(path.join(src,rel),tmp);fs.renameSync(tmp,to);}
  const after=Object.fromEntries(runtimeFiles(data).map(rel=>[rel,digest(path.join(data,rel))]));
  if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('Runtime data changed during upgrade; keep the server stopped and inspect the snapshot.');
  console.log(JSON.stringify({mode:'applied',filesUpdated:changed.length,backup,protectedFilesVerified:Object.keys(before).length,data:'Unchanged',signingKeys:'Preserved'},null,2));
 }catch(e){for(const rel of originals)fs.copyFileSync(path.join(backup,'code',rel),path.join(dst,rel));for(const rel of added)fs.rmSync(path.join(dst,rel),{force:true});throw e;}
}catch(e){console.error('UPGRADE ABORTED: '+e.message);process.exitCode=1;}
