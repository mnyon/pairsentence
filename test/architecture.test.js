import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {ASSET_MODULE,ENTRY_FILE,STYLE_FILES,VIEW_FILE,buildBundle,buildPlugin,packageFiles} from '../plugin/build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = file => fs.readFileSync(path.join(root, file), 'utf8');
const jsFiles = dir => fs.readdirSync(path.join(root, dir)).filter(name => name.endsWith('.js'));
const importsOf = text => [...text.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map(match => match[1]);
const requiresOf = text => [...text.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)].map(match => match[1]);
const walk = dir => fs.readdirSync(path.join(root, dir), {withFileTypes: true}).flatMap(entry => {
  const file = `${dir}/${entry.name}`;
  return entry.isDirectory() ? walk(file) : [file];
});

test('domain and use cases never reach for host, DOM or transport globals', () => {
  const hostApis = /\b(document|window|localStorage|sessionStorage|fetch|XMLHttpRequest|matchMedia|AbortSignal|navigator|indexedDB|siyuan)\b/;
  for (const dir of ['src/domain', 'src/usecases']) for (const file of jsFiles(dir)) {
    const found = source(`${dir}/${file}`).match(hostApis);
    assert.equal(found, null, `${dir}/${file} 不应引用宿主或浏览器 API：${found?.[0]}`);
  }
});

test('imports point inward: domain <- use cases <- ui / adapters', () => {
  const inward = {
    'src/domain': specifier => specifier.startsWith('./') || specifier.includes('/domain/'),
    'src/usecases': specifier => specifier.startsWith('./') || specifier.includes('/domain/') || specifier.includes('/usecases/')
  };
  for (const [dir, allowed] of Object.entries(inward)) for (const file of jsFiles(dir)) {
    for (const specifier of importsOf(source(`${dir}/${file}`))) assert.ok(allowed(specifier), `${dir}/${file} 的导入越界：${specifier}`);
  }
});

test('the shell only requires SiYuan, bundled assets and local modules', () => {
  for (const specifier of requiresOf(source(`src/${ENTRY_FILE}`))) {
    assert.ok(specifier === 'siyuan' || specifier === ASSET_MODULE || specifier.startsWith('.'), `shell 不应依赖外部模块：${specifier}`);
  }
  for (const file of STYLE_FILES) assert.ok(fs.existsSync(path.join(root, 'src', file)), `缺少样式：src/${file}`);
  assert.ok(fs.existsSync(path.join(root, 'src', VIEW_FILE)), `缺少页面模板：src/${VIEW_FILE}`);
});

test('build assets cover every CSS and HTML source', () => {
  const actualStyles = walk('src').filter(file => file.endsWith('.css')).map(file => file.slice(4)).sort();
  const actualViews = walk('src').filter(file => file.endsWith('.html')).map(file => file.slice(4)).sort();
  assert.deepEqual(actualStyles, [...STYLE_FILES].sort());
  assert.deepEqual(actualViews, [VIEW_FILE]);
});

test('esbuild bundles every runtime source', async () => {
  const {metafile} = await buildBundle();
  const inputs = new Set(Object.keys(metafile.inputs));
  const actual = walk('src').filter(file => /\.(?:js|cjs)$/.test(file));
  for (const file of actual) assert.ok(inputs.has(file), `${file} 未进入 esbuild 模块图`);
  assert.ok(inputs.has(`src/${ENTRY_FILE}`), '插件入口未进入模块图');
  const external = Object.values(metafile.inputs).flatMap(info => info.imports || []).filter(item => item.external).map(item => item.path);
  assert.deepEqual([...new Set(external)], ['siyuan'], '只有 SiYuan 可以是外部依赖');
});

test('the bundle keeps SiYuan as the only runtime dependency', async () => {
  const bundle = await buildPlugin();
  const requires = new Set(requiresOf(bundle));
  assert.deepEqual([...requires], ['siyuan']);
  assert.ok(!/^\s*(?:import|export)\b/m.test(bundle), '构建产物不应残留 import/export');
});

test('package and plugin manifest versions stay in sync', () => {
  const pkg = JSON.parse(source('package.json'));
  const manifest = JSON.parse(source('plugin/plugin.json'));
  assert.equal(pkg.name, manifest.name);
  assert.equal(pkg.version, manifest.version);
});

test('runtime dependencies stay empty while development tools are explicit', () => {
  const pkg = JSON.parse(source('package.json'));
  assert.deepEqual(pkg.dependencies || {}, {});
  assert.ok(Object.keys(pkg.devDependencies || {}).length > 0, '开发工具应记录在 devDependencies');
});

test('tests live under test/', () => {
  assert.deepEqual(fs.readdirSync(root).filter(name => name.endsWith('.test.js')), [], '测试文件不应留在仓库根目录');
});

test('package READMEs come from the Chinese and English sources with absolute links', async () => {
  const files = await packageFiles(), manifest = JSON.parse(source('plugin/plugin.json'));
  const repo = String(manifest.url).replace(/\/+$/, '');
  const imageBase = `${repo.replace('https://github.com/', 'https://raw.githubusercontent.com/')}/main/docs/images/`;
  for (const name of ['README.md', 'README.zh-CN.md']) {
    assert.ok(files[name].includes(imageBase), `${name} 应使用绝对图片地址`);
    assert.ok(!/\]\(docs\/images\//.test(files[name]), `${name} 不应残留相对 Markdown 图片`);
    assert.ok(!/src="docs\/images\//.test(files[name]), `${name} 不应残留相对 HTML 图片`);
    const relative = [...files[name].matchAll(/\]\((?!https?:|#|mailto:)([^)]+)\)/g)].map(match => match[1]);
    assert.deepEqual(relative, [], `${name} 不应残留指向未打包文件的相对链接`);
  }
  assert.ok(files['README.md'].includes(`${repo}/blob/main/docs/for-developer.md`), '包内说明的开发链接应指向仓库');
  assert.ok(files['README.zh-CN.md'].includes(`${repo}/blob/main/AGENTS.md`), '包内说明的 AGENTS 链接应指向仓库');
  assert.ok(files['README.md'].includes('Meet two note blocks at random'), '包内默认说明应为英文');
  assert.ok(files['README.zh-CN.md'].includes('随机得到两个笔记块'), '包内中文说明应来自 README.md');
  assert.deepEqual(manifest.readme, {default: 'README.md', 'zh-CN': 'README.zh-CN.md'});
  assert.ok(source('README.md').includes('docs/images/discover.png'), '中文 README 仍使用相对路径');
  assert.ok(source('README.en.md').includes('docs/images/discover.png'), '英文 README 仍使用相对路径');
});
