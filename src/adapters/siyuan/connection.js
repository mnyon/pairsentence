// Native SiYuan connection note building blocks. Kept pure so the exact
// Markdown and metadata can be tested without a running workspace.
export const CONNECTION_DOC_TITLE = 'PairSentence 联想';
export const CONNECTION_BLOCK_ATTR = 'custom-pairsentence';

const MAX_ANCHOR_CHARS = 18;

export function shortBlockLabel(block) {
  const text = String(block?.content || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(text || '片段');
  return chars.length > MAX_ANCHOR_CHARS ? `${chars.slice(0, MAX_ANCHOR_CHARS).join('')}…` : chars.join('');
}

// The thought is user prose, not connection syntax. Escape the characters
// that could accidentally become a block reference, link or HTML fragment.
export function escapeConnectionText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\[/g, '&#91;')
    .replace(/\]/g, '&#93;')
    .replace(/\(/g, '&#40;')
    .replace(/\)/g, '&#41;')
    .replace(/（/g, '&#65288;')
    .replace(/）/g, '&#65289;')
    .replace(/【/g, '&#12304;')
    .replace(/】/g, '&#12305;');
}

function blockRef(block) {
  if (block?.missing) return '原片段已不存在';
  const label = shortBlockLabel(block)
    .replace(/\\/g, '／')
    .replace(/"/g, '”')
    .replace(/\(/g, '（')
    .replace(/\)/g, '）')
    .replace(/[\r\n]+/g, ' ');
  return `((${block.id} "${label}"))`;
}

export function connectionMarkdown({a, b, thought = ''}) {
  if (!a?.id || !b?.id) throw new Error('连接缺少片段 ID');
  const normalized = String(thought ?? '').replace(/\r\n?/g, '\n').trim();
  const lines = normalized
    ? normalized.split('\n').map(line => escapeConnectionText(line.trim())).filter(Boolean)
    : [];
  const paragraph = [...lines, `↳ ${blockRef(a)} ↔ ${blockRef(b)}`];
  if (lines.length) paragraph[0] = safeParagraphLead(paragraph[0]);
  // Hard line breaks keep the whole connection in one paragraph. That gives the
  // block a stable ID and lets the pairing query exclude it by attribute.
  return paragraph.join('  \n');
}

function safeParagraphLead(line) {
  const blockStarter = /^(#{1,6}(?:\s|$)|[-+*](?:\s|$)|\d+[.)](?:\s|$)|={3,}\s*$|-{3,}\s*$|\*{3,}\s*$|_{3,}\s*$|`{3,}|~{3,}|\$\$|;;;|\{\{\{)/;
  return blockStarter.test(line) ? `\u200B${line}` : line;
}

export function connectionBlockAttrs(a, b, edgeId, origin, dividerId) {
  const attrs = {
    [CONNECTION_BLOCK_ATTR]: '1',
    'custom-pairsentence-a': a.id,
    'custom-pairsentence-b': b.id
  };
  if (edgeId) attrs['custom-pairsentence-edge'] = edgeId;
  if (Number.isFinite(origin)) attrs['custom-pairsentence-origin'] = String(origin);
  if (dividerId) attrs['custom-pairsentence-divider'] = dividerId;
  return attrs;
}
