import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = dir => fs.readdirSync(path.join(root, dir), {withFileTypes: true}).flatMap(entry => {
  const file = `${dir}/${entry.name}`;
  return entry.isDirectory() ? walk(file) : [file];
});
const markdown = [...walk('docs').filter(file => file.endsWith('.md')), 'AGENTS.md', 'Agent.md', 'README.md', 'README.en.md'];
const linksOf = text => [
  ...[...text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map(match => match[1]),
  ...[...text.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(match => match[1])
];
const external = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;
const headingSlugs = text => new Set([...text.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)].map(match =>
  match[1].toLowerCase().replace(/[`*_~]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-')
));

test('local documentation links resolve', () => {
  for (const file of markdown) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const raw of linksOf(text)) {
      if (external.test(raw)) continue;
      const [pathPart, anchor] = raw.split('#');
      const target = pathPart.split('?')[0];
      if (!target) continue;
      const resolved = path.resolve(path.dirname(path.join(root, file)), decodeURIComponent(target));
      assert.ok(fs.existsSync(resolved), `${file} 中的本地链接不存在：${raw}`);
      if (anchor && resolved.endsWith('.md')) {
        const slugs = headingSlugs(fs.readFileSync(resolved, 'utf8'));
        assert.ok(slugs.has(decodeURIComponent(anchor)), `${file} 中的文档锚点不存在：${raw}`);
      }
    }
  }
});
