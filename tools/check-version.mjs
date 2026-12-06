import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function checkVersions({pkgVersion, pluginVersion, tag = ''}) {
  if (pkgVersion !== pluginVersion) {
    throw new Error(`package.json (${pkgVersion}) 与 plugin/plugin.json (${pluginVersion}) 版本不一致`);
  }
  if (tag && tag !== `v${pluginVersion}`) {
    throw new Error(`标签 ${tag} 与插件版本 v${pluginVersion} 不一致`);
  }
  return {version: pluginVersion};
}

export function readVersions() {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const plugin = JSON.parse(fs.readFileSync(path.join(root, 'plugin/plugin.json'), 'utf8'));
  return {pkgVersion: pkg.version, pluginVersion: plugin.version};
}

function main() {
  const args = process.argv.slice(2);
  const index = args.findIndex(arg => arg === '--tag');
  const tag = index >= 0 ? args[index + 1] || '' : args.find(arg => arg.startsWith('--tag='))?.slice('--tag='.length) || '';
  const {version} = checkVersions({...readVersions(), tag});
  console.log(`版本一致：v${version}${tag ? `（标签 ${tag}）` : ''}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
