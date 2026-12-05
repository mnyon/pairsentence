import { newState, mergeBlocks, choosePair, decide, reconcile, reconcileNativeEdges, pairKey } from '../domain/engine.js';

/* APPLICATION BOUNDARY — all graph writes pass through these use cases.
 * UI receives detached snapshots; domain functions only mutate a private draft.
 * A command checks -> computes -> awaits one durable save -> publishes.
 * Commands are serialized, including sync, migration and undo.
 * Pair tickets make repeated clicks idempotent and old screen actions invalid.
 * Ports: repository.load/save, fragments.random/lookup, connections.*, validate, now, random.
 * No DOM, animation, browser storage or HTTP knowledge belongs in this module.
 */
export function createApplication({ repository, fragments, validate, now = Date.now, random = Math.random, gentle = false, connections = null }) {
  let graph = newState(), queue = Promise.resolve(), ticket = null, undoRecord = null, pendingCommands = 0;
  const recentPairs = [], recentIds = [];
  const copy = value => structuredClone(value);
  const serial = operation => {
    pendingCommands++;
    const task = queue.then(operation).finally(()=>{pendingCommands--;});
    queue = task.catch(() => {});
    return task;
  };
  async function commit(draft) {
    validate(draft);
    await repository.save(copy(draft));
    graph = draft;
  }
  const explorationFields = ['seen','failures','quarantineUntil'];
  const nativeMessage = error => error?.message || String(error);
  const nativePayload = (draft, a, b, thought, edgeId, notebook, createDailyNote) => ({
    a: copy(draft.nodes[a]), b: copy(draft.nodes[b]), thought, edgeId, notebook,
    origin: now(), createDailyNote: !!createDailyNote
  });
  const issuePair = selected => {
    ticket = selected ? {pair:{...selected,pairId:crypto.randomUUID()},status:'open',edgeId:crypto.randomUUID()} : null;
    return ticket ? copy(ticket.pair) : null;
  };
  const legacySource = state => {
    const edges = new Map();
    for (const edge of state.legacyEdges || []) edges.set(edge.id, edge);
    for (const edge of state.edges) if (!edge.nativeId && !edge.migrated) edges.set(edge.id, edge);
    return [...edges.values()];
  };
  return {
    snapshot: () => copy(graph),
    canUndo: () => !!undoRecord,
    migrationInfo: () => {
      const source = legacySource(graph);
      return {total: source.length, remaining: source.filter(edge => !edge.migrated && !edge.nativeId).length};
    },
    legacySnapshot: () => {
      const source = legacySource(graph);
      return copy({
        version: 1,
        nodes: graph.nodes,
        edges: source,
        history: graph.history,
        stats: graph.stats
      });
    },
    load: () => serial(async () => {
      const saved = await repository.load();
      graph = saved ? copy(validate(saved)) : newState();
      graph.stats ||= {decisions:0};
      ticket = null; undoRecord = null;
      let nativeError = null;
      if (connections) {
        try { const native = await connections.list(); reconcileNativeEdges(graph, native?.edges || []); }
        catch (error) { nativeError = nativeMessage(error); }
      }
      return {nativeError};
    }),
    refreshFragments: () => serial(async () => {
      const blocks = await fragments.random(), draft = copy(graph);
      mergeBlocks(draft, blocks); await commit(draft);
      return {count:blocks.length};
    }),
    synchronize: () => serial(async () => {
      const checked = await fragments.lookup(Object.keys(graph.nodes),graph.nodes), draft = copy(graph);
      const deleted = reconcile(draft, checked.blocks, checked.checkedIds);
      let nativeError = null;
      if (connections) {
        try { const native = await connections.list(); reconcileNativeEdges(draft, native?.edges || []); }
        catch (error) { nativeError = nativeMessage(error); }
      }
      draft.lastSync = now(); await commit(draft);
      return {deleted, nativeError};
    }),
    selectNextPair(previous = []) {
      if(pendingCommands)throw new Error('当前操作正在保存，请稍候');
      const recentWindow = Math.min(24, Math.max(12, Math.floor(Object.keys(graph.nodes).length / 8)));
      let selected = choosePair(graph, previous, random, now(), { gentle, avoidPairs: recentPairs, avoidIds: recentIds.slice(-recentWindow) });
      if (!selected) selected = choosePair(graph, previous, random, now(), { gentle, avoidPairs: recentPairs });
      if (!selected) selected = choosePair(graph, previous, random, now(), {gentle});
      if (selected) { recentPairs.push([selected.a, selected.b].sort().join('|')); while (recentPairs.length > 18) recentPairs.shift(); recentIds.push(selected.a, selected.b); while (recentIds.length > 2 * recentWindow + 4) recentIds.shift(); }
      return issuePair(selected);
    },
    submitJudgment: command => serial(async () => {
      if (!ticket || command.pairId !== ticket.pair.pairId) throw new Error('这组片段已切换，请使用当前片段');
      if (ticket.status === 'committed') return {...copy(ticket.result), duplicate:true};
      if (!['link','reject','skip'].includes(command.action) || typeof command.thought !== 'string' || command.thought.length > 3000) throw new Error('判断格式无效');
      if (commandsNeedsDiary(command, connections)) {
        if (!command.diaryNotebook) throw new Error('请先在设置中选择日记笔记本');
        const status = await connections.status(command.diaryNotebook);
        if (!status.exists && !command.createDailyNote) {
          return {status:'needs-daily-note', hPath:status.hPath, title:status.title};
        }
      }
      const {a,b} = ticket.pair;
      const checked = await fragments.lookup([a,b],graph.nodes), draft = copy(graph);
      const usedSnapshot=[a,b].some(id=>!checked.checkedIds.includes(id));
      reconcile(draft, checked.blocks, checked.checkedIds);
      if (draft.nodes[a]?.deleted || draft.nodes[b]?.deleted) {
        await commit(draft);
        ticket.result = {status:'invalidated'}; ticket.status='committed';
        return copy(ticket.result);
      }
      const key=pairKey(a,b);
      const before = {history:copy(draft.history[key]), decisions:draft.stats.decisions, nodes:{}};
      for (const id of [a,b]) before.nodes[id] = Object.fromEntries(explorationFields.map(key=>[key,draft.nodes[id][key]]));
      const oldIds = new Set(draft.edges.map(e=>e.id));
      decide(draft, ticket.pair, command.action, connections ? '' : command.thought, now(), {gentle});
      const created = draft.edges.find(e=>!oldIds.has(e.id));
      let native = null;
      if (created) {
        created.id = ticket.edgeId;
        if (connections) {
          native = await connections.create(nativePayload(draft,a,b,command.thought,ticket.edgeId,command.diaryNotebook,command.createDailyNote));
          if (!native?.id) throw new Error('原生连接块未返回块 ID');
          created.nativeId = native.id;
          if (native.docId) created.nativeDocId = native.docId;
          if (native.dividerId) created.nativeDividerId = native.dividerId;
          created.nativeTarget = native.target || 'daily';
          created.migrated = true;
        }
      }
      try { await commit(draft); }
      catch (error) {
        if (native?.id) { try { await connections.remove(native.id,native.dividerId); } catch {} }
        throw error;
      }
      undoRecord = {before, a,b, pair:copy(ticket.pair), edgeId:created?.id, nativeId:created?.nativeId, nativeDividerId:created?.nativeDividerId};
      const nativeResult = native ? {id:native.id,docId:native.docId,target:native.target||'daily'} : null;
      ticket.result = {status:'committed', action:command.action, usedSnapshot, native:nativeResult};
      ticket.status='committed';
      return copy(ticket.result);
    }),
    undoJudgment: () => serial(async () => {
      if (!undoRecord) throw new Error('没有可撤销的判断');
      const draft = copy(graph), {before,a,b,edgeId,pair:originalPair,nativeId,nativeDividerId} = undoRecord;
      if (edgeId) draft.edges = draft.edges.filter(e=>e.id!==edgeId);
      const key = pairKey(a,b);
      if (before.history) draft.history[key]=before.history; else delete draft.history[key];
      draft.stats.decisions = before.decisions;
      for (const id of [a,b]) for(const key of explorationFields) {
        if (before.nodes[id][key] === undefined) delete draft.nodes[id][key]; else draft.nodes[id][key]=before.nodes[id][key];
      }
      await commit(draft); undoRecord=null; ticket=null;
      let nativeError = null;
      if (nativeId && connections) {
        try { await connections.remove(nativeId,nativeDividerId); }
        catch (error) { nativeError = nativeMessage(error); }
      }
      const pairStillValid=!draft.nodes[a].deleted&&!draft.nodes[b].deleted;
      const restored = issuePair(pairStillValid ? originalPair : choosePair(draft,[],random,now(),{gentle}));
      if (restored && nativeError) restored.nativeError = nativeError;
      return restored;
    }),
    migrateLegacy: options => serial(async () => {
      if (!connections) throw new Error('原生连接不可用');
      if (!options?.notebook) throw new Error('请先在设置中选择日记笔记本');
      const status = await connections.status(options.notebook);
      if (!status.exists && !options.createDailyNote) {
        return {status:'needs-daily-note', hPath:status.hPath, title:status.title};
      }
      const draft = copy(graph);
      draft.legacyEdges ||= [];
      for (const edge of draft.edges) {
        if (edge.nativeId || edge.migrated) continue;
        if (!draft.legacyEdges.some(item => item.id === edge.id)) draft.legacyEdges.push(copy(edge));
      }
      const pending = (draft.legacyEdges || []).filter(edge => !edge.migrated);
      if (!pending.length) return {status:'completed', converted:0, missing:0, remaining:0};
      await commit(draft);
      let converted = 0, missing = 0;
      for (const edge of draft.legacyEdges) {
        if (edge.migrated) continue;
        const a=draft.nodes[edge.a], b=draft.nodes[edge.b];
        const aMissing=!a||a.deleted, bMissing=!b||b.deleted;
        if (aMissing||bMissing) missing++;
        let native;
        try {
          native = await connections.create({
            a: aMissing ? {id:edge.a,content:'',missing:true} : copy(a),
            b: bMissing ? {id:edge.b,content:'',missing:true} : copy(b),
            thought: edge.thought || '',
            edgeId: edge.id,
            notebook: options.notebook,
            origin: edge.created,
            createDailyNote: !!options.createDailyNote
          });
          if (!native?.id) throw new Error('原生连接块未返回块 ID');
        } catch (error) {
          return {status:'failed', converted, missing, remaining:draft.legacyEdges.filter(item=>!item.migrated).length, error:nativeMessage(error)};
        }
        edge.migrated = true;
        edge.nativeId = native.id;
        if (native.docId) edge.nativeDocId = native.docId;
        if (native.dividerId) edge.nativeDividerId = native.dividerId;
        edge.nativeTarget = 'daily';
        if (!aMissing && !bMissing) {
          let active = draft.edges.find(item=>item.id===edge.id) || draft.edges.find(item=>pairKey(item.a,item.b)===pairKey(edge.a,edge.b));
          if (!active) {
            active = {id:edge.id,a:edge.a,b:edge.b,thought:'',created:edge.created};
            draft.edges.push(active);
          }
          active.nativeId = native.id;
          if (native.docId) active.nativeDocId = native.docId;
          if (native.dividerId) active.nativeDividerId = native.dividerId;
          active.nativeTarget = 'daily';
          active.migrated = true;
          active.thought = '';
        }
        try { await commit(draft); }
        catch (error) {
          if (native?.id) { try { await connections.remove(native.id,native.dividerId); } catch {} }
          edge.migrated = false;
          delete edge.nativeId;
          delete edge.nativeDocId;
          delete edge.nativeDividerId;
          delete edge.nativeTarget;
          return {status:'failed', converted, missing, remaining:draft.legacyEdges.filter(item=>!item.migrated).length, error:nativeMessage(error)};
        }
        converted++;
      }
      return {status:'completed', converted, missing, remaining:draft.legacyEdges.filter(edge=>!edge.migrated).length};
    })
  };
}

function commandsNeedsDiary(command, connections) {
  return !!connections && command.action === 'link';
}
