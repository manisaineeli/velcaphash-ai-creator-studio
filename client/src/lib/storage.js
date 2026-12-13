import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from './api.js';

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
    id: typeof raw.id === 'string' && raw.id ? clean(raw.id, 120) : uid(),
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

function normalizeList(list) {
  if (!Array.isArray(list)) return [];
  return dedupe(list.map((item) => normalizeItem(item)).filter(Boolean)).slice(
    0,
    MAX_VAULT_ITEMS,
  );
}

// Ideas stored by the pre-account version of the app in this browser. They are
// never uploaded automatically: the vault page offers an explicit "import into
// my account" action, so one person's browser leftovers cannot silently land
// in another person's account on a shared device.
export function readLocalLegacyItems() {
  if (typeof window === 'undefined') return [];
  const current = readStorage(VAULT_KEY);
  if (current && Array.isArray(current.items)) {
    return normalizeList(current.items);
  }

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

export function clearLocalVault() {
  try {
    window.localStorage.removeItem(VAULT_KEY);
  } catch {
    // Storage may be unavailable; there is nothing else to clean up.
  }
}

// Backwards-compatible alias for the old local-only read.
export function readVault() {
  return readLocalLegacyItems();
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

// Server-backed vault. The server is the source of truth per account; changes
// are applied optimistically and rolled back with a sync error if the server
// rejects them. Items are cleared whenever the signed-in user changes, so
// accounts on a shared browser never see each other's ideas.
export function useVault(userId) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const currentUserRef = useRef(userId);

  useEffect(() => {
    currentUserRef.current = userId;
    setItems([]);
    setSyncError('');
    if (!userId) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    api
      .vaultList()
      .then((data) => {
        if (cancelled) return;
        setItems(normalizeList(data.items));
        setSyncError('');
      })
      .catch((error) => {
        if (!cancelled) setSyncError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, reloadNonce]);

  const reload = useCallback(() => setReloadNonce((value) => value + 1), []);

  const addItem = useCallback(async (entry) => {
    const item = normalizeItem({ ...entry, id: entry.id || uid() });
    if (!item) return null;
    setItems((current) => dedupe([item, ...current]).slice(0, MAX_VAULT_ITEMS));
    try {
      const saved = await api.vaultAdd(item);
      const persisted = normalizeItem(saved?.item || item);
      if (persisted) {
        setItems((current) =>
          dedupe(current.map((entryItem) => (entryItem.id === item.id ? persisted : entryItem))),
        );
      }
      return persisted || item;
    } catch (error) {
      setItems((current) => current.filter((entryItem) => entryItem.id !== item.id));
      setSyncError(errorMessage(error));
      return null;
    }
  }, []);

  const removeItem = useCallback(async (id) => {
    let removed = null;
    let removedIndex = -1;
    setItems((current) => {
      removedIndex = current.findIndex((entryItem) => entryItem.id === id);
      removed = removedIndex >= 0 ? current[removedIndex] : null;
      return current.filter((entryItem) => entryItem.id !== id);
    });
    try {
      await api.vaultDelete(id);
      return true;
    } catch (error) {
      if (removed) {
        setItems((current) => {
          const next = [...current];
          next.splice(Math.min(removedIndex, next.length), 0, removed);
          return next;
        });
      }
      setSyncError(errorMessage(error));
      return false;
    }
  }, []);

  const importItems = useCallback(async (imported) => {
    const data = await api.vaultImport(imported);
    setItems(normalizeList(data.items));
    setSyncError('');
    return Number(data.added) || 0;
  }, []);

  const removeAll = useCallback(async () => {
    const previous = items;
    setItems([]);
    try {
      await api.vaultClear();
      return true;
    } catch (error) {
      setItems(previous);
      setSyncError(errorMessage(error));
      return false;
    }
  }, [items]);

  return { items, addItem, removeItem, importItems, removeAll, loading, syncError, reload };
}

function statsKeyFor(userId) {
  return userId ? `${STATS_KEY}:${userId}` : STATS_KEY;
}

export function readStats(userId) {
  let stored = readStorage(statsKeyFor(userId));
  if (!stored && userId) {
    // One-time carry-over of the pre-account counters for the first account
    // used on this browser after upgrading.
    stored = readStorage(STATS_KEY);
  }
  return {
    ideasGenerated: Number(stored?.ideasGenerated) || 0,
    scriptsGenerated: Number(stored?.scriptsGenerated) || 0,
    imagesGenerated: Number(stored?.imagesGenerated) || 0,
    reelsOptimized: Number(stored?.reelsOptimized) || 0,
  };
}

export function bumpStat(key, userId) {
  try {
    const stats = readStats(userId);
    stats[key] = (stats[key] || 0) + 1;
    window.localStorage.setItem(statsKeyFor(userId), JSON.stringify(stats));
    return stats;
  } catch {
    return null;
  }
}
