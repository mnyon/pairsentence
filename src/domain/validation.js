/* Persisted graph gate: the last check before a draft is saved. Keep it strict;
 * legacy backup compatibility is covered by test/validation.test.js. */
export function validateState(value) {
  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  const safeId = id => typeof id === 'string' && /^[\w-]{1,80}$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);
  if (!object(value) || value.version !== 1 || !object(value.nodes) || !Array.isArray(value.edges) || !object(value.history)) throw new Error('这不是有效的 PairSentence 图谱备份');
  if (value.legacyEdges !== undefined && !Array.isArray(value.legacyEdges)) throw new Error('备份中的旧联想格式不正确');
  for (const [id, n] of Object.entries(value.nodes)) if (!safeId(id) || !object(n) || n.id !== id || typeof n.content !== 'string') throw new Error('备份中的段落格式不正确');
  const checkEdges = (edges, label) => {
    const seen = new Set();
    for (const e of edges) {
      if (!object(e) || !safeId(e.id) || !safeId(e.a) || !safeId(e.b) || e.a === e.b || !Object.hasOwn(value.nodes, e.a) || !Object.hasOwn(value.nodes, e.b) || typeof e.thought !== 'string' || !Number.isFinite(e.created) || seen.has(e.id)) throw new Error(`备份中的${label}格式不正确`);
      if ((e.nativeId !== undefined && !safeId(e.nativeId)) || (e.nativeDocId !== undefined && !safeId(e.nativeDocId)) || (e.nativeDividerId !== undefined && !safeId(e.nativeDividerId)) || (e.nativeTarget !== undefined && !['daily','connection-doc'].includes(e.nativeTarget)) || (e.migrated !== undefined && typeof e.migrated !== 'boolean')) throw new Error(`备份中的${label}原生字段不正确`);
      seen.add(e.id);
    }
  };
  checkEdges(value.edges, '关联');
  if (value.legacyEdges) {
    // Legacy edges may refer to blocks that no longer exist. Keep their thoughts
    // exportable instead of rejecting an otherwise usable archive.
    for (const e of value.legacyEdges) {
      if (!object(e) || !safeId(e.id) || !safeId(e.a) || !safeId(e.b) || typeof e.thought !== 'string' || !Number.isFinite(e.created)) throw new Error('备份中的旧联想格式不正确');
    }
  }
  for (const [key,h] of Object.entries(value.history)) if (!/^[-\w]+\|[-\w]+$/.test(key) || !object(h) || !Number.isFinite(h.until) || !['link','reject','skip'].includes(h.action) || (h.skips!==undefined&&(!Number.isInteger(h.skips)||h.skips<0||h.skips>20))) throw new Error('备份中的比对记录格式不正确');
  if (value.stats && (!object(value.stats) || !Number.isFinite(value.stats.decisions))) throw new Error('备份中的统计格式不正确');
  return value;
}
