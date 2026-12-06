import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
export const ENTRY_FILE = 'plugin/shell.cjs';
export const ASSET_MODULE = 'virtual:pairsentence-assets';
export const STYLE_FILES = ['ui/style.css', 'ui/settings.css', 'ui/mobile.css'];
export const VIEW_FILE = 'ui/view.html';

const source=file=>read(`src/${file}`);
function pluginAssets() {
  const css=STYLE_FILES.map(source).join('\n');
  const html=source(VIEW_FILE);
  const icon='data:image/png;base64,'+fs.readFileSync(path.join(root,'plugin/icon.png')).toString('base64');
  return {PLUGIN_ICON:icon,PLUGIN_CSS:css,PLUGIN_HTML:html};
}
const assetPlugin = assets => ({
  name:'pairsentence-assets',
  setup(build) {
    build.onResolve({filter:new RegExp(`^${ASSET_MODULE}$`)}, args=>({path:args.path,namespace:'pairsentence'}));
    build.onLoad({filter:/.*/,namespace:'pairsentence'},()=>({contents:`module.exports=${JSON.stringify(assets)};`,loader:'js'}));
  }
});

// Bundle the real module graph with esbuild. The SiYuan host module stays
// external; CSS/HTML/icon are supplied as a virtual CommonJS module.
let bundlePromise;
export function buildBundle() {
  // SiYuan's Electron runtime may lag the development Node version; emit
  // conservative syntax while keeping Node 22 for local tooling.
  bundlePromise ??= build({
    absWorkingDir:root,
    entryPoints:[`src/${ENTRY_FILE}`],
    bundle:true,
    write:false,
    metafile:true,
    format:'cjs',
    platform:'node',
    target:'node18',
    charset:'utf8',
    external:['siyuan'],
    logLevel:'silent',
    plugins:[assetPlugin(pluginAssets())]
  }).then(result=>({code:result.outputFiles[0].text,metafile:result.metafile}));
  return bundlePromise;
}
export const buildPlugin = async () => (await buildBundle()).code;
// A dependency-free ZIP writer (stored entries, UTF-8 names).
export function zipFiles(files) {
  let offset=0;const chunks=[],central=[];
  for(const [name,content] of Object.entries(files)) {
    const data=Buffer.from(content),filename=Buffer.from(name);let crc=0xffffffff;
    for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}crc=(crc^0xffffffff)>>>0;
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
    const header=Buffer.alloc(46);header.writeUInt32LE(0x02014b50);header.writeUInt16LE(20,4);header.writeUInt16LE(20,6);header.writeUInt16LE(0x800,8);header.writeUInt32LE(crc,16);header.writeUInt32LE(data.length,20);header.writeUInt32LE(data.length,24);header.writeUInt16LE(filename.length,28);header.writeUInt32LE(offset,42);
    chunks.push(local,filename,data);central.push(header,filename);offset+=local.length+filename.length+data.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...chunks,directory,end]);
}
// Package READMEs are generated from the repository README files: the bundle
// carries no docs/images, so relative image paths would break in the listing.
export async function packageFiles() {
  const manifest=JSON.parse(read('plugin/plugin.json'));
  const repo=String(manifest.url||'').replace(/\/+$/,'');
  const github=/^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(repo);
  const imageBase=github?repo.replace('https://github.com/','https://raw.githubusercontent.com/')+'/main/':'';
  const docBase=github?`${repo}/blob/main/`:'';
  const localized=file=>{
    let text=read(file).replaceAll('docs/images/',`${imageBase}docs/images/`);
    // The package carries no repository docs, so Markdown links to them must
    // leave the bundle as absolute GitHub links.
    if(github)text=text.replace(/\]\((?!https?:|#|mailto:)([^)]+)\)/g,(match,target)=>`](${docBase}${target})`);
    return text;
  };
  return {
    'index.js':await buildPlugin(),
    'index.css':'/* Styles are scoped inside the PairSentence view. */\n',
    'plugin.json':read('plugin/plugin.json'),
    'icon.png':fs.readFileSync(path.join(root,'plugin/icon.png')),
    'README.md':localized('README.en.md'),
    'README.zh-CN.md':localized('README.md'),
    'LICENSE':read('LICENSE'),
    'LICENSE-TWEMOJI':read('plugin/LICENSE-TWEMOJI'),
    'THIRD-PARTY-NOTICES.md':read('plugin/THIRD-PARTY-NOTICES.md')
  };
}
async function main() {
  const files=await packageFiles();
  const out=path.join(root,'dist','pairsentence');
  fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
  for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join(out,name),data);
  fs.writeFileSync(path.join(root,'dist','package.zip'),zipFiles(files));
  console.log('已生成 dist/pairsentence 和 dist/package.zip');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(error=>{console.error(error);process.exitCode=1;});
}
