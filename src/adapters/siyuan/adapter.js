import {CONNECTION_BLOCK_ATTR, CONNECTION_DOC_TITLE, connectionBlockAttrs, connectionMarkdown} from './connection.js';

// Use the workspace's plugin-data directory, which SiYuan includes in data sync.
// Raw file APIs distinguish missing files from failed reads; loadData cannot.
export function createPluginAdapter({name, fetcher = fetch, signal}) {
  const fields='id, root_id, parent_id, box, hpath, content, markdown, type, created, updated';
  const directory=`/data/storage/petal/${name}`;
  let loaded=false;
  async function call(url, options={}) {
    const response=await fetcher(url,{...options,signal:AbortSignal.any([signal || new AbortController().signal,AbortSignal.timeout(15000)])});
    if(!response.ok && !(url==='/api/file/getFile' && response.status===202))throw new Error(`思源请求失败 (${response.status})`);
    return response;
  }
  async function read(key) {
    const r=await call('/api/file/getFile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:`${directory}/${key}.json`})});
    if(r.status===202)return null;
    const value=await r.json();
    if(value && typeof value.code==='number')throw new Error(value.msg||'插件数据读取失败');
    return value;
  }
  async function save(key,value) {
    const form=new FormData();form.append('path',`${directory}/${key}.json`);
    form.append('file',new Blob([JSON.stringify(value)],{type:'application/json'}),`${key}.json`);
    const result=await (await call('/api/file/putFile',{method:'POST',body:form})).json();
    if(result.code!==0)throw new Error(result.msg||'插件数据保存失败');
  }
  async function query(stmt) {
    const result=await (await call('/api/query/sql',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stmt})})).json();
    if(result.code!==0 || (result.data!==null&&!Array.isArray(result.data)))throw new Error(result.msg||'片段查询失败');
    return result.data||[];
  }
  async function postJson(url, body) {
    const result=await (await call(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
    if(result.code!==0)throw new Error(result.msg||'思源请求失败');
    return result.data;
  }
  const validId=id=>typeof id==='string'&&/^[-\w]{1,80}$/.test(id);
  function validDay(raw) {
    if(typeof raw!=='string'||!/^\d{8}$/.test(raw))return null;
    const year=Number(raw.slice(0,4)),month=Number(raw.slice(4,6)),day=Number(raw.slice(6,8));
    const value=new Date(year,month-1,day);
    return year>=1000&&value.getFullYear()===year&&value.getMonth()===month-1&&value.getDate()===day?raw:null;
  }
  function dayAfter(raw) {
    const value=new Date(Number(raw.slice(0,4)),Number(raw.slice(4,6))-1,Number(raw.slice(6,8))+1);
    const pad=number=>String(number).padStart(2,'0');
    return `${value.getFullYear()}${pad(value.getMonth()+1)}${pad(value.getDate())}`;
  }
  function requireBlock(block, label) {
    if(!validId(block?.id))throw new Error(`${label}片段 ID 无效`);
    return block;
  }
  function attrFromIal(ial, name) {
    const match=new RegExp(`(?:^|[\\s{;])${name}\\s*=\\s*["']([^"']*)["']`).exec(String(ial||''));
    return match?.[1]||'';
  }
  function createdTimestamp(raw) {
    const match=/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(raw||''));
    if(!match)return Date.now();
    const [,year,month,day,hour,minute,second]=match.map(Number);
    const value=new Date(year,month-1,day,hour,minute,second).getTime();
    return Number.isFinite(value)?value:Date.now();
  }
  function insertedBlockId(data) {
    const transactions=Array.isArray(data)?data:[];
    for(const transaction of transactions)for(const operation of transaction?.doOperations||[]){
      if(validId(operation?.id)&&/insert/i.test(operation?.action||''))return operation.id;
    }
    for(const transaction of transactions)for(const operation of transaction?.doOperations||[]){
      const match=/data-node-id="([^"]+)"/.exec(String(operation?.data||''));
      if(match&&validId(match[1]))return match[1];
    }
    return null;
  }
  async function appendMarkdown(parentID,data) {
    const result=await postJson('/api/block/appendBlock',{data,dataType:'markdown',parentID});
    const id=insertedBlockId(result);
    if(!validId(id))throw new Error('原生块写入失败');
    return id;
  }
  async function diaryStatus(notebook) {
    if(!validId(notebook))throw new Error('请先选择日记笔记本');
    const data=await postJson('/api/filetree/getDailyNoteInfo',{notebook});
    return {exists:!!data?.existed,id:data?.id||'',hPath:data?.hPath||'',title:data?.title||''};
  }
  async function createDiary(notebook) {
    if(!validId(notebook))throw new Error('请先选择日记笔记本');
    const data=await postJson('/api/filetree/createDailyNote',{notebook});
    const id=typeof data==='string'?data:data?.id;
    if(!validId(id))throw new Error('无法创建今日日记');
    return {exists:true,id,hPath:'',title:''};
  }
  async function listNotebooks() {
    const data=await postJson('/api/notebook/lsNotebooks',{});
    const notebooks=Array.isArray(data?.notebooks)?data.notebooks:[];
    return {notebooks:await Promise.all(notebooks.map(async notebook=>{
      let dailyNoteConfigured=false;
      try{
        const info=await postJson('/api/notebook/getNotebookConf',{notebook:notebook.id});
        const conf=info?.conf||{};
        const target=conf.dailyNoteTarget??conf.DailyNoteTarget;
        const savePath=conf.dailyNoteSavePath??conf.DailyNoteSavePath;
        dailyNoteConfigured=!!target||(typeof savePath==='string'&&savePath!==''&&savePath!=='/');
      }catch{}
      return {id:notebook.id,name:notebook.name,closed:!!notebook.closed,dailyNoteConfigured};
    }))};
  }
  async function createConnection(value) {
    const a=requireBlock(value?.a,'第一段'),b=requireBlock(value?.b,'第二段');
    if(!validId(value?.edgeId))throw new Error('连接 ID 无效');
    if(!validId(value?.notebook))throw new Error('请先选择日记笔记本');
    const diary=value?.createDailyNote?await createDiary(value.notebook):await diaryStatus(value.notebook);
    if(!diary.exists)throw new Error('今日日记尚未创建');
    const origin=Number.isFinite(value?.origin)?value.origin:Date.now();
    const dividerId=await appendMarkdown(diary.id,'---');
    let id;
    try{id=await appendMarkdown(diary.id,connectionMarkdown({a,b,thought:value?.thought}));}
    catch(error){try{await postJson('/api/block/deleteBlock',{id:dividerId});}catch{}throw error;}
    try{await postJson('/api/attr/setBlockAttrs',{id,attrs:connectionBlockAttrs(a,b,value.edgeId,origin,dividerId)});}
    catch(error){
      try{await postJson('/api/block/deleteBlock',{id});}catch{}
      try{await postJson('/api/block/deleteBlock',{id:dividerId});}catch{}
      throw error;
    }
    return {id,docId:diary.id,dividerId,target:'daily'};
  }
  async function listConnections() {
    const blocks=await query(`SELECT id, root_id, box, created, ial FROM blocks WHERE ial LIKE '%${CONNECTION_BLOCK_ATTR}%'`);
    const edges=[];
    for(const block of blocks){
      const ial=block.ial||'';
      if(attrFromIal(ial,CONNECTION_BLOCK_ATTR)!=='1')continue;
      const a=attrFromIal(ial,'custom-pairsentence-a');
      const b=attrFromIal(ial,'custom-pairsentence-b');
      if(!validId(a)||!validId(b)||a===b)continue;
      const attrEdge=attrFromIal(ial,'custom-pairsentence-edge');
      const dividerId=attrFromIal(ial,'custom-pairsentence-divider');
      const origin=Number(attrFromIal(ial,'custom-pairsentence-origin'));
      edges.push({
        id:validId(attrEdge)?attrEdge:block.id,
        a,b,nativeId:block.id,nativeDocId:block.root_id,
        nativeDividerId:validId(dividerId)?dividerId:undefined,
        created:Number.isFinite(origin)&&origin>0?origin:createdTimestamp(block.created)
      });
    }
    return {edges};
  }
  async function review(rawDay) {
    const day=validDay(rawDay);
    if(!day)throw new Error('日期无效');
    const end=dayAfter(day);
    const docs=await query(`SELECT id, content, hpath, box, updated FROM blocks WHERE type = 'd' AND updated >= '${day}000000' AND updated < '${end}000000' AND id NOT IN (SELECT id FROM blocks WHERE type = 'd' AND (content = '${CONNECTION_DOC_TITLE}' OR ial LIKE '%custom-pairsentence-doc%')) ORDER BY updated DESC, id DESC LIMIT 500`);
    const blocks=await query(`SELECT id, root_id, substr(content, 1, 600) AS content, hpath, box, updated FROM blocks WHERE type IN ('p', 'h', 'i', 'b', 'c', 'm', 't') AND length(trim(content)) > 0 AND COALESCE(ial, '') NOT LIKE '%custom-pairsentence%' AND root_id NOT IN (SELECT id FROM blocks WHERE type = 'd' AND (content = '${CONNECTION_DOC_TITLE}' OR ial LIKE '%custom-pairsentence-doc%')) AND updated >= '${day}000000' AND updated < '${end}000000' ORDER BY updated DESC, id DESC LIMIT 800`);
    return {date:day,docs,blocks};
  }
  async function removeConnection(id, dividerId) {
    if(!validId(id))throw new Error('原生连接块 ID 无效');
    await postJson('/api/block/deleteBlock',{id});
    if(validId(dividerId))await postJson('/api/block/deleteBlock',{id:dividerId});
    return {id};
  }
  return {read,save,async request(url,options) {
    if(url==='/api/state') {
      if(options?.method==='PUT'){if(!loaded)throw new Error('请先成功读取已有图谱，再保存');const value=JSON.parse(options.body);await save('graph',value);return {ok:true};}
      loaded=false;
      const value=await read('graph');loaded=true;return value;
    }
    if(url==='/api/blocks')return {blocks:await query(`SELECT ${fields} FROM blocks WHERE type = 'p' AND length(trim(content)) > 15 AND COALESCE(ial, '') NOT LIKE '%custom-pairsentence%' AND root_id NOT IN (SELECT id FROM blocks WHERE type = 'd' AND (content = '${CONNECTION_DOC_TITLE}' OR ial LIKE '%custom-pairsentence-doc%')) ORDER BY random() LIMIT 160`)};
    if(url==='/api/sync') {
      const {ids}=JSON.parse(options.body);
      if(!Array.isArray(ids)||ids.some(id=>!/^[-\w]{1,80}$/.test(id)))throw new Error('块 ID 无效');
      const blocks=[];
      for(let i=0;i<ids.length;i+=100)blocks.push(...await query(`SELECT ${fields} FROM blocks WHERE id IN (${ids.slice(i,i+100).map(id=>`'${id}'`).join(',')})`));
      return {blocks,checkedIds:ids};
    }
    if(url==='/api/notebooks')return listNotebooks();
    if(url==='/api/review') {
      const value=JSON.parse(options?.body||'{}');
      return review(value?.date);
    }
    if(url==='/api/diary') {
      const value=JSON.parse(options.body);
      return value?.create?createDiary(value.notebook):diaryStatus(value.notebook);
    }
    if(url==='/api/connections') {
      const value=JSON.parse(options.body);
      if(options?.method==='POST')return createConnection(value);
      if(options?.method==='DELETE')return removeConnection(value.id,value.dividerId);
      throw new Error('未知的原生连接操作');
    }
    if(url==='/api/connections/list')return listConnections();
    throw new Error('未知操作');
  }};
}
