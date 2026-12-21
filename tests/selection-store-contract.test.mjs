import test from 'node:test';
import assert from 'node:assert/strict';

const values = new Map();
const storage = {
  get length() { return values.size; },
  key(index) { return [...values.keys()][index] ?? null; },
  getItem(key) { return values.get(key) ?? null; },
  setItem(key, value) { values.set(key, String(value)); },
  removeItem(key) { values.delete(key); },
};
const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });

test.after(() => {
  if (previousStorage) Object.defineProperty(globalThis, 'sessionStorage', previousStorage);
  else delete globalThis.sessionStorage;
});

const {
  MAX_PENDING_WRITES,
  loadSelection,
  saveSelection,
  setSelectionNamespace,
} = await import('../src/features/governance-lab/shared/selection-store.ts');

const uuid = value => `${String(value).padStart(8, '0')}-0000-4000-8000-${String(value).padStart(12, '0')}`;

 test('writes accept only recorded-operation paths and path-appropriate references', () => {
  setSelectionNamespace('a'.repeat(64));
  const checkId = uuid(1);
  const approvalPath = `approvals/${uuid(2)}/decision`;
  const workflowPath = `workflows/${uuid(3)}/cancel`;

  saveSelection('writes', {
    'firewall-checks': checkId,
    consent: '',
    [approvalPath]: '',
    [workflowPath]: checkId,
    assets: checkId,
    'ledger/search': '',
    capabilities: '',
    '../consent': '',
    'workflows/not-a-uuid/cancel': '',
    [`firewall-checks/${'a'.repeat(126)}`]: '',
  });

  assert.deepEqual(loadSelection('writes'), {
    'firewall-checks': checkId,
    consent: '',
    [approvalPath]: '',
    assets: checkId,
  });
});

test('pending writes are capped at MAX_PENDING_WRITES without reordering accepted operations', () => {
  setSelectionNamespace('c'.repeat(64));
  const candidate = Object.fromEntries(Array.from({ length: MAX_PENDING_WRITES + 5 }, (_, index) => [
    `workflows/${uuid(index + 10)}/cancel`, '',
  ]));

  saveSelection('writes', candidate);
  const saved = loadSelection('writes');

  assert.equal(Object.keys(saved).length, MAX_PENDING_WRITES);
  assert.deepEqual(Object.keys(saved), Object.keys(candidate).slice(0, MAX_PENDING_WRITES));
});

test('selection state and sessionStorage are isolated when the workspace namespace changes', () => {
  const firstNamespace = '1'.repeat(64);
  const secondNamespace = '2'.repeat(64);
  const firstKey = `aigas:lab:selection-v2:${firstNamespace}:ledger`;

  setSelectionNamespace(firstNamespace);
  saveSelection('ledger', { eventId: uuid(42) });
  assert.equal(storage.getItem(firstKey), JSON.stringify({ eventId: uuid(42) }));

  setSelectionNamespace(secondNamespace);
  assert.equal(loadSelection('ledger'), null);
  assert.equal(storage.getItem(firstKey), null);
  assert.equal(storage.length, 0);
});
