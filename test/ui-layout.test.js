import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('static DOM ids used by the controller exist and retired views stay removed',()=>{
  const app=read('src/ui/app.js'),html=read('src/ui/view.html');
  const ids=[...app.matchAll(/\$\('#([^']+)'\)/g)].map(match=>match[1])
    .filter(id=>!id.includes(' ')&&id!=='retry-button');
  for(const id of new Set(ids))assert.ok(html.includes(`id="${id}"`),`missing DOM id: ${id}`);
  for(const retired of ['graph-view','graph-search','import-button','import-file','import-confirmation','nav-count','review-dialog']){
    assert.ok(!html.includes(`id="${retired}"`),`retired DOM id still present: ${retired}`);
  }
  for(const marker of ['联想簿','导入备份','星图'])assert.ok(!html.includes(marker),`retired UI still present: ${marker}`);
  for(const required of ['diary-notebook-select','notebook-dialog','daily-note-dialog','migration-dialog','migration-start','settings-export','review-button','review-view','review-order','review-list','review-refresh']){
    assert.ok(html.includes(`id="${required}"`),`required UI missing: ${required}`);
  }
  assert.match(html, /id="review-button"[^>]*data-view="review"/, 'review button should switch to the review view');
});
