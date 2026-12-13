import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMPORT_ITEMS,
  MAX_VAULT_ITEMS,
  VAULT_KEY,
  exportVault,
  parseImport,
  readVault,
  writeVault,
} from '../../client/src/lib/storage.js';

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(String(key), String(value));
  }
  removeItem(key) {
    this.map.delete(String(key));
  }
  clear() {
    this.map.clear();
  }
}

const storage = new MemoryStorage();
globalThis.window = { localStorage: storage };

beforeEach(() => storage.clear());

test('migrates legacy string and object ideas without deleting the old keys', () => {
  storage.setItem(
    'velcaphash-ideas',
    JSON.stringify([
      'The village that lost its drums',
      { title: 'A script idea', type: 'script', body: 'Opening line\n\nFull draft', hook: 'Hook' },
      { nope: true },
    ]),
  );
  storage.setItem('vc_ideas_vault', JSON.stringify({ items: [{ title: 'Second legacy key' }] }));

  const items = readVault();
  assert.equal(items.length, 3);
  assert.equal(items[0].source, 'Migrated idea');
  assert.ok(items.some((item) => item.type === 'script' && item.body.includes('Full draft')));
  assert.equal(storage.getItem('velcaphash-ideas') !== null, true);
  assert.equal(storage.getItem('vc_ideas_vault') !== null, true);
});

test('an existing v2 vault takes precedence over legacy keys', () => {
  storage.setItem('velcaphash-ideas', JSON.stringify(['Old idea']));
  writeVault([
    {
      id: 'new-1',
      type: 'idea',
      title: 'New idea',
      summary: 'Summary',
      body: 'Body',
      payload: {},
      source: 'Test',
      createdAt: new Date().toISOString(),
    },
  ]);

  const items = readVault();
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'New idea');
});

test('readVault keeps same-title items with different content, drops exact copies, and caps', () => {
  const items = [
    { id: 'same-1', type: 'idea', title: 'Same title', body: 'First distinct note' },
    { id: 'same-2', type: 'idea', title: 'Same title', body: 'Second distinct note' },
    { id: 'same-3', type: 'idea', title: 'Same title', body: 'First distinct note' },
    ...Array.from({ length: MAX_VAULT_ITEMS + 20 }, (_, index) => ({
      id: `bulk-${index}`,
      type: 'idea',
      title: `Idea ${index}`,
      body: `Body ${index}`,
      createdAt: new Date().toISOString(),
    })),
  ];
  storage.setItem(VAULT_KEY, JSON.stringify({ version: 2, items }));
  const loaded = readVault();
  assert.equal(loaded.length, MAX_VAULT_ITEMS);
  assert.equal(loaded.filter((item) => item.title === 'Same title').length, 2);
  assert.ok(
    loaded.some((item) => item.title === 'Same title' && item.body === 'Second distinct note'),
  );
  assert.equal(
    loaded.filter((item) => item.title === 'Same title' && item.body === 'First distinct note')
      .length,
    1,
  );
});

test('export is bounded and carries a matching count', () => {
  const items = Array.from({ length: MAX_VAULT_ITEMS + 5 }, (_, index) => ({
    id: `id-${index}`,
    type: 'idea',
    title: `Idea ${index}`,
    summary: '',
    body: '',
    payload: {},
    source: 'Test',
    createdAt: new Date().toISOString(),
  }));
  const exported = JSON.parse(exportVault(items));
  assert.equal(exported.count, MAX_VAULT_ITEMS);
  assert.equal(exported.items.length, MAX_VAULT_ITEMS);
  assert.equal(exported.version, 2);
});

test('parseImport accepts arrays and exports, and rejects unsafe or malformed files', () => {
  const fromWrapper = parseImport(
    JSON.stringify({
      app: 'VelCapHash AI Creator Growth Studio',
      items: [{ title: 'Imported idea', type: 'custom', body: 'Note' }],
    }),
  );
  assert.equal(fromWrapper.length, 1);
  assert.equal(fromWrapper[0].type, 'custom');

  const fromArray = parseImport(
    JSON.stringify([{ title: 'Another idea', hook: 'A hook', keywords: ['one'] }]),
  );
  assert.equal(fromArray[0].summary, 'A hook');
  assert.deepEqual(fromArray[0].payload.keywords, ['one']);

  assert.throws(() => parseImport('{not json'), /not valid JSON/i);
  assert.throws(() => parseImport(JSON.stringify({ nope: [] })), /must contain an array/i);
  assert.throws(() => parseImport(JSON.stringify([])), /No valid ideas/i);
  assert.throws(
    () =>
      parseImport(
        JSON.stringify(
          Array.from({ length: MAX_IMPORT_ITEMS + 1 }, (_, index) => ({
            title: `Idea ${index}`,
          })),
        ),
      ),
    /up to 500/i,
  );
});
