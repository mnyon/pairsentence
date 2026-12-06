import test from 'node:test';
import assert from 'node:assert/strict';
import {createPluginAdapter} from '../src/adapters/siyuan/adapter.js';

function reviewAdapter(docs=[]) {
  const statements=[];
  const adapter=createPluginAdapter({name:'pairsentence',fetcher:async(url,options)=>{
    assert.equal(url,'/api/query/sql');
    const statement=JSON.parse(options.body).stmt;statements.push(statement);
    return Response.json({code:0,data:docs});
  }});
  return {adapter,statements};
}

test('review reads today documents as a page-level list',async()=>{
  const docs=[{id:'doc-1',content:'笔记一',hpath:'/笔记一',box:'box-1',updated:'20261206184200'}];
  const {adapter,statements}=reviewAdapter(docs);
  const result=await adapter.request('/api/review',{method:'POST',body:JSON.stringify({date:'20261206'})});
  assert.equal(result.date,'20261206');
  assert.deepEqual(result.docs,docs);
  assert.equal(result.blocks,undefined);
  assert.equal(statements.length,1);
  assert.match(statements[0],/type = 'd'/);
  assert.match(statements[0],/updated >= '20261206000000'/);
  assert.match(statements[0],/updated < '20261207000000'/);
  assert.match(statements[0],/ORDER BY updated DESC, id DESC/);
  assert.doesNotMatch(statements[0],/type IN \(/);
});

test('review date ranges cross month and year boundaries',async()=>{
  const {adapter,statements}=reviewAdapter();
  await adapter.request('/api/review',{method:'POST',body:JSON.stringify({date:'20261231'})});
  assert.match(statements[0],/updated >= '20261231000000'/);
  assert.match(statements[0],/updated < '20270101000000'/);
});

test('review rejects malformed or impossible dates before querying',async()=>{
  const {adapter,statements}=reviewAdapter();
  for(const date of ['20260230','20261301','2026126','20261206\' OR 1=1',undefined]) {
    await assert.rejects(adapter.request('/api/review',{method:'POST',body:JSON.stringify({date})}),/日期无效/);
  }
  assert.equal(statements.length,0);
});
