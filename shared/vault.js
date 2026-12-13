export const MAX_VAULT_ITEMS = 500;
export const MAX_IMPORT_ITEMS = 500;
export const MAX_VAULT_BODY = 40000;
export const MAX_VAULT_SUMMARY = 1200;

const TYPES = new Set(['idea', 'topic', 'script', 'trend', 'custom', 'optimization']);

export function makeVaultId() {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function clean(value, max = MAX_VAULT_BODY) {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, max);
}

export function normalizeVaultItem(raw, fallbackType = 'idea') {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const title = clean(raw, 240);
    if (!title) return null;
    return {
      id: makeVaultId(),
      type: fallbackType,
      title,
      summary: '',
      body: title,
      payload: { title },
      source: 'Migrated idea',
      createdAt: new Date().toISOString(),
    };
  }
  if (typeof raw !== 'object') return null;
  const title = clean(
    raw.title || raw.idea || raw.topic || raw.name || raw.headline || raw.hook,
    240,
  );
  if (!title) return null;
  const type = TYPES.has(raw.type) ? raw.type : fallbackType;
  const createdAt = Number.isFinite(Date.parse(raw.createdAt || ''))
    ? new Date(raw.createdAt).toISOString()
    : new Date().toISOString();
  return {
    id: typeof raw.id === 'string' && raw.id ? clean(raw.id, 120) : makeVaultId(),
    type,
    title,
    summary: clean(
      raw.summary || raw.why || raw.angle || raw.description || raw.hook || '',
      MAX_VAULT_SUMMARY,
    ),
    body: clean(raw.body || raw.script || raw.text || raw.narration || '', MAX_VAULT_BODY),
    payload: raw.payload && typeof raw.payload === 'object' ? raw.payload : raw,
    source: clean(raw.source || raw.origin || 'Imported', 120),
    createdAt,
  };
}

export function vaultItemSignature(item) {
  // Two saves may share a title but contain different notes or scripts. Only
  // collapse entries whose type, title, summary and body are all identical.
  return [item.type, item.title.toLowerCase(), item.summary, item.body].join('\u0000');
}

export function dedupeVaultItems(items) {
  const ids = new Set();
  const signatures = new Set();
  return items.filter((item) => {
    const signature = vaultItemSignature(item);
    if (ids.has(item.id) || signatures.has(signature)) return false;
    ids.add(item.id);
    signatures.add(signature);
    return true;
  });
}
