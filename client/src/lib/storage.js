import { useEffect, useState } from 'react';

export const VAULT_KEY = 'velcaphash.vault.v2';
export const STATS_KEY = 'velcaphash.stats.v1';
export const MAX_VAULT_ITEMS = 500;
export const MAX_IMPORT_ITEMS = 500;
const LEGACY_KEYS = [
  'velcaphash-ideas',
  'velcaphash_ideas',
  'velcaphashIdeas',
  'vc_ideas_vault',
  'ideasVault',
  'velocityhash.ideas',
];

export function canUseStorage() {
  try {
    const key = '__velcaphash_test__';
    window.localStorage.setItem(key, '1');
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function clean(value, max = 20000) {
  return String(value ?? '').trim().slice(0, max);
}

function normalizeItem(raw, fallbackType = 'idea') {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const title = clean(raw, 240);
    if (!title) return null;
    return {
      id: uid(),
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
  const type = ['idea', 'topic', 'script', 'trend', 'custom', 'optimization'].includes(raw.type)
    ? raw.type
    : fallbackType;
  const createdAt = Number.isFinite(Date.parse(raw.createdAt || ''))
    ? new Date(raw.createdAt).toISOString()
    : new Date().toISOString();
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    type,
    title,
    summary: clean(raw.summary || raw.why || raw.angle || raw.description || raw.hook || '', 1200),
    body: clean(raw.body || raw.script || raw.text || raw.narration || '', 40000),
    payload: raw.payload && typeof raw.payload === 'object' ? raw.payload : raw,
    source: clean(raw.source || raw.origin || 'Imported', 120),
    createdAt,
  };
}

function readStorage(key) {
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

function itemSignature(item) {
  // Two saves may share a title but contain different notes or scripts. Only
  // collapse entries whose type, title, summary and body are all identical.
  return [item.type, item.title.toLowerCase(), item.summary, item.body].join('\u0000');
}

function dedupe(items) {
  const ids = new Set();
  const signatures = new Set();
  return items.filter((item) => {
    const signature = itemSignature(item);
    if (ids.has(item.id) || signatures.has(signature)) return false;
    ids.add(item.id);
    signatures.add(signature);
    return true;
  });
}

export function readVault() {
  if (typeof window === 'undefined') return [];
  const current = readStorage(VAULT_KEY);
  if (current && Array.isArray(current.items)) {
    return dedupe(current.items.map((item) => normalizeItem(item)).filter(Boolean)).slice(
      0,
      MAX_VAULT_ITEMS,
    );
  }

  // One-time migration from legacy localStorage keys. The original keys are
  // left untouched so an older version of the app can still read them.
  const migrated = [];
  for (const key of LEGACY_KEYS) {
    const legacy = readStorage(key);
    const list = Array.isArray(legacy)
      ? legacy
      : Array.isArray(legacy?.items)
        ? legacy.items
        : [];
    for (const item of list) {
      const normalized = normalizeItem(item);
      if (normalized) migrated.push(normalized);
    }
  }
  return dedupe(migrated).slice(0, MAX_VAULT_ITEMS);
}

export function writeVault(items) {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(
      VAULT_KEY,
      JSON.stringify({
        version: 2,
        updatedAt: new Date().toISOString(),
        items: items.slice(0, MAX_VAULT_ITEMS),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export function exportVault(items) {
  const bounded = items.slice(0, MAX_VAULT_ITEMS);
  return JSON.stringify(
    {
      app: 'VelCapHash AI Creator Growth Studio',
      version: 2,
      exportedAt: new Date().toISOString(),
      count: bounded.length,
      items: bounded,
    },
    null,
    2,
  );
}

export function parseImport(text) {
  let parsed;
  try {
    parsed = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    throw new Error('That file is not valid JSON. Export the vault again or choose a VelCapHash JSON file.');
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : null;
  if (!list) throw new Error('The file must contain an array of ideas or a VelCapHash export with an "items" array.');
  if (list.length > MAX_IMPORT_ITEMS) {
    throw new Error(`Import up to ${MAX_IMPORT_ITEMS} ideas at a time. Split the file into smaller imports.`);
  }
  const normalized = list.map((item) => normalizeItem(item)).filter(Boolean);
  if (!normalized.length) throw new Error('No valid ideas were found in that file.');
  return normalized;
}

export function useVault() {
  const [items, setItems] = useState(() => readVault());
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    const ok = writeVault(items);
    setStorageError(!ok);
  }, [items]);

  function addItem(entry) {
    const item = normalizeItem({ ...entry, id: entry.id || uid() });
    if (!item) return null;
    setItems((current) => dedupe([item, ...current]).slice(0, MAX_VAULT_ITEMS));
    return item;
  }

  function removeItem(id) {
    setItems((current) => current.filter((item) => item.id !== id));
  }

  function importItems(imported) {
    const existingIds = new Set(items.map((item) => item.id));
    const existingSignatures = new Set(items.map(itemSignature));
    const fresh = [];
    for (const item of imported) {
      const signature = itemSignature(item);
      if (existingIds.has(item.id) || existingSignatures.has(signature)) continue;
      existingIds.add(item.id);
      existingSignatures.add(signature);
      fresh.push(item);
    }
    setItems((current) => dedupe([...fresh, ...current]).slice(0, MAX_VAULT_ITEMS));
    return fresh.length;
  }

  function removeAll() {
    setItems([]);
  }

  return { items, addItem, removeItem, importItems, removeAll, storageError };
}

export function readStats() {
  const stored = readStorage(STATS_KEY);
  return {
    ideasGenerated: Number(stored?.ideasGenerated) || 0,
    scriptsGenerated: Number(stored?.scriptsGenerated) || 0,
    imagesGenerated: Number(stored?.imagesGenerated) || 0,
    reelsOptimized: Number(stored?.reelsOptimized) || 0,
  };
}

export function bumpStat(key, amount = 1) {
  try {
    const stats = readStats();
    stats[key] = (stats[key] || 0) + amount;
    window.localStorage.setItem(STATS_KEY, JSON.stringify(stats));
    return stats;
  } catch {
    return null;
  }
}
