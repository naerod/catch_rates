const test = require('node:test');
const assert = require('node:assert');
const { startServer } = require('./helpers');

// Market est une fonction activee par environnement (CATCHR_MARKET=1) : absente en prod, presente en preprod.
test('Market desactive : ni onglet, ni routes, ni entree de changelog ; les prix des charms restent', async () => {
  const s = await startServer({ CATCHR_MARKET: '' });
  try {
    const html = await (await s.req('/')).text();
    assert.ok(!/market\.(js|css)/.test(html) && !html.includes('page-market'));
    assert.ok(html.includes('nav=') && !html.includes('nav_market'));
    assert.strictEqual((await s.req('/api/market/items')).status, 404);
    assert.strictEqual((await s.req('/api/me/investments')).status, 404);
    const cl = await (await s.req('/changelog.json')).json();
    assert.ok(!cl.versions.some(v => v.flag === 'market') && cl.versions.length > 10);
    assert.notStrictEqual((await s.req('/api/prices')).status, 404);
  } finally { await s.close(); }
});

test('Market active : onglet, page, scripts et routes presents', async () => {
  const s = await startServer({ CATCHR_MARKET: '1' });
  try {
    const html = await (await s.req('/')).text();
    assert.ok(/\/js\/market\.js\?v=/.test(html) && html.includes('page-market') && !html.includes('nav='));
    assert.notStrictEqual((await s.req('/api/me/investments')).status, 404);
    const cl = await (await s.req('/changelog.json')).json();
    assert.ok(cl.versions.some(v => v.flag === 'market'));
  } finally { await s.close(); delete process.env.CATCHR_MARKET; }
});
