import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {packageFiles} from '../plugin/build.mjs';

const pluginName='pairsentence';

export function parseArgs(argv) {
  const options={to:'',dryRun:false,force:false,help:false};
  for(let i=0;i<argv.length;i++){
    const arg=argv[i];
    if(arg==='--to'||arg==='-t'){options.to=argv[++i]||'';continue;}
    if(arg.startsWith('--to=')){options.to=arg.slice('--to='.length);continue;}
    if(arg==='--dry-run'){options.dryRun=true;continue;}
    if(arg==='--force'){options.force=true;continue;}
    if(arg==='--help'||arg==='-h'){options.help=true;continue;}
    if(!arg.startsWith('-')&&!options.to)options.to=arg;
  }
  return options;
}

export function targetDirectory(input) {
  const value=String(input||'').trim().replace(/^["']|["']$/g,'');
  if(!value)throw new Error('缺少 --to 目标目录');
  return path.resolve(value);
}

function existingManifest(target) {
  try{return JSON.parse(fs.readFileSync(path.join(target,'plugin.json'),'utf8'));}
  catch{return null;}
}

export function verifyTarget(target,force=false) {
  if(!fs.existsSync(target))return;
  const entries=fs.readdirSync(target);
  if(!entries.length)return;
  const manifest=existingManifest(target);
  if(!manifest)throw new Error(`目标目录非空且没有 plugin.json，拒绝覆盖：${target}`);
  if(manifest.name&&manifest.name!==pluginName&&!force){
    throw new Error(`目标插件是「${manifest.name}」，不是 ${pluginName}。确认要覆盖请加 --force。`);
  }
}

function help() {
  return `PairSentence 部署

用法：
  npm run deploy -- --to "C:\\path\\to\\SiYuan\\data\\plugins\\pairsentence"
  npm run deploy -- --to "C:\\path\\to\\test-dir" --dry-run

--to 是插件的最终目录本身，不会自动拼接 data/plugins 或其他路径。
如果目录里已有其他名称的 plugin.json，脚本会拒绝覆盖；确需覆盖请加 --force。`;
}

async function main() {
  const options=parseArgs(process.argv.slice(2));
  if(options.help){console.log(help());return;}
  let target;
  try{
    target=targetDirectory(options.to);
    verifyTarget(target,options.force);
  }catch(error){
    console.error(error.message);
    console.error('示例：npm run deploy -- --to "G:\\TempTest\\SiYuanCache\\data\\plugins\\pairsentence"');
    process.exitCode=1;return;
  }
  const files=await packageFiles();
  if(options.dryRun){
    console.log(`目标：${target}`);
    console.log(`将写入 ${Object.keys(files).length} 个文件：${Object.keys(files).join(', ')}`);
    return;
  }
  fs.mkdirSync(target,{recursive:true});
  for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join(target,name),data);
  console.log(`已部署 ${Object.keys(files).length} 个文件到：${target}`);
  console.log('请在思源中重新加载插件或重启思源。');
}

if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  main().catch(error=>{console.error(error);process.exitCode=1;});
}
