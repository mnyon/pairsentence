import {newState} from '../domain/engine.js';
import {createApplication} from '../usecases/application.js';
import {validateState} from '../domain/validation.js';
import {motionPreference,saveMotion,playMotion,motionNames} from './motion.js';
import {blockHref} from '../adapters/siyuan/navigation.js';

export function startPairSentence(document,window,localStorage,setInterval,setTimeout,adapter) {
const request=(...args)=>adapter.request(...args);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const DIARY_KEY='pairsentence-diary-notebook';
let state = newState(), pair = null, view = 'pair', busy = false, syncing = false, ready = false, previewing = false;
let sessionCount = 0, sessionLinks = 0, undo = null, toastTimer;
let motionMode = motionPreference();
let diaryNotebook = localStorage.getItem(DIARY_KEY) || '', notebooks = [], currentDiaryStatus = null;
let pendingAction = null, migrationPrompted = false, setupPrompted = false;
let reviewing = false, reviewSeq = 0;

function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 4200); }
async function api(url, options) { return request(url, options); }
const pad2 = value => String(value).padStart(2, '0');
function todayStamp() { const now = new Date(); return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`; }
function dayLabel(raw) { const s = String(raw || ''); return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}年${Number(s.slice(4, 6))}月${Number(s.slice(6, 8))}日` : '今天'; }
function clock(raw) { const s = String(raw || ''); return /^\d{14}$/.test(s) ? `${s.slice(8, 10)}:${s.slice(10, 12)}` : '--:--'; }
function excerpt(raw) { return String(raw || '').replace(/\s+/g, ' ').trim(); }

const application = createApplication({gentle:true,
  validate:validateState,
  repository:{
    async load() { return api('/api/state'); },
    async save(value) {
      $('#save-status').textContent='正在保存…';
      try {
        await api('/api/state',{method:'PUT',body:JSON.stringify(value)});
        $('#save-status').textContent='已保存';
      } catch(error) {
        $('#save-status').textContent='保存失败 · 请重试';
        error.saveFailure=true; throw error;
      }
    }
  },
  fragments:{
    async random(){return (await api('/api/blocks')).blocks;},
    lookup:ids=>api('/api/sync',{method:'POST',body:JSON.stringify({ids})})
  },
  connections:{
    status:notebook=>api('/api/diary',{method:'POST',body:JSON.stringify({notebook})}),
    create:value=>api('/api/connections',{method:'POST',body:JSON.stringify(value)}),
    list:()=>api('/api/connections/list',{method:'POST',body:'{}'}),
    remove:(id,dividerId)=>api('/api/connections',{method:'DELETE',body:JSON.stringify({id,dividerId})})
  }
});

function updateReadModel(){state=application.snapshot();counters();$('#undo-button').hidden=!application.canUndo();updateMigrationUi();}
function reportFailure(error, fallback='操作未完成，请重试') {
  toast(error.saveFailure ? '保存失败，内容已保留，请重试' : `${error.message}，${fallback}`);
}
function title(n) { return n?.hpath?.split('/').filter(Boolean).pop() || '未命名文档'; }
function date(raw) { const s = String(raw || ''); return /^\d{14}$/.test(s) ? `${s.slice(0,4)}.${s.slice(4,6)}.${s.slice(6,8)}` : '时间未知'; }
function jump(n, label = '在思源中打开') {
  return `<a class="jump-link" href="${esc(blockHref(n))}" target="_blank" rel="noopener noreferrer" title="${esc(label)}">${esc(label)} <span>↗</span></a>`;
}
function nodeCard(n, index) {
  return `<article class="paragraph-card card-${index}"><div class="card-top"><span class="fragment-number">片段 ${index === 0 ? 'A' : 'B'}</span><span class="card-corner">↗</span></div><div class="paragraph-content">${esc(n.content)}</div><div class="card-source"><div class="source-title"><span class="document-icon">▤</span><span title="${esc(n.hpath)}">${esc(title(n))}</span></div><div class="source-bottom"><span>更新于 ${date(n.updated)}</span>${jump(n)}</div></div></article>`;
}
function counters() {
  $('#session-count').textContent = String(sessionCount).padStart(2, '0');
  $('#session-links').textContent = String(sessionLinks).padStart(2, '0');
}
function drawPair() {
  $('#decision-panel').hidden = !pair;
  if (!pair) {
    $('#pair-stage').innerHTML = `<div class="loading-state"><span class="rest-symbol">✳</span><h3>${ready ? '这一轮，已经探索得很充分。' : '暂时未能打捞片段'}</h3><p>${ready ? '换一批笔记，给新的联想留一个入口。' : '当前工作空间尚未读到足够片段，请检查笔记或重试。'}</p><button id="retry-button" class="primary-button">${ready ? '打捞更多片段' : '重新连接'} ↗</button></div>`;
    $('#retry-button').onclick = refill; return;
  }
  const a = state.nodes[pair.a], b = state.nodes[pair.b];
  $('#pair-stage').innerHTML = nodeCard(a, 0) + '<div class="pair-connector"><span>⌁</span><i></i></div>' + nodeCard(b, 1);
  $('#pair-mode').textContent = ({ explore:'自由相遇 · 探索新的可能', attach:'延伸脉络 · 给片段一个归处', bridge:'交汇时刻 · 让两条脉络相遇' })[pair.kind];
}
async function refill() {
  if (busy || syncing || previewing) return;
  busy = true;
  $('#pair-stage').innerHTML = '<div class="loading-state"><span class="spinner"></span><h3>正在寻找下一次相遇</h3><p>从思源中打捞新的片段…</p></div>';
  $('#decision-panel').hidden = true;
  try { await application.refreshFragments(); updateReadModel(); ready = true; nextPair(); }
  catch (e) { reportFailure(e); drawPair(); }
  finally { busy = false; }
}
function nextPair() {
  if($('#thought-dialog').open)$('#thought-dialog').close();
  pair = application.selectNextPair(pair ? [pair.a, pair.b] : []);
  $('#thought').value = ''; drawPair(); counters();
}
function closeThought(){const dialog=$('#thought-dialog');if(dialog.open)dialog.close();}
function openThought(){
  const dialog=$('#thought-dialog');
  if(adapter.isMobile){if(!dialog.open)dialog.show();document.body.focus({preventScroll:true});dialog.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest'});}
  else{if(!dialog.open)dialog.showModal();$('#thought').focus();}
}
function beginLink(){
  if(busy||syncing||previewing||!pair)return;
  openThought();
}
async function perform(action, options={}) {
  if (busy || syncing || previewing || !pair) return;
  if (action === 'link' && !diaryNotebook) { pendingAction='link'; openNotebookDialog('link'); return; }
  busy = true;
  setDecisionDisabled(true);$('#thought').disabled=true;
  const submittedPair={...pair}, thought=$('#thought').value;
  try {
    const result=await application.submitJudgment({
      pairId:submittedPair.pairId, action, thought, diaryNotebook,
      createDailyNote:!!options.createDailyNote
    });
    updateReadModel();
    if(result.status==='needs-daily-note'){closeThought();openDailyNoteDialog('link',result);return;}
    if(result.status==='invalidated'){toast('这个片段已被删除，已为你换一组');nextPair();return;}
    if(result.duplicate)return;
    closeThought();
    undo = { pair:submittedPair, thought, sessionCount, sessionLinks };
    sessionCount++; if (action === 'link') sessionLinks++;
    try{await playMotion($('#pair-stage'), motionMode, action);}catch{ /* saved result is authoritative */ }
    if (sessionCount % 12 === 0) {
      try { await application.refreshFragments();updateReadModel(); }
      catch { toast('新片段暂未加载，继续探索已有片段'); }
    }
    nextPair();
    if (action === 'link') toast(result.native ? '联想已建立，已写入今日日记' : '关联已建立，一条新的思路正在生长');
  } catch (e) { reportFailure(e,'本次判断尚未提交'); }
  finally { busy = false; setDecisionDisabled(false);$('#thought').disabled=false; }
}
async function sync() {
  if (syncing || busy || previewing || !ready || $('#thought').value || document.querySelector('dialog[open]')) return;
  syncing = true;
  try {
    const displayed = pair ? [state.nodes[pair.a]?.content,state.nodes[pair.a]?.updated,state.nodes[pair.b]?.content,state.nodes[pair.b]?.updated].join('|') : '';
    const result=await application.synchronize();
    updateReadModel();
    if (pair && (state.nodes[pair.a]?.deleted || state.nodes[pair.b]?.deleted)) nextPair();
    else if (view === 'pair' && pair && displayed !== [state.nodes[pair.a]?.content,state.nodes[pair.a]?.updated,state.nodes[pair.b]?.content,state.nodes[pair.b]?.updated].join('|')) {
      document.querySelectorAll('#pair-stage .paragraph-card').forEach((card,i)=>{
        const node=state.nodes[i===0?pair.a:pair.b], content=card.querySelector('.paragraph-content');
        if(content.textContent!==node.content)content.textContent=node.content;
        card.querySelector('.source-bottom>span').textContent=`更新于 ${date(node.updated)}`;
      });
    }
    if (result.nativeError) toast(`日记连接读取失败：${result.nativeError}`);
    if (result.deleted) toast(`${result.deleted} 个段落已删除，对应关系已断开`);
  } catch (e) { reportFailure(e); }
  finally { syncing = false; }
}
function switchView(next) {
  if(busy || previewing || !['pair','settings'].includes(next))return;
  view = next;
  for (const el of document.querySelectorAll('[data-view]')) el.classList.toggle('active', el.dataset.view === next);
  $('#pair-view').hidden = next !== 'pair'; $('#settings-view').hidden = next !== 'settings';
  if (next === 'settings') { loadNotebooks(); refreshDiaryStatus(); }
}
function renderNotebookOptions() {
  const options = ['<option value="">请选择笔记本</option>', ...notebooks.map(n =>
    `<option value="${esc(n.id)}"${n.dailyNoteConfigured?'':' disabled'}>${esc(n.name)}${n.dailyNoteConfigured?'':'（未配置日记）'}${n.closed?'（已关闭）':''}</option>`
  )].join('');
  for (const selector of ['#diary-notebook-select','#notebook-select']) {
    const element=$(selector); if(!element)continue;
    element.innerHTML=options;
    if(diaryNotebook)element.value=diaryNotebook;
  }
  const selected=notebooks.find(n=>n.id===$('#notebook-select').value)||notebooks.find(n=>n.id===diaryNotebook);
  $('#notebook-status').textContent=selected?.dailyNoteConfigured
    ? `将使用「${selected.name}」的今日日记。`
    : notebooks.some(n=>n.dailyNoteConfigured) ? '请选择一个已经配置日记路径的笔记本。' : '当前没有已配置日记路径的笔记本，请先在思源中配置。';
  if(!$('#notebook-select').value&&diaryNotebook)$('#notebook-select').value=diaryNotebook;
}
async function loadNotebooks() {
  try {
    const data=await api('/api/notebooks');
    notebooks=Array.isArray(data?.notebooks)?data.notebooks:[];
    if(diaryNotebook&&!notebooks.some(n=>n.id===diaryNotebook)){
      diaryNotebook='';
      toast('已选的日记笔记本暂不可用，请重新选择。');
    }
  } catch(error) {
    notebooks=[];
    toast(`笔记本列表读取失败：${error.message}`);
  }
  renderNotebookOptions();
}
function renderDiaryStatus() {
  const status=$('#diary-status'), open=$('#open-diary-button'), create=$('#create-diary-button');
  if(!diaryNotebook){status.textContent='尚未选择日记笔记本。';open.disabled=true;create.disabled=true;$('#diary-notebook-select').value='';return;}
  $('#diary-notebook-select').value=diaryNotebook;
  if(currentDiaryStatus?.error){status.textContent=`检查失败：${currentDiaryStatus.error}`;open.disabled=true;create.disabled=true;return;}
  if(currentDiaryStatus?.exists){
    status.textContent=`今日日记：${currentDiaryStatus.title||currentDiaryStatus.hPath||'已存在'}`;
    open.disabled=false;create.disabled=true;
  }else{
    status.textContent='今天还没有日记；建立联想时会先询问是否创建。';
    open.disabled=true;create.disabled=false;
  }
}
async function refreshDiaryStatus() {
  if(!diaryNotebook){currentDiaryStatus=null;renderDiaryStatus();return;}
  try{currentDiaryStatus=await api('/api/diary',{method:'POST',body:JSON.stringify({notebook:diaryNotebook})});}
  catch(error){currentDiaryStatus={error:error.message};}
  renderDiaryStatus();
}
async function openDiary() {
  if(busy||syncing)return;
  if(!diaryNotebook){openNotebookDialog('open');return;}
  await refreshDiaryStatus();
  if(currentDiaryStatus?.exists&&currentDiaryStatus.id){
    const anchor=document.createElement('a');anchor.href=blockHref({id:currentDiaryStatus.id});document.body.append(anchor);anchor.click();anchor.remove();
  }else openDailyNoteDialog('open',currentDiaryStatus);
}
async function createDiaryOnly() {
  busy=true;
  try{
    currentDiaryStatus=await api('/api/diary',{method:'POST',body:JSON.stringify({notebook:diaryNotebook,create:true})});
    renderDiaryStatus();toast('今日日记已创建');
  }catch(error){reportFailure(error,'今日日记未能创建');}
  finally{busy=false;}
  if(currentDiaryStatus?.exists)await openDiary();
}
function renderReview(data) {
  const docs = Array.isArray(data?.docs) ? data.docs : [];
  const blocks = Array.isArray(data?.blocks) ? data.blocks : [];
  const docById = new Map(docs.map(doc => [doc.id, doc]));
  const docsWithBlocks = new Set();
  const events = [];
  for (const block of blocks) {
    if (!block?.root_id) continue;
    docsWithBlocks.add(block.root_id);
    const doc = docById.get(block.root_id) || {id:block.root_id, content:'', hpath:block.hpath || ''};
    events.push({id:block.id, rootId:block.root_id, updated:block.updated, doc, snippet:block.content});
  }
  for (const doc of docs) {
    if (!docsWithBlocks.has(doc.id)) events.push({id:doc.id, rootId:doc.id, updated:doc.updated, doc, snippet:''});
  }
  events.sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')) || String(b.id).localeCompare(String(a.id)));
  const shown = events.slice(0, 300);
  const noteCount = new Set(events.map(event => event.rootId)).size;
  $('#review-date').textContent = dayLabel(data?.date || todayStamp());
  $('#review-summary').textContent = events.length
    ? `今天修改了 ${noteCount} 篇笔记${blocks.length ? ` · ${blocks.length} 个片段` : ''} · 最后更新 ${clock(events[0].updated)}`
    : '今天还没有被修改的笔记。';
  if (!events.length) {
    $('#review-list').innerHTML = '<div class="review-empty"><span class="rest-symbol">◷</span><p>白天在任一设备修改笔记并同步后，这里会按时间出现。</p><button class="quiet-button" data-review-retry>再看一次</button></div>';
    return;
  }
  $('#review-list').innerHTML = shown.map(event => {
    const name = excerpt(event.doc.content) || title(event.doc) || '未命名文档';
    const path = event.doc.hpath || '';
    const snippet = excerpt(event.snippet);
    let href = '';
    try { href = blockHref(event.doc); } catch { href = ''; }
    let blockLink = '';
    try { if (event.id !== event.rootId) blockLink = blockHref({id:event.id}); } catch { blockLink = ''; }
    const nameMarkup = href ? `<a class="review-title" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>` : `<span class="review-title">${esc(name)}</span>`;
    const openMarkup = blockLink
      ? `<a class="review-open" href="${esc(blockLink)}" target="_blank" rel="noopener noreferrer">定位片段 ↗</a>`
      : href ? `<a class="review-open" href="${esc(href)}" target="_blank" rel="noopener noreferrer">打开笔记 ↗</a>` : '';
    return `<article class="review-entry"><span class="review-time">${esc(clock(event.updated))}</span><div><div class="review-entry-head">${nameMarkup}</div>${path ? `<div class="review-path" title="${esc(path)}">${esc(path)}</div>` : ''}${snippet ? `<p class="review-snippet">${esc(snippet)}</p>` : ''}${openMarkup}</div></article>`;
  }).join('') + (events.length > shown.length ? `<div class="review-more">今天还有 ${events.length - shown.length} 条更早的修改，仅显示最近 ${shown.length} 条。</div>` : '');
}
async function loadReview() {
  if (reviewing) return;
  const seq = ++reviewSeq, day = todayStamp();
  reviewing = true;
  $('#review-date').textContent = dayLabel(day);
  $('#review-summary').textContent = '正在整理今天的修改…';
  $('#review-list').innerHTML = '<div class="review-empty"><span class="spinner"></span><p>正在读取本工作空间今天修改过的笔记…</p></div>';
  $('#review-refresh').disabled = true;
  try {
    const data = await api('/api/review', {method:'POST', body:JSON.stringify({date:day})});
    if (seq !== reviewSeq) return;
    renderReview(data);
  } catch (error) {
    if (seq !== reviewSeq) return;
    $('#review-summary').textContent = '今日回顾暂时没有读到。';
    $('#review-list').innerHTML = `<div class="review-empty"><p>${esc(error.message)}</p><button class="quiet-button" data-review-retry>重试</button></div>`;
  } finally {
    if (seq === reviewSeq) {
      reviewing = false;
      $('#review-refresh').disabled = false;
    }
  }
}
function openReview() {
  if (busy || syncing || previewing) return;
  if ($('#thought').value.trim()) { toast('请先保存或清空当前思考，再打开今日回顾'); return; }
  closeThought();
  for (const selector of ['#about-dialog','#notebook-dialog','#daily-note-dialog','#migration-dialog']) {
    const dialog = $(selector);
    if (dialog?.open) dialog.close();
  }
  if (!$('#review-dialog').open) $('#review-dialog').showModal();
  loadReview();
}
function openNotebookDialog(action) {
  pendingAction=action;
  closeThought();
  for(const dialog of ['#daily-note-dialog','#migration-dialog']){const element=$(dialog);if(element.open)element.close();}
  renderNotebookOptions();
  if(diaryNotebook)$('#notebook-select').value=diaryNotebook;
  else if(notebooks.filter(n=>n.dailyNoteConfigured).length===1)$('#notebook-select').value=notebooks.find(n=>n.dailyNoteConfigured).id;
  if(!$('#notebook-dialog').open)$('#notebook-dialog').showModal();
}
function openDailyNoteDialog(action, status) {
  pendingAction=action;
  const title=status?.title||'今天';
  $('#daily-note-text').textContent=action==='open'
    ? `${title}还没有日记。是否创建今日日记并打开？`
    : action==='migration'
      ? '今天还没有日记。是否创建今日日记并写入旧联想？'
      : '今天还没有日记。是否创建今日日记并写入这条联想？';
  $('#daily-note-create').textContent=action==='open'?'创建并打开':action==='migration'?'创建并迁移':'创建并写入';
  for(const dialog of ['#thought-dialog','#migration-dialog']){const element=$(dialog);if(element.open)element.close();}
  if(!$('#daily-note-dialog').open)$('#daily-note-dialog').showModal();
}
function updateMigrationUi(){
  const info=application.migrationInfo();
  $('#migration-status-settings').textContent=info.remaining?`${info.remaining} 条旧联想待转换。`:'没有待转换的旧联想。';
  $('#migration-count').textContent=info.remaining?`检测到 ${info.remaining} 条旧联想，可以转换到今天日记。`:'没有待转换的旧联想。';
  $('#migrate-button').disabled=!info.remaining;
  $('#migration-start').disabled=!info.remaining;
}
function showMigrationDialog(){
  const info=application.migrationInfo();
  updateMigrationUi();
  if(!info.remaining){toast('没有需要迁移的旧联想');return;}
  migrationPrompted=true;
  $('#migration-status').textContent=diaryNotebook?'写入已选日记笔记本的今日日记。':'请先选择日记笔记本。';
  if(!$('#migration-dialog').open)$('#migration-dialog').showModal();
}
async function startMigration(createDailyNote=false){
  if(busy||syncing)return;
  if(!diaryNotebook){openNotebookDialog('migration');return;}
  if(!$('#migration-dialog').open)$('#migration-dialog').showModal();
  busy=true;$('#migration-start').disabled=true;$('#migration-status').textContent='正在转换…';
  try{
    const result=await application.migrateLegacy({notebook:diaryNotebook,createDailyNote});
    updateReadModel();
    if(result.status==='needs-daily-note'){openDailyNoteDialog('migration',result);return;}
    if(result.status==='failed'){
      $('#migration-status').textContent=`已转换 ${result.converted} 条，仍有 ${result.remaining} 条；${result.error}`;
      toast('迁移中断，已完成的部分会保留，可以再次尝试');
      return;
    }
    await refreshDiaryStatus();
    const missing=result.missing?`，${result.missing} 条含已不存在的原片段`:'';
    toast(result.converted?`已转换 ${result.converted} 条旧联想${missing}`:'没有需要转换的旧联想');
    $('#migration-dialog').close();
  }catch(error){
    $('#migration-status').textContent=`迁移失败：${error.message}`;
    reportFailure(error,'旧联想未能迁移');
  }finally{busy=false;$('#migration-start').disabled=!application.migrationInfo().remaining;}
}
function exportLegacyData(){
  const data=application.legacySnapshot();
  if(!data.edges?.length&&!Object.keys(data.nodes||{}).length){toast('没有旧数据可导出');return;}
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  const now=new Date(),pad=value=>String(value).padStart(2,'0');
  const day=`${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
  a.href=url;a.download=`PairSentence-旧数据-${day}.json`;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function setDecisionDisabled(disabled) { for(const id of ['link-button','confirm-link','skip-button','preview-motion']) $('#'+id).disabled=disabled; }
function updateMotionButtons() {
  document.querySelectorAll('[data-motion]').forEach(b=>{const selected=b.dataset.motion===motionMode;b.setAttribute('aria-pressed',String(selected));});
  $('#preview-motion').hidden=motionMode==='none';
}
async function previewMotion() {
  if(busy || syncing || previewing || (!pair && view!=='settings')) return;
  previewing=true; setDecisionDisabled(true);
  try { await playMotion(view==='settings'?$('#settings-preview'):$('#pair-stage'),motionMode,'link',true); $('#motion-announcement').textContent=`${motionNames[motionMode]}动画预览完成，未建立关联`; }
  finally { previewing=false;setDecisionDisabled(false); }
}

$('#link-button').onclick=beginLink;
$('#skip-button').onclick=()=>perform('skip');
$('#confirm-link').onclick=()=>perform('link');
$('#thought-dialog').addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();perform('link');}});
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => switchView(b.dataset.view));
$('#diary-button').onclick=openDiary;
$('#review-button').onclick=openReview;
$('#review-refresh').onclick=loadReview;
$('#review-list').addEventListener('click',event=>{
  if(event.target.closest?.('[data-review-retry]')){loadReview();return;}
  if(event.target.closest?.('a[href^="siyuan://blocks/"]'))$('#review-dialog').close();
});
$('#review-dialog').addEventListener('close',()=>{reviewSeq++;reviewing=false;});
$('#about-button').onclick=()=>$('#about-dialog').showModal();
document.querySelectorAll('.dialog-close,.dialog-done').forEach(b => b.onclick = () => b.closest('dialog').close());
$('#notebook-save').onclick=async()=>{
  const selected=$('#notebook-select').value;
  if(!selected){$('#notebook-status').textContent='请选择一个已经配置日记路径的笔记本。';return;}
  diaryNotebook=selected;localStorage.setItem(DIARY_KEY,selected);
  $('#diary-notebook-select').value=selected;
  $('#notebook-dialog').close();
  await refreshDiaryStatus();
  const action=pendingAction;pendingAction=null;
  if(action==='link')perform('link');
  else if(action==='migration')startMigration(false);
  else if(action==='open')openDiary();
  else if(action==='setup'&&application.migrationInfo().remaining)showMigrationDialog();
};
$('#notebook-cancel').onclick=()=>{
  const action=pendingAction;pendingAction=null;
  $('#notebook-dialog').close();
  if(action==='link')openThought();
  else if(action==='migration')showMigrationDialog();
};
$('#daily-note-create').onclick=()=>{
  const action=pendingAction;pendingAction=null;
  $('#daily-note-dialog').close();
  if(action==='link')perform('link',{createDailyNote:true});
  else if(action==='migration')startMigration(true);
  else if(action==='open')createDiaryOnly();
};
$('#daily-note-cancel').onclick=()=>{
  const action=pendingAction;pendingAction=null;
  $('#daily-note-dialog').close();
  if(action==='link')openThought();
  else if(action==='migration')showMigrationDialog();
};
$('#diary-notebook-select').onchange=e=>{
  diaryNotebook=e.target.value;
  if(diaryNotebook)localStorage.setItem(DIARY_KEY,diaryNotebook);else localStorage.removeItem(DIARY_KEY);
  refreshDiaryStatus();
};
$('#notebook-select').onchange=e=>{
  const selected=notebooks.find(n=>n.id===e.target.value);
  $('#notebook-status').textContent=selected?.dailyNoteConfigured
    ? `将使用「${selected.name}」的今日日记。`
    : '请选择一个已经配置日记路径的笔记本。';
};
$('#open-diary-button').onclick=openDiary;
$('#create-diary-button').onclick=()=>openDailyNoteDialog('open',currentDiaryStatus);
$('#settings-export').onclick=exportLegacyData;
$('#migration-export').onclick=exportLegacyData;
$('#migrate-button').onclick=showMigrationDialog;
$('#migration-later').onclick=()=>$('#migration-dialog').close();
$('#migration-start').onclick=()=>startMigration(false);
$('#migration-dialog .dialog-close').onclick=()=>$('#migration-dialog').close();
$('#daily-note-dialog .dialog-close').onclick=()=>$('#daily-note-cancel').click();
$('#notebook-dialog .dialog-close').onclick=()=>$('#notebook-cancel').click();
for(const [dialog,cancel] of [['#notebook-dialog','#notebook-cancel'],['#daily-note-dialog','#daily-note-cancel'],['#migration-dialog','#migration-later']]){
  $(dialog).addEventListener('cancel',event=>{event.preventDefault();$(cancel).click();});
}
document.querySelectorAll('[data-motion]').forEach(b=>b.onclick=()=>{if(busy || previewing)return;motionMode=b.dataset.motion;saveMotion(motionMode);updateMotionButtons();previewMotion();});
$('#preview-motion').onclick=previewMotion; updateMotionButtons();

const themes=['auto','forest','sand','ocean','night'];
function setTheme(theme){
  if(!themes.includes(theme))theme='auto';
  document.body.dataset.theme=theme==='auto'?adapter.hostTheme():theme;
  $('#theme-select').value=theme;
  try{localStorage.setItem('pairsentence-theme',theme);}catch{}
}
$('#theme-select').onchange=e=>setTheme(e.target.value);
setTheme(localStorage.getItem('pairsentence-theme')||'auto');

$('#undo-button').onclick = async () => {
  if (!undo || busy || syncing || previewing) return;
  busy=true;setDecisionDisabled(true);
  try{
    const u=undo;const restoredPair=await application.undoJudgment();updateReadModel();
    sessionCount=u.sessionCount;sessionLinks=u.sessionLinks;undo=null;
    pair=restoredPair;
    drawPair();$('#thought').value=pair?.a===u.pair.a&&pair?.b===u.pair.b?u.thought:'';counters();
    toast(restoredPair?.nativeError?`已撤销，但日记连接未删除：${restoredPair.nativeError}`:'已撤销上一步');
  }catch(error){reportFailure(error);}
  finally{busy=false;setDecisionDisabled(false);}
};
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && view === 'pair' && !document.querySelector('dialog[open]')) { e.preventDefault(); beginLink(); } });
window.addEventListener('focus', () => { if (ready) sync(); });
setInterval(sync, 45000);

async function init() {
  if (busy || syncing || previewing) return; busy = true;
  try {
    const loaded=await application.load();updateReadModel();
    if(loaded?.nativeError) toast(`日记连接读取失败：${loaded.nativeError}`);
    await application.refreshFragments();updateReadModel();
    const synced=await application.synchronize();updateReadModel();
    if(synced?.nativeError) toast(`日记连接读取失败：${synced.nativeError}`);
    ready=true;nextPair();
    await loadNotebooks();await refreshDiaryStatus();
    const info=application.migrationInfo();
    if(info.remaining&&!migrationPrompted)showMigrationDialog();
    else if(!diaryNotebook&&!setupPrompted){setupPrompted=true;openNotebookDialog('setup');}
  } catch (e) { reportFailure(e); counters(); drawPair(); throw e; }
  finally { busy = false; }
}
const started=init().catch(error=>toast(error.message));
return {canClose(){if(busy||syncing||previewing){toast('正在完成当前操作，请稍候');return false;}return true;},
  canReload:()=>!busy&&!syncing&&!previewing&&!$('#thought').value&&!document.querySelector('dialog[open]'),
  async reload(){await started;diaryNotebook=localStorage.getItem(DIARY_KEY)||'';setTheme(localStorage.getItem('pairsentence-theme')||'auto');motionMode=motionPreference();updateMotionButtons();await init();}
};
}
