// "Follow changes": what exactly changed in a company profile, and how important it is.
// The cron keeps a snapshot of each followed company, compares it with the live profile and records the differences in item_changes:
//   alert     — licence or regulator removed, a hack or incident added, the profile withdrawn, a sharp rating drop, a new warning  → sent at once
//   important — rating, licences and regulators added, fees, gifts, country, risk / AML level, KYC …                                 → weekly digest
//   minor     — any other public field (description, contacts, apps …), only the field name is shown                               → weekly digest, "everything" mode only
// Internal fields (partner links, notes, rating adjustments) are never compared or mentioned.

export const MODES = ['all', 'important', 'alerts'];
const SKIP = new Set(['partner', 'partnerOpen', 'aff', 'affp', 'notes', 'adjReason', 'adjUntil', 'source', 'ratingBase', 'adj', 'verified',
  'id', 'updated', 'rating', 'logo', 'logoUrl', 'status', 'web_traffic', 'market_share', 'sources', 'i18n', 'warning']);
const LABEL = { name: 'Name', country: 'Country of registration', license: 'Licence', regulators: 'Regulators', auth: 'Authorities', comm: 'Commissions',
  trading_fees: 'Trading fees', deposit_withdrawal: 'Deposit / withdrawal fees', minimal_deposit: 'Minimal deposit', fees: 'Fees', risk: 'Risk', aml: 'AML tolerance',
  crypto: 'Crypto-friendly', kyc: 'KYC / verification', noncust: 'Non-custodial', gifts: 'Gifts and promotions', hacks: 'Security incidents', incidents: 'Incidents',
  desc: 'Description', site: 'Website', website: 'Website', email: 'Email', phone: 'Phone', address: 'Address', ios: 'App Store app', play: 'Google Play app', social: 'Social media',
  fiat: 'Supported fiat', cryptos: 'Supported crypto', networks: 'Networks', area: 'Area served', features: 'Features', products: 'Products', cards: 'Card networks',
  transfers: 'International transfers', languages: 'Languages', mobile: 'Mobile app', ceo: 'CEO', cob: 'Chair of the board', fullName: 'Full legal name', idn: 'Identification number',
  swift: 'SWIFT code', founded: 'Year of foundation', year_of_foundation: 'Year of foundation', coins: 'Number of assets', pairs: 'Trading pairs', type: 'Exchange type',
  seg: 'Customer segment', focus: 'Business focus', ctype: 'Company type', cur: 'Account currencies', pros: 'Pros', cons: 'Cons', tvl: 'TVL', margin: 'Margin trading',
  amm: 'AMM / order book', scv: 'Smart contract verified', earn: 'Earn', security: 'Security', chat: 'Support chat', attrs: 'Details' };
const label = k => LABEL[k] || k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const EXTRA_KEY = { bank: 'bank', exchange: 'exchanges', converter: 'converters' };
const IMPORTANT_KEYS = { bank: ['name', 'country', 'comm', 'risk', 'aml', 'crypto'], exchange: ['name', 'country', 'trading_fees', 'deposit_withdrawal', 'minimal_deposit', 'kyc', 'noncust'], converter: ['name', 'country', 'fees'] };
const arr = v => Array.isArray(v) ? v.map(x => String(x)).filter(Boolean) : v == null || v === '' ? [] : String(v).split(/\s*[,;]\s*/).filter(Boolean);
const txt = v => v == null ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
const short = (v, n = 90) => { const s = txt(v).replace(/\s+/g, ' ').trim(); return !s ? '—' : s.length > n ? s.slice(0, n - 1) + '…' : s; };
const hash = v => { const s = JSON.stringify(v ?? null); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };

/* what is kept for a company between two checks */
export function snapshot(kind, it, d, x){
  it = it || {}; d = d || {}; x = x || {};
  const s = { rating: it.rating == null ? null : Math.round(Number(it.rating) * 100) / 100, hidden: it.status === 'HIDDEN', warning: it.warning || d.warning || '', v: {}, h: {} };
  s.v.license = arr(it.license);
  if (kind === 'bank'){ s.v.regulators = arr(d.regulators); s.v.auth = arr(d.auth); }
  for (const k of IMPORTANT_KEYS[kind] || []) s.v[k] = k in it ? it[k] ?? '' : d[k] ?? '';
  s.v.gifts = [...(x.gifts || []).map(g => g[0]), ...(x.promotions || []).map(p => p[0])].filter(Boolean);
  s.v.hacks = (x.hacks || []).map(h => [h[0], h[1]].filter(Boolean).join(' · '));
  s.v.incidents = (x.incidents || []).map(h => [h[0], h[1]].filter(Boolean).join(' · '));
  for (const src of [it, d]) for (const [k, v] of Object.entries(src)) if (!SKIP.has(k) && !(k in s.v)) s.h[k] = hash(v);
  return s;
}

/* the differences between two snapshots, as [level, field, text] */
export function diff(kind, a, b){
  const out = [], add = (level, field, text) => out.push([level, field, text]);
  if (!a || !b) return out;
  if (!a.hidden && b.hidden) add('alert', 'status', 'The profile was withdrawn from Finyway ratings');
  if (a.hidden && !b.hidden) add('important', 'status', 'The profile is listed on Finyway again');
  if (b.warning && b.warning !== a.warning) add('alert', 'warning', 'Warning: ' + short(b.warning, 200));
  if (a.rating != null && b.rating != null && Math.round(Math.abs(b.rating - a.rating) * 100) >= 5){
    const d = b.rating - a.rating; add(d <= -0.5 ? 'alert' : 'important', 'rating', `Rating ${d > 0 ? 'up' : 'down'}: ${a.rating.toFixed(2)} → ${b.rating.toFixed(2)}`);
  } else if (a.rating == null && b.rating != null) add('important', 'rating', `Rating: ${b.rating.toFixed(2)}`);
  for (const k of ['license', 'regulators', 'auth']){
    const was = a.v[k] || [], now = b.v[k] || [], gone = was.filter(x => !now.includes(x)), added = now.filter(x => !was.includes(x));
    if (gone.length) add('alert', k, `${label(k)} removed: ${short(gone, 160)}`);
    if (added.length) add('important', k, `${label(k)} added: ${short(added, 160)}`);
  }
  for (const k of ['hacks', 'incidents']){ const added = (b.v[k] || []).filter(x => !(a.v[k] || []).includes(x)); if (added.length) add('alert', k, `New ${k === 'hacks' ? 'security incident' : 'incident'}: ${short(added, 160)}`); }
  { const was = a.v.gifts || [], now = b.v.gifts || [], added = now.filter(x => !was.includes(x)), gone = was.filter(x => !now.includes(x));
    if (added.length) add('important', 'gifts', `New gift or promotion: ${short(added, 160)}`); if (gone.length) add('important', 'gifts', `Gift or promotion ended: ${short(gone, 160)}`); }
  for (const k of IMPORTANT_KEYS[kind] || []) if (txt(a.v[k]) !== txt(b.v[k])) add('important', k, `${label(k)}: ${short(a.v[k])} → ${short(b.v[k])}`);
  const minor = [...new Set([...Object.keys(a.h || {}), ...Object.keys(b.h || {})])].filter(k => (a.h || {})[k] !== (b.h || {})[k]);
  if (minor.length) add('minor', 'other', `Also updated: ${minor.map(label).join(', ')}`);
  return out;
}

/* tables and columns (created on first use, so an older database keeps working) */
const ready = new WeakSet();
export async function ensureTables(env){
  const db = env.DB; if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS item_snapshots (kind TEXT NOT NULL, item_id TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime(\'now\')), PRIMARY KEY (kind, item_id))').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS item_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id TEXT NOT NULL, level TEXT NOT NULL, field TEXT, text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime(\'now\')))').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_changes_item ON item_changes(kind, item_id, id)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS author_sent (follow_id INTEGER NOT NULL, slug TEXT NOT NULL, PRIMARY KEY (follow_id, slug))').run();
  for (const c of ["mode TEXT NOT NULL DEFAULT 'important'", 'last_change INTEGER NOT NULL DEFAULT 0', 'last_alert INTEGER NOT NULL DEFAULT 0', 'last_digest TEXT'])
    { try { await db.prepare('ALTER TABLE follows ADD COLUMN ' + c).run(); } catch (e) {} }
  ready.add(db);
}

async function extraFor(env){ const r = await env.DB.prepare("SELECT data FROM sections WHERE name = 'extra'").first().catch(() => null); try { return r ? JSON.parse(r.data) : {}; } catch (e) { return {}; } }
async function liveSnapshot(env, kind, id, extra){
  const row = await env.DB.prepare('SELECT data FROM items WHERE kind = ?1 AND id = ?2').bind(kind, String(id)).first(); if (!row) return null;
  const d = kind === 'bank' ? JSON.parse(((await env.DB.prepare("SELECT data FROM items WHERE kind = 'detail' AND id = ?1").bind(String(id)).first()) || { data: '{}' }).data) : {};
  return snapshot(kind, JSON.parse(row.data), d, ((extra || {})[EXTRA_KEY[kind]] || {})[id]);
}
/* called when someone starts following: the starting point for later comparisons */
export async function baseline(env, kind, id){
  await ensureTables(env);
  if (await env.DB.prepare('SELECT 1 FROM item_snapshots WHERE kind = ?1 AND item_id = ?2').bind(kind, String(id)).first()) return;
  const s = await liveSnapshot(env, kind, id, await extraFor(env)); if (s) await env.DB.prepare('INSERT OR IGNORE INTO item_snapshots (kind, item_id, data) VALUES (?1, ?2, ?3)').bind(kind, String(id), JSON.stringify(s)).run();
}
/* compare every followed company with its snapshot; returns the number of changes recorded */
export async function detectChanges(env){
  await ensureTables(env);
  const items = (await env.DB.prepare('SELECT DISTINCT kind, item_id FROM follows').all()).results; if (!items.length) return 0;
  const extra = await extraFor(env); let n = 0;
  for (const { kind, item_id } of items){
    const now = await liveSnapshot(env, kind, item_id, extra); if (!now) continue;
    const prev = await env.DB.prepare('SELECT data FROM item_snapshots WHERE kind = ?1 AND item_id = ?2').bind(kind, item_id).first();
    const changes = prev ? diff(kind, JSON.parse(prev.data), now) : [];
    for (const [level, field, text] of changes){ await env.DB.prepare('INSERT INTO item_changes (kind, item_id, level, field, text) VALUES (?1, ?2, ?3, ?4, ?5)').bind(kind, item_id, level, field, text).run(); n++; }
    if (!prev || changes.length) await env.DB.prepare("INSERT INTO item_snapshots (kind, item_id, data, updated_at) VALUES (?1, ?2, ?3, datetime('now')) ON CONFLICT(kind, item_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(kind, item_id, JSON.stringify(now)).run();
  }
  return n;
}

/* a new follow starts from the current profile: earlier changes are not sent */
export async function startFollow(env, email, kind, id){
  await baseline(env, kind, id);
  await env.DB.prepare('UPDATE follows SET last_change = (SELECT COALESCE(MAX(id), 0) FROM item_changes c WHERE c.kind = ?2 AND c.item_id = ?3), last_alert = (SELECT COALESCE(MAX(id), 0) FROM item_changes c WHERE c.kind = ?2 AND c.item_id = ?3) WHERE email = ?1 AND kind = ?2 AND item_id = ?3')
    .bind(email, kind, String(id)).run();
}
export const MODE_TEXT = { all: 'every change', important: 'important changes', alerts: 'urgent alerts only' };
