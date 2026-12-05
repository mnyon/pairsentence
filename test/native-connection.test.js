import test from 'node:test';
import assert from 'node:assert/strict';
import {createPluginAdapter} from '../src/adapters/siyuan/adapter.js';
import {
  connectionBlockAttrs, connectionMarkdown, escapeConnectionText, shortBlockLabel
} from '../src/adapters/siyuan/connection.js';
import {newState, mergeBlocks} from '../src/domain/engine.js';
import {validateState} from '../src/domain/validation.js';
import {createApplication} from '../src/usecases/application.js';

const a={id:'a',content:'第一段完整正文，用作短引用',box:'box-1'};
const b={id:'b',content:'第二段完整正文，用作短引用',box:'box-1'};

test('native connection markdown keeps the thought plain and links both blocks',()=>{
  const markdown=connectionMarkdown({a,b,thought:'第一行\n第二行 ((不是引用)) [[不是链接]] <b>不是标签</b>'});
  assert.match(markdown,/^第一行/);
  assert.ok(markdown.includes('  \n第二行 &#40;&#40;不是引用&#41;&#41; &#91;&#91;不是链接&#93;&#93; &lt;b&gt;不是标签&lt;/b&gt;'));
  assert.ok(markdown.includes('((a "第一段完整正文，用作短引用"))'));
  assert.ok(markdown.includes('((b "第二段完整正文，用作短引用"))'));
  assert.ok(markdown.includes('  \n↳ '));
  assert.ok(!markdown.includes('((不是引用))'));
  assert.ok(connectionMarkdown({a,b,thought:''}).startsWith('↳ '));
  assert.ok(connectionMarkdown({a,b,thought:'# 标题'}).startsWith('\u200B# 标题'));
  assert.ok(connectionMarkdown({a,b,thought:'```js'}).startsWith('\u200B```js'));
  assert.deepEqual(connectionBlockAttrs(a,b,'edge-1',123,'divider-1'),{
    'custom-pairsentence':'1',
    'custom-pairsentence-a':'a',
    'custom-pairsentence-b':'b',
    'custom-pairsentence-edge':'edge-1',
    'custom-pairsentence-origin':'123',
    'custom-pairsentence-divider':'divider-1'
  });
  const missing=connectionMarkdown({a:{id:'a',missing:true},b,thought:''});
  assert.ok(missing.includes('原片段已不存在'));
  assert.ok(!missing.includes('((a '));
});

test('native connection labels are short and cannot break the reference quote',()=>{
  assert.equal(shortBlockLabel({content:'一'.repeat(30)}),`${'一'.repeat(18)}…`);
  assert.equal(shortBlockLabel({content:'  多行\n  文本  '}),'多行 文本');
  assert.equal(escapeConnectionText('&<>[]()（）【】'),'&amp;&lt;&gt;&#91;&#93;&#40;&#41;&#65288;&#65289;&#12304;&#12305;');
  const markdown=connectionMarkdown({a:{id:'a',content:'带"引号"、\\反斜杠和(括号)'},b,thought:''});
  assert.ok(markdown.includes('((a "带”引号”、／反斜杠和（括号）"))'));
});

function fixture(options={}) {
  let disk=options.disk?structuredClone(options.disk):newState(),saveError=options.saveError||false;
  if(!options.disk)mergeBlocks(disk,[a,b]);
  let diaryExists=options.diaryExists!==false;
  const calls=[];
  const connections={
    async status(notebook){calls.push(['status',notebook]);if(options.statusError)throw options.statusError;return {exists:diaryExists,id:'daily-1',hPath:'/daily/2026-12-05',title:'2026-12-05'};},
    async create(value){calls.push(['create',structuredClone(value)]);if(options.createError)throw options.createError;return {id:'native-1',docId:'daily-1',dividerId:'divider-1',target:'daily'};},
    async list(){calls.push(['list']);if(options.listError)throw options.listError;return {edges:structuredClone(options.nativeEdges||[])};},
    async remove(id,dividerId){calls.push(['remove',id,dividerId]);if(options.removeError)throw options.removeError;return {id};}
  };
  const app=createApplication({validate:validateState,random:()=>.1,now:()=>123456,connections,
    repository:{load:async()=>structuredClone(disk),save:async value=>{if(saveError)throw new Error('disk full');disk=structuredClone(value);}},
    fragments:{random:async()=>structuredClone([a,b]),lookup:async ids=>({blocks:structuredClone([a,b].filter(block=>ids.includes(block.id))),checkedIds:ids})}
  });
  return {app,calls,get disk(){return disk;},set saveError(value){saveError=value;},set diaryExists(value){diaryExists=value;}};
}

async function link(f, extra={}) {
  await f.app.load();
  f.calls.length=0;
  const pair=f.app.selectNextPair();
  const result=await f.app.submitJudgment({pairId:pair.pairId,action:'link',thought:'原生思考',diaryNotebook:'diary-box',...extra});
  return {pair,result};
}

test('a link writes the thought to the daily note and keeps only an index in JSON',async()=>{
  const f=fixture();
  const {result}=await link(f);
  assert.deepEqual(result.native,{id:'native-1',docId:'daily-1',target:'daily'});
  assert.deepEqual(f.calls.map(call=>call[0]),['status','create']);
  assert.equal(f.calls[0][1],'diary-box');
  const payload=f.calls[1][1];
  assert.equal(payload.thought,'原生思考');
  assert.equal(payload.notebook,'diary-box');
  assert.equal(payload.createDailyNote,false);
  assert.equal(payload.edgeId,f.disk.edges[0].id);
  assert.equal(f.disk.edges[0].thought,'');
  assert.equal(f.disk.edges[0].nativeId,'native-1');
  assert.equal(f.disk.edges[0].nativeDocId,'daily-1');
  assert.equal(f.disk.edges[0].nativeDividerId,'divider-1');
  assert.equal(f.disk.edges[0].nativeTarget,'daily');
  assert.equal(f.disk.edges[0].migrated,true);
});

test('a missing daily note asks for confirmation, then creates and writes on retry',async()=>{
  const f=fixture({diaryExists:false});
  await f.app.load();f.calls.length=0;
  const pair=f.app.selectNextPair();
  const needs=await f.app.submitJudgment({pairId:pair.pairId,action:'link',thought:'等确认',diaryNotebook:'diary-box'});
  assert.equal(needs.status,'needs-daily-note');
  assert.deepEqual(f.calls,[['status','diary-box']]);
  assert.equal(f.disk.edges.length,0);
  const result=await f.app.submitJudgment({pairId:pair.pairId,action:'link',thought:'等确认',diaryNotebook:'diary-box',createDailyNote:true});
  assert.equal(result.status,'committed');
  assert.equal(f.calls.at(-1)[1].createDailyNote,true);
  assert.equal(f.disk.edges.length,1);
  assert.equal(f.disk.edges[0].thought,'');
});

test('a diary choice is required for a native link',async()=>{
  const f=fixture();
  await f.app.load();f.calls.length=0;
  const pair=f.app.selectNextPair();
  await assert.rejects(f.app.submitJudgment({pairId:pair.pairId,action:'link',thought:'没有日记本'}),/选择日记笔记本/);
  assert.equal(f.disk.edges.length,0);
});

test('a native write failure keeps the thought out of JSON and allows a retry',async()=>{
  const f=fixture({createError:new Error('cannot write')});
  await f.app.load();f.calls.length=0;
  const pair=f.app.selectNextPair();
  const before=f.app.snapshot();
  await assert.rejects(f.app.submitJudgment({pairId:pair.pairId,action:'link',thought:'不要丢',diaryNotebook:'diary-box'}),/cannot write/);
  assert.deepEqual(f.app.snapshot(),before);
  assert.equal(f.disk.edges.length,0);
  const retry=fixture();
  await retry.app.load();
  const retryPair=retry.app.selectNextPair();
  const result=await retry.app.submitJudgment({pairId:retryPair.pairId,action:'link',thought:'重试',diaryNotebook:'diary-box'});
  assert.equal(result.status,'committed');
});

test('a graph save failure removes the already-created native block',async()=>{
  const f=fixture();
  await f.app.load();f.calls.length=0;
  f.saveError=true;
  const before=f.app.snapshot(),pair=f.app.selectNextPair();
  await assert.rejects(f.app.submitJudgment({pairId:pair.pairId,action:'link',thought:'回滚原生块',diaryNotebook:'diary-box'}),/disk full/);
  assert.deepEqual(f.app.snapshot(),before);
  assert.equal(f.disk.edges.length,0);
  assert.deepEqual(f.calls.map(call=>call.slice(0,3)),[['status','diary-box'],['create',f.calls[1][1]],['remove','native-1','divider-1']]);
});

test('undo removes the native block and reports a failure without losing the pair',async()=>{
  const f=fixture();
  await link(f);
  f.calls.length=0;
  const restored=await f.app.undoJudgment();
  assert.deepEqual(f.calls,[['remove','native-1','divider-1']]);
  assert.ok(restored.a&&restored.b);
  assert.equal(f.disk.edges.length,0);
  const g=fixture({removeError:new Error('locked')});
  await link(g);
  const warning=await g.app.undoJudgment();
  assert.equal(warning.nativeError,'locked');
});

test('legacy migration writes diary blocks, marks progress and is idempotent',async()=>{
  const disk=newState();mergeBlocks(disk,[a,b]);
  disk.edges=[{id:'edge-legacy',a:'a',b:'b',thought:'旧联想',created:1000}];
  const f=fixture({disk});
  await f.app.load();f.calls.length=0;
  assert.deepEqual(f.app.migrationInfo(),{total:1,remaining:1});
  const result=await f.app.migrateLegacy({notebook:'diary-box'});
  assert.deepEqual(result,{status:'completed',converted:1,missing:0,remaining:0});
  assert.deepEqual(f.calls.map(call=>call[0]),['status','create']);
  assert.equal(f.calls[1][1].edgeId,'edge-legacy');
  assert.equal(f.calls[1][1].thought,'旧联想');
  assert.equal(f.calls[1][1].origin,1000);
  assert.equal(f.disk.legacyEdges[0].thought,'旧联想');
  assert.equal(f.disk.legacyEdges[0].migrated,true);
  assert.equal(f.disk.edges[0].thought,'');
  assert.equal(f.disk.edges[0].nativeId,'native-1');
  assert.equal(f.app.legacySnapshot().edges[0].thought,'旧联想');
  assert.equal(f.app.migrationInfo().remaining,0);
  f.calls.length=0;
  const again=await f.app.migrateLegacy({notebook:'diary-box'});
  assert.equal(again.status,'completed');
  assert.equal(f.calls.filter(call=>call[0]==='create').length,0);
});

test('migration asks before creating today\'s diary',async()=>{
  const disk=newState();mergeBlocks(disk,[a,b]);
  disk.edges=[{id:'edge-legacy',a:'a',b:'b',thought:'旧联想',created:1000}];
  const f=fixture({disk,diaryExists:false});
  await f.app.load();f.calls.length=0;
  const needs=await f.app.migrateLegacy({notebook:'diary-box'});
  assert.equal(needs.status,'needs-daily-note');
  assert.deepEqual(f.calls,[['status','diary-box']]);
  const result=await f.app.migrateLegacy({notebook:'diary-box',createDailyNote:true});
  assert.equal(result.status,'completed');
  assert.equal(f.calls.at(-1)[1].createDailyNote,true);
});

test('migration preserves thoughts when a source block is gone',async()=>{
  const disk=newState();mergeBlocks(disk,[a]);
  disk.legacyEdges=[{id:'edge-missing',a:'a',b:'gone',thought:'保留这段思考',created:1000}];
  const f=fixture({disk});
  await f.app.load();f.calls.length=0;
  const result=await f.app.migrateLegacy({notebook:'diary-box'});
  assert.equal(result.status,'completed');
  assert.equal(result.missing,1);
  assert.equal(f.calls[1][1].b.missing,true);
  assert.equal(f.disk.legacyEdges[0].migrated,true);
  assert.equal(f.disk.edges.length,0);
});

test('migration still picks up active edges when a legacy archive already exists',async()=>{
  const disk=newState();mergeBlocks(disk,[a,b]);
  disk.legacyEdges=[{id:'old-migrated',a:'a',b:'b',thought:'已归档',created:900,migrated:true,nativeId:'native-old'}];
  disk.edges=[{id:'old-active',a:'a',b:'b',thought:'仍需迁移',created:1000}];
  const f=fixture({disk});
  await f.app.load();f.calls.length=0;
  assert.equal(f.app.migrationInfo().remaining,1);
  const result=await f.app.migrateLegacy({notebook:'diary-box'});
  assert.equal(result.status,'completed');
  assert.equal(result.converted,1);
  assert.equal(f.calls[1][1].edgeId,'old-active');
});

test('native diary index removes deleted blocks and restores surviving ones',async()=>{
  const missing=newState();mergeBlocks(missing,[a,b]);
  missing.edges=[{id:'edge-old',a:'a',b:'b',thought:'保留在归档',created:1000,nativeId:'native-old',nativeDocId:'doc-old',nativeTarget:'daily',migrated:true}];
  missing.history['a|b']={action:'link',until:999999};
  const removed=fixture({disk:missing,nativeEdges:[]});
  await removed.app.load();
  assert.equal(removed.app.snapshot().edges.length,0);
  assert.equal(removed.app.snapshot().legacyEdges[0].thought,'保留在归档');
  assert.equal(removed.app.snapshot().history['a|b'],undefined);

  const restoredDisk=newState();mergeBlocks(restoredDisk,[a,b]);
  const restored=fixture({disk:restoredDisk,nativeEdges:[{id:'edge-new',a:'a',b:'b',nativeId:'native-new',nativeDocId:'doc-new',created:2000}]});
  await restored.app.load();
  const edge=restored.app.snapshot().edges[0];
  assert.equal(edge.id,'edge-new');assert.equal(edge.thought,'');assert.equal(edge.nativeId,'native-new');assert.equal(edge.migrated,true);
});

test('the adapter writes/removes a daily connection and lists native indices',async()=>{
  const calls=[];
  let appendCount=0;
  const fetcher=async (url,options)=>{
    const body=options?.body?JSON.parse(options.body):null;
    calls.push({url,body});
    if(url==='/api/filetree/getDailyNoteInfo')return Response.json({code:0,msg:'',data:{id:'daily-1',existed:true}});
    if(url==='/api/block/appendBlock'){
      appendCount++;
      return Response.json({code:0,msg:'',data:[{doOperations:[{action:'appendInsert',id:appendCount===1?'divider-1':'native-1'}]}]});
    }
    if(url==='/api/block/deleteBlock')return Response.json({code:0,msg:'',data:null});
    if(url==='/api/attr/setBlockAttrs')return Response.json({code:0,msg:'',data:null});
    if(url==='/api/query/sql')return Response.json({code:0,msg:'',data:[{id:'native-1',root_id:'daily-1',created:'20261205123456',ial:'{: custom-pairsentence="1" custom-pairsentence-a="a" custom-pairsentence-b="b" custom-pairsentence-edge="edge-1" custom-pairsentence-origin="123" custom-pairsentence-divider="divider-1"}'}]});
    throw new Error(url);
  };
  const adapter=createPluginAdapter({name:'pairsentence',fetcher});
  const created=await adapter.request('/api/connections',{method:'POST',body:JSON.stringify({a,b,thought:'原生想法',edgeId:'edge-1',notebook:'diary-box',origin:123})});
  assert.deepEqual(created,{id:'native-1',docId:'daily-1',dividerId:'divider-1',target:'daily'});
  assert.deepEqual(calls.map(call=>call.url),['/api/filetree/getDailyNoteInfo','/api/block/appendBlock','/api/block/appendBlock','/api/attr/setBlockAttrs']);
  assert.deepEqual(calls[0].body,{notebook:'diary-box'});
  assert.equal(calls[1].body.parentID,'daily-1');
  assert.equal(calls[1].body.data,'---');
  assert.equal(calls[2].body.parentID,'daily-1');
  assert.ok(calls[2].body.data.startsWith('原生想法  \n↳ '));
  assert.deepEqual(calls[3].body,{id:'native-1',attrs:{'custom-pairsentence':'1','custom-pairsentence-a':'a','custom-pairsentence-b':'b','custom-pairsentence-edge':'edge-1','custom-pairsentence-origin':'123','custom-pairsentence-divider':'divider-1'}});

  const listed=await adapter.request('/api/connections/list',{method:'POST',body:'{}'});
  assert.deepEqual(listed.edges,[{id:'edge-1',a:'a',b:'b',nativeId:'native-1',nativeDocId:'daily-1',nativeDividerId:'divider-1',created:123}]);

  calls.length=0;
  await adapter.request('/api/connections',{method:'DELETE',body:JSON.stringify({id:'native-1',dividerId:'divider-1'})});
  assert.deepEqual(calls.map(call=>call.url),['/api/block/deleteBlock','/api/block/deleteBlock']);
  assert.deepEqual(calls.map(call=>call.body.id),['native-1','divider-1']);
});

test('the adapter creates the daily note only when explicitly asked',async()=>{
  const calls=[];
  let appendCount=0;
  const fetcher=async (url,options)=>{
    const body=options?.body?JSON.parse(options.body):null;
    calls.push({url,body});
    if(url==='/api/filetree/createDailyNote')return Response.json({code:0,msg:'',data:{id:'daily-created'}});
    if(url==='/api/block/appendBlock'){
      appendCount++;
      return Response.json({code:0,msg:'',data:[{doOperations:[{action:'appendInsert',id:appendCount===1?'divider-2':'native-2'}]}]});
    }
    if(url==='/api/attr/setBlockAttrs')return Response.json({code:0,msg:'',data:null});
    throw new Error(url);
  };
  const adapter=createPluginAdapter({name:'pairsentence',fetcher});
  const created=await adapter.request('/api/connections',{method:'POST',body:JSON.stringify({a,b,thought:'',edgeId:'edge-2',notebook:'diary-box',origin:1,createDailyNote:true})});
  assert.deepEqual(created,{id:'native-2',docId:'daily-created',dividerId:'divider-2',target:'daily'});
  assert.deepEqual(calls.map(call=>call.url),['/api/filetree/createDailyNote','/api/block/appendBlock','/api/block/appendBlock','/api/attr/setBlockAttrs']);
});

test('the adapter reports an existing daily note and notebook configuration',async()=>{
  const fetcher=async (url,options)=>{
    const body=options?.body?JSON.parse(options.body):null;
    if(url==='/api/filetree/getDailyNoteInfo')return Response.json({code:0,msg:'',data:{id:'daily-1',existed:true,hPath:'/daily',title:'今天'}});
    if(url==='/api/notebook/lsNotebooks')return Response.json({code:0,msg:'',data:{notebooks:[{id:'box-1',name:'日记',closed:false},{id:'box-2',name:'其他',closed:false}]}});
    if(url==='/api/notebook/getNotebookConf')return Response.json({code:0,msg:'',data:{conf:{dailyNoteSavePath:body.notebook==='box-1'?'/daily/{{now}}':'/'}}});
    throw new Error(url);
  };
  const adapter=createPluginAdapter({name:'pairsentence',fetcher});
  assert.deepEqual(await adapter.request('/api/diary',{method:'POST',body:JSON.stringify({notebook:'box-1'})}),{exists:true,id:'daily-1',hPath:'/daily',title:'今天'});
  const data=await adapter.request('/api/notebooks');
  assert.deepEqual(data.notebooks,[{id:'box-1',name:'日记',closed:false,dailyNoteConfigured:true},{id:'box-2',name:'其他',closed:false,dailyNoteConfigured:false}]);
});

test('the random fragment query excludes native connection blocks and the legacy document',async()=>{
  let statement='';
  const adapter=createPluginAdapter({name:'pairsentence',fetcher:async(url,options)=>{
    assert.equal(url,'/api/query/sql');
    statement=JSON.parse(options.body).stmt;
    return Response.json({code:0,msg:'',data:[]});
  }});
  await adapter.request('/api/blocks');
  assert.ok(statement.includes("COALESCE(ial, '') NOT LIKE '%custom-pairsentence%'"));
  assert.ok(statement.includes("root_id NOT IN (SELECT id FROM blocks WHERE type = 'd' AND (content = 'PairSentence 联想' OR ial LIKE '%custom-pairsentence-doc%'))"));
});
