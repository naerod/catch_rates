const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { invList, ts, daily } = require('../lib/market');

test('invList : accepte une liste propre, refuse le reste', () => {
  assert.deepStrictEqual(invList([{ id: 5223, qty: 3, price: 1200, date: '2026-11-16', junk: 1 }]), [{ id: 5223, qty: 3, price: 1200, date: '2026-11-16' }]);
  assert.strictEqual(invList([{ id: 1, qty: 0, price: 1 }]), null);
  assert.strictEqual(invList([{ id: 1, qty: 1, price: -5 }]), null);
  assert.strictEqual(invList([{ id: 1, qty: 1, price: 5, date: 'demain' }]), null);
  assert.strictEqual(invList('x'), null);
});

test('ts : date de l API en millisecondes UTC', () => {
  assert.strictEqual(ts([2026, 11, 16, 12, 5, 34, 0]), Date.UTC(2026, 10, 16, 12, 5));
  assert.strictEqual(ts(null), null);
});

test('daily : prix minimum par jour, dans l ordre', () => {
  const d = (j, h) => Date.UTC(2026, 0, j, h) / 1000;
  assert.deepStrictEqual(daily([{ x: d(2, 1), y: 9 }, { x: d(1, 1), y: 5 }, { x: d(2, 8), y: 7 }]),
    [{ day: '2026-01-01', price: 5 }, { day: '2026-01-02', price: 7 }]);
});

test('icones et noms : chaque icone existe, chaque nom est complet', () => {
  const icons = require('../lib/market-icons.json'), names = require('../lib/market-names.json');
  for (const f of new Set(Object.values(icons))) assert.ok(fs.existsSync(path.join(__dirname, '../public/img/market', f)), f);
  for (const [id, n] of Object.entries(names)) assert.ok(n.length === 2 && n[0] && n[1] && !n[0].includes('???'), id);
});

test('historique : l archive locale prend le relais quand l API tombe', async () => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'catchr-hist-'));
  const routes = {}, app = { get: (p, f) => { routes[p] = f; }, put() {} };
  const { mount } = require('../lib/market');
  const load = async () => {
    mount(app, { historyDir: dir, dbAll: () => [], dbGet() {}, dbRun() {}, saveDb() {}, requireAuth() {} });
    let out; await routes['/api/market/items/:id/history']({ params: { id: '7' } }, { json: v => { out = v; } }); return out.points;
  };
  const real = global.fetch;
  try {
    global.fetch = async () => ({ ok: true, json: async () => [{ x: Date.UTC(2026, 0, 1) / 1000, y: 5 }] });
    const online = await load();
    global.fetch = async () => { throw new Error('API coupee'); };
    assert.deepStrictEqual(await load(), online);
    assert.strictEqual(online.length, 1);
  } finally { global.fetch = real; fs.rmSync(dir, { recursive: true, force: true }); }
});
