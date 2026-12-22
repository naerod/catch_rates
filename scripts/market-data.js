#!/usr/bin/env node
// Regenere lib/market-names.json, docs/market-review.json, lib/market-icons.json et public/img/market/*.png
// a partir de sources publiques. Usage : node scripts/market-data.js <dossier-cache> [--images]
// Sources : API Fiereu (liste des objets), PokeAPI (noms officiels FR, CSV),
// PokeMMO-Tools/pokemmo-data (noms PokeMMO, FR du jeu), wiki PokeMMO sur ShoutWiki (icones, CC BY-SA 3.0).
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const cache = process.argv[2], withImages = process.argv.includes('--images');
if (!cache) { console.error('usage: market-data.js <dossier-cache> [--images]'); process.exit(1); }
fs.mkdirSync(cache, { recursive: true });
const UA = { 'User-Agent': 'CatchR-market-data/1.0 (catchr.naerod.com)' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function src(name, url) {   // telechargement mis en cache
  const f = path.join(cache, name);
  if (!fs.existsSync(f)) {
    const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(url + ' ' + r.status);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return fs.readFileSync(f, 'utf8');
}
const csv = t => { const [h, ...l] = t.trim().split('\n'); const k = h.split(','); return l.map(x => Object.fromEntries(x.split(',').map((v, i) => [k[i], v]))); };  // shortcut: pas de virgule entre guillemets dans ces CSV
const PAPI = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/', PMM = 'https://raw.githubusercontent.com/PokeMMO-Tools/pokemmo-data/main/';

(async () => {
  const items = JSON.parse(await src('items.json', 'https://apis.fiereu.de/pokemmoprices/v1/items'));
  const pmItems = new Map(JSON.parse(await src('pm-items.json', PMM + 'data/items.json')).map(x => [x.id, x.name]));
  const pmFr = new Map(Object.entries(JSON.parse(await src('pm-fr.json', PMM + 'locales/fr-FR/item_names.json'))).map(([k, v]) => [norm(k), v]));
  const names = (rows, lang) => new Map(rows.filter(r => r.local_language_id === lang).map(r => [r.item_id || r.move_id, r.name]));
  const inRows = csv(await src('item_names.csv', PAPI + 'item_names.csv')), mvRows = csv(await src('move_names.csv', PAPI + 'move_names.csv'));
  const apiFr = new Map(); { const en = names(inRows, '9'), fr = names(inRows, '5'); for (const [id, n] of en) if (fr.has(id)) apiFr.set(norm(n), fr.get(id)); }
  const types = new Map(csv(await src('types.csv', PAPI + 'types.csv')).map(t => [t.id, t.identifier]));
  const moveType = new Map(csv(await src('moves.csv', PAPI + 'moves.csv')).map(m => [m.id, types.get(m.type_id)]));
  const moves = new Map(); { const en = names(mvRows, '9'), fr = names(mvRows, '5'); for (const [id, n] of en) moves.set(norm(n), { fr: fr.get(id), type: moveType.get(id) }); }

  const old = JSON.parse(fs.readFileSync(path.join(ROOT, 'lib/market-names.json'), 'utf8')), out = { ...old };
  const review = { unnamed: [], identical: [], untranslated: [] };
  const tmMove = en => { const m = /^TM - (.+)$/.exec(en); return m && moves.get(norm(m[1])); };

  for (const { item_id: id } of items.sort((a, b) => a.item_id - b.item_id)) {
    let [en, fr] = old[id] || [pmItems.get(id), null];
    if (!en || en === '????????') { review.unnamed.push(id); continue; }
    if (!old[id] || fr === en) {
      const tm = tmMove(en);
      const cand = (tm && tm.fr && 'CT - ' + tm.fr) || apiFr.get(norm(en)) || pmFr.get(norm(en));
      if (cand && cand !== en) fr = cand;
      else if (cand) { fr = en; review.identical.push([id, en]); }
      else { fr = en; review.untranslated.push([id, en]); }
    }
    out[id] = [en, fr];
  }
  fs.writeFileSync(path.join(ROOT, 'lib/market-names.json'), JSON.stringify(out));
  fs.writeFileSync(path.join(ROOT, 'docs/market-review.json'), JSON.stringify(review, null, 1));

  // Icones : fichiers "Bag_<nom EN>.png" du wiki ; capsules de CT = "Bag_TM_<Type>.png" selon le type de l'attaque
  const wiki = new Map(); let cont = '';
  do {
    const r = await (await fetch('https://pokemmo.shoutwiki.com/w/api.php?action=query&list=allimages&aiprefix=Bag&ailimit=500&aiprop=url&format=json' + cont, { headers: UA })).json();
    for (const i of r.query.allimages) if (i.name.startsWith('Bag_')) wiki.set(norm(i.name.slice(4, -4)), i);
    cont = r.continue ? '&aicontinue=' + encodeURIComponent(r.continue.aicontinue) : '';
  } while (cont);
  const icons = {}, files = new Map();
  for (const { item_id: id } of items) {
    const en = out[id]?.[0]; if (!en) continue;
    const tm = tmMove(en), key = tm?.type ? 'tm' + tm.type : norm(en);
    const w = wiki.get(tm?.type ? norm('TM_' + tm.type) : key);
    if (w) { icons[id] = w.name; files.set(w.name, w.url); }
  }
  fs.writeFileSync(path.join(ROOT, 'lib/market-icons.json'), JSON.stringify(icons));
  console.log({ items: items.length, named: Object.keys(out).length, ...Object.fromEntries(Object.entries(review).map(([k, v]) => [k, v.length])), icons: Object.keys(icons).length, files: files.size });

  if (withImages) {
    const dir = path.join(ROOT, 'public/img/market'); fs.mkdirSync(dir, { recursive: true });
    for (const [name, url] of files) {
      const f = path.join(dir, name); if (fs.existsSync(f)) continue;
      const r = await fetch(url, { headers: UA }); if (!r.ok) { console.error('image', name, r.status); continue; }
      fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); await sleep(300);   // 1 requete / 0,3 s
    }
  }
})().catch(e => { console.error(e); process.exit(1); });
