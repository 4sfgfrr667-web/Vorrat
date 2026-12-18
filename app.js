'use strict';
/* =====================================================================
   Vorrat & Einkauf — Vorrat, Haltbarkeit, Rezepte und Einkaufsliste
   Reines HTML/CSS/JS, keine Build-Tools. Daten: localStorage + GitHub.
   ===================================================================== */

// ---------------------------------------------------------------- Helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const now = () => Date.now();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').trim().toLowerCase();
const num = v => { let t = String(v ?? '').trim(); if (/\d\.\d{3},/.test(t)) t = t.replace(/\./g, ''); const n = parseFloat(t.replace(',', '.')); return isFinite(n) ? n : 0; };
/** Menge aus einem Textfeld: „1.000“ bei g und ml ist tausend, nicht eins */
const menge = (v, unit) => { const t = String(v ?? '').trim(); return /^(g|ml)$/.test(unit || '') && /^[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? num(t.replace(/\./g, '')) : num(t); };
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + Math.round(n)); return ymd(d); };
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
const _df = { y: new Intl.DateTimeFormat('de-AT', { day: 'numeric', month: 'short', year: 'numeric' }), n: new Intl.DateTimeFormat('de-AT', { day: 'numeric', month: 'short' }), c: new Map() };
const fmtDate = s => {
  const k = s + '|' + new Date().getFullYear(); let v = _df.c.get(k);
  if (v === undefined) { const d = parseYmd(s); v = (d.getFullYear() !== new Date().getFullYear() ? _df.y : _df.n).format(d); if (_df.c.size > 2000) _df.c.clear(); _df.c.set(k, v); }
  return v;
};

// ---------------------------------------------------------------- Einheiten
const UNITS = ['Stk', 'g', 'kg', 'ml', 'l', 'Pkg', 'Dose', 'Becher', 'Glas', 'Flasche', 'Bund', 'Portion', 'EL', 'TL'];
const UNIT_BASE = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000] };
const UNIT_ALIASES = { zehe: 'Stk', zehen: 'Stk', portion: 'Portion', portionen: 'Portion', gramm: 'g', stk: 'Stk', stück: 'Stk', st: 'Stk', g: 'g', gr: 'g', kg: 'kg', ml: 'ml', l: 'l', liter: 'l', pkg: 'Pkg', packung: 'Pkg', pck: 'Pkg', dose: 'Dose', dosen: 'Dose', becher: 'Becher', glas: 'Glas', gläser: 'Glas', flasche: 'Flasche', flaschen: 'Flasche', fl: 'Flasche', bund: 'Bund', el: 'EL', tl: 'TL' };
const baseOf = u => (UNIT_BASE[u] ? UNIT_BASE[u][0] : u);
const toBase = (q, u) => (UNIT_BASE[u] ? q * UNIT_BASE[u][1] : q);
const fromBase = (v, u) => (UNIT_BASE[u] ? v / UNIT_BASE[u][1] : v);
const COUNT_UNITS = ['Stk', 'Pkg', 'Dose', 'Becher', 'Glas', 'Flasche', 'Bund', 'Portion'];
const compatible = (a, b) => baseOf(a) === baseOf(b);
// Zahlenformate einmal anlegen (toLocaleString ist bei tausenden Zeilen spürbar langsam)
const NF = (() => {
  const f = o => { const x = new Intl.NumberFormat('de-AT', o); return v => x.format(v); };
  return { int: f({ maximumFractionDigits: 3 }), money: f({ minimumFractionDigits: 2, maximumFractionDigits: 2 }), price: f({ useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 }), num: f({ useGrouping: false, maximumFractionDigits: 3 }) };
})();
function fmtQty(q, u) {
  let v = q, unit = u;
  if (u === 'g' && q >= 1000) { v = q / 1000; unit = 'kg'; }
  if (u === 'ml' && q >= 1000) { v = q / 1000; unit = 'l'; }
  if (u === 'kg' && q < 1) { v = q * 1000; unit = 'g'; }
  if (u === 'l' && q < 1) { v = q * 1000; unit = 'ml'; }
  return `${NF.int(round(v))} ${unit}`;
}

// ---------------------------------------------------------------- Standard-Daten
const DEFAULT_CATEGORIES = [
  { id: 'cat-frisch', name: 'Leicht verderblich', emoji: '🥛', shelfDays: 5, openedDays: 3, order: 1 },
  { id: 'cat-obst', name: 'Obst & Gemüse', emoji: '🥦', shelfDays: 7, openedDays: 2, order: 2 },
  { id: 'cat-fleisch', name: 'Fleisch & Fisch', emoji: '🥩', shelfDays: 3, openedDays: 1, order: 3 },
  { id: 'cat-milch', name: 'Milchprodukte & Käse', emoji: '🧀', shelfDays: 14, openedDays: 5, order: 4 },
  { id: 'cat-brot', name: 'Brot & Backwaren', emoji: '🥖', shelfDays: 4, openedDays: 4, order: 5 },
  { id: 'cat-konserve', name: 'Konserven', emoji: '🥫', shelfDays: 540, openedDays: 5, order: 6 },
  { id: 'cat-trocken', name: 'Trockenwaren & Nudeln', emoji: '🍝', shelfDays: 365, openedDays: 90, order: 7 },
  { id: 'cat-tk', name: 'Tiefkühl', emoji: '🧊', shelfDays: 120, openedDays: 2, order: 8 },
  { id: 'cat-gewuerz', name: 'Gewürze & Saucen', emoji: '🧂', shelfDays: 365, openedDays: 60, order: 9 },
  { id: 'cat-getraenk', name: 'Getränke', emoji: '🧃', shelfDays: 180, openedDays: 4, order: 10 },
  { id: 'cat-haushalt', name: 'Haushalt & Drogerie', emoji: '🧻', shelfDays: 3650, openedDays: 3650, order: 11 },
  { id: 'cat-sonst', name: 'Sonstiges', emoji: '📦', shelfDays: 30, openedDays: 7, order: 12 },
];

// Kategorie anhand des Namens raten (für schnelles Hinzufügen)
const CAT_GUESS = [
  ['cat-trocken', /yum ?yum|instant|nudelsuppe|fertigsuppe/],
  ['cat-frisch', /milch|sahne|schlag|joghurt|quark|topfen|eier?\b|ei$|hefe|salat|rucola|sprossen|kräuter|petersilie|basilikum|schnittlauch|beeren|erdbeer/],
  ['cat-milch', /käse|gouda|feta|mozzarella|parmesan|butter|crème|creme|schmand|frischkäse|mascarpone|ricotta/],
  ['cat-fleisch', /fleisch|hack|huhn|hühner|hähnchen|pute|rind|schwein|speck|schinken|wurst|salami|fisch|lachs|thunfisch frisch|garnele|shrimp/],
  ['cat-tk', /tiefkühl|tk[- ]|gefroren|(^|[^r])eis\b|wassereis|pommes|erbsen tk|spinat tk/],
  ['cat-konserve', /dose|bohnen|kidney|mais|kichererbsen|linsen dose|thunfisch|kokosmilch|passiert|tomatenmark|pelati|konserve|ananas/],
  ['cat-obst', /apfel|äpfel|banane|birne|orange|zitrone|limette|tomate|gurke|paprika|zwiebel|knoblauch|kartoffel|karotte|möhre|zucchini|aubergine|brokkoli|kohl|lauch|pilz|champignon|avocado|ingwer|spinat|obst|gemüse|trauben|mango|chili|clementin|mandarin|kiwi|zitrus|paradeis|wunderling|eissalat|eisberg|radieschen|kohlrabi|lauch|sellerie|melanzani|fenchel|beeren|pfirsich|nektarin|marille|zwetsch|kirsch|melone/],
  ['cat-brot', /brot|semmel|brötchen|toast|tortilla|wrap|baguette|croissant|kuchen|fladen|wecken|striezel|sandwich|biskuit|kipferl|weckerl|gebäck|krapfen|zopf/],
  ['cat-trocken', /nudel|pasta|spaghetti|penne|reis|mehl|zucker|haferflocken|müsli|linsen|couscous|bulgur|quinoa|grieß|backpulver|nüsse|mandeln|kerne|sonnenblum|yum|instant|marzipan|schoko|keks|chips|riegel/],
  ['cat-gewuerz', /salz|pfeffer|gewürz|paprikapulver|curry|senf|ketchup|mayo|soja|essig|öl\b|olivenöl|brühe|sauce|soße|honig|marmelade|pesto/],
  ['cat-getraenk', /saft|wasser|bier|wein|cola|limo|kaffee|tee\b|sirup/],
  ['cat-haushalt', /klopapier|toilettenpapier|spülmittel|waschmittel|seife|shampoo|zahnpasta|müllbeutel|küchenrolle|schwamm|beutel|tragetasche|sackerl|alufolie|frischhalte|backpapier/],
];
const guessCat = name => { const n = norm(name); for (const [id, re] of CAT_GUESS) if (re.test(n)) return id; return 'cat-sonst'; };
const guessUnit = (name, catId) => {
  const n = norm(name);
  if (/milch|saft|wasser|öl|sahne/.test(n)) return 'l';
  if (/hack|fleisch|käse|mehl|reis|nudel|spaghetti|zucker|butter/.test(n)) return 'g';
  if (catId === 'cat-konserve') return 'Dose';
  return 'Stk';
};

const HH_PRODUCTS = [['p-klopapier', 'Klopapier', 'Pkg'], ['p-kuechenrolle', 'Küchenrolle', 'Pkg'], ['p-spuelmittel', 'Spülmittel', 'Flasche'], ['p-waschmittel', 'Waschmittel', 'Pkg'], ['p-muellbeutel', 'Müllbeutel', 'Pkg']];
function seedData(name = 'Zuhause') {
  const t = now(), d = today();
  const P = (id, name, categoryId, unit, extra = {}) => ({ id, name, categoryId, unit, updatedAt: t, ...extra });
  const products = [
    P('p-bohnen', 'Kidneybohnen', 'cat-konserve', 'Dose'),
    P('p-creme', 'Crème fraîche', 'cat-milch', 'Becher', { shelfDays: 12, openedDays: 4 }),
    P('p-tortilla', 'Tortillas', 'cat-brot', 'Stk', { shelfDays: 30, openedDays: 5 }),
    P('p-hack', 'Faschiertes', 'cat-fleisch', 'g', { shelfDays: 2 }),
    P('p-reis', 'Reis', 'cat-trocken', 'g'),
    P('p-paprika', 'Paprika', 'cat-obst', 'Stk'),
    P('p-zwiebel', 'Zwiebeln', 'cat-obst', 'Stk', { shelfDays: 30 }),
    P('p-mais', 'Mais', 'cat-konserve', 'Dose'),
    P('p-kaese', 'Geriebener Käse', 'cat-milch', 'g', { shelfDays: 21, openedDays: 5 }),
    P('p-tomaten', 'Passierte Tomaten', 'cat-konserve', 'Pkg', { shelfDays: 365, openedDays: 4 }),
    P('p-spaghetti', 'Spaghetti', 'cat-trocken', 'g'),
    P('p-knoblauch', 'Knoblauch', 'cat-obst', 'Stk', { shelfDays: 30 }),
    P('p-kokos', 'Kokosmilch', 'cat-konserve', 'Dose'),
    P('p-curry', 'Currypaste', 'cat-gewuerz', 'EL', { openedDays: 30 }),
    P('p-zucchini', 'Zucchini', 'cat-obst', 'Stk'),
    ...HH_PRODUCTS.map(([id, name, unit]) => P(id, name, 'cat-haushalt', unit)),
  ];
  const I = (productId, qty, unit, addedAgo, expiresIn, extra = {}) => ({ id: uid(), productId, qty, unit, addedAt: addDays(d, -addedAgo), expiresAt: addDays(d, expiresIn), opened: false, updatedAt: t, ...extra });
  const pantry = [
    I('p-bohnen', 1, 'Dose', 40, 420),
    I('p-creme', 1, 'Becher', 10, 2),
    I('p-reis', 500, 'g', 30, 300),
    I('p-spaghetti', 500, 'g', 12, 340),
    I('p-zwiebel', 3, 'Stk', 6, 20),
    I('p-paprika', 1, 'Stk', 6, 1),
    I('p-klopapier', 1, 'Pkg', 20, 3650),
    I('p-spuelmittel', 1, 'Flasche', 30, 3650),
    I('p-kaese', 150, 'g', 8, 3, { opened: true, openedAt: addDays(d, -2), sealedExpiresAt: addDays(d, 13) }),
  ];
  const R = (id, name, emoji, servings, ings, notes = '') => ({ id, name, emoji, servings, notes, updatedAt: t, ingredients: ings.map(([productId, qty, unit]) => ({ productId, qty, unit })) });
  const recipes = [
    R('r-burrito', 'Burritos', '🌯', 2, [['p-tortilla', 4, 'Stk'], ['p-bohnen', 1, 'Dose'], ['p-creme', 1, 'Becher'], ['p-hack', 250, 'g'], ['p-reis', 100, 'g'], ['p-paprika', 1, 'Stk'], ['p-zwiebel', 1, 'Stk'], ['p-mais', 0.5, 'Dose'], ['p-kaese', 75, 'g']],
      'Reis kochen. Zwiebel, Paprika und Faschiertes anbraten, Bohnen und Mais dazu, würzen. Tortillas mit Reis, Füllung, Crème fraîche und Käse füllen, einrollen.'),
    R('r-chili', 'Chili con Carne', '🌶️', 4, [['p-hack', 500, 'g'], ['p-bohnen', 2, 'Dose'], ['p-mais', 1, 'Dose'], ['p-tomaten', 1, 'Pkg'], ['p-zwiebel', 2, 'Stk'], ['p-knoblauch', 2, 'Stk'], ['p-paprika', 1, 'Stk'], ['p-reis', 250, 'g'], ['p-creme', 1, 'Becher']]),
    R('r-pomodoro', 'Spaghetti Pomodoro', '🍝', 2, [['p-spaghetti', 250, 'g'], ['p-tomaten', 1, 'Pkg'], ['p-knoblauch', 1, 'Stk'], ['p-zwiebel', 1, 'Stk'], ['p-kaese', 40, 'g']]),
    R('r-curry', 'Gemüsecurry', '🍛', 3, [['p-kokos', 1, 'Dose'], ['p-curry', 2, 'EL'], ['p-zucchini', 1, 'Stk'], ['p-paprika', 2, 'Stk'], ['p-zwiebel', 1, 'Stk'], ['p-reis', 200, 'g']]),
  ];
  return {
    version: 1, name, metaUpdatedAt: t, settings: { warnDays: 2 },
    categories: DEFAULT_CATEGORIES.map(c => ({ ...c, updatedAt: t })),
    products, pantry, recipes, shopping: [], purchases: [], waste: [], plan: [], deleted: {},
  };
}
function emptyData(name) {
  const t = now();
  return { version: 1, name, metaUpdatedAt: t, settings: { warnDays: 2 }, categories: DEFAULT_CATEGORIES.map(c => ({ ...c, updatedAt: t })), products: [], pantry: [], recipes: [], shopping: [], purchases: [], waste: [], plan: [], deleted: {} };
}

/** Der Haushalt steht in den Einstellungen, seine Daten fehlen aber auf diesem Gerät: leerer Stand, der beim Sync gegen alles im Repo verliert */
function ersatzStand(id) {
  const d = emptyData(config.households.find(h => h.id === id)?.name || 'Haushalt');
  d.metaUpdatedAt = 0; d.ersatz = true;
  for (const c of d.categories) c.updatedAt = 0;
  return d;
}

// ---------------------------------------------------------------- Speicher
const COLLECTIONS = ['categories', 'products', 'pantry', 'recipes', 'shopping', 'purchases', 'waste', 'plan'];
const CFG_KEY = 'vorrat.config';
const HH_KEY = id => `vorrat.hh.${id}`;

let config = loadConfig();
let data = null; // aktiver Haushalt

function loadConfig() {
  try { const c = JSON.parse(localStorage.getItem(CFG_KEY)); if (c && c.households) return c; } catch (e) { }
  return { households: [], active: null, github: { owner: '', repo: '', branch: 'main', dir: 'haushalte', token: '' }, notify: false, lastNotified: null };
}
let storageWarned = false;
function storageFail(e) {
  console.warn(e);
  if (storageWarned) return; storageWarned = true;
  setTimeout(() => toast('⚠️ Speicher voll oder gesperrt – Änderungen gehen beim Schließen verloren'), 300);
}
function saveConfig() { try { localStorage.setItem(CFG_KEY, JSON.stringify(config)); } catch (e) { storageFail(e); } }
function loadHH(id) { try { const d = JSON.parse(localStorage.getItem(HH_KEY(id))); if (d) migrate(d); return d; } catch (e) { return null; } }
function saveHH(id, d) { try { localStorage.setItem(HH_KEY(id), JSON.stringify(d)); } catch (e) { storageFail(e); } }

/** Haushalt auf diesem Gerät vergessen; ist er aktiv, wird ein anderer aktiv */
function forgetHousehold(id) {
  try { localStorage.removeItem(HH_KEY(id)); } catch (e) { }
  ui.lastUndo = null; $('#toast')?.classList.remove('show');
  config.households = config.households.filter(h => h.id !== id);
  if (config.active === id || !config.households.length) {
    config.active = config.households[0]?.id || null;
    ensureHousehold();
  }
  saveConfig();
}
function ensureHousehold() {
  if (!config.households.length) {
    const id = 'zuhause-' + Math.random().toString(36).slice(2, 7);
    config.households.push({ id, name: 'Zuhause' });
    config.active = id;
    ui.firstData = seedData('Zuhause');
    saveHH(id, ui.firstData);
    saveConfig();
  }
  if (!config.households.find(h => h.id === config.active)) config.active = config.households[0].id;
  data = loadHH(config.active) || ui.firstData || (Sync.configured() ? ersatzStand(config.active) : seedData());
  migrate(data);
  dedupeProducts(data);
}
function migrate(d) {
  for (const c of COLLECTIONS) d[c] = d[c] || [];
  d.deleted = d.deleted || {};
  d.settings = d.settings || { warnDays: 2 };
  if (!d.categories.length) d.categories = DEFAULT_CATEGORIES.map(c => ({ ...c, updatedAt: now() }));
  sanitizeData(d);
  artikelRetten(d);
  // Emoji-Felder dürfen nur ein paar Zeichen und kein HTML enthalten
  const cleanEmoji = e => String(e ?? '').replace(/[<>&"'`]/g, '').slice(0, 8);
  for (const c of d.categories) c.emoji = cleanEmoji(c.emoji) || '📦';
  for (const r of d.recipes) r.emoji = cleanEmoji(r.emoji) || '🍽';
  // ältere Beispieldaten um Haushaltssachen ergänzen
  if (!d.hhSeeded && d.products.some(p => p.id === 'p-bohnen') && !d.products.some(p => p.categoryId === 'cat-haushalt')) {
    for (const [id, name, unit] of HH_PRODUCTS) d.products.push({ id, name, categoryId: 'cat-haushalt', unit, updatedAt: now() });
    d.pantry.push({ id: uid(), productId: 'p-klopapier', qty: 1, unit: 'Pkg', addedAt: today(), expiresAt: addDays(today(), 3650), opened: false, updatedAt: now() });
  }
  d.hhSeeded = true;
}

/** Daten aus Speicher/Sync/Import auf sichere Formate bringen (IDs, Einheiten, Zahlen, Daten) */
function sanitizeData(d) {
  const safeId = x => { const v = String(x ?? '').replace(/[^\w.-]/g, '_'); return v || uid(); };
  const optId = x => (x == null ? x : safeId(x));
  const unit = u => (UNITS.includes(u) ? u : 'Stk');
  const n = v => (v == null || v === '' ? v : (typeof v === 'number' && isFinite(v) ? v : num(v)));
  const date = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : today());
  for (const c of COLLECTIONS) {
    if (!Array.isArray(d[c])) d[c] = [];
    d[c] = d[c].filter(r => r && typeof r === 'object');
    for (const r of d[c]) {
      r.id = safeId(r.id);
      for (const k of ['productId', 'categoryId', 'recipeId', 'purchaseId', 'pantryItemId']) if (k in r) r[k] = optId(r[k]);
      if ('unit' in r) r.unit = unit(r.unit);
      for (const k of ['qty', 'price', 'value', 'factor', 'servings', 'shelfDays', 'openedDays', 'minQty', 'order']) if (k in r) r[k] = n(r[k]);
      if ('name' in r) r.name = String(r.name ?? '');
    }
  }
  for (const r of d.pantry) { r.addedAt = date(r.addedAt); r.expiresAt = date(r.expiresAt); if (r.openedAt) r.openedAt = date(r.openedAt); if (r.sealedExpiresAt) r.sealedExpiresAt = date(r.sealedExpiresAt); }
  for (const x of [...d.purchases, ...d.waste, ...d.plan]) x.date = date(x.date);
  for (const s of d.shopping) if (Array.isArray(s.recipeIds)) s.recipeIds = s.recipeIds.map(safeId); else delete s.recipeIds;
  for (const r of d.recipes) {
    r.ingredients = (Array.isArray(r.ingredients) ? r.ingredients : []).filter(g => g && typeof g === 'object').map(g => ({ ...g, productId: safeId(g.productId), unit: unit(g.unit), qty: n(g.qty) || 0 }));
    r.notes = String(r.notes ?? '');
    r.links = (Array.isArray(r.links) ? r.links : []).filter(l => l && /^https?:\/\//i.test(String(l.url))).map(l => ({ title: String(l.title ?? ''), url: String(l.url) }));
  }
  for (const p of d.products) if (p.refPrice) { const r = p.refPrice; if (!(n(r.price) > 0)) delete p.refPrice; else Object.assign(r, { price: n(r.price), qty: n(r.qty) || 1, unit: unit(r.unit) }); }
  if (d.redirects) d.redirects = Object.fromEntries(Object.entries(d.redirects).map(([k, v]) => [safeId(k), safeId(v)]));
  d.name = String(d.name ?? 'Haushalt');
}

/** Nach jeder Änderung aufrufen: speichert, rendert, stößt Sync an */
function commit(...records) {
  const t = now();
  for (const r of records) if (r) r.updatedAt = t;
  restockPass();
  saveHH(config.active, data);
  const h = config.households.find(h => h.id === config.active);
  if (h && h.name !== data.name) { h.name = data.name; saveConfig(); }
  render();
  Sync.schedule();
}
function removeRec(col, id) {
  data[col] = data[col].filter(r => r.id !== id);
  data.deleted[id] = now();
}

// ---------------------------------------------------------------- Zusammenführen (Sync-Konflikte)
/** JSON mit sortierten Schlüsseln – gleiche Daten ergeben auf jedem Gerät denselben Text */
function stable(x) {
  if (Array.isArray(x)) return '[' + x.map(stable).join(',') + ']';
  if (x && typeof x === 'object') return '{' + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(x[k])).join(',') + '}';
  return JSON.stringify(x ?? null);
}
/** Neuere Version gewinnt; bei exakt gleicher Zeit entscheidet der Inhalt (damit alle Geräte gleich wählen) */
const newer = (r, ex) => { const a = r.updatedAt || 0, b = ex.updatedAt || 0; if (a !== b) return a > b; if (r === ex || JSON.stringify(r) === JSON.stringify(ex)) return false; return stable(r) > stable(ex); };
const REF_COLS = ['pantry', 'shopping', 'purchases', 'waste'];
function resolveId(d, id) { let n = 0; while (d.redirects && d.redirects[id] && n++ < 20) id = d.redirects[id]; return id; }
function applyRedirects(d) {
  if (!d.redirects || !Object.keys(d.redirects).length) return;
  for (const c of REF_COLS) for (const x of d[c] || []) x.productId = resolveId(d, x.productId);
  for (const r of d.recipes || []) for (const g of r.ingredients || []) g.productId = resolveId(d, g.productId);
}
/** Wer hat abgehakt? s.haken = { Gerät: Zeit }. Haben zwei Geräte denselben Eintrag abgehakt, bevor sie voneinander wussten,
 *  bleiben beide Haken stehen. Haken von vor dem letzten Zurücknehmen (s.hakenAb) zählen nicht mehr. */
function mergeHaken(win, lose) {
  if (!win.checked || !lose.checked || (!win.haken && !lose.haken)) return win;
  const ab = Math.max(win.hakenAb || 0, lose.hakenAb || 0), haken = {};
  for (const h of [win.haken, lose.haken]) for (const [g, t] of Object.entries(h || {})) if (t > ab) haken[g] = Math.max(haken[g] || 0, t);
  const r = { ...win, haken };
  if (ab) r.hakenAb = ab;
  return r;
}
function mergeData(a, b) {
  const out = { ...a };
  out.deleted = { ...(a.deleted || {}) };
  for (const [k, v] of Object.entries(b.deleted || {})) out.deleted[k] = Math.max(out.deleted[k] || 0, v);
  out.redirects = { ...(a.redirects || {}) };
  for (const [k, v] of Object.entries(b.redirects || {})) out.redirects[k] = out.redirects[k] && out.redirects[k] < v ? out.redirects[k] : v;
  for (const col of COLLECTIONS) {
    const map = new Map();
    for (const r of a[col] || []) { const ex = map.get(r.id); if (!ex || newer(r, ex)) map.set(r.id, r); }
    for (const r of b[col] || []) {
      const ex = map.get(r.id);
      if (!ex) { map.set(r.id, r); continue; }
      let [win, lose] = newer(r, ex) ? [r, ex] : [ex, r];
      if (win.platzhalter && !lose.platzhalter) win = { ...lose, updatedAt: win.updatedAt };   // echter Artikel schlägt Platzhalter
      map.set(r.id, col === 'shopping' ? mergeHaken(win, lose) : win);
    }
    out[col] = JSON.parse(JSON.stringify([...map.values()].filter(r => !(out.deleted[r.id] && out.deleted[r.id] >= (r.updatedAt || 0)))));
  }
  const am = a.metaUpdatedAt || 0, bm = b.metaUpdatedAt || 0;
  if (bm > am || (bm === am && stable([b.name, b.settings]) > stable([a.name, a.settings]))) { out.name = b.name; out.settings = b.settings; out.metaUpdatedAt = b.metaUpdatedAt; }
  applyRedirects(out);
  artikelRetten(out, [...(a.products || []), ...(b.products || [])]);
  dedupeProducts(out);
  collapseAutoEntries(out);
  // alte Lösch-Markierungen (> 90 Tage) aufräumen
  const cutoff = now() - 90 * 86400000;
  for (const [k, v] of Object.entries(out.deleted)) if (v < cutoff) delete out.deleted[k];
  return out;
}
/** Artikel gelöscht, während ihn das andere Handy auf die Liste gesetzt hat: Artikel zurückholen. Kennt ihn niemand mehr, kommt ein Platzhalter,
 *  sonst stürzt die App beim Abhaken oder Öffnen ab. Alles hängt nur von den Daten ab, damit jedes Gerät dasselbe tut. */
function artikelRetten(d, bekannt = []) {
  const da = new Set(d.products.map(p => p.id));
  const fehlt = (id, unit, ersatz) => {
    if (!id || da.has(id) || da.has(resolveId(d, id))) return;
    let p = null;
    for (const x of bekannt) if (x.id === id && (!p || (!!p.platzhalter === !!x.platzhalter ? newer(x, p) : p.platzhalter))) p = x;
    if (!p && !ersatz) return;
    p = p ? JSON.parse(JSON.stringify(p)) : { id, name: `Gelöschter Artikel (${id.slice(0, 4)})`, categoryId: 'cat-sonst', unit: unit || 'Stk', platzhalter: true };
    p.updatedAt = Math.max(p.updatedAt || 0, (d.deleted?.[id] || 0) + 1);
    d.products.push(p); da.add(id);
  };
  for (const x of [...(d.shopping || []), ...(d.pantry || [])].sort((x, y) => (x.id < y.id ? -1 : 1))) fehlt(x.productId, x.unit, true);
  for (const r of d.recipes || []) for (const g of r.ingredients || []) fehlt(g.productId, g.unit, false);
}
/** Gleichnamige Artikel (z. B. auf zwei Geräten gleichzeitig angelegt) zu einem vereinen */
function dedupeProducts(d) {
  d.redirects = d.redirects || {};
  const groups = {};
  for (const p of d.products) (groups[norm(p.name)] = groups[norm(p.name)] || []).push(p);
  let changed = false; const mergedKeeps = [];
  for (const list of Object.values(groups)) {
    if (list.length < 2) continue;
    changed = true;
    list.sort((a, b) => (a.id < b.id ? -1 : 1));
    const keep = list[0], t = Math.max(...list.map(p => p.updatedAt || 0));
    for (const dup of list.slice(1)) {
      keep.aliases = [...new Set([...(keep.aliases || []), ...(dup.aliases || [])])].sort();
      if (!keep.barcode && dup.barcode) keep.barcode = dup.barcode;
      if (dup.refPrice && (!keep.refPrice || (dup.refPrice.at || 0) > (keep.refPrice.at || 0))) keep.refPrice = dup.refPrice;
      d.redirects[dup.id] = keep.id;
      d.deleted[dup.id] = Math.max(d.deleted[dup.id] || 0, t);
    }
    keep.updatedAt = t;
    d.products = d.products.filter(p => p === keep || !list.includes(p));
    mergedKeeps.push(keep.id);
  }
  if (!changed) return;
  applyRedirects(d);
  // offene Listeneinträge der vereinten Artikel nur einmal behalten
  for (const kid of mergedKeeps) {
    const open = d.shopping.filter(x => x.productId === kid && !x.checked).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const x of open.slice(1)) if (compatible(x.unit, open[0].unit)) { d.shopping = d.shopping.filter(y => y !== x); d.deleted[x.id] = Math.max(d.deleted[x.id] || 0, x.updatedAt || 0); }
  }
}
/** Automatisch nachgekaufte Einträge, die mehrere Geräte gleichzeitig angelegt haben, nur einmal behalten */
function collapseAutoEntries(d) {
  const seen = {};
  for (const x of [...d.shopping].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!x.auto || x.checked) continue;
    if (seen[x.productId]) { d.shopping = d.shopping.filter(y => y !== x); d.deleted[x.id] = Math.max(d.deleted[x.id] || 0, x.updatedAt || 0); }
    else seen[x.productId] = x;
  }
}
function canonical(d) {
  const o = { name: d.name, metaUpdatedAt: d.metaUpdatedAt, settings: d.settings, deleted: d.deleted || {}, redirects: d.redirects || {} };
  for (const c of COLLECTIONS) o[c] = [...(d[c] || [])].sort((x, y) => (x.id < y.id ? -1 : 1));
  return stable(o);
}

// ---------------------------------------------------------------- GitHub-Sync
const b64enc = s => btoa(unescape(encodeURIComponent(s)));
const b64dec = s => decodeURIComponent(escape(atob(s.replace(/\s/g, ''))));

/** Bricht eine hängende Verbindung ab, sonst blockiert sie alle weiteren Abgleiche */
const zeitlimit = (s = 20) => { const c = new AbortController(); setTimeout(() => c.abort(), s * 1000); return c.signal; };
const Sync = {
  state: 'off', msg: '', timer: null, running: null, lastOk: null,
  get cfg() { return config.github || {}; },
  configured() { const g = this.cfg; return !!(g.token && g.owner && g.repo); },
  path(id) { return `${(this.cfg.dir || 'haushalte').replace(/^\/|\/$/g, '')}/${id}.json`; },
  url(path) { const g = this.cfg; return `https://api.github.com/repos/${encodeURIComponent(g.owner)}/${encodeURIComponent(g.repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`; },
  async req(method, path, body) {
    const g = this.cfg;
    const u = this.url(path) + (method === 'GET' ? `?ref=${encodeURIComponent(g.branch || 'main')}&_=${now()}` : '');
    const res = await fetch(u, {
      method, cache: 'no-store', signal: zeitlimit(method === 'GET' ? 20 : 40),
      headers: { Authorization: `Bearer ${g.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return res;
  },
  async pull(id) {
    const res = await this.req('GET', this.path(id));
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(await errText(res));
    const j = await res.json();
    if (j.content && j.encoding === 'base64') return { data: JSON.parse(b64dec(j.content)), sha: j.sha };
    // Dateien über 1 MB (viele Jahre Einkäufe) liefert GitHub ohne Inhalt: dann roh nachladen
    const g = this.cfg;
    const roh = await fetch(this.url(this.path(id)) + `?ref=${encodeURIComponent(g.branch || 'main')}&_=${now()}`, { cache: 'no-store', signal: zeitlimit(60), headers: { Authorization: `Bearer ${g.token}`, Accept: 'application/vnd.github.raw', 'X-GitHub-Api-Version': '2022-11-28' } });
    if (!roh.ok) throw new Error(await errText(roh));
    return { data: JSON.parse(await roh.text()), sha: j.sha };
  },
  async push(id, d, sha) {
    const body = { message: `${d.name}: Update ${new Date().toLocaleString('de-AT')}`, content: b64enc(JSON.stringify(d, null, 1)), branch: this.cfg.branch || 'main' };
    if (sha) body.sha = sha;
    const res = await this.req('PUT', this.path(id), body);
    if (res.status === 409 || res.status === 422) { const e = new Error('conflict'); e.conflict = true; throw e; }
    if (!res.ok) throw new Error(await errText(res));
    return (await res.json()).content.sha;
  },
  async syncOne(id, attempt = 0) {
    const local = id === config.active ? data : (loadHH(id) || ersatzStand(id));
    const remote = await this.pull(id);
    if (!config.households.find(h => h.id === id)) return; // inzwischen auf diesem Gerät entfernt
    if (remote && remote.data && remote.data.removedAt) {
      // auf einem anderen Gerät ganz gelöscht: hier auch entfernen, nicht wieder hochladen
      const name = config.households.find(h => h.id === id)?.name || remote.data.name || id;
      forgetHousehold(id);
      if (!this.removed[id]) this.removedNames.push(name);
      return;
    }
    const merged = remote ? (local.ersatz ? mergeData(remote.data, local) : mergeData(local, remote.data)) : local;
    if (remote) delete merged.ersatz;
    migrate(merged);
    if (id === config.active) {
      // Änderungen, die während des Ladens gemacht wurden, nicht verlieren
      data = data.ersatz ? mergeData(merged, data) : mergeData(data, merged);
      delete data.ersatz;
      saveHH(id, data);
    } else { delete merged.ersatz; saveHH(id, merged); }
    const h = config.households.find(h => h.id === id); if (h) h.name = merged.name;
    const current = id === config.active ? data : merged;
    if (!remote || canonical(current) !== canonical(remote.data)) {
      try { await this.push(id, current, remote && remote.sha); }
      catch (e) { if (e.conflict && attempt < 3) return this.syncOne(id, attempt + 1); throw e; }
    }
  },
  async run(all = false) {
    if (!this.configured()) { this.set('off'); return; }
    if (!navigator.onLine) { this.set('error', 'offline'); return; }
    if (this.running) { this.again = true; return this.running; }
    this.set('syncing');
    this.running = (async () => {
      try {
        const ids = all ? config.households.map(h => h.id) : [config.active];
        for (const id of ids) if (config.households.find(h => h.id === id)) await this.syncOne(id);
        saveConfig();
        if (this.removedNames.length) { toast(`„${esc(this.removedNames.join('“, „'))}“ wurde auf einem anderen Gerät gelöscht`); this.removedNames = []; }
        this.lastOk = new Date();
        this.set('ok');
        safeRender();
        doppeltMelden();
      } catch (e) {
        console.error(e);
        this.set('error', e.name === 'AbortError' ? 'Das Netz ist gerade zu langsam. Der nächste Versuch startet von selbst.' : e.message);
      } finally {
        this.running = null;
        if (this.again) { this.again = false; this.schedule(300); }
      }
    })();
    return this.running;
  },
  schedule(ms = 1500) {
    if (!this.configured()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), ms);
  },
  names: {},
  removed: {},
  removedNames: [],
  /** Haushalt im Repo als gelöscht markieren. Die Datei bleibt als Markierung liegen,
   *  damit andere Geräte ihn entfernen statt ihn wieder hochzuladen. */
  async removeRemote(id, name, attempt = 0) {
    const remote = await this.pull(id);
    if (!remote || remote.data.removedAt) return;
    const body = { message: `${name}: gelöscht`, content: b64enc(JSON.stringify({ version: 1, name, removedAt: now() }, null, 1)), branch: this.cfg.branch || 'main', sha: remote.sha };
    const res = await this.req('PUT', this.path(id), body);
    if ((res.status === 409 || res.status === 422) && attempt < 3) return this.removeRemote(id, name, attempt + 1);
    if (!res.ok) throw new Error(await errText(res));
    this.removed[id] = true;
  },
  /** Haushalte im Repo, die auf diesem Gerät noch fehlen: [{ id, name }] */
  async remoteHouseholds() {
    const dir = (this.cfg.dir || 'haushalte').replace(/^\/|\/$/g, '');
    const res = await this.req('GET', dir);
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(await errText(res));
    const list = await res.json();
    const out = [];
    for (const f of Array.isArray(list) ? list : []) {
      if ((f.type && f.type !== 'file') || !String(f.name).endsWith('.json')) continue;
      const id = f.name.slice(0, -5);
      if (!/^[\w.-]+$/.test(id) || config.households.find(h => h.id === id) || this.removed[id]) continue;
      if (!this.names[id]) { try { const r = await this.pull(id); if (r && r.data.removedAt) { this.removed[id] = true; continue; } if (r) this.names[id] = String(r.data.name || id); } catch (e) { } }
      out.push({ id, name: this.names[id] || id });
    }
    return out;
  },
  /** Haushalt aus dem Repo auf dieses Gerät holen und aktiv setzen */
  async adopt(id) {
    if (!/^[\w.-]+$/.test(id)) throw new Error('Ungültiger Haushalt.');
    const r = await this.pull(id);
    if (!r || r.data.removedAt) throw new Error('Diesen Haushalt gibt es nicht mehr.');
    migrate(r.data);
    saveHH(id, r.data);
    if (!config.households.find(h => h.id === id)) config.households.push({ id, name: r.data.name || id });
    config.active = id; saveConfig();
    data = loadHH(id) || r.data; migrate(data);
  },
  async discover() {
    const dir = (this.cfg.dir || 'haushalte').replace(/^\/|\/$/g, '');
    const res = await this.req('GET', dir);
    if (res.status === 404) return 0;
    if (!res.ok) throw new Error(await errText(res));
    const list = await res.json();
    let added = 0;
    for (const f of Array.isArray(list) ? list : []) {
      if (!f.name.endsWith('.json')) continue;
      const id = f.name.slice(0, -5);
      if (!/^[\w.-]+$/.test(id)) continue;
      if (config.households.find(h => h.id === id)) continue;
      const r = await this.pull(id);
      if (!r || r.data.removedAt) continue;
      migrate(r.data);
      saveHH(id, r.data);
      config.households.push({ id, name: r.data.name || id });
      added++;
    }
    saveConfig();
    return added;
  },
  async test() {
    const g = this.cfg;
    const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(g.owner)}/${encodeURIComponent(g.repo)}`, { headers: { Authorization: `Bearer ${g.token}`, Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!res.ok) throw new Error(await errText(res));
    const j = await res.json();
    if (j.permissions && !j.permissions.push) throw new Error('Token hat keine Schreibrechte auf das Repo.');
    return j;
  },
  set(state, msg = '') {
    this.state = state; this.msg = msg;
    const btn = $('#sync-btn'); if (!btn) return;
    btn.dataset.state = state;
    $('#sync-label').textContent = { off: 'nur lokal', syncing: 'sync…', ok: 'synchron', error: msg === 'offline' ? 'offline' : 'Sync-Fehler' }[state];
    btn.title = msg || '';
  },
};
async function errText(res) {
  let m = `HTTP ${res.status}`;
  try { const j = await res.json(); if (j.message) m += ': ' + j.message; } catch (e) { }
  if (res.status === 401) m = 'Token ungültig oder abgelaufen (401).';
  if (res.status === 404) m = 'Repo nicht gefunden – Name richtig? Hat der Token Zugriff? (404)';
  if (res.status === 403) m = 'Kein Zugriff (403) – Token-Rechte prüfen: Contents = Read and write.';
  return m;
}

// ---------------------------------------------------------------- Domänen-Logik
const cat = id => data.categories.find(c => c.id === id) || data.categories.find(c => c.id === 'cat-sonst') || { name: 'Sonstiges', emoji: '📦', shelfDays: 30, openedDays: 5 };
// Schnelle Verzeichnisse: werden neu gebaut, sobald Einträge dazukommen oder wegfallen
const _ix = {};
const purchaseById = id => id ? byKey('purchasesById', data.purchases, 'id').get(id)?.[0] : undefined;
function byKey(name, arr, key) {
  const c = _ix[name];
  if (c && c.arr === arr && c.len === arr.length) return c.map;
  const map = new Map();
  for (const x of arr) { const k = x[key]; const l = map.get(k); if (l) l.push(x); else map.set(k, [x]); }
  _ix[name] = { arr, len: arr.length, map };
  return map;
}
const pantryOf = pid => byKey('pantry', data.pantry, 'productId').get(pid) || [];
const purchasesOf = pid => byKey('purchases', data.purchases, 'productId').get(pid) || [];
const prod = id => { const l = byKey('products', data.products, 'id').get(id); if (l) return l[0]; return data.redirects && data.redirects[id] ? byKey('products', data.products, 'id').get(resolveId(data, id))?.[0] : undefined; };
const prodByName = name => data.products.find(p => norm(p.name) === norm(name));
const shelfDays = p => p.shelfDays ?? cat(p.categoryId).shelfDays ?? 7;
const openedDays = p => p.openedDays ?? cat(p.categoryId).openedDays ?? 5;
const sortedCats = () => [...data.categories].sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
const warnDays = () => data.settings?.warnDays ?? 2;

function ensureProduct(name, categoryId, unit) {
  let p = prodByName(name);
  if (p) return p;
  const catId = categoryId || guessCat(name);
  p = { id: uid(), name: name.trim(), categoryId: catId, unit: unit || guessUnit(name, catId), updatedAt: now() };
  data.products.push(p);
  return p;
}

function daysLeft(item) { return daysBetween(today(), item.expiresAt); }
function level(dl) { if (dl < 0) return 'expired'; if (dl <= warnDays()) return 'danger'; if (dl <= 5) return 'warn'; return 'ok'; }
function daysLabel(dl) {
  if (dl < 0) return { big: '!', small: dl === -1 ? 'seit gestern' : `seit ${-dl} T.` };
  if (dl === 0) return { big: 'heute', small: 'läuft ab' };
  if (dl === 1) return { big: '1', small: 'Tag' };
  if (dl <= 60) return { big: String(dl), small: 'Tage' };
  if (dl < 730) return { big: String(Math.round(dl / 30)), small: 'Monate' };
  return { big: String(Math.round(dl / 365)), small: 'Jahre' };
}
function freshPct(item) {
  const start = item.opened && item.openedAt ? item.openedAt : item.addedAt;
  const total = Math.max(1, daysBetween(start, item.expiresAt));
  return Math.max(0, Math.min(100, (daysLeft(item) / total) * 100));
}
const isHH = i => prod(i.productId)?.categoryId === 'cat-haushalt';
const urgentItems = () => data.pantry.filter(i => !isHH(i) && daysLeft(i) <= warnDays()).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));

function newPantryItem(productId, qty, unit, expiresAt) {
  const p = prod(productId);
  return { id: uid(), productId, qty, unit: unit || p.unit, addedAt: today(), expiresAt: expiresAt || addDays(today(), shelfDays(p)), opened: false, updatedAt: now() };
}
function setOpened(item, opened) {
  const p = prod(item.productId);
  if (opened && !item.opened) {
    item.opened = true; item.openedAt = today(); item.sealedExpiresAt = item.expiresAt;
    const e = addDays(today(), openedDays(p));
    if (e < item.expiresAt) item.expiresAt = e;
  } else if (!opened && item.opened) {
    item.opened = false;
    if (item.sealedExpiresAt) item.expiresAt = item.sealedExpiresAt;
    delete item.openedAt; delete item.sealedExpiresAt;
  }
}

// ---------------------------------------------------------------- Einkaufswagen → Vorrat
/** listId: Eintrag auf der Einkaufsliste. Daraus entstehen feste IDs, damit es nur einmal zählt, wenn beide Handys den Wagen einräumen. */
function buyIntoPantry(productId, qty, unit, price, listId, date = today()) {
  const item = newPantryItem(productId, qty, unit);
  const pu = { id: uid(), productId, qty, unit, price: price ?? null, date, updatedAt: now() };
  if (date !== today()) { item.addedAt = date; item.expiresAt = addDays(date, shelfDays(prod(productId))); }
  if (listId) {
    item.id = 'v-' + listId; pu.id = 'k-' + listId;
    for (const [col, r] of [['pantry', item], ['purchases', pu]]) { r.updatedAt = Math.max(now(), (data.deleted[r.id] || 0) + 1); data[col] = data[col].filter(x => x.id !== r.id); }
  }
  item.purchaseId = pu.id;
  data.pantry.push(item); data.purchases.push(pu);
  return item;
}
/** Zufällige Kennung dieses Geräts, nur um eigene Haken von denen des anderen Handys zu unterscheiden */
function geraet() {
  if (!config.geraet) { config.geraet = uid(); saveConfig(); }
  return config.geraet;
}
/** Beim gemeinsamen Einkaufen denselben Eintrag auf zwei Handys abgehakt → einmal kurz Bescheid sagen */
function doppeltMelden() {
  if (document.visibilityState !== 'visible' || ui.lastUndo || ui.toastExtra) return;   // Rückgängig-Knopf nicht verdecken, kommt beim nächsten Abgleich
  const ich = geraet(), alle = config.doppeltGemeldet || {}, alt = alle[config.active] || {}, neu = {}, namen = [];
  for (const s of data.shopping) {
    if (!s.checked || !s.haken || !s.haken[ich] || Object.keys(s.haken).length < 2) continue;
    neu[s.id] = s.haken[ich];
    if (alt[s.id] !== neu[s.id]) namen.push(`„${esc(prod(s.productId)?.name || 'Artikel')}“`);
  }
  if (JSON.stringify(alt) !== JSON.stringify(neu)) { config.doppeltGemeldet = { ...alle, [config.active]: neu }; saveConfig(); }
  if (!namen.length) return;
  if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
  toast(`${namen.length > 1 ? namen.slice(0, -1).join(', ') + ' und ' + namen[namen.length - 1] : namen[0]} habt ihr beide abgehakt. Doppelt im Wagen?`, null, null, 7000);
}
function cartToPantry(items) {
  for (const s of items) { buyIntoPantry(s.productId, s.qty, s.unit, s.price, s.id, s.checkedAt ? ymd(new Date(Math.min(s.checkedAt, now()))) : today()); removeRec('shopping', s.id); }
}
/** Vergessener Einkaufswagen (> 12 h) → von selbst in den Vorrat, mit dem Datum vom Abhaken */
function wagenAufraeumen() {
  const stale = data.shopping.filter(s => s.checked && !s.pantryItemId && now() - (s.checkedAt || 0) > 12 * 3600000);
  if (!stale.length) return;
  cartToPantry(stale);
  saveHH(config.active, data); safeRender(); Sync.schedule();
}

// ---------------------------------------------------------------- Reste
function addLeftover(r, portions = 1) {
  const name = `${r.name} (Rest)`;
  let p = prodByName(name);
  if (!p) { p = { id: uid(), name, categoryId: 'cat-frisch', unit: 'Portion', shelfDays: 3, openedDays: 3, leftover: true, updatedAt: now() }; data.products.push(p); }
  const it = newPantryItem(p.id, portions, 'Portion');
  data.pantry.push(it);
  commit(it, p);
  toast(`🍱 ${esc(name)}`);
}

// ---------------------------------------------------------------- Alles daheim?
function canCook(r, factor = 1) {
  return r.ingredients.length > 0 && r.ingredients.every(g => {
    if (g.optional) return true;
    if (!g.qty) return pantryOf(g.productId).length > 0;
    return haveQty(g.productId, g.unit).qty + 1e-9 >= g.qty * factor;
  });
}

// ---------------------------------------------------------------- Automatisch nachkaufen
// Stammartikel (Mindestbestand gesetzt, Haushaltssachen oder schon 2× gekauft) landen von selbst
// auf der Liste, sobald sie aus sind. Entfernt man so einen Eintrag, ruht es bis zum nächsten Kauf.
function isStaple(p) {
  if (p.leftover) return false;
  if (p.minQty > 0 || p.categoryId === 'cat-haushalt') return true;
  return purchasesOf(p.id).length >= 2;
}
function restockPass() {
  for (const p of data.products) {
    const any = pantryOf(p.id).length > 0;
    if (any && (!p.everStocked || p.restockMuted)) { p.everStocked = true; p.restockMuted = false; p.updatedAt = now(); }
    if (!p.everStocked || p.restockMuted || !isStaple(p)) continue;
    const low = p.minQty > 0 ? haveQty(p.id, p.unit).qty < p.minQty : !any;
    if (!low || data.shopping.some(s => s.productId === p.id)) continue;
    const last = [...purchasesOf(p.id)].sort((a, b) => b.date.localeCompare(a.date))[0];
    const s = addToShopping(p.id, last ? last.qty : Math.max(1, p.minQty || 1), last ? last.unit : p.unit);
    s.auto = true;
  }
}

// ---------------------------------------------------------------- Supermarkt-Reihenfolge lernen
// Die Reihenfolge, in der Kategorien beim Einkaufen abgehakt werden, wird mitgelernt (pro Gerät).
function learnCatOrder(catId) {
  const st = config.shopSession && now() - config.shopSession.last < 2 * 3600000 ? config.shopSession : { seen: [], total: 0, last: 0 };
  if (!st.seen.length) st.total = Math.max(1, new Set(data.shopping.filter(s => !s.checked).map(s => prod(s.productId)?.categoryId)).size + 1);
  st.last = now();
  if (!st.seen.includes(catId)) {
    const pos = st.seen.length / st.total;
    st.seen.push(catId);
    config.catRank = config.catRank || {};
    const old = config.catRank[catId];
    config.catRank[catId] = old == null ? pos : old * 0.6 + pos * 0.4;
  }
  config.shopSession = st; saveConfig();
}
function shopCats() {
  const r = config.catRank || {};
  const def = c => (c.order ?? 99) / 13;
  return sortedCats().sort((a, b) => (r[a.id] ?? def(a)) - (r[b.id] ?? def(b)));
}

/** Wie viel von einem Produkt ist daheim (in Einheit `unit`)? */
function haveQty(productId, unit) {
  let qty = 0, other = [];
  for (const i of pantryOf(productId)) {
    if (compatible(i.unit, unit)) qty += fromBase(toBase(i.qty, i.unit), unit);
    else other.push(fmtQty(i.qty, i.unit));
  }
  return { qty: round(qty, 3), other };
}
function mostUrgent(productId) {
  const items = pantryOf(productId);
  if (!items.length) return null;
  return items.reduce((a, b) => (a.expiresAt < b.expiresAt ? a : b));
}

/** Rezeptvorschläge: Zutaten, die bald ablaufen, zählen mehr */
function urgencyWeight(dl) { if (dl < 0) return 3; if (dl <= warnDays()) return 6; if (dl <= 5) return 4; if (dl <= 14) return 2; return 1; }
function scoreRecipe(r) {
  const uses = [];
  let score = 0;
  for (const ing of r.ingredients) {
    const it = mostUrgent(ing.productId);
    if (!it) continue;
    const dl = daysLeft(it);
    const w = urgencyWeight(dl);
    score += w;
    uses.push({ productId: ing.productId, dl, w });
  }
  const coverage = r.ingredients.length ? uses.length / r.ingredients.length : 0;
  score += coverage * 2;
  score += r.ingredients.filter(g => !g.optional && inSeason(prod(g.productId)?.name || '')).length * 0.5;
  uses.sort((a, b) => a.dl - b.dl);
  const urgent = uses.some(u => u.dl <= 5);
  return { score: round(score, 1), uses, coverage, urgent, suggested: urgent || uses.length >= 2 };
}
const suggestions = () => data.recipes.map(r => ({ r, s: scoreRecipe(r) })).filter(x => x.s.suggested).sort((a, b) => b.s.score - a.s.score);

/** Bedarf für Rezept × Faktor, abzüglich Vorrat und was schon auf der Liste steht */
function recipeNeeds(r, factor) {
  return r.ingredients.map(ing => {
    const p = prod(ing.productId);
    const have = haveQty(ing.productId, ing.unit);
    if (!ing.qty) {
      // „nach Bedarf“: keine Menge – reicht, wenn irgendwas davon daheim oder auf der Liste ist
      const any = pantryOf(ing.productId).length > 0;
      const listed = data.shopping.some(s => !s.checked && s.productId === ing.productId);
      const buyUnit = COUNT_UNITS.includes(ing.unit) ? ing.unit : 'Pkg';
      return { ing, p, need: 0, have, any, onList: listed ? 1 : 0, buy: any || listed ? 0 : 1, buyUnit, free: true };
    }
    const need = round(ing.qty * factor, 3);
    const onList = data.shopping.filter(s => !s.checked && s.productId === ing.productId && compatible(s.unit, ing.unit))
      .reduce((a, s) => a + fromBase(toBase(s.qty, s.unit), ing.unit), 0);
    let buy = Math.max(0, round(need - have.qty - onList, 3));
    if (COUNT_UNITS.includes(ing.unit) && buy > 0) buy = Math.ceil(buy - 0.001); // keine halben Dosen kaufen
    return { ing, p, need, have, onList: round(onList, 3), buy, buyUnit: ing.unit };
  }).filter(x => x.p);
}
// ---------------------------------------------------------------- Preise
const money = v => v == null || !isFinite(v) ? '' : NF.money(v) + ' ' + (data.settings?.currency || '€');
/** Durchschnittspreis pro Basiseinheit (g, ml, Stk …) aus den letzten Einkäufen */
let _memo = null; // nur während eines Bildaufbaus gültig
function unitPrice(productId) {
  if (_memo) { const k = 'up:' + productId; if (_memo.has(k)) return _memo.get(k); const v = unitPriceRaw(productId); _memo.set(k, v); return v; }
  return unitPriceRaw(productId);
}
function unitPriceRaw(productId) {
  const ps = purchasesOf(productId).filter(x => x.price > 0 && x.qty > 0).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  const ref = prod(productId)?.refPrice;
  // selbst eingetragener Preis zählt, wenn er neuer ist als der letzte Einkauf
  if (ref && ref.price > 0 && ref.qty > 0 && (!ps.length || (ref.at || 0) >= (ps[0].updatedAt || 0)))
    return { base: baseOf(ref.unit), perBase: ref.price / toBase(ref.qty, ref.unit), n: 1, last: ref, manual: true };
  if (!ps.length) return null;
  const base = baseOf(ps[0].unit);
  const same = ps.filter(x => baseOf(x.unit) === base).slice(0, 8);
  const q = same.reduce((a, x) => a + toBase(x.qty, x.unit), 0);
  const v = same.reduce((a, x) => a + x.price, 0);
  return q > 0 ? { base, perBase: v / q, n: same.length, last: ps[0] } : null;
}
function estPrice(productId, qty, unit) {
  const up = unitPrice(productId);
  if (!up) return null;
  if (baseOf(unit) === up.base) return toBase(qty, unit) * up.perBase;
  return null;
}
/** Kosten für ein Rezept × Faktor (anteilig, nur Zutaten mit Menge und bekanntem Preis) */
function recipeCost(r, factor = 1) {
  let total = 0, known = 0, counted = 0;
  for (const g of r.ingredients) {
    if (!g.qty) continue;
    counted++;
    const v = estPrice(g.productId, g.qty * factor, g.unit);
    if (v != null) { total += v; known++; }
  }
  return { total, known, counted };
}
function itemValue(i) {
  const pu = i.purchaseId && purchaseById(i.purchaseId);
  if (pu && pu.price > 0 && compatible(pu.unit, i.unit) && pu.qty > 0) return pu.price * toBase(i.qty, i.unit) / toBase(pu.qty, pu.unit);
  return estPrice(i.productId, i.qty, i.unit);
}
const monthKey = d => d.slice(0, 7);
const shiftMonth = (k, n) => { const d = parseYmd(k + '-01'); d.setMonth(d.getMonth() + n); return ymd(d).slice(0, 7); };
/** Wert von Weggeworfenem: gespeicherter Wert, sonst mit heutigem Preis geschätzt */
function wasteValue(x) {
  if (x.value != null && x.value > 0) return { v: x.value, est: false };
  const e = estPrice(x.productId, x.qty, x.unit);
  return e != null ? { v: e, est: true } : { v: 0, est: false, unknown: true };
}
/** „2,49 €/kg“, „0,99 €/Dose“ */
function priceTag(productId) {
  const up = unitPrice(productId); if (!up) return '';
  if (up.base === 'g') return `${money(up.perBase * 1000)}/kg`;
  if (up.base === 'ml') return `${money(up.perBase * 1000)}/l`;
  return `${money(up.perBase)}/${up.base}`;
}
function setRefPrice(productId, price, qty, unit) {
  const p = prod(productId); if (!p) return;
  if (price == null) delete p.refPrice;
  else p.refPrice = { price, qty: qty || 1, unit, date: today(), at: now() };
  p.updatedAt = now();
}
const priceVal = v => String(v).trim() === '' ? null : Math.max(0, num(v));
const priceStr = v => v == null || !isFinite(v) ? '' : NF.price(round(v, 2));
const numStr = v => NF.num(round(v, 3));

function addToShopping(productId, qty, unit, recipeId) {
  const ex = data.shopping.find(s => !s.checked && s.productId === productId && compatible(s.unit, unit));
  if (ex) {
    ex.qty = round(ex.qty + fromBase(toBase(qty, unit), ex.unit), 3);
    if (recipeId) ex.recipeIds = [...new Set([...(ex.recipeIds || []), recipeId])];
    ex.updatedAt = now();
    return ex;
  }
  const s = { id: uid(), productId, qty, unit, checked: false, recipeIds: recipeId ? [recipeId] : [], createdAt: now(), updatedAt: now() };
  data.shopping.push(s);
  return s;
}
/** Gekocht: Mengen aus dem Vorrat abziehen, das am frühesten Ablaufende zuerst */
function consumeRecipe(r, factor) {
  const log = [];
  for (const ing of r.ingredients) {
    let left = ing.qty * factor;
    const items = pantryOf(ing.productId).filter(i => compatible(i.unit, ing.unit)).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
    for (const it of items) {
      if (left <= 0) break;
      const avail = fromBase(toBase(it.qty, it.unit), ing.unit);
      const take = Math.min(avail, left);
      left -= take;
      const rest = round(avail - take, 3);
      if (rest <= 0.0001) removeRec('pantry', it.id);
      else {
        it.qty = round(fromBase(toBase(rest, ing.unit), it.unit), 3); it.updatedAt = now();
        if (it.opened || it.unit === 'Stk' || prod(it.productId)?.categoryId === 'cat-obst') continue;
        // Dosen, Becher …: nur die angefangene ist offen, die vollen bleiben zu
        const voll = COUNT_UNITS.includes(it.unit) ? Math.floor(it.qty + 1e-6) : 0, teil = round(it.qty - voll, 3);
        if (voll && teil > 0) { it.qty = voll; const offen = { ...it, id: uid(), qty: teil }; setOpened(offen, true); data.pantry.push(offen); }
        else if (!voll) setOpened(it, true);
      }
    }
    if (left < ing.qty * factor) log.push(prod(ing.productId)?.name);
  }
  return log;
}

/** Menge ohne Angabe der Einheit. „1 g Butter“ kauft niemand: bei g und ml gilt die Packungsgröße, sonst der letzte Kauf, sonst „1 Pkg“ */
function mengeOhneEinheit(p, qty) {
  const n = qty || 1;
  if (!/^(g|ml)$/.test(p.unit) || n >= 20) return [n, p.unit];
  if (p.packQty > 0 && p.packUnit && compatible(p.packUnit, p.unit)) return [round(n * p.packQty, 3), p.packUnit];
  const last = p.id && [...purchasesOf(p.id)].filter(x => !compatible(x.unit, p.unit) || toBase(x.qty, x.unit) >= 20).sort((a, b) => b.date.localeCompare(a.date))[0];
  return last && !qty ? [last.qty, last.unit] : [n, 'Pkg'];
}

// Schnelleingabe: "2 l Milch", "Milch 2l", "3x Paprika"
function parseQuick(str) {
  let s = str.trim(), qty = null, unit = null;
  const u = Object.keys(UNIT_ALIASES).sort((a, b) => b.length - a.length).join('|');
  let m = s.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(?:x\\s*)?(${u})?\\.?\\s+(.+)$`, 'i'));
  if (m) { unit = m[2] ? UNIT_ALIASES[m[2].toLowerCase()] : null; qty = menge(m[1], unit); s = m[3]; }
  else {
    m = s.match(new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?)\\s*(${u})?\\.?$`, 'i'));
    if (m) { s = m[1]; unit = m[3] ? UNIT_ALIASES[m[3].toLowerCase()] : null; qty = menge(m[2], unit); }
  }
  // „2 x 500 g Mehl“ → 1000 g Mehl
  if (qty && !unit) {
    const inner = s.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(${u})\\.?\\s+(.+)$`, 'i'));
    if (inner) { unit = UNIT_ALIASES[inner[2].toLowerCase()]; qty = round(qty * menge(inner[1], unit), 3); s = inner[3]; }
  }
  return { name: s.trim(), qty, unit };
}

// ---------------------------------------------------------------- UI-State
const ui = {
  tab: location.hash.slice(1) || 'home',
  pantrySort: 'expiry', pantryQ: '', recipeQ: '',
  quickCat: null, lastUndo: null,
};

function render() {
  const ae = document.activeElement;
  const focusId = ae && ae.id && $('#view').contains(ae) ? ae.id : null;
  const sel = focusId && 'selectionStart' in ae ? [ae.selectionStart, ae.selectionEnd] : null;

  const qi = $('#quick-input'); if (qi) ui.quickText = qi.value;   // Halbfertiges nicht verlieren

  $('#hh-name').textContent = data.name;
  document.body.classList.toggle('home', ui.tab === 'home');
  document.body.dataset.tab = ui.tab;
  _memo = new Map();
  const views = { ausgaben: viewMoney, home: viewKitchen, vorrat: viewPantry, liste: viewList, rezepte: viewRecipes, schrank: viewCabinet, mehr: viewMore };
  if (!views[ui.tab]) ui.tab = 'home';
  try { $('#view').innerHTML = views[ui.tab](); } finally { _memo = null; }
  if (ui.quickText && $('#quick-input')) $('#quick-input').value = ui.quickText;

  if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); if (sel) try { el.setSelectionRange(...sel); } catch (e) { } } }
  if (ui.tab === 'liste') updateQuickInfo();
}

// ---------------------------------------------------------------- Startseite: Küche
function badge(x, y, n, cls = '') {
  return n ? `<g class="bdg ${cls}"><circle cx="${x}" cy="${y}" r="15"/><text x="${x}" y="${y + 1}">${n > 99 ? '99+' : n}</text></g>` : '';
}
function viewKitchen() {
  return `<div class="kitchen">
  <svg viewBox="20 0 760 330" role="img" aria-label="Küche">
    <defs><filter id="pencil" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="3.2"/></filter></defs>

    <g class="spot" data-action="goto" data-tab="liste" role="button" tabindex="0" aria-label="Tür: Einkaufsliste">
      <rect class="bg" x="48" y="106" width="124" height="216" rx="3"/>
      <g filter="url(#pencil)">
        <path class="ln" d="M50 320 L48 108 L170 106 L172 320"/>
        <path class="ln" d="M132 212 C 138 209, 146 209, 156 210 M134 212 l0 6"/>
        <path class="ln thin" d="M50 320 L172 320"/>
      </g>
    </g>

    <g class="spot" data-action="goto" data-tab="vorrat" role="button" tabindex="0" aria-label="Kühlschrank: Vorrat">
      <path class="bg" d="M204 322 L204 90 L236 64 L352 64 L352 296 L322 322 Z"/>
      <g filter="url(#pencil)">
        <path class="ln" d="M205 320 L204 92 C 240 88, 290 89, 321 91 L322 320 Z"/>
        <path class="ln" d="M204 92 L234 65 L350 64 L321 91 M350 64 L352 294 L322 320"/>
        <path class="ln" d="M206 164 C 240 166, 290 165, 321 162"/>
        <path class="ln" d="M292 130 L312 129 M288 236 L310 235"/>
      </g>
    </g>

    <g class="spot" data-action="goto" data-tab="rezepte" role="button" tabindex="0" aria-label="Herd: Rezepte">
      <path class="bg" d="M344 322 L344 200 L370 180 L526 180 L526 302 L500 322 Z M396 146 L416 120 L494 120 L520 146 Z"/>
      <g filter="url(#pencil)">
        <path class="ln" d="M444 18 L442 120 M472 18 L470 120"/>
        <path class="ln" d="M396 146 L416 121 L494 120 L520 146 Z"/>
        <path class="ln" d="M346 320 L345 201 L500 199 L501 320 Z"/>
        <path class="ln" d="M345 201 L371 182 L526 181 L500 199 M526 181 L527 300 L501 320"/>
        <ellipse class="ln" cx="402" cy="191" rx="15" ry="6"/><ellipse class="ln thin" cx="402" cy="191" rx="6" ry="2.4"/>
        <ellipse class="ln" cx="470" cy="190" rx="15" ry="6"/><ellipse class="ln thin" cx="470" cy="190" rx="6" ry="2.4"/>
        <circle class="ln thin" cx="390" cy="216" r="5"/><circle class="ln thin" cx="414" cy="216" r="5"/><circle class="ln thin" cx="438" cy="216" r="5"/>
        <path class="ln" d="M374 232 L472 231 L471 308 L375 309 Z"/>
        <path class="ln thin" d="M398 256 q8 -6 16 0 t16 0 t16 0 M398 274 q8 -6 16 0 t16 0 t16 0 M398 292 q8 -6 16 0 t16 0 t16 0"/>
      </g>
    </g>

    <g class="spot" data-action="goto" data-tab="schrank" role="button" tabindex="0" aria-label="Schrank: Haushaltssachen">
      <path class="bg" d="M538 322 L538 110 L562 90 L748 90 L748 300 L720 322 Z"/>
      <g filter="url(#pencil)">
        <path class="ln" d="M540 320 L538 111 C 600 108, 670 109, 720 110 L721 320 Z"/>
        <path class="ln" d="M538 111 L561 92 L746 91 L720 110 M746 91 L748 298 L721 320"/>
        <path class="ln thin" d="M556 152 C 610 150, 660 151, 704 152 M556 196 C 610 194, 660 195, 704 196 M556 240 C 610 239, 660 240, 704 239 M556 282 C 610 281, 660 282, 704 280"/>
        <path class="ln" d="M620 131 L640 131 M620 174 L640 174 M620 218 L640 218 M620 262 L640 262"/>
      </g>
    </g>
  </svg>
</div>`;
}

// ---------------------------------------------------------------- Ansicht: Schrank (Haushaltssachen)
function hhStock() {
  return data.products.filter(p => p.categoryId === 'cat-haushalt')
    .map(p => ({ p, have: haveQty(p.id, p.unit).qty, onList: data.shopping.some(s => !s.checked && s.productId === p.id) }))
    .sort((a, b) => a.have - b.have || a.p.name.localeCompare(b.p.name));
}
function viewCabinet() {
  const list = hhStock();
  const rows = list.map(({ p, have, onList }) => `<div class="item stock ${have <= 0 ? 'empty-s' : have <= 1 ? 'low' : ''}" style="cursor:default">
      <div class="emoji">${esc(cat(p.categoryId).emoji)}</div>
      <div class="grow"><div class="item-name">${esc(p.name)}</div><div class="item-meta">${onList ? 'auf der Liste' : have <= 0 ? 'leer – nachkaufen?' : have <= 1 ? 'nur noch 1' : 'genug da'}</div></div>
      <button class="mini" data-action="hh-dec" data-id="${p.id}" aria-label="Eins weniger">−</button>
      <div class="qty">${round(have, 2).toLocaleString('de-AT')}<small>${esc(p.unit)}</small></div>
      <button class="mini" data-action="hh-inc" data-id="${p.id}" aria-label="Eins mehr">+</button>
      <button class="mini" data-action="hh-buy" data-id="${p.id}" aria-label="Auf die Einkaufsliste" ${onList ? 'style="opacity:.4"' : ''}>🛒</button>
    </div>`).join('');
  return `<div class="view-head"><div><h1>Haushalt</h1></div></div>
    ${list.length ? `<div class="stack">${rows}</div>` : `<div class="empty card"><span class="big">🧻</span>Noch nichts im Schrank.<br>Füg mit <b>+</b> Sachen wie Klopapier oder Spülmittel hinzu.</div>`}
    <button class="fab" data-action="pantry-add" data-cat="cat-haushalt" aria-label="Haushaltssache hinzufügen">+</button>`;
}

// ---------------------------------------------------------------- Ansicht: Vorrat
function itemRow(i) {
  const p = prod(i.productId) || { name: '?', categoryId: 'cat-sonst' };
  const dl = daysLeft(i), lv = level(dl), lab = daysLabel(dl);
  const age = daysBetween(i.addedAt, today());
  return `<div class="item lvl-${lv}" data-action="pantry-edit" data-id="${i.id}">
    <div class="emoji">${esc(cat(p.categoryId).emoji)}</div>
    <div class="grow">
      <div class="item-name">${esc(p.name)}${i.opened ? '<span class="tag opened">offen</span>' : ''}</div>
      <div class="item-meta">${fmtQty(i.qty, i.unit)}${(() => { const v = itemValue(i); return v != null ? ` · ≈ ${money(v)}` : ''; })()} · ${age === 0 ? 'heute gekauft' : age === 1 ? 'seit gestern' : `seit ${age} Tagen`} · bis ${fmtDate(i.expiresAt)}</div>
      <div class="fresh"><span style="width:${freshPct(i)}%"></span></div>
    </div>
    <div class="days"><b>${lab.big}</b><small>${lab.small}</small></div>
  </div>`;
}
function viewPantry() {
  const q = norm(ui.pantryQ);
  const food = data.pantry.filter(i => !isHH(i));
  let items = food.filter(i => !q || norm(prod(i.productId)?.name).includes(q));
  const urgent = urgentItems();
  const soon = food.filter(i => { const d = daysLeft(i); return d > warnDays() && d <= 5; }).length;
  let body = '';
  if (!food.length) {
    body = `<div class="empty card"><span class="big">🧺</span>Dein Vorrat ist leer.<br>Hak Sachen auf der Einkaufsliste ab oder füg sie mit <b>+</b> hinzu.</div>`;
  } else if (ui.pantrySort === 'expiry') {
    items.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
    body = `<div class="stack">${items.map(itemRow).join('')}</div>`;
  } else {
    body = sortedCats().map(c => {
      const its = items.filter(i => prod(i.productId)?.categoryId === c.id).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
      if (!its.length) return '';
      return `<div class="cat-head">${esc(c.emoji)} ${esc(c.name)} <span class="muted">· ${its.length}</span></div><div class="stack">${its.map(itemRow).join('')}</div>`;
    }).join('');
  }
  const alert = urgent.length && !q ? `<div class="alert">
      <h2>🔥 Muss bald weg</h2>
      <div class="chips">${urgent.map(i => { const dl = daysLeft(i); return `<span class="chip">${esc(prod(i.productId)?.name)} · <b>${dl < 0 ? 'abgelaufen' : dl === 0 ? 'heute' : dl === 1 ? 'morgen' : dl + ' T.'}</b></span>`; }).join('')}</div>
      <button class="btn small primary" style="margin-top:12px" data-action="goto" data-tab="rezepte">Rezeptideen ansehen →</button>
    </div>` : '';
  return `<div class="view-head"><div><h1>Vorrat</h1><p>${food.length} Sachen daheim${urgent.length ? ` · <b style="color:var(--red)">${urgent.length} dringend</b>` : ''}${soon ? ` · ${soon} bald` : ''}</p></div></div>
    ${alert}
    <div class="row" style="margin:12px 0">
      <div class="search grow"><input class="input" id="pantry-q" placeholder="Suchen…" value="${esc(ui.pantryQ)}" data-input="pantry-q"></div>
      <div class="seg"><button class="${ui.pantrySort === 'expiry' ? 'on' : ''}" data-action="pantry-sort" data-v="expiry">Ablauf</button><button class="${ui.pantrySort === 'cat' ? 'on' : ''}" data-action="pantry-sort" data-v="cat">Kategorie</button></div>
    </div>
    ${body}
    <button class="fab" data-action="pantry-add" aria-label="Zum Vorrat hinzufügen">+</button>`;
}

// ---------------------------------------------------------------- Ansicht: Einkaufsliste
function listRow(s) {
  const p = prod(s.productId) || { name: '?' };
  const have = haveQty(s.productId, s.unit);
  const recs = (s.recipeIds || []).map(id => data.recipes.find(r => r.id === id)).filter(Boolean);
  const meta = [
    recs.length ? recs.map(r => `<span class="tag rec">${esc(r.emoji || '🍽')} ${esc(r.name)}</span>`).join('') : '',
    !s.checked && (have.qty > 0 || have.other.length) ? `daheim: ${[have.qty > 0 ? fmtQty(have.qty, s.unit) : '', ...have.other].filter(Boolean).join(', ')}` : '',
    '',
  ].filter(Boolean).join(' ');
  return `<div class="li ${s.checked ? 'done' : ''}">
    <button class="check" data-action="toggle-check" data-id="${s.id}" aria-label="Abhaken"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
    <div class="li-body" data-action="list-edit" data-id="${s.id}">
      <div class="li-name">${esc(p.name)}${s.auto && !s.checked ? ' <span class="ico" title="Automatisch – ist aus">↻</span>' : ''}${!s.checked && inSeason(p.name) ? ' <span class="ico" title="Saison">🌱</span>' : ''}</div>
      ${meta ? `<div class="li-meta">${meta}</div>` : ''}
    </div>
    ${s.checked ? priceField(s) : `<div class="li-qty" data-action="list-edit" data-id="${s.id}" style="cursor:pointer">${fmtQty(s.qty, s.unit)}${(() => { const e = estPrice(s.productId, s.qty, s.unit); return e != null ? `<small class="est">≈ ${money(e)}</small>` : `<small class="est">Preis?</small>`; })()}</div>`}
  </div>`;
}
function priceField(s) {
  const pu = { price: s.price ?? (s.purchaseId && purchaseById(s.purchaseId)?.price) };
  const e = estPrice(s.productId, s.qty, s.unit);
  return `<div class="price-in"><span class="li-qty">${fmtQty(s.qty, s.unit)}</span><label><input inputmode="decimal" enterkeyhint="done" aria-label="Preis" placeholder="${e != null ? round(e, 2).toLocaleString('de-AT') : 'Preis'}" value="${pu && pu.price ? round(pu.price, 2).toLocaleString('de-AT') : ''}" data-change="price" data-id="${s.id}"><i>${esc(data.settings?.currency || '€')}</i></label></div>`;
}
function suggCard({ r, s }) {
  const uses = s.uses.slice(0, 3).map(u => {
    const n = esc(prod(u.productId)?.name);
    if (u.dl <= warnDays()) return `<span class="hot">${n} (${u.dl < 0 ? 'abgel.' : u.dl === 0 ? 'heute' : u.dl + ' T.'})</span>`;
    return `<b>${n}</b>`;
  }).join(', ');
  return `<div class="card sugg" data-action="recipe-open" data-id="${r.id}">
    <div class="sugg-top"><div class="emoji">${esc(r.emoji || '🍽')}</div><div class="grow"><div class="recipe-name">${esc(r.name)}</div><small>${s.uses.length}/${r.ingredients.length} daheim</small></div></div>
    <div class="uses">nutzt ${uses}${s.uses.length > 3 ? ' …' : ''}</div>
    <button class="btn small primary" data-action="recipe-open" data-id="${r.id}">→</button>
  </div>`;
}
function viewList() {
  const open = data.shopping.filter(s => !s.checked);
  const done = data.shopping.filter(s => s.checked).sort((a, b) => (b.checkedAt || 0) - (a.checkedAt || 0));
  const sugg = suggestions().slice(0, 6);
  const groups = shopCats().map(c => {
    const its = open.filter(s => (prod(s.productId)?.categoryId || 'cat-sonst') === c.id).sort((a, b) => (prod(a.productId)?.name || '').localeCompare(prod(b.productId)?.name || ''));
    if (!its.length) return '';
    return `<div class="cat-head">${esc(c.emoji)} ${esc(c.name)}</div><div class="stack">${its.map(listRow).join('')}</div>`;
  }).join('');
  const ests = open.map(s => estPrice(s.productId, s.qty, s.unit));
  const estSum = ests.reduce((a, v) => a + (v || 0), 0), unknown = ests.filter(v => v == null).length;
  const paid = done.reduce((a, s) => a + (s.price || 0), 0);
  return `<div class="view-head"><div><h1>Einkauf</h1><p>${open.length ? `${open.length} offen` : 'Alles erledigt'}${open.length && estSum > 0 ? ` · ≈ ${money(estSum)}${unknown ? ` <span class="muted">(+${unknown} ohne Preis)</span>` : ''}` : ''}${done.length ? ` · ${done.length} im Wagen` : ''}</p></div><button class="icon-round" data-action="receipt" aria-label="Kassenbon scannen" title="Kassenbon">🧾</button></div>
    <div class="card quick">
      <form class="quick-row" data-form="quick-add" autocomplete="off">
        <input class="input grow" id="quick-input" list="dl-products" placeholder="Was brauchst du?" data-input="quick">
        <button type="button" class="scan-btn" data-action="scan" data-ctx="list" aria-label="Barcode scannen">${SCAN_ICON}</button>
        <button class="btn primary" type="submit">+</button>
      </form>
      <div class="quick-info" id="quick-info"></div>
    </div>
    ${productDatalist()}
    ${sugg.length ? `<div class="section-title"><span>💡 Passt zum Vorrat</span><button class="btn ghost small" data-action="goto" data-tab="rezepte">alle</button></div><div class="sugg-strip">${sugg.map(suggCard).join('')}</div>` : ''}
    ${open.length ? groups : done.length ? '' : `<div class="empty"><span class="big">🛒</span>Die Liste ist leer.<br>Tipp oben etwas ein oder wähle ein Rezept.</div>`}
    ${done.length ? `<div class="section-title"><span>🛒 Im Wagen${paid > 0 ? ` · ${money(paid)}` : ''}</span></div><div class="stack">${done.map(listRow).join('')}</div>
    <div class="cart-actions"><button class="btn" data-action="receipt" aria-label="Kassenbon scannen">🧾 Bon</button><button class="btn primary" data-action="cart-to-pantry">✓ In den Vorrat</button></div>` : ''}`;
}
function productDatalist() {
  return `<datalist id="dl-products">${[...data.products].sort((a, b) => a.name.localeCompare(b.name)).map(p => `<option value="${esc(p.name)}">`).join('')}</datalist>`;
}
function updateQuickInfo() {
  const el = $('#quick-info'), inp = $('#quick-input');
  if (!el || !inp) return;
  const { name, qty, unit } = parseQuick(inp.value);
  if (!name) { el.innerHTML = ''; return; }
  const p = prodByName(name);
  if (p) {
    const c = cat(p.categoryId), have = haveQty(p.id, unit || p.unit);
    el.innerHTML = `${esc(c.emoji)} ${esc(c.name)} · <b>${fmtQty(...(unit ? [qty || 1, unit] : mengeOhneEinheit(p, qty)))}</b>${have.qty > 0 ? ` · <span class="muted">daheim: ${fmtQty(have.qty, unit || p.unit)}</span>` : ''}`;
  } else {
    if (!ui.quickCat || ui.quickCatFor !== norm(name)) { ui.quickCat = guessCat(name); ui.quickCatFor = norm(name); }
    el.innerHTML = `<div class="muted" style="margin-bottom:8px">Neu: <b style="color:var(--ink)">${esc(name)}</b> ${qty ? '· ' + fmtQty(...(unit ? [qty, unit] : mengeOhneEinheit({ unit: guessUnit(name, ui.quickCat) }, qty))) : ''} – Kategorie?</div>
      <div class="chips">${sortedCats().map(c => `<button type="button" class="chip ${c.id === ui.quickCat ? 'on' : ''}" data-action="quick-cat" data-id="${c.id}">${esc(c.emoji)} ${esc(c.name)}</button>`).join('')}</div>
      <div class="hint">Haltbarkeit danach: ${cat(ui.quickCat).shelfDays} Tage (änderbar unter Mehr → Artikel)</div>`;
  }
}

// ---------------------------------------------------------------- Ansicht: Rezepte
function recipeCard(r, s) {
  const chips = s.uses.map(u => {
    const cls = u.dl <= warnDays() ? 'hot' : u.dl <= 5 ? 'warm' : '';
    return `<span class="mchip ${cls}">${esc(prod(u.productId)?.name)}</span>`;
  }).join('');
  const ok = canCook(r);
  return `<div class="card recipe" data-action="recipe-open" data-id="${r.id}">
    <div class="emoji">${esc(r.emoji || '🍽')}${ok ? '<i class="okb" title="Alles daheim">✓</i>' : ''}</div>
    <div class="grow"><div class="recipe-name">${esc(r.name)}${recipeSeasonal(r) ? ' <span class="ico" title="Saison">🌱</span>' : ''}</div>
      <small>${s.uses.length}/${r.ingredients.filter(g => !g.optional).length} daheim</small>
      ${chips ? `<div class="match">${chips}</div>` : ''}
    </div>
  </div>`;
}
function viewRecipes() {
  const q = norm(ui.recipeQ);
  const all = data.recipes.map(r => ({ r, s: scoreRecipe(r) })).filter(x => !q || norm(x.r.name).includes(q) || x.r.ingredients.some(i => norm(prod(i.productId)?.name).includes(q)));
  const ready = all.filter(x => canCook(x.r)).sort((a, b) => b.s.score - a.s.score);
  const sugg = all.filter(x => x.s.suggested && !canCook(x.r)).sort((a, b) => b.s.score - a.s.score);
  const rest = all.filter(x => !x.s.suggested && !canCook(x.r)).sort((a, b) => a.r.name.localeCompare(b.r.name));
  return `<div class="view-head"><div><h1>Rezepte</h1></div><div class="row"><button class="icon-round" data-action="season" aria-label="Saisonkalender" title="Saison">🌱</button><button class="icon-round primary" data-action="recipe-new" aria-label="Neues Rezept">+</button></div></div>
    ${weekStrip()}
    <div class="search" style="margin-bottom:6px"><input class="input" id="recipe-q" placeholder="Suchen…" value="${esc(ui.recipeQ)}" data-input="recipe-q"></div>
    ${ready.length ? `<div class="section-title"><span>✓ Alles daheim</span></div><div class="stack">${ready.map(x => recipeCard(x.r, x.s)).join('')}</div>` : ''}
    ${sugg.length ? `<div class="section-title"><span>💡 Passt zum Vorrat</span></div><div class="stack">${sugg.map(x => recipeCard(x.r, x.s)).join('')}</div>` : ''}
    ${rest.length ? `<div class="section-title"><span>${sugg.length || ready.length ? 'Weitere' : 'Alle'}</span></div><div class="stack">${rest.map(x => recipeCard(x.r, x.s)).join('')}</div>` : ''}
    ${!data.recipes.length ? `<div class="empty"><span class="big">📖</span>Noch keine Rezepte.<br>Leg deine Lieblingsgerichte an – dann schlag ich sie dir passend zum Vorrat vor.</div>` : ''}`;
}

// ---------------------------------------------------------------- Wochenplan
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const planDays = () => Array.from({ length: 7 }, (_, k) => addDays(today(), k));
const planOn = d => data.plan.filter(x => x.date === d && data.recipes.some(r => r.id === x.recipeId));
function weekStrip() {
  const days = planDays();
  const any = days.some(d => planOn(d).length);
  return `<div class="week card">
    ${days.map((d, k) => { const ps = planOn(d); const dt = parseYmd(d);
      return `<button class="wday ${ps.length ? 'has' : ''} ${k === 0 ? 'today' : ''}" data-action="plan-day" data-d="${d}" aria-label="${dt.toLocaleDateString('de-AT', { weekday: 'long' })}">
        <small>${k === 0 ? 'Heute' : WD[dt.getDay()]}</small><span class="wemo">${ps.length ? ps.map(x => esc(data.recipes.find(r => r.id === x.recipeId)?.emoji || '🍽')).slice(0, 2).join('') : '<i>+</i>'}</span></button>`; }).join('')}
    <div class="wact"><button class="icon-round" data-action="plan-auto" aria-label="Woche automatisch füllen" title="Automatisch füllen">✨</button>${any ? `<button class="icon-round primary" data-action="plan-shop" aria-label="Alles für die Woche auf die Liste" title="Woche einkaufen">🛒</button>` : ''}</div>
  </div>`;
}
function sheetPlanDay(d) {
  const ps = planOn(d), dt = parseYmd(d);
  const title = d === today() ? 'Heute' : dt.toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'short' });
  const list = data.recipes.map(r => ({ r, s: scoreRecipe(r), ok: canCook(r) })).sort((a, b) => (b.ok - a.ok) || b.s.score - a.s.score);
  openSheet(`<div class="sheet-head"><h2>${title}</h2></div>
    ${ps.length ? `<div class="stack" style="margin-bottom:16px">${ps.map(x => { const r = data.recipes.find(y => y.id === x.recipeId); return `<div class="card plan-row"><span class="emoji">${esc(r.emoji || '🍽')}</span><b class="grow">${esc(r.name)}</b>
      <div class="stepper small-stepper"><button data-action="plan-factor" data-id="${x.id}" data-d="-1">−</button><output>×${round(x.factor || 1, 2).toLocaleString('de-AT')}</output><button data-action="plan-factor" data-id="${x.id}" data-d="1">+</button></div>
      <button class="icon-round" data-action="plan-open" data-id="${x.id}" aria-label="Öffnen">→</button><button class="icon-round" data-action="plan-del" data-id="${x.id}" aria-label="Entfernen">✕</button></div>`; }).join('')}</div>` : ''}
    <div class="pick">${list.map(({ r, ok }) => `<button class="pick-r" data-action="plan-set" data-d="${d}" data-id="${r.id}"><span>${esc(r.emoji || '🍽')}${ok ? '<i class="okb">✓</i>' : ''}</span><small>${esc(r.name)}</small></button>`).join('')}</div>`);
}
/** Alles, was für die geplanten Rezepte der Woche fehlt – Vorrat wird nur einmal verteilt */
function planNeeds() {
  const stock = {}, buys = {}, freeDone = new Set();
  const key = (pid, u) => pid + '|' + baseOf(u);
  const avail = (pid, u) => {
    const k = key(pid, u);
    if (!(k in stock)) {
      const h = pantryOf(pid).filter(i => compatible(i.unit, u)).reduce((a, i) => a + toBase(i.qty, i.unit), 0);
      const l = data.shopping.filter(x => !x.checked && x.productId === pid && compatible(x.unit, u)).reduce((a, x) => a + toBase(x.qty, x.unit), 0);
      stock[k] = h + l;
    }
    return k;
  };
  const days = planDays();
  for (const x of data.plan.filter(x => days.includes(x.date)).sort((a, b) => a.date.localeCompare(b.date))) {
    const r = data.recipes.find(y => y.id === x.recipeId); if (!r) continue;
    for (const g of r.ingredients) {
      if (g.optional) continue;
      if (!g.qty) {
        if (freeDone.has(g.productId) || data.pantry.some(i => i.productId === g.productId) || data.shopping.some(s => !s.checked && s.productId === g.productId)) continue;
        freeDone.add(g.productId);
        const u = COUNT_UNITS.includes(g.unit) ? g.unit : 'Pkg';
        buys[g.productId + '|' + u] = { pid: g.productId, unit: u, base: 1, rid: r.id };
        continue;
      }
      const k = avail(g.productId, g.unit);
      const need = toBase(g.qty * (x.factor || 1), g.unit);
      const use = Math.min(stock[k], need);
      stock[k] -= use;
      if (need - use > 1e-9) { buys[k] = buys[k] || { pid: g.productId, unit: g.unit, base: 0, rid: r.id }; buys[k].base += need - use; }
    }
  }
  return Object.values(buys).map(b => { let q = COUNT_UNITS.includes(b.unit) ? b.base : fromBase(b.base, b.unit); if (COUNT_UNITS.includes(b.unit)) q = Math.ceil(q - 1e-6); return { ...b, qty: round(q, 3) }; });
}

// ---------------------------------------------------------------- Saisonkalender Österreich (Freiland/Ernte)
const SEASON = {
  spargel: [4, 5, 6], bärlauch: [3, 4], rhabarber: [4, 5, 6], erdbeer: [5, 6, 7], kirsch: [6, 7], marille: [7, 8], aprikose: [7, 8], himbeer: [6, 7, 8, 9], heidelbeer: [7, 8], ribisel: [6, 7, 8],
  zwetschke: [8, 9, 10], pflaume: [8, 9, 10], apfel: [8, 9, 10, 11], äpfel: [8, 9, 10, 11], birne: [8, 9, 10, 11], traube: [9, 10], holunder: [8, 9], quitte: [9, 10, 11],
  tomate: [7, 8, 9, 10], paradeis: [7, 8, 9, 10], gurke: [6, 7, 8, 9], paprika: [7, 8, 9, 10], zucchini: [6, 7, 8, 9], melanzani: [7, 8, 9], aubergine: [7, 8, 9], fisole: [7, 8, 9], erbse: [6, 7], mais: [8, 9],
  salat: [5, 6, 7, 8, 9, 10], rucola: [5, 6, 7, 8, 9, 10], radieschen: [4, 5, 6, 7, 8, 9], kohlrabi: [5, 6, 7, 8, 9, 10], brokkoli: [6, 7, 8, 9, 10], karfiol: [6, 7, 8, 9, 10], blumenkohl: [6, 7, 8, 9, 10],
  spinat: [3, 4, 5, 9, 10, 11], mangold: [6, 7, 8, 9, 10], fenchel: [6, 7, 8, 9, 10], kraut: [7, 8, 9, 10, 11], rotkohl: [8, 9, 10, 11], rotkraut: [8, 9, 10, 11],
  kohlsprosse: [10, 11, 12, 1, 2], rosenkohl: [10, 11, 12, 1, 2], grünkohl: [11, 12, 1, 2], chinakohl: [9, 10, 11, 12], lauch: [8, 9, 10, 11, 12, 1, 2, 3], porree: [8, 9, 10, 11, 12, 1, 2, 3],
  kürbis: [8, 9, 10, 11, 12], karotte: [6, 7, 8, 9, 10, 11], möhre: [6, 7, 8, 9, 10, 11], 'rote rübe': [7, 8, 9, 10, 11], 'rote bete': [7, 8, 9, 10, 11],
  sellerie: [8, 9, 10, 11], pastinake: [10, 11, 12, 1, 2, 3], schwarzwurzel: [10, 11, 12, 1, 2, 3], kartoffel: [6, 7, 8, 9, 10], erdäpfel: [6, 7, 8, 9, 10],
  zwiebel: [7, 8, 9, 10], knoblauch: [7, 8, 9], vogerlsalat: [10, 11, 12, 1, 2, 3], feldsalat: [10, 11, 12, 1, 2, 3], radicchio: [9, 10, 11, 12], kren: [10, 11, 12, 1, 2, 3], meerrettich: [10, 11, 12, 1, 2, 3],
  eierschwammerl: [6, 7, 8, 9], pfifferling: [6, 7, 8, 9], steinpilz: [7, 8, 9, 10], petersilie: [5, 6, 7, 8, 9, 10], schnittlauch: [4, 5, 6, 7, 8, 9, 10], basilikum: [6, 7, 8, 9], frühlingszwiebel: [5, 6, 7, 8, 9, 10], topinambur: [10, 11, 12, 1, 2, 3],
};
const SEASON_NAMES = { kraut: 'Kraut', 'rote rübe': 'Rote Rüben', kohlsprosse: 'Kohlsprossen', eierschwammerl: 'Eierschwammerl', paradeis: 'Paradeiser', fisole: 'Fisolen', erdäpfel: 'Erdäpfel', kren: 'Kren' };
const SEASON_SHOW = ['spargel', 'bärlauch', 'rhabarber', 'erdbeer', 'kirsch', 'marille', 'himbeer', 'heidelbeer', 'zwetschke', 'apfel', 'birne', 'traube', 'quitte', 'tomate', 'gurke', 'paprika', 'zucchini', 'melanzani', 'fisole', 'erbse', 'mais', 'salat', 'radieschen', 'kohlrabi', 'brokkoli', 'karfiol', 'spinat', 'mangold', 'fenchel', 'kraut', 'rotkraut', 'kohlsprosse', 'grünkohl', 'chinakohl', 'lauch', 'kürbis', 'karotte', 'rote rübe', 'sellerie', 'pastinake', 'schwarzwurzel', 'kartoffel', 'zwiebel', 'knoblauch', 'vogerlsalat', 'radicchio', 'kren', 'eierschwammerl', 'steinpilz', 'topinambur'];
const _sk = new Map();
const seasonKey = name => { const n = norm(name); if (_sk.has(n)) return _sk.get(n); const k = Object.keys(SEASON).filter(k => n.includes(k)).sort((a, b) => b.length - a.length)[0] || null; _sk.set(n, k); return k; };
function inSeason(name, month = new Date().getMonth() + 1) {
  if (/tk|tiefkühl|dose|passiert|pulver|flocken|soße|sauce|öl|getrocknet|rest\)/i.test(name)) return false;
  const k = seasonKey(name); return k ? SEASON[k].includes(month) : false;
}
const recipeSeasonal = r => r.ingredients.some(g => !g.optional && inSeason(prod(g.productId)?.name || ''));
function sheetSeason() {
  const m = new Date().getMonth() + 1, next = m % 12 + 1;
  const label = k => SEASON_NAMES[k] || (k.charAt(0).toUpperCase() + k.slice(1)).replace(/(beer|rübe)$/, '$1en').replace(/^(Erdbeer|Himbeer|Heidelbeer)en$/, '$1en');
  const now_ = SEASON_SHOW.filter(k => SEASON[k].includes(m));
  const soon = SEASON_SHOW.filter(k => SEASON[k].includes(next) && !SEASON[k].includes(m));
  const ending = now_.filter(k => !SEASON[k].includes(next));
  const mn = mo => new Date(2000, mo - 1, 1).toLocaleDateString('de-AT', { month: 'long' });
  openSheet(`<div class="sheet-head"><span class="emoji">🌱</span><h2>${mn(m)}</h2></div>
    <div class="chips">${now_.map(k => `<span class="chip ${ending.includes(k) ? 'fade' : ''}">${esc(label(k))}</span>`).join('')}</div>
    ${soon.length ? `<div class="section-title"><span>Ab ${mn(next)}</span></div><div class="chips">${soon.map(k => `<span class="chip">${esc(label(k))}</span>`).join('')}</div>` : ''}
    <p class="hint" style="margin-top:16px">🇦🇹 Ernte</p>`);
}

// ---------------------------------------------------------------- Barcode-Scanner (Open Food Facts)
const OFF_CATS = [
  [/en:(milks|fresh-milks|eggs)\b/, 'cat-frisch'], [/en:(cheeses|yogurts|butters|creams|dairy-desserts|dairies)\b/, 'cat-milch'],
  [/en:(meats|fishes|poultry|sausages|hams|seafood)\b/, 'cat-fleisch'], [/en:frozen-foods\b/, 'cat-tk'], [/en:(canned-foods|canned-vegetables|canned-fruits)\b/, 'cat-konserve'],
  [/en:(breads|viennoiseries|tortillas|wraps)\b/, 'cat-brot'], [/en:(pastas|rices|cereals-and-their-products|flours|dried-products|legumes|nuts|breakfast-cereals|sugars)\b/, 'cat-trocken'],
  [/en:(condiments|sauces|spices|oils|vinegars|spreads|honeys|jams)\b/, 'cat-gewuerz'], [/en:(beverages|waters|juices|sodas|coffees|teas|beers|wines)\b/, 'cat-getraenk'],
  [/en:(fruits|vegetables|fresh-vegetables|fresh-fruits)\b/, 'cat-obst'],
];
function loadZXing() {
  if (window.ZXing) return Promise.resolve();
  return new Promise((ok, fail) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js'; sc.onload = ok; sc.onerror = fail; document.head.appendChild(sc); });
}
const scan = { reader: null, ctx: null };
async function openScanner(ctx) {
  scan.ctx = ctx;
  const el = document.createElement('div'); el.className = 'scanner'; el.id = 'scanner';
  el.innerHTML = `<video playsinline muted></video><div class="scan-frame"></div><button class="cook-x scan-x" data-action="scan-close" aria-label="Schließen">✕</button><div class="scan-msg" id="scan-msg"></div>`;
  document.body.appendChild(el);
  try {
    await loadZXing();
    scan.reader = new ZXing.BrowserMultiFormatReader();
    await scan.reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, $('video', el), (res) => {
      if (res && scan.reader) { const code = res.getText(); closeScanner(); if (navigator.vibrate) navigator.vibrate(30); handleBarcode(code, ctx); }
    });
  } catch (e) { $('#scan-msg').textContent = '📷 ✕'; setTimeout(closeScanner, 1500); }
}
function closeScanner() { try { scan.reader?.reset(); } catch (e) { } scan.reader = null; $('#scanner')?.remove(); }
async function lookupBarcode(code) {
  const local = data.products.find(p => p.barcode === code);
  if (local) return { p: local };
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_de,generic_name_de,brands,quantity,categories_tags`);
    const j = await r.json();
    if (j.status !== 1 || !j.product) return null;
    const pr = j.product;
    const name = (pr.product_name_de || pr.generic_name_de || pr.product_name || '').trim();
    if (!name) return null;
    const tags = (pr.categories_tags || []).join(' ');
    const catId = (OFF_CATS.find(([re]) => re.test(tags)) || [])[1] || guessCat(name);
    const q = parseQuick((pr.quantity || '').replace(/(\d)\s*(g|kg|ml|l|cl)\b/i, '$1 $2') + ' x');
    let qty = q.qty, unit = q.unit;
    if (/cl/i.test(pr.quantity || '')) { qty = (qty || 0) * 10; unit = 'ml'; }
    return { name, catId, qty, unit };
  } catch (e) { return null; }
}
async function handleBarcode(code, ctx) {
  toast('🔍 …');
  let hit = await lookupBarcode(code);
  let p = hit?.p;
  if (!p) {
    const name = hit?.name || await askText('?', '');
    if (!name) return;
    p = prodByName(name) || ensureProduct(name, hit?.catId, COUNT_UNITS.includes(hit?.unit) ? hit.unit : 'Stk');
  }
  p.barcode = code; p.updatedAt = now();
  if (hit?.qty && hit?.unit && !p.packQty) { p.packQty = hit.qty; p.packUnit = hit.unit; }
  if (ctx === 'pantry') {
    commit(p);
    sheetPantryAdd(p.categoryId);
    const f = $('.sheet form'); f.name.value = p.name; updatePantryAddForm(f);
    if (p.packQty) { f.qty.value = p.packQty; f.unit.value = p.packUnit; }
  } else {
    const s = addToShopping(p.id, ...mengeOhneEinheit(p));
    commit(s, p);
    toast(`${esc(cat(p.categoryId).emoji)} ${esc(p.name)}`);
  }
}
const SCAN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2"/><path d="M8 8v8M11 8v8M13.5 8v8M16 8v8"/></svg>';

// ---------------------------------------------------------------- Kassenbon scannen
// Foto → Texterkennung (Tesseract, läuft im Browser) → Positionen mit Preis → Abgleich mit Wagen & Artikeln
function parseReceipt(text) {
  const P = '(-?\\d{1,4}[.,]\\d{2})';
  const PRICE = new RegExp(P + '\\s*(?:[A-H]|\\*|EUR|€)?(?:\\s+[^\\sA-Za-zÄÖÜäöüß0-9]{1,2}|\\s+[A-Z]{2}|\\s+\\d)?\\s*$', 'i');
  const PRICE_ONLY = new RegExp('^(?:[A-H]\\s+)?' + P + '\\s*(?:[A-H]|\\*)?$', 'i');
  const SKIP = /^(zwischensumme|bar\b|bankomat|karte(?![a-zäöüß])|karten(?:zahlung|nr|nummer|typ|inhaber|beleg)|kredit|maestro|visa|mastercard|debit|rückgeld|retour|gegeben|mwst|ust(?![a-zäöüß])|netto|brutto|steuer|uid|atu\s?\d|filiale|kassa|kasse|bon\b|beleg|datum|uhrzeit|zeit\b|danke|tel\b|www|zahlung|betrag|anzahl|artikel\b|treuepunkte|ihr vorteil|sie sparen|kundenbeleg|trace|terminal|pos-info|as-|capt(?:ure|ured)?\b|contactless|vu-nr|nr\.)/i;
  // Plus-Beträge nur bei eindeutigen Wörtern abziehen: „MinusL Milch“ und „Tomaten Aktion“ sind Artikel
  const ABZUG = /rabatt|nachlass|bonus|gutschein|ersparnis|korrektur|preisred|^\W*(?:aktion|minus)[^a-zäöüß]*$/i;
  let lines = String(text).split('\n').map(l => l.replace(/[|]/g, ' ').replace(/(\d)\s+([.,])\s*(\d)/g, '$1$2$3').replace(/(\d[.,])\s+(\d)/g, '$1$2').replace(/(\d[.,]\d?)[Oo]/g, '$10').replace(/\s+/g, ' ').trim()).filter(Boolean);
  // Kopf überspringen, wenn „Datum“ vor der Summe steht (z. B. Billa)
  // Störzeichen am Zeilenanfang (Hintergrund/Rand im Foto) entfernen: kurze Großbuchstaben-/Zeichen-Fetzen
  lines = lines.map(l => l.replace(/^(?:(?:[^A-Za-zÄÖÜäöüß0-9\s]{1,3}|[A-ZÄÖÜ]{1,3}|[a-z]{1,2})\s+)+(?=\S{2,})/, m => /^(IC|CV)\s/.test(m) ? m : ''));
  const isSum = l => /^(?:\S{1,3}\s+)?(summe|gesamt|total|zu zahlen|endsumme)\b/i.test(l);
  const iSum = lines.findIndex(isSum);
  const iDat = lines.findIndex(l => /\bdatum\b/i.test(l));
  if (iDat >= 0 && iSum > iDat) lines = lines.slice(iDat + 1);
  const items = []; let pendingName = null, pendingQty = null, pendingW = null, total = null, deposit = 0;
  // Billa-Stil: Steuerbuchstabe VOR dem Preis, Menge/Gewicht stehen VOR dem Artikel; sonst danach
  const nBefore = lines.filter(l => /\s[A-H]\s+-?\s?\d{1,4}[.,]\d{2}\b/.test(l)).length;
  const nAfter = lines.filter(l => /\d[.,]\d{2}\s*[A-H]\s*$/.test(l)).length;
  const qtyBefore = nBefore >= nAfter;
  const names = [], prices = []; // für Bons, bei denen Namen und Preise getrennt erkannt wurden
  const take = (name, price) => {
    if (/pfand|leergut/i.test(name)) { deposit += price; return; }
    if (price < 0 || ABZUG.test(name)) { const prev = items[items.length - 1]; if (prev) prev.price = round(prev.price - Math.abs(price), 2); return; }
    const it = { text: name, qty: 1, price };
    flush(it);
    items.push(it);
  };
  // offene Menge/Gewicht passt zum nächsten Artikel (Billa) – sonst zum vorherigen (andere Märkte)
  const flush = next => {
    const prev = items[items.length - 1];
    const fits = (x, v) => x && Math.abs(v - x.total) < 0.05;
    for (const pd of [pendingW, pendingQty]) {
      if (!pd) continue;
      const order = qtyBefore ? [next, prev] : [prev, next];
      const tgt = order.find(x => x && (x === next || x.qty === 1) && fits(pd, x.price)) || null;
      if (tgt) { tgt.qty = pd.qty; if (pd.unit) tgt.unit = pd.unit; }
    }
    pendingW = null; pendingQty = null;
  };
  for (const l of lines) {
    if (isSum(l)) { const m = l.match(/(\d{1,4}[.,]\d{2})/g); if (m) total = num(m[m.length - 1]); break; }
    if (SKIP.test(l) || /^[-=_*.~ ]+$/.test(l)) continue;
    // Billa & Co.: „Name  B  2.49“ – Steuerkürzel vor dem Preis; Müll dahinter wird ignoriert („1.5158“, „1.49%“, „0.59 PA“)
    const tx = [...l.matchAll(/\s([A-H])\s+(-?)\s?(\d{1,4})[.,](\d{2})/g)].pop();
    if (tx && /[a-zäöüß]{2,}/i.test(l.slice(0, tx.index))) {
      let name = l.slice(0, tx.index).trim();
      let price = num(tx[3] + '.' + tx[4]) * (tx[2] ? -1 : 1);
      if (/\d\s?%$/.test(name)) price = -Math.abs(price); // „Preiskorrektur 30% B 1.50“ (Minus nicht erkannt)
      pendingName = null;
      take(name, price);
      continue;
    }
    // „2 x 1,23“ (steht bei Billa vor dem Artikel, anderswo danach) – evtl. mit Gesamtpreis
    let m = l.match(new RegExp('^(?:\\S{1,3}\\s+)?(\\d+)\\s*(?:stk|st)?\\.?\\s*[xX×*]\\s*' + P + '(?:\\s+' + P + ')?\\s*(?:[A-H]\\b)?\\s*\\S{0,3}$'));
    if (m) {
      const n = +m[1], up = num(m[2]);
      if (m[3] && pendingName) { items.push({ text: pendingName, qty: n, price: num(m[3]) }); pendingName = null; continue; }
      const prev = items[items.length - 1];
      if (!qtyBefore && prev && prev.qty === 1 && Math.abs(prev.price - n * up) < 0.05) { prev.qty = n; continue; }
      pendingQty = { qty: n, total: n * up };
      continue;
    }
    // Gewicht: „0,506 kg x 2,99 EUR/kg“ (+ evtl. Preis am Ende)
    m = l.match(/^(?:\S{1,3}\s+)?(\d+[.,]\d+)\s*kg\b.*?[xX×*]\s*(\d+[.,]\d{2})\s*(?:EUR|€)?\s*\/\s*kg(?:\s+(-?\d+[.,]\d{2}))?/i);
    if (m) {
      const w = { qty: num(m[1]), up: num(m[2]) };
      if (m[3]) { if (pendingName) { items.push({ text: pendingName, qty: w.qty, unit: 'kg', price: num(m[3]) }); pendingName = null; } else if (items.length) Object.assign(items[items.length - 1], { qty: w.qty, unit: 'kg' }); }
      else pendingW = { qty: w.qty, unit: 'kg', total: w.qty * w.up };
      continue;
    }
    if (/^(?:\S{1,3}\s+)?\d+[.,]\d+\s*kg\b/i.test(l)) continue; // Brutto/Tara-Zeile
    m = l.match(PRICE_ONLY);
    if (m) { prices.push(num(m[1])); continue; }
    m = l.match(PRICE);
    if (!m) { if (/[a-zäöüß]{3,}/i.test(l)) { pendingName = l; names.push(l); } continue; }
    let name = l.slice(0, m.index).replace(/\s+[A-H]\s*$/, '').trim();
    if (!/[a-zäöüß]{2,}/i.test(name)) { if (!pendingName) continue; name = pendingName; }
    pendingName = null;
    take(name, num(m[1]));
  }
  flush(null);
  // Namen und Preise kamen getrennt (Spalten) → der Reihe nach zusammensetzen
  if (items.length < 2 && prices.length >= 2 && names.length >= 2) {
    items.length = 0;
    const nm = names.filter(n => !/^\d/.test(n));
    for (let i = 0; i < Math.min(nm.length, prices.length); i++) take(nm[i].replace(/\s+[A-H]\s*$/, ''), prices[i]);
  }
  return { items, total, deposit: round(deposit, 2) };
}
const BRANDS = /(?:^|\s)(ic|cv|big|dkih|genusswelt|billa|spar|hofer|lidl|penny)(?=\s|$)|\b(clever|ja!?|natürlich|nat\.?|spar|s-?budget|billa|bio|zurück zum ursprung|zzu|milfina|hofer|lidl|penny|merkur|premium|vegavita|natur ?pur|simply|gut ?& ?günstig|k-classic|alnatura|dm|bevola|denree)\b/gi;
const SIZE = /\b\d+([.,]\d+)?\s*(%|g|kg|ml|l|cl|st|stk|stück|lg|rollen|er|x)\b/gi;
function receiptSize(t) {
  const m = String(t).match(/\b(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|cl)\b/i);
  if (!m) return null;
  let q = num(m[1]), u = m[2].toLowerCase(); if (u === 'cl') { q *= 10; u = 'ml'; }
  return { qty: q, unit: u };
}
function cleanReceiptName(t) {
  const c = String(t).replace(BRANDS, ' ').replace(BRANDS, ' ').replace(SIZE, ' ').replace(/\b(stk|stück|st)\b\.?/gi, ' ').replace(/[^A-Za-zÄÖÜäöüß\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return c.toLowerCase().replace(/(^|[\s-])\S/g, x => x.toUpperCase());
}
const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
const letters = s => fold(s).replace(/[^a-z]/g, '');
function matchProduct(text, preferIds = []) {
  const clean = cleanReceiptName(text), key = letters(clean), toks = fold(clean).split(/[^a-z]+/).filter(w => w.length >= 3);
  let best = null, bestScore = 0;
  for (const p of data.products) {
    if (p.leftover) continue;
    let sc = 0;
    if ((p.aliases || []).includes(key)) sc = 1000;
    else {
      const pn = letters(p.name);
      const inCart = preferIds.includes(p.id);
      if (pn.length >= 4 && key.includes(pn) && (pn.length >= key.length * 0.6 || inCart)) sc = 50 + pn.length;
      else {
        const pt = fold(p.name).split(/[^a-z]+/).filter(w => w.length >= 3).map(w => w.replace(/(en|n|e|s)$/, ''));
        if (pt.length && pt.every(w => w.length >= 3 && toks.some(t => t.startsWith(w) || (w.startsWith(t) && t.length >= 4)))) sc = 30 + pt.join('').length;
        if (sc && !inCart && pt.join('').length < key.length * 0.45) sc = 0;
      }
    }
    if (sc && preferIds.includes(p.id)) sc += 10;
    if (sc > bestScore) { bestScore = sc; best = p; }
  }
  return best;
}
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((ok, fail) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js'; sc.onload = ok; sc.onerror = fail; document.head.appendChild(sc); });
}
function prepImage(file) {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => {
      const sc = Math.min(1, 2000 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = img.width * sc; c.height = img.height * sc;
      const x = c.getContext('2d'); x.filter = 'grayscale(1)'; x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src); ok(c);
    };
    img.onerror = fail; img.src = URL.createObjectURL(file);
  });
}
function pickReceipt() {
  openSheet(`<div class="sheet-head"><span class="emoji">🧾</span><h2>Kassenbon</h2></div>
    <div class="rc-pick">
      <button class="state" data-action="receipt-text"><span>📋</span><b>Text scannen</b><small>genauer · iPhone-Kamera</small></button>
      <button class="state" data-action="receipt-photo"><span>📷</span><b>Foto</b><small>nur bei glatten Bons</small></button>
    </div>`);
}
function receiptPhoto() {
  let inp = $('#receipt-file');
  if (!inp) {
    inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.id = 'receipt-file';
    inp.style.cssText = 'position:fixed;left:-1000px;top:0;width:1px;height:1px;opacity:0';
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; if (f) readReceipt(f); });
    document.body.appendChild(inp);
  }
  inp.value = '';   // gleiches Foto nochmal wählen löst wieder aus
  inp.click();
  closeSheet();
}
async function receiptText() { ui.receiptRaw = ''; editReceiptText(); }
function handleReceiptText(text) {
  ui.receiptRaw = text;
  const r = parseReceipt(text);
  const cart = data.shopping.filter(s => s.checked);
  if (!r.items.length) {
    const readable = String(text).replace(/[^A-Za-zÄÖÜäöüß0-9]/g, '').length > 20;
    dialog({ text: '🧾 Auf dem Foto wurden keine Preise erkannt.\n\nGenauer geht es mit „📋 Text scannen“: ins leere Feld tippen → „Text scannen“ → Kamera auf den Bon → „Einsetzen“.', ok: '📋 Text scannen', cancel: 'OK' })
      .then(ok => { if (ok) receiptText(); else if (cart.length) showReceipt(r); });
    return;
  }
  showReceipt(r);
}
async function editReceiptText() {
  closeSheet();
  const t = await dialog({ text: '📝', input: true, multiline: true, ok: '✓', value: ui.receiptRaw || '', placeholder: '1. Hier hineintippen\n2. „Text scannen“ wählen\n3. Kamera auf den Bon halten\n4. „Einsetzen“ → ✓' });
  if (t) handleReceiptText(t);
}
async function readReceipt(file) {
  const ov = document.createElement('div'); ov.className = 'scanner ocr'; ov.id = 'ocr';
  ov.innerHTML = `<div class="ocr-box"><div class="ocr-ico">🧾</div><div class="ocr-bar"><i id="ocr-p"></i></div></div><button class="cook-x scan-x" data-action="ocr-close" aria-label="Abbrechen">✕</button>`;
  document.body.appendChild(ov);
  const prog = v => { const el = $('#ocr-p'); if (el) el.style.width = Math.round(v * 100) + '%'; };
  try {
    prog(0.03);
    const canvas = await prepImage(file).catch(() => { throw new Error('image'); });
    await loadTesseract();
    prog(0.1);
    const worker = await Tesseract.createWorker('deu', 1, { logger: m => { if (m.status === 'recognizing text') prog(0.15 + m.progress * 0.85); else if (/load/.test(m.status) && m.progress) prog(0.05 + m.progress * 0.1); } });
    scan.ocr = worker;
    const { data: { text } } = await worker.recognize(canvas);
    await worker.terminate(); scan.ocr = null;
    if (!$('#ocr')) return;
    ov.remove();
    handleReceiptText(text);
  } catch (e) {
    console.error(e);
    if (!$('#ocr')) return;
    ov.remove();
    const msg = e && e.message === 'image' ? '⚠️ Das Foto konnte nicht geöffnet werden.' : '⚠️ Die Texterkennung konnte nicht starten.\n\nBeim ersten Mal braucht sie Internet (WLAN).';
    dialog({ text: msg + '\n\nAlternativ „📋 Text“ mit „Text scannen“ am iPhone.', ok: '📋 Text', cancel: 'OK' }).then(ok => ok && receiptText());
  }
}
/** Prüf-Ansicht: erkannte Positionen + Wagen-Einträge ohne Bon-Zeile */
function showReceipt({ items, total, deposit = 0 }) {
  const cart = data.shopping.filter(s => s.checked);
  const cartIds = cart.map(s => s.productId);
  const used = new Set();
  const rows = items.map(it => {
    const p = matchProduct(it.text, cartIds);
    const cs = p && cart.find(s => s.productId === p.id && !used.has(s.id));
    if (cs) used.add(cs.id);
    const size = receiptSize(it.text);
    let qty = it.qty, unit = it.unit || null;
    if (p && !unit) {
      if (size && baseOf(size.unit) === baseOf(p.unit) && !COUNT_UNITS.includes(p.unit)) { qty = fromBase(toBase(size.qty * it.qty, size.unit), p.unit); unit = p.unit; }
      else if (cs && COUNT_UNITS.includes(cs.unit)) { unit = cs.unit; }
      else if (cs) { qty = cs.qty; unit = cs.unit; }   // Bon nennt kein Gewicht: Menge aus dem Wagen
      else [qty, unit] = mengeOhneEinheit(p, it.qty > 1 ? it.qty : null);
    }
    if (!p && !unit) { if (size) { qty = size.qty * it.qty; unit = size.unit; } else unit = 'Stk'; }
    if ((unit === 'ml' || unit === 'g') && qty >= 1000 && Math.abs(qty % 1000) < 1e-9) { qty /= 1000; unit = unit === 'ml' ? 'l' : 'kg'; }
    const name = p ? p.name : cleanReceiptName(it.text) || it.text;
    return { src: it.text, name, isNew: !p, cat: p ? p.categoryId : guessCat(name), qty: round(qty, 3), unit, price: it.price, cartId: cs?.id || null };
  });
  for (const s of cart) if (!used.has(s.id)) rows.push({ src: '', name: prod(s.productId)?.name, isNew: false, cat: prod(s.productId)?.categoryId, qty: s.qty, unit: s.unit, price: s.price ?? null, cartId: s.id });
  ui.receipt = { rows, total };
  const sum = rows.reduce((a, r) => a + (r.price || 0), 0);
  const okSum = total != null && Math.abs(sum + deposit - total) < 0.05;
  openSheet(`<div class="sheet-head"><span class="emoji">🧾</span><h2>${rows.length}</h2><button class="icon-round" data-action="receipt-edit" aria-label="Erkannten Text ansehen" title="Erkannter Text">📝</button><div class="rc-sum ${total == null ? '' : okSum ? 'ok' : 'bad'}">${money(sum)}${total != null ? (okSum ? ' ✓' : ` / ${money(total)}`) : ''}</div></div>
    ${total != null && !okSum ? `<p class="hint" style="margin:-8px 2px 12px">⚠️ Summe passt nicht – bitte Preise prüfen</p>` : ''}
    <form data-form="receipt-save" autocomplete="off">
      ${productDatalist()}
      <div class="stack">${rows.map((r, k) => `<div class="card rc ${r.isNew ? 'new' : ''}">
        <input type="checkbox" class="rc-chk" name="on${k}" checked aria-label="Übernehmen">
        <div class="rc-main">
          <input class="rc-name" name="n${k}" list="dl-products" value="${esc(r.name)}" data-input="rc-name" data-k="${k}">
          <div class="rc-meta">${r.src ? `<span class="rc-src">${esc(r.src)}</span>` : '<span class="rc-src">🛒</span>'}<select name="c${k}" class="rc-cat" ${r.isNew ? '' : 'hidden'}>${sortedCats().map(c => `<option value="${c.id}" ${c.id === r.cat ? 'selected' : ''}>${esc(c.emoji)}</option>`).join('')}</select></div>
        </div>
        <input class="rc-q" name="q${k}" inputmode="decimal" value="${numStr(r.qty)}" aria-label="Menge">
        <select class="rc-u" name="u${k}" aria-label="Einheit">${UNITS.map(u => `<option ${u === r.unit ? 'selected' : ''}>${u}</option>`).join('')}</select>
        <label class="rc-p"><input name="p${k}" inputmode="decimal" value="${r.price != null ? priceStr(r.price) : ''}" placeholder="–" aria-label="Preis"><i>${esc(data.settings?.currency || '€')}</i></label>
      </div>`).join('')}</div>
      <div class="sheet-actions"><button class="btn primary" type="submit">✓ In den Vorrat</button></div>
    </form>`);
}

// ---------------------------------------------------------------- Rezept aus Text
function parseRecipeText(text) {
  const ings = [], steps = [];
  const fr = { '½': .5, '¼': .25, '¾': .75, '⅓': .33, '⅔': .67 };
  const U = Object.keys(UNIT_ALIASES).concat(['prise', 'prisen', 'msp', 'tasse', 'tassen', 'el.', 'tl.']).sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp(`^(\\d+(?:[.,]\\d+)?(?:\\s*\\/\\s*\\d+)?|[½¼¾⅓⅔]|\\d+\\s*[½¼¾])\\s*(${U})?\\.?\\s+(.+)$`, 'i');
  for (let line of String(text).split(/\n/)) {
    line = line.replace(/^[\s•·*\-–—]+/, '').trim();
    if (!line || /^(zutaten|zubereitung|anleitung|für\s+\d+|portionen?)\b.*:?$/i.test(line) || /:$/.test(line)) continue;
    const st = line.match(/^(\d+)\s*[.)]\s+(.{12,})$/);
    if (st) { steps.push(st[2]); continue; }
    const m = line.match(re);
    if (m) {
      let q = m[1].replace(',', '.');
      q = /\//.test(q) ? (([a, b]) => a / b)(q.split('/').map(Number)) : /[½¼¾⅓⅔]/.test(q) ? (parseFloat(q) || 0) + fr[q.replace(/[\d\s]/g, '')] : parseFloat(q);
      const u = (m[2] || '').toLowerCase().replace('.', '');
      let unit = UNIT_ALIASES[u] || null, qty = unit && menge(m[1], unit) >= 1000 ? menge(m[1], unit) : q;
      if (/^(prise|prisen|msp)$/.test(u)) { unit = 'TL'; qty = 0; }
      if (/^tassen?$/.test(u)) { unit = 'g'; qty = q * 200; }
      const name = m[3].replace(/\(.*?\)/g, '').replace(/,.*$/, '').trim();
      ings.push({ name, qty, unit: unit || guessUnit(name, guessCat(name)) });
    } else if (line.split(/\s+/).length <= 4) ings.push({ name: line.replace(/,.*$/, ''), qty: 0, unit: guessUnit(line, guessCat(line)) });
    else steps.push(line);
  }
  return { ings, steps };
}

// ---------------------------------------------------------------- Ansicht: Ausgaben
function viewMoney() {
  const cur = monthKey(today());
  const m = ui.moneyMonth && ui.moneyMonth <= cur ? ui.moneyMonth : cur;
  const prev = shiftMonth(m, -1);
  const monthName = k => parseYmd(k + '-01').toLocaleDateString('de-AT', { month: 'long', year: 'numeric' });
  const spent = k => data.purchases.filter(x => monthKey(x.date) === k).reduce((a, x) => a + (x.price || 0), 0);
  const wasted = k => data.waste.filter(x => monthKey(x.date) === k);
  const wNow = wasted(m), wSum = wNow.reduce((a, x) => a + wasteValue(x).v, 0);
  const wEst = wNow.some(x => wasteValue(x).est), wUnknown = wNow.filter(x => wasteValue(x).unknown).length;
  const noPrice = data.purchases.filter(x => monthKey(x.date) === m && !x.price).length;
  // nach Kategorie
  const byCat = {};
  for (const x of data.purchases.filter(x => monthKey(x.date) === m && x.price)) { const c = prod(x.productId)?.categoryId || 'cat-sonst'; byCat[c] = (byCat[c] || 0) + x.price; }
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const maxC = Math.max(1, ...cats.map(c => c[1]));
  // meist weggeworfen
  const wt = {};
  for (const x of data.waste) { const k = x.productId; wt[k] = wt[k] || { n: 0, v: 0, unknown: 0 }; const wv = wasteValue(x); wt[k].n++; wt[k].v += wv.v; if (wv.unknown) wt[k].unknown++; }
  const topW = Object.entries(wt).sort((a, b) => b[1].v - a[1].v || b[1].n - a[1].n).slice(0, 5);
  // Rezepte pro Portion
  const rc = data.recipes.map(r => ({ r, c: recipeCost(r) })).filter(x => x.c.known && x.c.known === x.c.counted).sort((a, b) => a.c.total / a.r.servings - b.c.total / b.r.servings);
  // Verlauf der letzten 12 Monate
  const hist = Array.from({ length: 12 }, (_, k) => shiftMonth(cur, k - 11)).map(k => ({ k, s: spent(k), w: wasted(k).reduce((a, x) => a + wasteValue(x).v, 0) }));
  const maxH = Math.max(1, ...hist.map(h => h.s + h.w));
  const short = k => parseYmd(k + '-01').toLocaleDateString('de-AT', { month: 'short' }).replace('.', '');
  return `<div class="view-head"><div><h1>Ausgaben</h1></div></div>
    <div class="month-nav card">
      <button class="mini" data-action="money-month" data-d="-1" aria-label="Vorheriger Monat">‹</button>
      <b>${monthName(m)}</b>
      <button class="mini" data-action="money-month" data-d="1" aria-label="Nächster Monat" ${m >= cur ? 'disabled' : ''}>›</button>
    </div>
    <div class="money-grid">
      <div class="card stat"><small>Ausgegeben</small><b>${money(spent(m))}</b><span>${monthName(prev).split(' ')[0]}: ${money(spent(prev))}</span></div>
      <div class="card stat ${wSum > 0 ? 'bad' : ''}"><small>Weggeworfen</small><b>${money(wSum)}</b><span>${wNow.length} ${wNow.length === 1 ? 'Sache' : 'Sachen'}${wEst ? ' · teils geschätzt' : ''}${wUnknown ? ` · ${wUnknown} ohne Preis` : ''}</span></div>
    </div>
    <div class="section-title"><span>Verlauf – 12 Monate</span><span style="text-transform:none;letter-spacing:0;font-weight:500"><i class="dot g"></i>ausgegeben <i class="dot r"></i>weggeworfen</span></div>
    <div class="card hist">${hist.map(h => `<button class="hcol ${h.k === m ? 'on' : ''}" data-action="money-month" data-k="${h.k}" title="${monthName(h.k)}: ${money(h.s)} ausgegeben, ${money(h.w)} weggeworfen">
        <span class="hbar"><i class="w" style="height:${(h.w / maxH) * 100}%"></i><i class="s" style="height:${(h.s / maxH) * 100}%"></i></span><small>${short(h.k)}</small></button>`).join('')}</div>
    ${noPrice ? `<p class="hint" style="margin:10px 4px 0">${noPrice} Einkäufe in diesem Monat ohne Preis – trag ihn beim Abhaken im Korb ein, dann wird die Schätzung genauer.</p>` : ''}
    ${cats.length ? `<div class="section-title"><span>Nach Kategorie</span></div><div class="card set" style="padding:12px 16px">${cats.map(([c, v]) => `<div class="bar-row"><span>${cat(c).emoji} ${esc(cat(c).name)}</span><div class="bar"><i style="width:${(v / maxC) * 100}%"></i></div><b>${money(v)}</b></div>`).join('')}</div>` : ''}
    ${topW.length ? `<div class="section-title"><span>Am häufigsten weggeworfen (insgesamt)</span></div><div class="card set">${topW.map(([pid, x]) => `<div class="set-row"><span>${cat(prod(pid)?.categoryId).emoji}</span><div class="grow"><b>${esc(prod(pid)?.name || '?')}</b><div class="hint">${x.n}× weggeworfen${x.unknown ? ` · ${x.unknown}× ohne Preis` : ''}</div></div><b>${x.v ? money(x.v) : ''}</b></div>`).join('')}</div>` : ''}
    ${rc.length ? `<div class="section-title"><span>Rezepte – Kosten pro Portion</span></div><div class="card set">${rc.map(x => `<div class="set-row click" data-action="recipe-open" data-id="${x.r.id}"><span>${esc(x.r.emoji || '🍽')}</span><b class="grow">${esc(x.r.name)}</b><b>${money(x.c.total / x.r.servings)}</b></div>`).join('')}</div>` : ''}
    ${!data.purchases.some(x => x.price) && !data.waste.length ? `<div class="empty card" style="margin-top:16px"><span class="big">💶</span>Noch keine Preise.<br>Wenn du auf der Einkaufsliste etwas abhakst, kannst du im Korb den Preis eintragen. Daraus lernt die App deine Durchschnittspreise.</div>` : ''}`;
}

// ---------------------------------------------------------------- Ansicht: Mehr / Einstellungen
function viewMore() {
  const g = config.github;
  const syncInfo = Sync.configured()
    ? `<div class="set-row"><div class="grow"><b>Verbunden mit ${esc(g.owner)}/${esc(g.repo)}</b><div class="hint">${Sync.state === 'error' ? `<span style="color:var(--red)">${esc(Sync.msg)}</span>` : Sync.lastOk ? 'Zuletzt synchronisiert ' + Sync.lastOk.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' }) : 'Noch nicht synchronisiert'}</div></div><button class="btn small primary" data-action="sync-all">Sync</button></div>
       <div class="set-row"><button class="btn small" data-action="github-setup">Einstellungen ändern</button><button class="btn small danger" data-action="github-disconnect">Trennen</button></div>`
    : `<div class="set-row"><div class="grow"><b>Nur auf diesem Gerät</b><div class="hint">Verbinde ein GitHub-Repo, um Handy und Laptop zu synchronisieren.</div></div><button class="btn small primary" data-action="github-setup">Verbinden</button></div>`;
  return `<div class="view-head"><div><h1>Mehr</h1><p>Haushalte, Sync & Haltbarkeiten</p></div></div>

    <div class="section-title"><span>🏠 Haushalte</span></div>
    <div class="card set">
      ${config.households.map(h => `<div class="set-row click" data-action="hh-switch" data-id="${esc(h.id)}"><span style="font-size:1.2rem">${h.id === config.active ? '🟢' : '⚪️'}</span><div class="grow"><b>${hhLabel(h)}</b>${h.id === config.active ? '<div class="hint">aktiv</div>' : ''}</div>${h.id === config.active ? `<button class="btn small" data-action="hh-rename">Umbenennen</button>` : ''}</div>`).join('')}
      ${Sync.configured()
        ? '<div class="set-row click" data-action="hh-menu"><span style="font-size:1.2rem">☁️</span><div class="grow"><b>Gemeinsamen Haushalt öffnen</b><div class="hint">Haushalte aus eurem Repo, z.B. vom Handy deines Partners</div></div><span class="chev">›</span></div>'
        : '<div class="set-row"><div class="grow hint">Einen Haushalt mit jemandem teilen? Zuerst unten bei „Sync über GitHub“ verbinden, dann könnt ihr beide denselben Haushalt öffnen.</div></div>'}
      <div class="set-row"><button class="btn small" data-action="hh-new">+ Neuer Haushalt</button></div>
      <div class="set-row" style="flex-wrap:wrap"><div class="grow hint" style="flex-basis:100%;margin:0">Aktiver Haushalt „${esc(data.name)}“:</div>${config.households.length > 1 ? '<button class="btn small" data-action="hh-delete">Von diesem Gerät entfernen</button>' : ''}<button class="btn small danger" data-action="hh-destroy">Ganz löschen</button></div>
    </div>

    <div class="section-title"><span>☁️ Sync über GitHub</span></div>
    <div class="card set">${syncInfo}</div>

    <div class="section-title"><span>⏰ Warnungen</span></div>
    <div class="card set">
      <div class="set-row"><div class="grow"><b>Als „dringend“ markieren</b><div class="hint">wenn nur noch so viele Tage übrig sind</div></div><input class="num" type="number" min="0" max="30" value="${warnDays()}" data-change="warn-days"></div>
      <div class="set-row"><div class="grow"><b>Benachrichtigung</b><div class="hint">einmal am Tag beim Öffnen, wenn etwas weg muss</div></div><label class="switch"><input type="checkbox" ${config.notify ? 'checked' : ''} data-change="notify"><span></span></label></div>
    </div>

    <div class="section-title"><span>🗂 Kategorien & Haltbarkeit (Tage)</span><button class="btn ghost small" data-action="cat-new">+ Neu</button></div>
    <div class="card set" style="padding:12px 16px">
      <div class="cat-grid"><div class="hdr" style="text-align:left">Kategorie</div><div class="hdr">zu</div><div class="hdr">offen</div>
      ${sortedCats().map(c => `<div class="click" data-action="cat-edit" data-id="${c.id}" style="cursor:pointer">${esc(c.emoji)} ${esc(c.name)}</div>
        <input class="num" type="number" min="0" value="${c.shelfDays}" data-change="cat-days" data-id="${c.id}" data-field="shelfDays">
        <input class="num" type="number" min="0" value="${c.openedDays ?? ''}" data-change="cat-days" data-id="${c.id}" data-field="openedDays">`).join('')}
      </div>
      <div class="hint" style="margin-top:10px">„zu“ = Haltbarkeit ab Kauf, „offen“ = nach dem Anbrechen. Pro Artikel überschreibbar.</div>
    </div>

    <div class="section-title"><span>🏷 Artikel (${data.products.length})</span></div>
    <div class="card set">
      ${[...data.products].sort((a, b) => a.name.localeCompare(b.name)).map(p => `<div class="set-row click" data-action="product-edit" data-id="${p.id}"><span>${esc(cat(p.categoryId).emoji)}</span><div class="grow"><b>${esc(p.name)}</b><div class="hint">${esc(cat(p.categoryId).name)} · ${p.unit} · ${shelfDays(p)} T. / offen ${openedDays(p)} T.${p.shelfDays != null || p.openedDays != null ? ' (eigene)' : ''}${priceTag(p.id) ? ` · <b style="color:var(--ink)">${priceTag(p.id)}</b>` : ''}</div></div><span class="muted">›</span></div>`).join('') || '<div class="set-row muted">Noch keine Artikel</div>'}
    </div>

    <div class="section-title"><span>💶 Geld</span></div>
    <div class="card set">
      <div class="set-row click" data-action="goto" data-tab="ausgaben"><div class="grow"><b>Ausgaben & Weggeworfenes</b><div class="hint">diesen Monat: ${money(data.purchases.filter(x => monthKey(x.date) === monthKey(today())).reduce((a, x) => a + (x.price || 0), 0))} ausgegeben</div></div><span class="muted">›</span></div>
      <div class="set-row"><div class="grow"><b>Währung</b></div><input class="num" value="${esc(data.settings?.currency || '€')}" data-change="currency"></div>
    </div>

    <div class="section-title"><span>💾 Daten</span></div>
    <div class="card set">
      <div class="set-row"><button class="btn small" data-action="export">Exportieren (JSON)</button><button class="btn small" data-action="import">Importieren</button></div>
      <div class="set-row"><button class="btn small" data-action="seed">Beispieldaten laden</button><button class="btn small danger" data-action="wipe">Haushalt leeren</button></div>
    </div>
    <p class="hint" style="text-align:center;margin:24px 0">Vorrat & Einkauf · Daten bleiben bei dir (Browser + dein GitHub-Repo)</p>`;
}

// ---------------------------------------------------------------- Sheets (Dialoge)
function openSheet(html, onMount) {
  closeSheet();
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog">${html}</div>`;
  bg.addEventListener('click', e => { if (e.target === bg) closeSheet(); });
  $('#sheet-root').appendChild(bg);
  document.body.style.overflow = 'hidden';
  if (onMount) onMount($('.sheet', bg));
}
function closeSheet() { $('#sheet-root').innerHTML = ''; document.body.style.overflow = ''; }
const sheetEl = () => $('#sheet-root .sheet');

function unitSelect(name, value) {
  return `<select class="input" name="${name}">${UNITS.map(u => `<option ${u === value ? 'selected' : ''}>${u}</option>`).join('')}</select>`;
}
function catSelect(name, value) {
  return `<select class="input" name="${name}">${sortedCats().map(c => `<option value="${c.id}" ${c.id === value ? 'selected' : ''}>${esc(c.emoji)} ${esc(c.name)}</option>`).join('')}</select>`;
}

// Vorrat: Eintrag bearbeiten
function sheetPantryEdit(id) {
  const i = data.pantry.find(x => x.id === id); if (!i) return;
  const p = prod(i.productId), c = cat(p.categoryId), dl = daysLeft(i);
  openSheet(`
    <div class="sheet-head"><div class="emoji">${esc(c.emoji)}</div><h2>${esc(p.name)}</h2></div>
    <form data-form="pantry-save" data-id="${i.id}">
      <div class="card" style="padding:14px;margin-bottom:16px">
        <div class="row"><div class="grow"><b>Angebrochen / geöffnet</b><div class="hint" id="open-hint">${i.opened ? `seit ${fmtDate(i.openedAt)} offen` : `danach noch ${openedDays(p)} Tage haltbar`}</div></div>
        <label class="switch"><input type="checkbox" name="opened" ${i.opened ? 'checked' : ''} data-change="toggle-open" data-id="${i.id}"><span></span></label></div>
      </div>
      <div class="row" style="gap:8px"><label class="field grow"><span>Menge</span><input class="input" name="qty" inputmode="decimal" value="${numStr(i.qty)}"></label><label class="field" style="width:120px"><span>Einheit</span>${unitSelect('unit', i.unit)}</label></div>
      <label class="field"><span>Haltbar bis</span><input class="input" type="date" name="expiresAt" value="${i.expiresAt}"></label>
      <div class="chips" style="margin:-4px 0 14px">${[['+1 T.', 1], ['+3 T.', 3], ['+1 W.', 7], ['+1 M.', 30]].map(([l, n]) => `<button type="button" class="chip" data-action="exp-plus" data-n="${n}">${l}</button>`).join('')}</div>
      ${(() => { const pu = i.purchaseId && purchaseById(i.purchaseId); const v = itemValue(i); return `<label class="field"><span>Preis für diese Menge (${data.settings?.currency || '€'})</span><input class="input" name="price" inputmode="decimal" value="${pu?.price && v != null ? priceStr(v) : ''}" placeholder="${v != null ? '≈ ' + priceStr(v) : 'z.B. 2,49'}"></label>`; })()}
      <p class="hint">🛒 ${fmtDate(i.addedAt)} · ${dl < 0 ? `<b style="color:var(--red)">abgelaufen</b>` : `noch ${dl} T.`}</p>
      <div class="sheet-actions">
        <button type="submit" class="btn primary">Speichern</button>
      </div>
      <div class="sheet-actions">
        <button type="button" class="btn" data-action="pantry-rebuy" data-id="${i.id}" title="Nachkaufen">🛒</button>
        <button type="button" class="btn" data-action="pantry-used" data-id="${i.id}">✓ Aufgebraucht</button>
        <button type="button" class="btn danger" data-action="pantry-waste" data-id="${i.id}">🗑 Weg</button>
      </div>
    </form>`);
}

// Vorrat: Hinzufügen
function sheetPantryAdd(presetCat) {
  openSheet(`
    <div class="sheet-head"><div class="emoji">🧺</div><h2>Zum Vorrat</h2></div>
    <form data-form="pantry-add" autocomplete="off">
      <label class="field"><span>Was?</span><span class="row"><input class="input grow" name="name" list="dl-products" required placeholder="Milch" data-input="pa-name"><button type="button" class="scan-btn" data-action="scan" data-ctx="pantry" aria-label="Barcode scannen">${SCAN_ICON}</button></span></label>
      ${productDatalist()}
      <label class="field"><span>Kategorie</span>${catSelect('categoryId', 'cat-sonst')}</label>
      <div class="row"><label class="field grow"><span>Menge</span><input class="input" name="qty" inputmode="decimal" value="1"></label><label class="field" style="width:120px"><span>Einheit</span>${unitSelect('unit', 'Stk')}</label></div>
      <label class="field"><span>Haltbar bis</span><input class="input" type="date" name="expiresAt" value="${addDays(today(), 30)}"></label>
      <label class="row" style="margin-bottom:10px"><span class="grow"><b>Schon angebrochen</b></span><span class="switch"><input type="checkbox" name="opened"><span></span></span></label>
      <div class="sheet-actions"><button type="submit" class="btn primary">Hinzufügen</button></div>
    </form>`, s => {
      const f = $('form', s); updatePantryAddForm(f, true);
      if (presetCat) { f.categoryId.value = presetCat; f.dataset.touchedCat = '1'; f.expiresAt.value = addDays(today(), cat(presetCat).shelfDays); }
      setTimeout(() => f.name.focus(), 50);
    });
}
function updatePantryAddForm(f, initial) {
  const name = f.name.value;
  const p = prodByName(name);
  const catId = p ? p.categoryId : guessCat(name);
  if (p || initial || !f.dataset.touchedCat) f.categoryId.value = catId;
  if (p) f.unit.value = p.unit; else if (name) f.unit.value = guessUnit(name, catId);
  const days = p ? shelfDays(p) : cat(f.categoryId.value).shelfDays;
  f.expiresAt.value = addDays(today(), days);
}

// Einkaufsliste: Eintrag bearbeiten
function sheetListEdit(id) {
  const s = data.shopping.find(x => x.id === id); if (!s) return;
  const p = prod(s.productId);
  openSheet(`
    <div class="sheet-head"><div class="emoji">${esc(cat(p.categoryId).emoji)}</div><h2>${esc(p.name)}</h2></div>
    <form data-form="list-save" data-id="${s.id}">
      <div class="row"><label class="field grow"><span>Menge</span><input class="input" name="qty" inputmode="decimal" value="${numStr(s.qty)}"></label><label class="field" style="width:120px"><span>Einheit</span>${unitSelect('unit', s.unit)}</label></div>
      <label class="field"><span>Kategorie (für den Artikel)</span>${catSelect('categoryId', p.categoryId)}</label>
      ${(() => { const e = estPrice(s.productId, s.qty, s.unit); return `<label class="field"><span>Preis für diese Menge (${data.settings?.currency || '€'})</span><input class="input" name="price" inputmode="decimal" placeholder="${e != null ? '≈ ' + priceStr(e) : 'z.B. 2,49'}"></label>`; })()}
      <div class="sheet-actions"><button class="btn primary" type="submit">Speichern</button><button class="btn danger" type="button" data-action="list-delete" data-id="${s.id}">Entfernen</button></div>
    </form>`);
}

// Rezept: Detail mit Portionen-Multiplikator
function sheetRecipe(id, factor = 1) {
  const r = data.recipes.find(x => x.id === id); if (!r) return;
  ui.recipeFactor = factor; ui.recipeId = id;
  openSheet(`<div id="recipe-sheet"></div>`, () => renderRecipeSheet());
}
function renderRecipeSheet() {
  const r = data.recipes.find(x => x.id === ui.recipeId); if (!r) return closeSheet();
  const f = ui.recipeFactor;
  const needs = recipeNeeds(r, f);
  ui.recipeSel = ui.recipeSel && ui.recipeSelFor === `${r.id}:${f}` ? ui.recipeSel : Object.fromEntries(needs.map(n => [n.p.id, n.buy > 0 && !n.ing.optional]));
  ui.recipeSelFor = `${r.id}:${f}`;
  const count = needs.filter(n => ui.recipeSel[n.p.id]).length;
  const s = scoreRecipe(r);
  $('#recipe-sheet').innerHTML = `
    <div class="sheet-head"><div class="emoji" style="width:56px;height:56px;font-size:1.9rem">${esc(r.emoji || '🍽')}</div><div class="grow"><h2>${esc(r.name)}</h2><small>Grundrezept: ${r.servings} Portionen${(() => { const c = recipeCost(r, f); return c.known ? ` · ≈ ${money(c.total)} (${money(c.total / (r.servings * f))}/Portion)${c.known < c.counted ? `, ${c.known} von ${c.counted} Preisen bekannt` : ''}` : ''; })()}</small></div><button class="btn small" data-action="recipe-edit" data-id="${r.id}">Bearbeiten</button></div>
    ${s.uses.some(u => u.dl <= warnDays()) ? `<div class="alert" style="padding:12px 14px">🔥 Verbraucht: ${s.uses.filter(u => u.dl <= 5).map(u => `<b>${esc(prod(u.productId)?.name)}</b>`).join(', ')}</div>` : ''}
    <div class="card" style="padding:14px;display:flex;align-items:center;gap:12px;margin-bottom:14px">
      <div class="grow"><b>Menge</b><div class="hint">= ${round(r.servings * f, 1)} Portionen</div></div>
      <div class="stepper"><button data-action="factor" data-d="-1">−</button><output>×${round(f, 2).toLocaleString('de-AT')}</output><button data-action="factor" data-d="1">+</button></div>
    </div>
    <div class="card" style="padding:4px 14px">
      ${needs.map(n => {
        let st, cls;
        const opt = n.ing.optional ? ' <span class="tag">optional</span>' : '';
        if (n.free) {
          st = n.any ? 'daheim' : n.onList ? 'steht schon auf der Liste' : 'fehlt'; cls = n.any || n.onList ? 'ok-t' : 'miss-t';
          return `<label class="ing"><input type="checkbox" data-change="recipe-sel" data-id="${n.p.id}" ${ui.recipeSel[n.p.id] ? 'checked' : ''}>
          <div class="grow"><div class="ing-name">${esc(n.p.name)} <span class="muted" style="font-weight:400">· nach Bedarf</span>${opt}</div><div class="ing-status ${cls}">${st}</div></div>
          <div class="ing-buy">${n.buy > 0 ? '+ ' + fmtQty(1, n.buyUnit) : ''}</div></label>`;
        }
        if (n.buy <= 0 && n.have.qty >= n.need) { st = `daheim: ${fmtQty(n.have.qty, n.ing.unit)}`; cls = 'ok-t'; }
        else if (n.buy <= 0 && n.onList > 0) { st = `steht schon auf der Liste (${fmtQty(n.onList, n.ing.unit)})`; cls = 'ok-t'; }
        else if (n.have.qty > 0 || n.onList > 0) { st = `daheim ${fmtQty(n.have.qty, n.ing.unit)}${n.onList ? `, auf Liste ${fmtQty(n.onList, n.ing.unit)}` : ''} – fehlt ${fmtQty(n.buy, n.ing.unit)}`; cls = 'part-t'; }
        else { st = n.have.other.length ? `daheim: ${n.have.other.join(', ')} (andere Einheit – prüfen)` : 'fehlt'; cls = n.have.other.length ? 'part-t' : 'miss-t'; }
        return `<label class="ing"><input type="checkbox" data-change="recipe-sel" data-id="${n.p.id}" ${ui.recipeSel[n.p.id] ? 'checked' : ''}>
          <div class="grow"><div class="ing-name">${esc(n.p.name)} <span class="muted" style="font-weight:400">· ${fmtQty(n.need, n.ing.unit)}</span>${opt}</div><div class="ing-status ${cls}">${st}</div></div>
          <div class="ing-buy">${n.buy > 0 ? '+ ' + fmtQty(n.buy, n.ing.unit) : n.have.other.length ? '+ ' + fmtQty(n.need, n.ing.unit) : ''}</div></label>`;
      }).join('')}
    </div>
    <div class="sheet-actions"><button class="btn primary" data-action="recipe-to-list" ${count ? '' : 'disabled'}>🛒 ${count ? `${count} auf die Liste` : '✓ Alles da'}</button></div>
    <div class="sheet-actions"><button class="btn primary" data-action="cook-open" style="background:var(--ink);color:var(--bg)">👩‍🍳 Kochen</button></div>
    <div class="sheet-actions"><button class="btn" data-action="recipe-cooked">✓ Gekocht</button><button class="btn" data-action="plan-add" title="In den Wochenplan">📅</button></div>
    ${recipeLinks(r).length ? `<div class="section-title"><span>Links & Videos</span></div><div class="card set">${recipeLinks(r).map(linkRow).join('')}</div>` : ''}
    ${r.notes ? (() => { const { info, steps } = parseSteps(r.notes); return `<div class="section-title"><span>Zubereitung · ${round(r.servings * f, 1)} Portionen</span></div><div class="card prep">
      ${info.length ? `<p class="prep-info">${info.map(esc).join('<br>')}</p>` : ''}
      <ol>${steps.map((t, k) => { const ings = stepIngredients(r, k + 1, t); const unnamed = ings.filter(x => !mentions(t, prod(x.g.productId)?.name || '')); return `<li><div>${annotateStep(t, ings, f)}</div>${unnamed.length ? `<div class="prep-ings">${unnamed.map(x => `${amount(x.qty, x.g.unit, prod(x.g.productId)?.name, f)} ${esc(prod(x.g.productId)?.name)}`).join(' · ')}</div>` : ''}</li>`; }).join('')}</ol></div>`; })() : ''}`;
}

// Rezept: anlegen / bearbeiten
function sheetRecipeEdit(id) {
  const r = id ? data.recipes.find(x => x.id === id) : { name: '', emoji: '🍽', servings: 2, ingredients: [], notes: '' };
  const rows = r.ingredients.map(i => ({ name: prod(i.productId)?.name || '', qty: i.qty, unit: i.unit }));
  if (!rows.length) rows.push({ name: '', qty: '', unit: 'Stk' }, { name: '', qty: '', unit: 'Stk' });
  const row = x => `<div class="ing-edit"><input class="input" name="iname" list="dl-products" placeholder="Zutat" value="${esc(x.name)}" data-input="ing-name"><input class="input" name="iqty" inputmode="decimal" placeholder="n. B." value="${x.qty === '' || !x.qty ? '' : round(x.qty, 3)}">${unitSelect('iunit', x.unit).replace('class="input"', 'class="input"')}<button type="button" class="icon-btn" data-action="ing-del">✕</button></div>`;
  ui.ingRowTpl = row({ name: '', qty: '', unit: 'Stk' });
  openSheet(`
    <div class="sheet-head"><h2>${id ? 'Rezept bearbeiten' : 'Neues Rezept'}</h2></div>
    <form data-form="recipe-save" data-id="${id || ''}" autocomplete="off">
      <div class="row"><label class="field" style="width:76px"><span>Emoji</span><input class="input" name="emoji" value="${esc(r.emoji || '')}" style="text-align:center;font-size:1.3rem"></label>
      <label class="field grow"><span>Name</span><input class="input" name="name" required value="${esc(r.name)}" placeholder="z.B. Burritos"></label>
      <label class="field" style="width:90px"><span>Portionen</span><input class="input" name="servings" inputmode="numeric" value="${r.servings}"></label></div>
      <label class="field" style="margin-bottom:6px"><span>Zutaten (für die angegebenen Portionen)</span></label>
      <div id="ing-rows">${rows.map(row).join('')}</div>
      ${productDatalist()}
      <div class="row" style="margin:4px 0 14px"><button type="button" class="btn small" data-action="ing-add">+ Zutat</button><button type="button" class="btn small" data-action="ing-paste" title="Aus Text einfügen" aria-label="Rezept aus Text einfügen">📋</button></div>
      <p class="hint" style="margin-top:-6px;margin-bottom:14px">Neue Zutaten werden automatisch als Artikel angelegt (Kategorie wird geraten, änderbar unter Mehr).</p>
      <label class="field"><span>Zubereitung / Notizen</span><textarea class="input" name="notes" placeholder="1. Erster Schritt …&#10;2. Zweiter Schritt … 10 min köcheln">${esc(r.notes || '')}</textarea></label>
      <p class="hint" style="margin:-8px 2px 14px">Tipp: Nummerierte Schritte (1. 2. 3.) werden im Kochmodus einzeln angezeigt, „10 min“ wird automatisch zum Timer.</p>
      <label class="field"><span>Links & Videos (eine pro Zeile, optional „Titel | Link“)</span><textarea class="input" name="links" style="min-height:70px" placeholder="YouTube-Video | https://youtube.com/…">${esc((r.links || []).map(l => l.title && l.title !== l.url ? `${l.title} | ${l.url}` : l.url).join('\n'))}</textarea></label>
      <div class="sheet-actions"><button class="btn primary" type="submit">Speichern</button>${id ? `<button class="btn danger" type="button" data-action="recipe-delete" data-id="${id}">Löschen</button>` : ''}</div>
    </form>`);
}

// Artikel bearbeiten
function sheetProduct(id) {
  const p = prod(id); if (!p) return;
  const c = cat(p.categoryId);
  openSheet(`
    <div class="sheet-head"><div class="emoji">${esc(c.emoji)}</div><h2>${esc(p.name)}</h2></div>
    <form data-form="product-save" data-id="${p.id}">
      <label class="field"><span>Name</span><input class="input" name="name" value="${esc(p.name)}" required></label>
      <div class="row"><label class="field grow"><span>Kategorie</span>${catSelect('categoryId', p.categoryId)}</label><label class="field" style="width:120px"><span>Einheit</span>${unitSelect('unit', p.unit)}</label></div>
      <div class="row"><label class="field grow"><span>Haltbar (Tage, ungeöffnet)</span><input class="input" name="shelfDays" inputmode="numeric" value="${p.shelfDays ?? ''}" placeholder="Kategorie: ${c.shelfDays}"></label>
      <label class="field grow"><span>Nach Öffnen (Tage)</span><input class="input" name="openedDays" inputmode="numeric" value="${p.openedDays ?? ''}" placeholder="Kategorie: ${c.openedDays ?? 5}"></label></div>
      <p class="hint">Leer lassen = Wert der Kategorie verwenden. Beispiel Konserve: ungeöffnet 540 Tage, geöffnet 5 Tage.</p>
      ${(() => { const r = p.refPrice, up = unitPrice(p.id); return `<div class="row" style="margin-top:14px"><label class="field grow"><span>Preis (${data.settings?.currency || '€'})</span><input class="input" name="price" inputmode="decimal" value="${r ? priceStr(r.price) : ''}" placeholder="z.B. 2,49"></label>
      <label class="field" style="width:80px"><span>für</span><input class="input" name="pqty" inputmode="decimal" value="${r ? round(r.qty, 3) : 1}"></label>
      <label class="field" style="width:110px"><span>&nbsp;</span>${unitSelect('punit', r ? r.unit : p.unit)}</label></div>
      <p class="hint">${up && !up.manual ? `Aus deinen Einkäufen gelernt: <b>${priceTag(p.id)}</b> (${up.n}× gekauft). Ein Preis hier überschreibt das, bis du das nächste Mal einkaufst.` : up ? `Aktuell: <b>${priceTag(p.id)}</b>` : 'Noch kein Preis – trag ihn hier ein oder beim Abhaken im Korb.'}</p>`; })()}
      <div class="row" style="margin-top:8px"><label class="field grow"><span>↻ Immer mindestens da</span><input class="input" name="minQty" inputmode="decimal" value="${p.minQty || ''}" placeholder="—"></label><div class="hint" style="padding-top:14px">${esc(p.unit)}</div></div>
      <div class="sheet-actions"><button class="btn primary" type="submit">Speichern</button><button class="btn danger" type="button" data-action="product-delete" data-id="${p.id}">Löschen</button></div>
    </form>`);
}

// Kategorie bearbeiten / anlegen
function sheetCategory(id) {
  const c = id ? data.categories.find(x => x.id === id) : { name: '', emoji: '🍽', shelfDays: 7, openedDays: 3 };
  openSheet(`
    <div class="sheet-head"><h2>${id ? 'Kategorie' : 'Neue Kategorie'}</h2></div>
    <form data-form="cat-save" data-id="${id || ''}">
      <div class="row"><label class="field" style="width:76px"><span>Emoji</span><input class="input" name="emoji" value="${esc(c.emoji)}" style="text-align:center;font-size:1.3rem"></label><label class="field grow"><span>Name</span><input class="input" name="name" value="${esc(c.name)}" required></label></div>
      <div class="row"><label class="field grow"><span>Haltbar (Tage)</span><input class="input" name="shelfDays" inputmode="numeric" value="${c.shelfDays}"></label><label class="field grow"><span>Nach Öffnen (Tage)</span><input class="input" name="openedDays" inputmode="numeric" value="${c.openedDays ?? ''}"></label></div>
      <div class="sheet-actions"><button class="btn primary" type="submit">Speichern</button>${id && id !== 'cat-sonst' ? `<button class="btn danger" type="button" data-action="cat-delete" data-id="${id}">Löschen</button>` : ''}</div>
    </form>`);
}

// GitHub verbinden
function sheetGithub() {
  const g = config.github;
  openSheet(`
    <div class="sheet-head"><div class="emoji">☁️</div><h2>Mit GitHub verbinden</h2></div>
    <div class="card" style="padding:14px;margin-bottom:16px;font-size:.9rem;line-height:1.5">
      <b>So geht's (einmalig, ca. 3 Min.):</b><br>
      1. Auf GitHub ein <b>privates</b> Repo anlegen, z.B. <code>vorrat-daten</code>.<br>
      2. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Fine-grained Token erstellen</a> → „Only select repositories“ → <code>vorrat-daten</code> → Permissions: <b>Contents: Read and write</b>.<br>
      3. Token hier einfügen. Auf dem Handy dasselbe nochmal (oder denselben Token nutzen).<br>
      <span class="muted">Der Token bleibt nur auf diesem Gerät gespeichert.</span>
    </div>
    <form data-form="github-save" autocomplete="off">
      <div class="row"><label class="field grow"><span>GitHub-Benutzer</span><input class="input" name="owner" value="${esc(g.owner)}" placeholder="deinname" required autocapitalize="off"></label>
      <label class="field grow"><span>Repo</span><input class="input" name="repo" value="${esc(g.repo || 'vorrat-daten')}" required autocapitalize="off"></label></div>
      <label class="field"><span>Token</span><input class="input" name="token" type="password" value="${esc(g.token)}" placeholder="github_pat_…" required autocapitalize="off"></label>
      <div class="row"><label class="field grow"><span>Branch</span><input class="input" name="branch" value="${esc(g.branch || 'main')}" autocapitalize="off"></label><label class="field grow"><span>Ordner</span><input class="input" name="dir" value="${esc(g.dir || 'haushalte')}" autocapitalize="off"></label></div>
      <div id="gh-msg" class="hint"></div>
      <div class="sheet-actions"><button class="btn primary" type="submit">Verbinden & synchronisieren</button></div>
    </form>`);
}

// Haushalt-Menü
/** Name, bei gleichen Namen mit Kennung (jedes neue Gerät legt „Zuhause“ an) */
function hhLabel(h, alle = config.households) {
  const doppelt = alle.filter(x => x.name === h.name).length > 1;
  return esc(h.name) + (doppelt ? ` <span class="hint">(${esc(h.id)})</span>` : '');
}
function sheetHouseholds(hinweis) {
  openSheet(`
    <div class="sheet-head"><h2>Haushalt</h2></div>
    ${hinweis ? `<p class="hint" style="margin:0 2px 10px">${hinweis}</p>` : ''}
    <div class="card set">
      ${config.households.map(h => `<div class="set-row click" data-action="hh-switch" data-id="${esc(h.id)}"><span>${h.id === config.active ? '🟢' : '⚪️'}</span><b class="grow">${hhLabel(h)}</b></div>`).join('')}
    </div>
    ${Sync.configured()
      ? `<div class="section-title"><span>Im Repo, noch nicht auf diesem Gerät</span></div>
         <div class="card set" id="hh-remote"><div class="set-row"><span class="hint">Suche im Repo …</span></div></div>
         <p class="hint">Gemeinsam nutzen: auf beiden Handys denselben Haushalt auswählen.</p>`
      : `<p class="hint">Einen Haushalt mit jemandem teilen: zuerst über ⚙️ → „Sync über GitHub“ verbinden. Dann erscheinen hier alle Haushalte aus eurem Repo.</p>`}
    <div class="sheet-actions"><button class="btn" data-action="hh-new">+ Neuer Haushalt</button></div>`, () => { if (Sync.configured()) fillRemoteHouseholds(); });
}
async function fillRemoteHouseholds() {
  const box = () => $('#hh-remote');
  try {
    const list = await Sync.remoteHouseholds();
    if (!box()) return;
    const alle = [...config.households, ...list];
    box().innerHTML = list.length
      ? list.map(h => `<div class="set-row click" data-action="hh-adopt" data-id="${esc(h.id)}"><span>☁️</span><b class="grow">${hhLabel(h, alle)}</b><span class="btn small">Öffnen</span></div>`).join('')
      : '<div class="set-row"><span class="hint">Alle Haushalte aus dem Repo sind schon auf diesem Gerät.</span></div>';
  } catch (e) {
    if (box()) box().innerHTML = `<div class="set-row"><span class="hint" style="color:var(--red)">${esc(e instanceof TypeError ? 'Keine Verbindung zu GitHub. Versuch es, wenn du online bist.' : e.message)}</span></div>`;
  }
}

// ---------------------------------------------------------------- Links & Videos
function parseLinks(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(.*?)\s*\|\s*(https?:\/\/\S+)$/) || l.match(/^()(https?:\/\/\S+)$/);
    return m ? { title: m[1].trim(), url: m[2] } : null;
  }).filter(Boolean);
}
function recipeLinks(r) {
  const out = [...(r.links || [])];
  for (const u of String(r.notes || '').match(/https?:\/\/[^\s)]+/g) || []) if (!out.some(l => l.url === u)) out.push({ title: '', url: u });
  return out;
}
function ytId(url) { const m = String(url).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/); return m && m[1]; }
function linkLabel(l) {
  if (l.title) return l.title;
  try { const u = new URL(l.url); return u.hostname.replace(/^www\./, ''); } catch (e) { return l.url; }
}
function linkRow(l) {
  const yt = ytId(l.url);
  return `<div class="set-row"><span style="font-size:1.2rem">${yt ? '▶️' : '🔗'}</span><a class="grow" href="${esc(l.url)}" target="_blank" rel="noopener" style="color:var(--ink);font-weight:700;text-decoration:none">${esc(linkLabel(l))}</a>${yt ? `<button class="btn small" data-action="cook-video" data-id="${yt}">Hier ansehen</button>` : ''}</div>`;
}

// ---------------------------------------------------------------- Kochmodus
// Zutaten einem Schritt zuordnen: entweder fest (aus rezepte.json „schritte“) oder automatisch über den Text
function parseStepMap(x) {
  if (Array.isArray(x)) return Object.fromEntries(x.map(n => [String(n), 'all']));
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [String(k), v === null || v === '' ? null : v === 'all' ? 'all' : num(v)]));
  return null;
}
const STEP_STOP = new Set(['frisch', 'frische', 'passierter', 'passiert', 'gemischtes', 'gemischt', 'deli', 'schwarzer', 'schwarz', 'veganer', 'vegan', 'zum', 'oder', 'und', 'geriebener', 'crispy', 'fresh']);
const STEP_ALIAS = { semmel: 'knödelbrot', semmeln: 'knödelbrot', brot: 'knödelbrot', salzen: 'salz', pfeffern: 'pfeffer', brühe: 'gemüsebrühe', nüsse: 'erdnüsse', pilz: 'pilze' };
const stem = w => { w = w.toLowerCase(); for (const suf of ['en', 'n', 'e']) if (w.length > 4 && w.endsWith(suf)) return w.slice(0, -suf.length); return w; };
const words = t => String(t).toLowerCase().split(/[^a-zäöüß]+/).filter(w => w.length >= 3);
function mentions(text, name) {
  // Großgeschriebene Wörter im Text sind Hauptwörter – nur die dürfen Teil eines zusammengesetzten Namens sein („Reis“ → „Risottoreis“)
  const raw = String(text).split(/[^A-Za-zÄÖÜäöüß]+/).filter(w => w.length >= 3);
  const tw = raw.flatMap(w => { const l = w.toLowerCase(); return [{ w: stem(l), noun: /^[A-ZÄÖÜ]/.test(w) }, ...(STEP_ALIAS[l] ? [{ w: stem(STEP_ALIAS[l]), noun: true }] : [])]; });
  const nw = words(name).filter(w => !STEP_STOP.has(w)).map(stem);
  const full = stem(String(name).toLowerCase().replace(/[^a-zäöüß]/g, ''));
  return tw.some(({ w, noun }) => nw.includes(w) || w === full || (noun && w.length >= 4 && full.endsWith(w) && full.length - w.length >= 3) || (full.length >= 5 && w.endsWith(full)));
}
/** Menge schön formatiert: „250 ml“, „4“ (Stück), „6 Zehen“, „etwas“, „nach Bedarf“ */
function amount(qty, unit, name, factor = 1) {
  if (qty === null) return 'etwas';
  if (!qty) return 'nach Bedarf';
  const q = round(qty * factor, 2);
  const frac = v => { const w = Math.floor(v), r = round(v - w, 2), f = { 0.25: '¼', 0.5: '½', 0.75: '¾', 0.33: '⅓', 0.67: '⅔' }[r]; return f ? (w ? w + f : f) : v.toLocaleString('de-AT'); };
  if (unit === 'Stk') return /knoblauch/i.test(name || '') ? `${frac(q)} ${q === 1 ? 'Zehe' : 'Zehen'}` : frac(q);
  if (COUNT_UNITS.includes(unit)) return `${frac(q)} ${unit}`;
  return fmtQty(q, unit);
}
/** Schritt-Text mit Mengen direkt hinter der Zutat: „Warme Milch (250 ml) und Eier (4)“ */
function annotateStep(text, items, factor) {
  const done = new Set();
  return esc(text).replace(/[A-Za-zÄÖÜäöüß]{3,}/g, (w, off, all) => {
    const x = items.find(x => !done.has(x) && mentions(w, prod(x.g.productId)?.name || ''));
    if (!x) return w;
    done.add(x);
    // keine Menge anhängen, wenn sie „nach Bedarf“ ist oder schon im Text davor steht („1 l Gemüsebrühe“)
    if (!x.qty || /\d\s*[a-zA-Z]{0,3}\s*$/.test(all.slice(Math.max(0, off - 8), off))) return w;
    return `${w} <b class="amt">(${amount(x.qty, x.g.unit, prod(x.g.productId)?.name, factor)})</b>`;
  }).replace(/\n/g, '<br>');
}
function stepIngredients(r, n, text) {
  const out = [];
  for (const g of r.ingredients) {
    const p = prod(g.productId); if (!p) continue;
    if (g.steps) { if (String(n) in g.steps) { const v = g.steps[String(n)]; out.push({ g, qty: v === 'all' ? g.qty : v }); } }
    else if (mentions(text, p.name)) out.push({ g, qty: g.qty });
  }
  return out;
}
function parseSteps(notes) {
  const lines = String(notes || '').split('\n').map(l => l.trim()).filter(l => l && !/^https?:\/\/\S+$/.test(l));
  const info = [], steps = [];
  for (const l of lines) {
    const m = l.match(/^(\d+)\s*[.)]\s*(.+)$/);
    if (m) steps.push(m[2]);
    else if (steps.length) steps[steps.length - 1] += '\n' + l;
    else info.push(l);
  }
  return steps.length ? { info, steps } : { info: [], steps: info };
}
function stepTimers(text) {
  const out = [];
  const re = /(\d+(?:[.,]\d+)?)\s*(?:-\s*\d+\s*)?(min(?:uten|\.)?|std\.?|stunden?|h)\b/gi;
  let m;
  while ((m = re.exec(text))) { const n = num(m[1]); const mins = /^(std|stunde|h)/i.test(m[2]) ? n * 60 : n; if (mins > 0 && mins <= 600) out.push(mins); }
  return [...new Set(out)];
}
const cook = { open: false, rid: null, factor: 1, step: 0, timers: [], tick: null, wake: null, video: null };
const mmss = s => { s = Math.max(0, Math.ceil(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

function openCook(rid, factor) {
  cook.open = true; cook.rid = rid; cook.factor = factor || 1; cook.step = 0; cook.video = null;
  closeSheet();
  let el = $('#cook');
  if (!el) { el = document.createElement('div'); el.id = 'cook'; el.className = 'cook'; document.body.appendChild(el); }
  el.hidden = false; document.body.style.overflow = 'hidden';
  renderCook();
  // Bildschirm anlassen, solange gekocht wird
  try { navigator.wakeLock?.request('screen').then(w => { cook.wake = w; }).catch(() => { }); } catch (e) { }
}
function closeCook() {
  cook.open = false;
  const el = $('#cook'); if (el) { el.hidden = true; el.innerHTML = ''; }
  document.body.style.overflow = '';
  try { cook.wake?.release(); } catch (e) { } cook.wake = null;
  renderTimerPill();
}
function renderCook() {
  const r = data.recipes.find(x => x.id === cook.rid); if (!r) return closeCook();
  const { info, steps } = parseSteps(r.notes);
  const links = recipeLinks(r);
  const total = steps.length + 2; // Zutaten + Schritte + Fertig
  cook.step = Math.max(0, Math.min(total - 1, cook.step));
  const i = cook.step;
  let body;
  if (i === 0) {
    body = `<div class="cook-kicker">Bereitstellen · ${round(r.servings * cook.factor, 1)} Portionen</div>
      <ul class="cook-ings">${r.ingredients.map(g => { const p = prod(g.productId); return p ? `<li><label><input type="checkbox"><span><b>${amount(g.qty, g.unit, p.name, cook.factor)}</b> ${esc(p.name)}${g.optional ? ' <span class="tag">optional</span>' : ''}</span></label></li>` : ''; }).join('')}</ul>
      ${info.length ? `<div class="cook-info">${info.map(esc).join('<br>')}</div>` : ''}
      ${links.length ? `<div class="cook-links">${links.map(l => { const yt = ytId(l.url); return yt ? `<button class="chip" data-action="cook-video" data-id="${yt}">▶️ ${esc(linkLabel(l))}</button>` : `<a class="chip" href="${esc(l.url)}" target="_blank" rel="noopener">🔗 ${esc(linkLabel(l))}</a>`; }).join('')}</div>` : ''}`;
  } else if (i <= steps.length) {
    const t = steps[i - 1];
    const timers = stepTimers(t);
    body = `<div class="cook-kicker">Schritt ${i} von ${steps.length}</div>
      ${(() => { const ings = stepIngredients(r, i, t); return `<div class="cook-step">${annotateStep(t, ings, cook.factor)}</div>
      ${ings.length ? `<div class="step-ings"><small>Dafür brauchst du</small><div>${ings.map(x => `<span class="sing"><b>${amount(x.qty, x.g.unit, prod(x.g.productId)?.name, cook.factor)}</b> ${esc(prod(x.g.productId)?.name)}</span>`).join('')}</div></div>` : ''}`; })()}
      ${timers.length ? `<div class="chips" style="justify-content:center;margin-top:22px">${timers.map(m => `<button class="btn" data-action="cook-timer" data-min="${m}" data-label="Schritt ${i}">⏱ ${m < 60 ? m + ' min' : round(m / 60, 1) + ' h'} Timer starten</button>`).join('')}</div>` : ''}
`;
  } else {
    body = `<div class="cook-done">🎉</div><div class="cook-step" style="text-align:center">Fertig – guten Appetit!</div>
      <div class="sheet-actions" style="justify-content:center;max-width:420px;margin:26px auto 0"><button class="btn primary" data-action="cook-consume">Zutaten aus dem Vorrat abziehen</button></div>
      <p class="hint" style="text-align:center">Zieht die Mengen für ${round(r.servings * cook.factor, 1)} Portionen ab, das Älteste zuerst.</p>`;
  }
  const video = cook.video ? `<div class="cook-video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(cook.video)}?rel=0" title="Video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe><button class="btn small" data-action="cook-video-close">Video schließen</button></div>` : '';
  $('#cook').innerHTML = `
    <div class="cook-top">
      <button class="cook-x" data-action="cook-close" aria-label="Kochmodus schließen">✕</button>
      <div class="cook-title">${esc(r.emoji || '🍽')} ${esc(r.name)}</div>
      <div class="stepper small-stepper"><button data-action="cook-factor" data-d="-1" aria-label="weniger">−</button><output>×${round(cook.factor, 2).toLocaleString('de-AT')}</output><button data-action="cook-factor" data-d="1" aria-label="mehr">+</button></div>
    </div>
    <div class="cook-prog">${Array.from({ length: total }, (_, k) => `<span class="${k < i ? 'past' : k === i ? 'now' : ''}" data-action="cook-go" data-n="${k}"></span>`).join('')}</div>
    <div id="cook-timers" class="cook-timers"></div>
    ${video}
    <div class="cook-body" id="cook-body">${body}</div>
    <div class="cook-nav">
      <button class="btn" data-action="cook-prev" ${i === 0 ? 'disabled' : ''}>← Zurück</button>
      ${i < total - 1 ? `<button class="btn primary" data-action="cook-next">${i === 0 ? 'Los geht’s →' : 'Weiter →'}</button>` : `<button class="btn primary" data-action="cook-close">Schließen</button>`}
    </div>`;
  renderTimers();
}
function renderTimers() {
  const el = $('#cook-timers');
  if (el) el.innerHTML = cook.timers.map(t => {
    const left = (t.end - now()) / 1000;
    return `<div class="ctimer ${left <= 0 ? 'ring' : ''}"><b>${left <= 0 ? 'Fertig!' : mmss(left)}</b><span>${esc(t.label)}</span><button data-action="cook-timer-x" data-id="${t.id}" aria-label="Timer entfernen">✕</button></div>`;
  }).join('');
  renderTimerPill();
}
function renderTimerPill() {
  let pill = $('#timer-pill');
  if (!cook.timers.length || cook.open) { if (pill) pill.remove(); return; }
  if (!pill) { pill = document.createElement('button'); pill.id = 'timer-pill'; pill.className = 'timer-pill'; pill.dataset.action = 'cook-reopen'; document.body.appendChild(pill); }
  const t = [...cook.timers].sort((a, b) => a.end - b.end)[0];
  const left = (t.end - now()) / 1000;
  pill.classList.toggle('ring', left <= 0);
  pill.textContent = `⏱ ${left <= 0 ? 'Timer fertig!' : mmss(left)}`;
}
function timerTick() {
  for (const t of cook.timers) if (!t.rang && t.end <= now()) { t.rang = true; alarm(t.label); }
  renderTimers();
  if (!cook.timers.length) { clearInterval(cook.tick); cook.tick = null; }
}
function alarm(label) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let k = 0; k < 6; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = k % 2 ? 880 : 660; o.connect(g); g.connect(ctx.destination);
      const t0 = ctx.currentTime + k * 0.35; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
      o.start(t0); o.stop(t0 + 0.32);
    }
  } catch (e) { }
  if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
  try { if ('Notification' in window && Notification.permission === 'granted') navigator.serviceWorker?.getRegistration().then(reg => reg ? reg.showNotification('⏱ Timer fertig', { body: label, tag: 'timer' }) : new Notification('⏱ Timer fertig', { body: label })); } catch (e) { }
  toast(`⏱ Timer fertig: ${esc(label)}`);
}
// Wischen im Kochmodus
let touchX = null;
document.addEventListener('touchstart', e => { if (cook.open && e.target.closest('#cook-body')) touchX = e.touches[0].clientX; }, { passive: true });
document.addEventListener('touchend', e => {
  if (touchX == null) return;
  const dx = e.changedTouches[0].clientX - touchX; touchX = null;
  if (Math.abs(dx) > 60) { cook.step += dx < 0 ? 1 : -1; renderCook(); }
});
document.addEventListener('keydown', e => {
  if (!cook.open || e.target.matches('input, textarea')) return;
  if (e.key === 'ArrowRight') { cook.step++; renderCook(); }
  if (e.key === 'ArrowLeft') { cook.step--; renderCook(); }
  if (e.key === 'Escape') closeCook();
});

// ---------------------------------------------------------------- Eigene Dialoge (statt confirm/prompt – funktionieren überall)
function dialog({ text, input, multiline, value = '', ok = 'OK', cancel = 'Abbrechen', placeholder }) {
  return new Promise(resolve => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg dlg';
    bg.innerHTML = `<form class="sheet" style="max-width:440px">
      <p style="font-size:1.05rem;line-height:1.45;margin:4px 2px 16px;white-space:pre-line">${esc(text)}</p>
      ${input ? (multiline ? `<textarea class="input" name="v" style="min-height:220px" placeholder="${esc(placeholder || '500 g Mehl\n2 Eier\n…\n1. Erster Schritt')}">${esc(value)}</textarea>` : `<input class="input" name="v" value="${esc(value)}" style="margin-bottom:4px">`) : ''}
      <div class="sheet-actions"><button type="button" class="btn" data-x="cancel">${esc(cancel)}</button><button class="btn primary" type="submit">${esc(ok)}</button></div></form>`;
    const done = v => { bg.remove(); resolve(v); };
    const f = bg.querySelector('form');
    f.addEventListener('submit', e => { e.preventDefault(); e.stopPropagation(); done(input ? f.v.value.trim() || null : true); });
    bg.addEventListener('click', e => { if (e.target === bg || e.target.dataset.x === 'cancel') { e.stopPropagation(); done(input ? null : false); } });
    document.body.appendChild(bg);
    setTimeout(() => (input ? f.v : f.querySelector('[type=submit]')).focus(), 30);
  });
}
const askConfirm = (text, ok = 'Ja', cancel = 'Abbrechen') => dialog({ text, ok, cancel });
const askText = (text, value = '') => dialog({ text, input: true, value, ok: 'Speichern' });

// ---------------------------------------------------------------- Toast
let toastTimer;
function toast(msg, undoFn, extra, ms) {
  if (undoFn && undoFn.fertig) undoFn.fertig();
  const t = $('#toast');
  t.innerHTML = `<span>${msg}</span>${extra ? `<button data-action="toast-extra" class="tx">${extra.label}</button>` : ''}${undoFn ? '<button data-action="undo" class="tu" aria-label="Rückgängig" title="Rückgängig">↶</button>' : ''}`;
  ui.lastUndo = undoFn || null; ui.toastExtra = extra ? extra.fn : null;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show'); ui.lastUndo = null; ui.toastExtra = null; }, ms || (extra ? 8000 : undoFn ? 5000 : 2600));
}
function safeRender() {
  const ae = document.activeElement;
  if (ae && ae.matches('input, textarea, select') && ($('#view').contains(ae) || $('#sheet-root').contains(ae))) { ui.needsRender = true; return; }
  render();
}
document.addEventListener('focusout', () => { if (ui.needsRender) setTimeout(() => { if (ui.needsRender && !document.activeElement?.matches('input, textarea, select')) { ui.needsRender = false; render(); } }, 250); });
/** Rückgängig: nimmt nur zurück, was die eigene Aktion geändert hat. Was inzwischen vom anderen Handy kam, bleibt.
 *  Alles wird als NEUE Änderung geschrieben (frische Zeitstempel), damit es auch hält, wenn der Sync die Aktion schon verteilt hat.
 *  Der Stand nach der Aktion wird festgehalten, sobald der Toast mit dem Knopf erscheint (undo.fertig). */
function snapshot() {
  const kopie = () => JSON.parse(JSON.stringify(Object.fromEntries([...COLLECTIONS, 'name', 'settings'].map(k => [k, data[k]]))));
  const vor = kopie(), hh = config.active;
  let nach = null;
  const undo = () => {
    if (config.active !== hh) return;   // anderer Haushalt aktiv → nichts anfassen
    undo.fertig();
    const t = now();
    for (const col of COLLECTIONS) {
      const alt = new Map(vor[col].map(r => [r.id, r])), neu = new Map(nach[col].map(r => [r.id, r]));
      const out = [];
      for (const x of data[col]) {
        const a = alt.get(x.id), n = neu.get(x.id);
        if (!a && n) { data.deleted[x.id] = Math.max(t, (x.updatedAt || 0) + 1); continue; }   // durch die Aktion dazugekommen → weg
        if (!a || !n || stable(a) === stable(n)) { out.push(x); continue; }   // nicht von der Aktion berührt
        const r = { ...x };
        for (const k of new Set([...Object.keys(a), ...Object.keys(n)])) if (stable(a[k]) !== stable(n[k])) { if (k in a) r[k] = a[k]; else delete r[k]; }
        r.updatedAt = Math.max(t, (x.updatedAt || 0) + 1);
        out.push(r);
      }
      const da = new Set(data[col].map(x => x.id));
      for (const a of vor[col]) if (!neu.has(a.id) && !da.has(a.id))   // durch die Aktion gelöscht → zurück
        out.push({ ...a, updatedAt: Math.max(t, (data.deleted[a.id] || 0) + 1) });
      data[col] = out;
    }
    if (stable([vor.name, vor.settings]) !== stable([nach.name, nach.settings])) {
      data.name = vor.name; data.settings = vor.settings; data.metaUpdatedAt = Math.max(t, (data.metaUpdatedAt || 0) + 1);
    }
    commit(); toast('Rückgängig gemacht');
  };
  undo.fertig = () => { if (!nach && config.active === hh) nach = kopie(); };
  return undo;
}

// ---------------------------------------------------------------- Aktionen
const actions = {
  goto: el => navigate(el.dataset.tab),
  'plan-day': el => sheetPlanDay(el.dataset.d),
  'plan-set': el => { const x = { id: uid(), date: el.dataset.d, recipeId: el.dataset.id, factor: 1 }; data.plan.push(x); commit(x); sheetPlanDay(el.dataset.d); },
  'plan-del': el => { const x = data.plan.find(y => y.id === el.dataset.id); removeRec('plan', x.id); commit(); sheetPlanDay(x.date); },
  'plan-open': el => { const x = data.plan.find(y => y.id === el.dataset.id); closeSheet(); ui.recipeSel = null; sheetRecipe(x.recipeId, x.factor || 1); },
  'plan-factor': el => {
    const x = data.plan.find(y => y.id === el.dataset.id); const st = [0.5, 1, 1.5, 2, 3, 4];
    let i = st.indexOf(x.factor || 1); if (i < 0) i = 1; x.factor = st[Math.max(0, Math.min(st.length - 1, i + +el.dataset.d))]; commit(x); sheetPlanDay(x.date);
  },
  'plan-add': () => { const r = data.recipes.find(x => x.id === ui.recipeId); const d = planDays().find(d => !planOn(d).length) || today(); const x = { id: uid(), date: d, recipeId: r.id, factor: ui.recipeFactor || 1 }; data.plan.push(x); closeSheet(); commit(x); toast(`📅 ${d === today() ? 'Heute' : WD[parseYmd(d).getDay()]}: ${esc(r.name)}`); },
  'plan-auto': () => {
    const undo = snapshot();
    const used = new Set(data.plan.filter(x => planDays().includes(x.date)).map(x => x.recipeId));
    const pool = data.recipes.map(r => ({ r, s: scoreRecipe(r) })).filter(x => !used.has(x.r.id)).sort((a, b) => (canCook(b.r) - canCook(a.r)) || b.s.score - a.s.score);
    let n = 0;
    for (const d of planDays()) { if (planOn(d).length || !pool.length) continue; const { r } = pool.shift(); data.plan.push({ id: uid(), date: d, recipeId: r.id, factor: 1, updatedAt: now() }); n++; }
    commit(); toast(n ? `✨ ${n}` : '✓', undo);
  },
  'plan-shop': () => {
    const undo = snapshot();
    const b = planNeeds();
    for (const x of b) addToShopping(x.pid, x.unit && x.base === 1 && !x.qty ? 1 : x.qty || 1, x.unit, x.rid);
    commit(); toast(b.length ? `🛒 +${b.length}` : '✓ Alles da', b.length ? undo : null);
  },
  season: () => sheetSeason(),
  scan: el => openScanner(el.dataset.ctx),
  'scan-close': () => closeScanner(),
  'ing-paste': async () => {
    const t = await dialog({ text: '📋', input: true, multiline: true, ok: '✓' });
    if (!t) return;
    const { ings, steps } = parseRecipeText(t);
    const rows = $('#ing-rows');
    $$('.ing-edit', rows).forEach(r => { if (!$('[name=iname]', r).value.trim()) r.remove(); });
    for (const g of ings) {
      rows.insertAdjacentHTML('beforeend', ui.ingRowTpl);
      const r = rows.lastElementChild;
      $('[name=iname]', r).value = g.name; $('[name=iqty]', r).value = g.qty ? numStr(g.qty) : '';
      const sel = $('[name=iunit]', r); if (UNITS.includes(g.unit)) sel.value = g.unit;
    }
    if (steps.length) { const n = $('.sheet [name=notes]'); n.value = (n.value ? n.value.trim() + '\n' : '') + steps.map((x, k) => `${k + 1}. ${x}`).join('\n'); }
    toast(`✓ ${ings.length} + ${steps.length}`);
  },
  'toast-extra': () => { const f = ui.toastExtra; $('#toast').classList.remove('show'); ui.toastExtra = null; if (f) f(); },
  undo: () => { const u = ui.lastUndo; $('#toast').classList.remove('show'); if (u) u(); },
  'sync-now': () => { if (Sync.configured()) Sync.run(true); else { navigate('mehr'); setTimeout(sheetGithub, 50); } },
  'sync-all': () => Sync.run(true),

  // Vorrat
  'pantry-sort': el => { ui.pantrySort = el.dataset.v; render(); },
  'pantry-edit': el => sheetPantryEdit(el.dataset.id),
  'pantry-add': el => sheetPantryAdd(el.dataset.cat),
  'hh-dec': el => {
    const items = data.pantry.filter(i => i.productId === el.dataset.id).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
    const it = items[0]; if (!it) return;
    if (it.qty <= 1) removeRec('pantry', it.id); else it.qty = round(it.qty - 1, 3);
    commit(it);
  },
  'hh-inc': el => {
    const p = prod(el.dataset.id);
    const it = data.pantry.filter(i => i.productId === p.id && i.unit === p.unit).pop();
    if (it) { it.qty = round(it.qty + 1, 3); commit(it); }
    else { const n = newPantryItem(p.id, 1, p.unit); data.pantry.push(n); commit(n); }
  },
  'hh-buy': el => { const p = prod(el.dataset.id); const s = addToShopping(p.id, 1, p.unit); commit(s); toast(`${esc(p.name)} auf der Einkaufsliste`); },
  'exp-plus': el => { const f = el.closest('form'); f.expiresAt.value = addDays(f.expiresAt.value || today(), +el.dataset.n); },
  'pantry-used': el => {
    const undo = snapshot();
    const i = data.pantry.find(x => x.id === el.dataset.id);
    const name = prod(i.productId)?.name;
    removeRec('pantry', i.id); closeSheet(); commit();
    toast(`${esc(name)} aufgebraucht`, undo);
  },
  'money-month': el => {
    const cur = monthKey(today()), m = ui.moneyMonth || cur;
    const k = el.dataset.k || shiftMonth(m, +el.dataset.d);
    ui.moneyMonth = k > cur ? cur : k; render();
  },
  'pantry-waste': el => {
    const undo = snapshot();
    const i = data.pantry.find(x => x.id === el.dataset.id);
    const v = itemValue(i);
    data.waste.push({ id: uid(), productId: i.productId, qty: i.qty, unit: i.unit, value: v, date: today(), updatedAt: now() });
    removeRec('pantry', i.id); closeSheet(); commit();
    toast(`${esc(prod(i.productId)?.name)} weggeworfen${v ? ` (${money(v)})` : ''}`, undo);
  },
  'pantry-rebuy': el => {
    const i = data.pantry.find(x => x.id === el.dataset.id);
    const s = addToShopping(i.productId, prod(i.productId)?.unit === i.unit ? i.qty : 1, i.unit);
    closeSheet(); commit(s); toast(`${esc(prod(i.productId)?.name)} auf die Liste gesetzt`);
  },

  // Einkaufsliste
  'toggle-check': el => {
    const s = data.shopping.find(x => x.id === el.dataset.id); if (!s) return;
    const p = prod(s.productId);
    if (!s.checked) {
      learnCatOrder(p.categoryId);
      s.checked = true; s.checkedAt = now(); s.haken = { [geraet()]: s.checkedAt };
      if (navigator.vibrate) navigator.vibrate(15);
      commit(s);
    } else {
      s.checked = false; delete s.checkedAt; delete s.haken; s.hakenAb = now();
      commit(s);
    }
  },
  'list-edit': el => sheetListEdit(el.dataset.id),
  receipt: () => pickReceipt(),
  'receipt-photo': () => receiptPhoto(),
  'receipt-text': () => receiptText(),
  'receipt-edit': () => editReceiptText(),
  'ocr-close': () => { try { scan.ocr?.terminate(); } catch (e) { } scan.ocr = null; $('#ocr')?.remove(); },
  'cart-to-pantry': () => {
    const undo = snapshot();
    const cart = data.shopping.filter(s => s.checked);
    cartToPantry(cart); commit();
    toast(`🧺 ${cart.length} → Vorrat`, undo);
  },
  'list-delete': el => {
    const undo = snapshot(); const s = data.shopping.find(x => x.id === el.dataset.id);
    if (s?.auto) { const p = prod(s.productId); if (p) { p.restockMuted = true; p.updatedAt = now(); } }
    removeRec('shopping', el.dataset.id); closeSheet(); commit(); toast('Entfernt', undo);
  },
  'quick-cat': el => { ui.quickCat = el.dataset.id; updateQuickInfo(); $('#quick-input')?.focus(); },

  // Rezepte
  'recipe-open': (el, ev) => { ev.stopPropagation(); ui.recipeSel = null; sheetRecipe(el.dataset.id); },
  'recipe-new': () => sheetRecipeEdit(null),
  'recipe-edit': el => sheetRecipeEdit(el.dataset.id),
  factor: el => {
    const steps = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10];
    let idx = steps.indexOf(ui.recipeFactor); if (idx < 0) idx = 1;
    idx = Math.max(0, Math.min(steps.length - 1, idx + +el.dataset.d));
    ui.recipeFactor = steps[idx]; ui.recipeSel = null; renderRecipeSheet();
  },
  'recipe-to-list': () => {
    const r = data.recipes.find(x => x.id === ui.recipeId);
    const undo = snapshot();
    const needs = recipeNeeds(r, ui.recipeFactor).filter(n => ui.recipeSel[n.p.id]);
    for (const n of needs) {
      if (n.free) addToShopping(n.p.id, 1, n.buyUnit, r.id);
      else if (n.buy > 0) addToShopping(n.p.id, n.buy, n.buyUnit, r.id);
      else addToShopping(n.p.id, n.need, n.ing.unit, r.id);
    }
    closeSheet(); navigate('liste');
    commit();
    toast(`${needs.length} Zutaten für ${esc(r.name)} (×${ui.recipeFactor}) hinzugefügt`, undo);
  },
  'cook-open': () => openCook(ui.recipeId, ui.recipeFactor),
  'cook-close': () => closeCook(),
  'cook-reopen': () => { const id = cook.rid; if (id && data.recipes.find(r => r.id === id)) { const st = cook.step; openCook(id, cook.factor); cook.step = st; renderCook(); } },
  'cook-next': () => { cook.step++; renderCook(); $('#cook-body')?.scrollTo?.(0, 0); },
  'cook-prev': () => { cook.step--; renderCook(); },
  'cook-go': el => { cook.step = +el.dataset.n; renderCook(); },
  'cook-factor': el => {
    const steps = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10];
    let idx = steps.indexOf(cook.factor); if (idx < 0) idx = 1;
    cook.factor = steps[Math.max(0, Math.min(steps.length - 1, idx + +el.dataset.d))]; renderCook();
  },
  'cook-timer': el => {
    const mins = num(el.dataset.min);
    cook.timers.push({ id: uid(), label: el.dataset.label + ` · ${mins} min`, end: now() + mins * 60000 });
    if (!cook.tick) cook.tick = setInterval(timerTick, 1000);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => { });
    renderTimers();
  },
  'cook-timer-x': el => { cook.timers = cook.timers.filter(t => t.id !== el.dataset.id); renderTimers(); },
  'cook-video': el => { if (!cook.open) { openCook(ui.recipeId, ui.recipeFactor); } cook.video = el.dataset.id; renderCook(); },
  'cook-video-close': () => { cook.video = null; renderCook(); },
  'cook-consume': () => {
    const r = data.recipes.find(x => x.id === cook.rid);
    const undo = snapshot();
    const used = consumeRecipe(r, cook.factor);
    commit();
    closeCook();
    toast(`Guten Appetit! 😋`, undo, { label: '🍱 Reste', fn: () => addLeftover(r) });
  },
  'recipe-cooked': async () => {
    const r = data.recipes.find(x => x.id === ui.recipeId);
    if (!(await askConfirm(`${r.name} (×${ui.recipeFactor}) gekocht? Die Zutaten werden aus dem Vorrat abgezogen.`))) return;
    const undo = snapshot();
    consumeRecipe(r, ui.recipeFactor);
    closeSheet(); commit();
    toast(`Guten Appetit! 😋`, undo, { label: '🍱 Reste', fn: () => addLeftover(r) });
  },
  'recipe-delete': async el => {
    if (!(await askConfirm('Rezept löschen?'))) return;
    const undo = snapshot(); removeRec('recipes', el.dataset.id); closeSheet(); commit(); toast('Rezept gelöscht', undo);
  },
  'ing-add': () => { $('#ing-rows').insertAdjacentHTML('beforeend', ui.ingRowTpl); $('#ing-rows .ing-edit:last-child input').focus(); },
  'ing-del': el => el.closest('.ing-edit').remove(),

  // Artikel & Kategorien
  'product-edit': el => sheetProduct(el.dataset.id),
  'product-delete': el => {
    const id = el.dataset.id;
    const usedIn = data.recipes.filter(r => r.ingredients.some(i => i.productId === id)).length + data.pantry.filter(i => i.productId === id).length + data.shopping.filter(s => s.productId === id).length;
    if (usedIn) return toast('Wird noch im Vorrat, auf der Liste oder in Rezepten verwendet');
    removeRec('products', id); closeSheet(); commit();
  },
  'cat-edit': el => sheetCategory(el.dataset.id),
  'cat-new': () => sheetCategory(null),
  'cat-delete': el => {
    const id = el.dataset.id;
    data.products.filter(p => p.categoryId === id).forEach(p => { p.categoryId = 'cat-sonst'; p.updatedAt = now(); });
    removeRec('categories', id); closeSheet(); commit();
  },

  // Haushalte
  'hh-menu': () => sheetHouseholds(),
  'hh-switch': el => {
    if (el.dataset.id === config.active) return closeSheet();
    config.active = el.dataset.id; saveConfig();
    data = loadHH(config.active) || (Sync.configured() ? ersatzStand(config.active) : emptyData('Haushalt')); migrate(data);
    closeSheet(); render(); Sync.schedule(100); importRecipeFile();
    toast(`Haushalt: ${esc(data.name)}`);
  },
  'hh-adopt': async el => {
    if (el.dataset.busy) return;
    el.dataset.busy = '1'; el.style.opacity = '.5';
    try {
      await Sync.adopt(el.dataset.id);
      closeSheet(); render(); Sync.schedule(100); importRecipeFile();
      toast(`Haushalt: ${esc(data.name)}`);
    } catch (e) {
      delete el.dataset.busy; el.style.opacity = '';
      toast(esc(e instanceof TypeError ? 'Keine Verbindung zu GitHub. Versuch es, wenn du online bist.' : e.message));
    }
  },
  'hh-new': async () => {
    const name = await askText('Name des Haushalts (z.B. „WG“, „Eltern“):'); if (!name) return;
    const id = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) + '-' + Math.random().toString(36).slice(2, 6);
    const withSamples = await askConfirm('Mit Beispiel-Rezepten und -Artikeln starten?', 'Mit Beispielen', 'Leer starten');
    const d = withSamples ? seedData(name) : emptyData(name);
    if (withSamples) d.pantry = [];
    saveHH(id, d);
    config.households.push({ id, name }); config.active = id; saveConfig();
    migrate(d); data = d; closeSheet(); render(); Sync.schedule(100); importRecipeFile();
  },
  'hh-rename': async () => { const n = await askText('Neuer Name:', data.name); if (!n) return; data.name = n; data.metaUpdatedAt = now(); commit(); },
  'hh-delete': async () => {
    if (!(await askConfirm(`„${data.name}“ nur von diesem Gerät entfernen?\n\nAuf anderen Handys und im Repo bleibt er. Du kannst ihn jederzeit über „Gemeinsamen Haushalt öffnen“ zurückholen.`, 'Entfernen'))) return;
    forgetHousehold(config.active); render();
  },
  'hh-destroy': async () => {
    const id = config.active, name = data.name, geteilt = Sync.configured();
    const text = geteilt
      ? `„${name}“ ganz löschen?\n\nVorrat, Einkaufsliste und Rezepte darin sind dann weg, auch auf allen anderen Handys, die diesen Haushalt nutzen (beim nächsten Öffnen).\n\nNur im Verlauf eures GitHub-Repos bleibt eine Kopie.`
      : `„${name}“ löschen?\n\nVorrat, Einkaufsliste und Rezepte darin sind dann weg.`;
    if (!(await askConfirm(text, 'Ganz löschen'))) return;
    if (geteilt) {
      try { await Sync.removeRemote(id, name); }
      catch (e) { toast(esc(e instanceof TypeError || !navigator.onLine ? 'Keine Verbindung zu GitHub. Ganz löschen geht nur online.' : 'Löschen hat nicht geklappt: ' + e.message)); return; }
    }
    forgetHousehold(id); render();
    toast(`„${esc(name)}“ gelöscht`);
  },

  // GitHub
  'github-setup': () => sheetGithub(),
  'github-disconnect': async () => {
    if (!(await askConfirm('Sync trennen? Die Daten bleiben lokal und im Repo erhalten.'))) return;
    config.github.token = ''; saveConfig(); Sync.set('off'); render();
  },

  // Daten
  export: () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `vorrat-${config.active}-${today()}.json`; a.click();
  },
  import: () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = async () => {
      try {
        const d = JSON.parse(await inp.files[0].text());
        if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.products)) throw new Error('kein Vorrat-Export');
        migrate(d);
        // In der Sicherung noch da, hier inzwischen gelöscht: nachfragen, sonst bliebe es wegen der Lösch-Markierung still weg
        const weg = COLLECTIONS.flatMap(c => d[c].filter(r => (data.deleted[r.id] || 0) >= (r.updatedAt || 0) && data.deleted[r.id] && !data.redirects?.[r.id] && !data[c].some(x => x.id === r.id)));
        if (weg.length && await askConfirm(`In der Sicherung sind ${weg.length} Einträge, die hier gelöscht oder verbraucht wurden. Auch wiederherstellen?`, 'Wiederherstellen', 'Nur Neues')) for (const r of weg) r.updatedAt = data.deleted[r.id] + 1;
        const undo = snapshot();
        data = mergeData(data, d); commit(); toast('Importiert & zusammengeführt', undo);
      } catch (e) { toast('Datei konnte nicht gelesen werden'); }
    };
    inp.click();
  },
  seed: async () => {
    if (!(await askConfirm('Beispiel-Rezepte, -Artikel und -Vorrat hinzufügen?'))) return;
    const undo = snapshot(); const s = seedData(data.name); migrate(s);
    for (const c of COLLECTIONS) for (const r of s[c]) if (!data[c].find(x => x.id === r.id)) data[c].push(r);
    commit(); toast('Beispieldaten geladen', undo);
  },
  wipe: async () => {
    if (!(await askConfirm(`Alle Daten in „${data.name}“ löschen? (Kategorien bleiben)`))) return;
    const undo = snapshot();
    for (const c of ['products', 'pantry', 'recipes', 'shopping']) [...data[c]].forEach(r => removeRec(c, r.id));
    commit(); toast('Haushalt geleert', undo);
  },
};

// ---------------------------------------------------------------- Formulare
const forms = {
  'receipt-save': f => {
    const undo = snapshot(); const rows = ui.receipt.rows; let n = 0;
    rows.forEach((r, k) => {
      if (!f['on' + k].checked) return;
      const name = f['n' + k].value.trim(); if (!name) return;
      const existed = prodByName(name);
      const unit = f['u' + k].value, qty = menge(f['q' + k].value, unit) || 1, price = priceVal(f['p' + k].value);
      const p = ensureProduct(name, existed ? null : f['c' + k].value, unit);
      if (!existed) { p.categoryId = f['c' + k].value; p.unit = unit; }
      if (r.src) { const key = letters(cleanReceiptName(r.src)); if (key && letters(p.name) !== key) { p.aliases = [...new Set([...(p.aliases || []), key])]; } }
      p.updatedAt = now();
      const listId = r.cartId || data.shopping.find(s => s.checked && s.productId === p.id)?.id;
      buyIntoPantry(p.id, qty, unit, price, listId);
      if (listId) removeRec('shopping', listId);
      n++;
    });
    closeSheet(); commit();
    toast(`🧺 ${n} → Vorrat`, undo);
  },
  'quick-add': f => {
    const inp = $('#quick-input');
    const { name, qty, unit } = parseQuick(inp.value);
    if (!name) return;
    const existed = !!prodByName(name);
    const p = ensureProduct(name, existed ? null : ui.quickCat, unit);
    const s = addToShopping(p.id, ...(unit ? [qty || 1, unit] : mengeOhneEinheit(p, qty)));
    inp.value = ''; ui.quickCat = null;
    commit(s, existed ? null : p);
    $('#quick-input')?.focus();
    toast(`${esc(p.name)} ${existed ? '' : `(neu: ${esc(cat(p.categoryId).name)}) `}auf der Liste`);
  },
  'pantry-save': f => {
    const i = data.pantry.find(x => x.id === f.dataset.id);
    const q = menge(f.qty.value, f.unit.value);
    if (q <= 0) { removeRec('pantry', i.id); closeSheet(); commit(); return; }
    const kauf = i.purchaseId && purchaseById(i.purchaseId), ganz = !!kauf && compatible(kauf.unit, i.unit) && Math.abs(toBase(kauf.qty, kauf.unit) - toBase(i.qty, i.unit)) < 1e-6;
    i.qty = q; i.unit = f.unit.value;
    if (f.expiresAt.value) i.expiresAt = f.expiresAt.value;
    const pr = f.price.value === f.price.defaultValue ? null : priceVal(f.price.value);   // nur wenn wirklich geändert
    if (pr != null) {
      const pu = i.purchaseId && purchaseById(i.purchaseId);
      if (pu) {
        // Preis gilt für die Menge hier; ist schon etwas verbraucht, auf den ganzen Kauf hochrechnen
        if (ganz || !compatible(pu.unit, i.unit)) Object.assign(pu, { price: pr, qty: i.qty, unit: i.unit });
        else pu.price = round(pr * toBase(pu.qty, pu.unit) / toBase(i.qty, i.unit), 2);
        pu.updatedAt = now();
      }
      setRefPrice(i.productId, pr, i.qty, i.unit);
    }
    closeSheet(); commit(i, prod(i.productId));
  },
  'pantry-add': f => {
    const name = f.name.value.trim(); if (!name) return;
    const existed = prodByName(name);
    const p = ensureProduct(name, f.categoryId.value, f.unit.value);
    if (!existed) { p.categoryId = f.categoryId.value; p.unit = f.unit.value; }
    const item = newPantryItem(p.id, menge(f.qty.value, f.unit.value) || 1, f.unit.value, f.expiresAt.value);
    if (f.opened.checked) setOpened(item, true);
    data.pantry.push(item);
    closeSheet(); commit(item, existed ? null : p);
    toast(`${esc(p.name)} im Vorrat`);
  },
  'list-save': f => {
    const s = data.shopping.find(x => x.id === f.dataset.id);
    s.qty = menge(f.qty.value, f.unit.value) || 1; s.unit = f.unit.value;
    const p = prod(s.productId);
    if (p.categoryId !== f.categoryId.value) { p.categoryId = f.categoryId.value; p.updatedAt = now(); }
    const pr = priceVal(f.price.value);
    if (pr != null) setRefPrice(p.id, pr, s.qty, s.unit);
    closeSheet(); commit(s, p);
  },
  'recipe-save': f => {
    const ings = $$('.ing-edit', f).map(row => ({ name: $('[name=iname]', row).value.trim(), qty: menge($('[name=iqty]', row).value, $('[name=iunit]', row).value), unit: $('[name=iunit]', row).value })).filter(x => x.name);
    const touched = [];
        let r = f.dataset.id ? data.recipes.find(x => x.id === f.dataset.id) : null;
    const ingredients = ings.map(x => {
      const ex = prodByName(x.name); const p = ensureProduct(x.name, null, x.unit); if (!ex) touched.push(p);
      const old = r?.ingredients.find(i => i.productId === p.id);
      return { productId: p.id, qty: x.qty || 0, unit: x.unit, ...(old?.optional ? { optional: true } : {}), ...(old?.steps ? { steps: old.steps } : {}) };
    });
    if (!r) { r = { id: uid() }; data.recipes.push(r); }
    Object.assign(r, { name: f.name.value.trim(), emoji: f.emoji.value.trim() || '🍽', servings: num(f.servings.value) || 1, ingredients, notes: f.notes.value, links: parseLinks(f.links.value) });
    closeSheet(); commit(r, ...touched);
    sheetRecipe(r.id);
  },
  'product-save': f => {
    const p = prod(f.dataset.id);
    p.name = f.name.value.trim(); p.categoryId = f.categoryId.value; p.unit = f.unit.value;
    p.shelfDays = f.shelfDays.value === '' ? undefined : num(f.shelfDays.value);
    p.openedDays = f.openedDays.value === '' ? undefined : num(f.openedDays.value);
    p.minQty = f.minQty.value.trim() === '' ? undefined : Math.max(0, num(f.minQty.value));
    const pr = priceVal(f.price.value);
    const r = p.refPrice;
    if (pr == null) { if (r) delete p.refPrice; }
    else if (!r || r.price !== pr || r.qty !== (num(f.pqty.value) || 1) || r.unit !== f.punit.value) setRefPrice(p.id, pr, num(f.pqty.value) || 1, f.punit.value);
    closeSheet(); commit(p);
  },
  'cat-save': f => {
    let c = f.dataset.id ? data.categories.find(x => x.id === f.dataset.id) : null;
    if (!c) { c = { id: 'cat-' + uid().slice(0, 8), order: data.categories.length + 1 }; data.categories.push(c); }
    Object.assign(c, { name: f.name.value.trim(), emoji: f.emoji.value.trim() || '📦', shelfDays: num(f.shelfDays.value), openedDays: f.openedDays.value === '' ? undefined : num(f.openedDays.value) });
    closeSheet(); commit(c);
  },
  'github-save': async f => {
    const msg = $('#gh-msg');
    config.github = { owner: f.owner.value.trim(), repo: f.repo.value.trim(), token: f.token.value.trim(), branch: f.branch.value.trim() || 'main', dir: f.dir.value.trim() || 'haushalte' };
    saveConfig();
    msg.textContent = 'Teste Verbindung…'; msg.style.color = '';
    try {
      await Sync.test();
      msg.textContent = 'Verbunden ✓ Suche vorhandene Haushalte…';
      const added = await Sync.discover();
      await Sync.run(true);
      if (Sync.state === 'error') throw new Error(Sync.msg);
      closeSheet(); render();
      toast(added ? `Verbunden – ${added} Haushalt(e) aus dem Repo geladen` : 'Verbunden & synchronisiert ✓');
      if (added) sheetHouseholds('Welchen Haushalt wollt ihr gemeinsam nutzen? Tippe ihn an.');
    } catch (e) {
      msg.textContent = e.message; msg.style.color = 'var(--red)';
    }
  },
};

// ---------------------------------------------------------------- Events
// Navigation über #hash, damit die Zurück-Geste am Handy funktioniert
function navigate(tab) {
  const h = tab === 'home' ? '' : tab;
  if (location.hash.slice(1) === h) { ui.tab = tab; closeSheet(); render(); return; }
  if (h) location.hash = h; else history.pushState(null, '', location.pathname + location.search), onHash();
}
function onHash() { ui.tab = location.hash.slice(1) || 'home'; closeSheet(); if (cook.open) closeCook(); closeScanner(); render(); scrollTo(0, 0); }
window.addEventListener('hashchange', onHash);
window.addEventListener('popstate', onHash);
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-action]')) { e.preventDefault(); e.target.click(); }
});

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault();
  forms[f.dataset.form]?.(f);
});
document.addEventListener('input', e => {
  const k = e.target.dataset.input;
  if (k === 'pantry-q') { ui.pantryQ = e.target.value; render(); }
  else if (k === 'recipe-q') { ui.recipeQ = e.target.value; render(); }
  else if (k === 'quick') updateQuickInfo();
  else if (k === 'rc-name') { const card = e.target.closest('.rc'); const known = !!prodByName(e.target.value); card.classList.toggle('new', !known); $('.rc-cat', card).hidden = known; }
  else if (k === 'pa-name') updatePantryAddForm(e.target.form);
  else if (k === 'ing-name') {
    // Einheit des bekannten Artikels übernehmen
    const p = prodByName(e.target.value);
    if (p) { const sel = e.target.closest('.ing-edit').querySelector('[name=iunit]'); sel.value = p.unit; }
  }
});
document.addEventListener('change', e => {
  const t = e.target, k = t.dataset.change;
  if (t.name === 'categoryId' && t.form?.dataset.form === 'pantry-add') { t.form.dataset.touchedCat = '1'; const p = prodByName(t.form.name.value); if (!p) t.form.expiresAt.value = addDays(today(), cat(t.value).shelfDays); }
  if (!k) return;
  if (k === 'toggle-open') {
    const i = data.pantry.find(x => x.id === t.dataset.id);
    setOpened(i, t.checked);
    const f = t.form; f.expiresAt.value = i.expiresAt;
    $('#open-hint').textContent = i.opened ? `offen – jetzt haltbar bis ${fmtDate(i.expiresAt)}` : `danach noch ${openedDays(prod(i.productId))} Tage haltbar`;
    commit(i);
  } else if (k === 'cat-days') {
    const c = data.categories.find(x => x.id === t.dataset.id);
    c[t.dataset.field] = t.value === '' ? undefined : num(t.value); commit(c);
  } else if (k === 'price') {
    const sh = data.shopping.find(x => x.id === t.dataset.id); if (!sh) return;
    sh.price = priceVal(t.value);
    commit(sh);
  } else if (k === 'currency') {
    data.settings.currency = t.value.trim() || '€'; data.metaUpdatedAt = now(); commit();
  } else if (k === 'warn-days') {
    data.settings.warnDays = Math.max(0, num(t.value)); data.metaUpdatedAt = now(); commit();
  } else if (k === 'notify') {
    config.notify = t.checked; saveConfig();
    if (t.checked && 'Notification' in window) Notification.requestPermission().then(p => { if (p !== 'granted') { config.notify = false; saveConfig(); render(); toast('Benachrichtigungen wurden im Browser blockiert'); } else notifyIfNeeded(true); });
  } else if (k === 'recipe-sel') {
    ui.recipeSel[t.dataset.id] = t.checked; renderRecipeSheet();
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

// ---------------------------------------------------------------- Benachrichtigungen
async function notifyIfNeeded(force) {
  if (!config.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (!force && config.lastNotified === today()) return;
  const urg = urgentItems();
  if (!urg.length) return;
  const body = urg.slice(0, 5).map(i => `${prod(i.productId)?.name} (${daysLabel(daysLeft(i)).big === 'heute' ? 'heute' : daysLeft(i) < 0 ? 'abgelaufen' : daysLeft(i) + ' T.'})`).join(', ');
  const title = `${urg.length} ${urg.length === 1 ? 'Sache muss' : 'Sachen müssen'} bald weg`;
  try {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg) reg.showNotification(title, { body, icon: 'icon-192.png', tag: 'vorrat' });
    else new Notification(title, { body, icon: 'icon-192.png' });
    config.lastNotified = today(); saveConfig();
  } catch (e) { console.warn(e); }
}

// ---------------------------------------------------------------- Rezepte aus rezepte.json (im App-Repo)
// Neue oder geänderte Rezepte aus der Datei werden übernommen. Im App gelöschte Rezepte kommen nicht zurück.
const slug = s => s.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const catByName = n => n && data.categories.find(c => norm(c.name) === norm(n))?.id;
async function importRecipeFile() {
  let list;
  try { const r = await fetch('rezepte.json', { cache: 'no-cache' }); if (!r.ok) return; list = await r.json(); } catch (e) { return; }
  if (data.ersatz) return;   // erst den echten Stand aus dem Repo holen
  if (!Array.isArray(list)) list = list.rezepte || [];
  data.importedRecipes = data.importedRecipes || {};
  const touched = [];
  let changed = false;
  for (const x of list) {
    if (!x || !x.name) continue;
    const id = x.id || 'r-' + slug(x.name);
    const h = JSON.stringify(x);
    if (data.importedRecipes[id] === h) continue;
    data.importedRecipes[id] = h; changed = true;
    if (data.deleted[id] && !(data.fileRemoved || {})[id]) continue; // in der App gelöscht → nicht zurückholen
    if (data.fileRemoved) delete data.fileRemoved[id];
    const ingredients = (x.zutaten || []).filter(z => z && z.name).map(z => {
      const unit = UNITS.includes(z.einheit) ? z.einheit : (UNIT_ALIASES[norm(z.einheit)] || 'Stk');
      const ex = prodByName(z.name);
      const p = ensureProduct(z.name, catByName(z.kategorie) || null, unit);
      if (!ex) touched.push(p);
      return { productId: p.id, qty: z.menge == null || z.menge === '' ? 0 : num(z.menge), unit, ...(z.optional ? { optional: true } : {}), ...(z.schritte ? { steps: parseStepMap(z.schritte) } : {}) };
    });
    let r = data.recipes.find(r => r.id === id);
    if (r && r.importedAt && (r.updatedAt || 0) > r.importedAt + 2000) {
      // in der App bearbeitet → nur die Schritt-Zuordnung aus der Datei übernehmen, nichts überschreiben
      for (const g of r.ingredients) { const f = ingredients.find(x => x.productId === g.productId); if (f?.steps && !g.steps) g.steps = f.steps; }
      r.updatedAt = now(); r.importedAt = r.updatedAt; touched.push(r); continue;
    }
    if (!r) { r = { id }; data.recipes.push(r); }
    r.importedAt = now() + 10;
    Object.assign(r, { name: x.name, emoji: x.emoji || '🍽', servings: num(x.portionen) || 2, ingredients, notes: x.zubereitung || '', links: (x.links || []).map(l => typeof l === 'string' ? { title: '', url: l } : { title: l.titel || l.title || '', url: l.url }).filter(l => /^https?:\/\//.test(l.url || '')) });
    touched.push(r);
  }
  // Rezepte, die aus der Datei entfernt wurden, auch in der App entfernen
  const fileIds = new Set(list.filter(x => x && x.name).map(x => x.id || 'r-' + slug(x.name)));
  for (const id of Object.keys(data.importedRecipes)) {
    if (fileIds.has(id)) continue;
    delete data.importedRecipes[id]; changed = true;
    if (data.recipes.find(r => r.id === id)) { removeRec('recipes', id); data.fileRemoved = { ...(data.fileRemoved || {}), [id]: true }; }
  }
  // Artikel, die nur durch eine alte Version der Datei entstanden sind und nirgends mehr vorkommen, aufräumen
  const used = new Set([...data.recipes.flatMap(r => r.ingredients.map(i => i.productId)), ...data.pantry.map(i => i.productId), ...data.shopping.map(s => s.productId)]);
  const OLD = ['Blattspinat (TK)', 'Quinoa', 'Kichererbsen', 'Sojasauce', 'Hokkaido-Kürbis', 'Ingwer', 'Gemüsebrühe', 'Kürbiskernöl', 'Kräuterseitlinge', 'Panko', 'Sonnenblumenöl', 'Champignons', 'Weißwein', 'Limette', 'Sesam', 'Avocado', 'Gurke', 'Karotten', 'Eier', 'Milch', 'Mehl', 'Butter', 'Parmesan', 'Knödelbrot', 'Risottoreis', 'Paprikapulver'];
  if (!data.cleanedOld) {
    for (const p of [...data.products]) if (!p.id.startsWith('p-') && OLD.includes(p.name) && !used.has(p.id)) removeRec('products', p.id);
    data.cleanedOld = true; changed = true;
  }
  if (touched.length) commit(...touched);
  else if (changed) commit();
}

// ---------------------------------------------------------------- Start
function init() {
  ensureHousehold();
  // alte Version: abgehakte Einträge waren schon im Vorrat → nur aus der Liste nehmen
  const moved = data.shopping.filter(s => s.checked && s.pantryItemId);
  moved.forEach(s => removeRec('shopping', s.id));
  if (moved.length) saveHH(config.active, data);
  render();
  Sync.set(Sync.configured() ? 'ok' : 'off');
  // erst abgleichen: vielleicht hat das andere Handy den Wagen schon eingeräumt
  (Sync.configured() ? Sync.run(true) : Promise.resolve()).then(wagenAufraeumen);
  notifyIfNeeded();
  importRecipeFile();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { render(); Sync.schedule(200); notifyIfNeeded(); } });
  window.addEventListener('online', () => Sync.schedule(200));
  setInterval(() => { if (document.visibilityState === 'visible') Sync.schedule(0); }, 60000);
  // gemeinsam einkaufen: während die Liste offen ist, alle 6 Sekunden abgleichen
  setInterval(() => { if (document.visibilityState === 'visible' && ui.tab === 'liste' && Sync.configured() && !Sync.running) Sync.run(); }, 6000);
  // alte Wochenplan-Einträge aufräumen
  const oldPlan = data.plan.filter(x => x.date < addDays(today(), -14)); oldPlan.forEach(x => removeRec('plan', x.id)); if (oldPlan.length) saveHH(config.active, data);
  // Änderungen aus einem anderen Tab übernehmen
  window.addEventListener('storage', e => { if (e.key === HH_KEY(config.active) && e.newValue) { data = JSON.parse(e.newValue); migrate(data); render(); } });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    // auch beim Zurückkehren in die offene App nach einer neuen Version schauen
    navigator.serviceWorker.register('sw.js').then(reg => document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => { }); })).catch(() => { });
  }
}
init();
