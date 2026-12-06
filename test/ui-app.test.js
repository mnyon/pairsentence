import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Window} from 'happy-dom';
import {startPairSentence} from '../src/ui/app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const view = fs.readFileSync(path.join(root, 'src/ui/view.html'), 'utf8');

const until = async (predicate, label = '界面状态', timeout = 2000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = predicate();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error(`等待超时：${label}`);
};

function dialogPolyfill(document, window) {
  for (const dialog of document.querySelectorAll('dialog')) {
    Object.defineProperty(dialog, 'open', {
      configurable: true,
      get() { return this.hasAttribute('open'); },
      set(value) { value ? this.setAttribute('open', '') : this.removeAttribute('open'); }
    });
    dialog.showModal = function () { this.setAttribute('open', ''); };
    dialog.show = function () { this.setAttribute('open', ''); };
    dialog.close = function () {
      if (!this.hasAttribute('open')) return;
      this.removeAttribute('open');
      this.dispatchEvent(new window.Event('close'));
    };
  }
}

function makeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
}

function makeAdapter({review = {date: '20261206', docs: []}} = {}) {
  const blocks = [
    {id: '20261118000000-aaaaaaa', content: '第一段足够长的笔记正文，用于验证配对。', type: 'p', hpath: '/笔记/甲', updated: '20261206090000'},
    {id: '20261118000000-bbbbbbb', content: '第二段不同的笔记正文，让两个想法建立联系。', type: 'p', hpath: '/笔记/乙', updated: '20261206091000'}
  ];
  const calls = [];
  let graph = null;
  const request = async (url, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({url, method, body});
    if (url === '/api/state') {
      if (method === 'PUT') { graph = body; return {ok: true}; }
      return graph ? structuredClone(graph) : null;
    }
    if (url === '/api/blocks') return {blocks: structuredClone(blocks)};
    if (url === '/api/sync') return {blocks: structuredClone(blocks), checkedIds: body.ids};
    if (url === '/api/notebooks') return {notebooks: [{id: 'nb-diary', name: '日记', closed: false, dailyNoteConfigured: true}]};
    if (url === '/api/diary') return {exists: true, id: 'diary-doc', hPath: '/日记/今天', title: '今天'};
    if (url === '/api/connections/list') return {edges: []};
    if (url === '/api/connections' && method === 'POST') return {id: 'native-block', docId: 'diary-doc', dividerId: 'divider-block', target: 'daily'};
    if (url === '/api/review') return structuredClone(review);
    throw new Error(`unexpected adapter request: ${method} ${url}`);
  };
  return {
    isMobile: false,
    hostTheme: () => 'forest',
    request,
    get graph() { return graph; },
    calls
  };
}

async function setup(options) {
  const window = new Window({url: 'http://localhost'});
  const document = window.document;
  document.body.innerHTML = view;
  dialogPolyfill(document, window);
  const storage = makeStorage({'pairsentence-diary-notebook': 'nb-diary'});
  const adapter = makeAdapter(options);
  globalThis.document = document;
  globalThis.window = window;
  globalThis.localStorage = storage;
  globalThis.matchMedia = () => ({matches: true, addEventListener() {}, removeEventListener() {}});
  const lifecycle = startPairSentence(document, window, storage, () => 0, () => 0, adapter);
  await until(() => document.querySelectorAll('#pair-stage .paragraph-card').length === 2
    || document.querySelector('#toast')?.textContent, '首组片段渲染');
  const toast = document.querySelector('#toast');
  if (!document.querySelector('#pair-stage .paragraph-card')) throw new Error(`初始化失败：${toast?.textContent}`);
  return {window, document, storage, adapter, lifecycle};
}

test('UI renders a pair and writes the thought through the application boundary', async () => {
  const {document, adapter} = await setup();
  const stage = document.querySelector('#pair-stage');
  assert.match(stage.textContent, /第一段足够长的笔记正文/);
  assert.match(stage.textContent, /第二段不同的笔记正文/);
  assert.equal(document.querySelector('#session-count').textContent, '00');
  assert.equal(document.querySelector('#save-status').textContent, '已保存');

  document.querySelector('#link-button').click();
  await until(() => document.querySelector('#thought-dialog').open, '思考对话框');
  document.querySelector('#thought').value = '测试思考';
  document.querySelector('#confirm-link').click();
  await until(() => document.querySelector('#session-links').textContent === '01', '联想计数');

  const write = adapter.calls.find(call => call.url === '/api/connections' && call.method === 'POST');
  assert.ok(write, '应写入原生连接');
  assert.equal(write.body.thought, '测试思考');
  assert.equal(adapter.graph.edges.length, 1);
  assert.equal(adapter.graph.edges[0].thought, '');
  assert.equal(adapter.graph.edges[0].nativeId, 'native-block');
  assert.equal(document.querySelector('#thought-dialog').open, false);
});

test("UI renders today's review as a sortable page-level view", async () => {
  const {document} = await setup({
    review: {
      date: '20261206',
      docs: [
        {id: 'doc-old', content: '较早文档', hpath: '/笔记/较早', updated: '20261206090000'},
        {id: 'doc-new', content: '较新文档', hpath: '/笔记/较新', updated: '20261206120000'}
      ]
    }
  });
  document.querySelector('#review-button').click();
  await until(() => document.querySelectorAll('#review-list .review-entry').length === 2, '今日回顾条目');
  assert.equal(document.querySelector('#review-view').hidden, false);
  assert.equal(document.querySelector('#pair-view').hidden, true);
  assert.equal(document.querySelector('#review-dialog'), null);
  assert.match(document.querySelector('#review-summary').textContent, /今天修改了 2 篇笔记/);
  const titles = () => [...document.querySelectorAll('#review-list .review-title')].map(element => element.textContent);
  assert.deepEqual(titles(), ['较新文档', '较早文档']);
  document.querySelector('#review-order').click();
  await until(() => titles()[0] === '较早文档', '正序切换');
  assert.deepEqual(titles(), ['较早文档', '较新文档']);
  assert.match(document.querySelector('#review-list').textContent, /打开笔记/);
  assert.doesNotMatch(document.querySelector('#review-list').textContent, /定位片段/);
});
