// Everything Claude (the "Agent" role) may read and change. Partner links, rating and internal notes are never exposed or writable.
const INTERNAL = ['partner', 'partnerOpen', 'aff', 'notes', 'adjReason', 'adjUntil', 'ratingBase', 'adj', 'rating'];
export const KIND = { bank: 'bank', exchange: 'exchange', converter: 'converter', regulator: 'regulator' };
/* field → where it lives. t: a = list, s = text, n = number, tri = Yes/No/Unknown. at: 'item' | 'detail' | 'attrs' */
export const FIELDS = {
  bank: {
    'Name': ['item', 'name', 's'], 'Country of registration': ['item', 'country', 's'], 'Customer Segment': ['item', 'seg', 'a'], 'Business focus': ['item', 'focus', 'a'],
    'Company Type': ['item', 'ctype', 'a'], 'License type': ['item', 'license', 's'], 'Account Currency': ['item', 'cur', 'a'], 'Commissions': ['item', 'comm', 's'],
    'Crypto-Friendly': ['item', 'crypto', 'tri'], 'Logo URL': ['item', 'logoUrl', 's'], 'Regulators': ['detail', 'regulators', 'a'], 'Authorities': ['detail', 'auth', 'a'], 'Features': ['detail', 'features', 'a'],
    'Supported languages': ['detail', 'languages', 'a'], 'Mobile App': ['detail', 'mobile', 'a'], 'Products': ['detail', 'products', 'a'], 'Risk': ['detail', 'risk', 's'],
    'AML Tolerance': ['detail', 'aml', 's'], 'International Transfers': ['detail', 'transfers', 'a'], 'Card Networks / Card Schemes': ['detail', 'cards', 'a'],
    'Description': ['detail', 'desc', 's'], 'Full legal name': ['detail', 'fullName', 's'], 'Website': ['detail', 'website', 's'], 'Email': ['detail', 'email', 's'], 'Phone': ['detail', 'phone', 's'],
    'Address': ['detail', 'address', 's'], 'Identification number': ['detail', 'idn', 's'], 'SWIFT code': ['detail', 'swift', 's'], 'CEO': ['detail', 'ceo', 's'], 'Chair of the board': ['detail', 'cob', 's'],
    'Year of foundation': ['detail', 'founded', 'n'], 'Number of ATMs': ['detail', 'atms', 'n'], 'Number of branches': ['detail', 'branches', 'n'], 'App Store link': ['detail', 'ios', 's'], 'Google Play link': ['detail', 'play', 's'],
    'Area served': ['detail', 'area', 'areaobj'], 'Social media': ['detail', 'social', 'obj'], 'Ticker': ['detail', 'ticker', 's'], 'Subsidiary organizations': ['detail', 'subsidiaries', 's'], 'Best for': ['detail', 'bestFor', 's'], 'App Store link (business)': ['detail', 'iosBiz', 's'], 'Google Play link (business)': ['detail', 'playBiz', 's']
  },
  exchange: {
    'CoinGecko ID': ['item', 'cg', 's'], 'Name': ['item', 'name', 's'], 'Country of registration': ['item', 'country', 's'], 'Crypto Exchange Type': ['item', 'type', 'a'], 'License type': ['item', 'license', 'a'],
    'Asset Type': ['item', 'products', 'a'], 'Supported Fiat': ['item', 'fiat', 'a'], 'Supported Crypto': ['item', 'cryptos', 'a'], 'Supported Networks': ['item', 'networks', 'a'],
    'AMM vs Order Book (toggle)': ['item', 'amm', 'a'], "Exchange's TVL (minimum)": ['item', 'tvl', 's'], 'Margin trading': ['item', 'margin', 's'], 'Non-custodial': ['item', 'noncust', 'tri'],
    'Smart Contract Verified': ['item', 'scv', 'tri'], 'KYC / Verification': ['item', 'kyc', 'tri'], 'Features': ['item', 'features', 'a'], 'Area served': ['item', 'area', 'a'],
    'Number of Assets': ['item', 'coins', 'n'], 'Trading Pairs': ['item', 'pairs', 'n'], 'Trading fees': ['item', 'trading_fees', 's'], 'Deposit / withdrawal fees': ['item', 'deposit_withdrawal', 's'],
    'Minimal deposit': ['item', 'minimal_deposit', 's'], 'Website': ['item', 'site', 's'], 'Description': ['item', 'desc', 's'], 'Year of foundation': ['item', 'year_of_foundation', 'n'],
    'App Store link': ['item', 'ios', 's'], 'Google Play link': ['item', 'play', 's'], 'Social media': ['item', 'social', 'obj'], 'Logo URL': ['item', 'logoUrl', 's'], '*': ['attrs', null, 'any']
  },
  converter: {
    'Name': ['item', 'name', 's'], 'Country of registration': ['item', 'country', 's'], 'Cash': ['item', 'fiat', 'a'], 'Crypto': ['item', 'cryptos', 'a'], 'Area served': ['item', 'area', 'a'],
    'Fees': ['item', 'fees', 's'], 'Website': ['item', 'site', 's'], 'Description': ['item', 'desc', 's'], 'Year of foundation': ['item', 'year_of_foundation', 'n'],
    'App Store link': ['item', 'ios', 's'], 'Google Play link': ['item', 'play', 's'], 'Social media': ['item', 'social', 'obj'], 'Logo URL': ['item', 'logoUrl', 's'], '*': ['attrs', null, 'any']
  },
  regulator: { 'Abbreviation': ['item', 'abbr', 's'], 'Full name': ['item', 'name', 's'], 'Country': ['item', 'country', 's'], 'Official website': ['item', 'site', 's'], 'Year founded': ['item', 'founded', 'n'], 'Description': ['item', 'desc', 's'], 'Types of regulation': ['item', 'types', 'a'], 'Logo URL': ['item', 'logo', 's'] }
};
/* changes that need two independent sources and your approval */
export const IMPORTANT = new Set(['Name', 'Country of registration', 'License type', 'Regulators', 'Authorities', 'Company Type', 'Crypto Exchange Type', 'Risk', 'AML Tolerance', 'Full name', 'Abbreviation', 'Types of regulation']);
export const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return null; } };
const sameSite = (a, b) => a && b && (a === b || a.endsWith('.' + b) || b.endsWith('.' + a));

export async function getItem(env, kind, id){
  const row = await env.DB.prepare('SELECT data FROM items WHERE kind = ?1 AND id = ?2').bind(kind, String(id)).first();
  if (!row) return null;
  const it = JSON.parse(row.data);
  const d = kind === 'bank' ? JSON.parse(((await env.DB.prepare("SELECT data FROM items WHERE kind = 'detail' AND id = ?1").bind(String(id)).first()) || { data: '{}' }).data) : null;
  return { it, d };
}
export function readField(kind, rec, field){
  const map = FIELDS[kind][field] || FIELDS[kind]['*']; if (!map) return undefined;
  const [at, key] = map;
  if (at === 'attrs') return (rec.it.attrs || {})[field];
  if (map[2] === 'areaobj') return rec.d && rec.d.area ? Object.fromEntries(Object.entries(rec.d.area).map(([k, v]) => [k, String(v).split(', ').filter(Boolean)])) : {};
  return (at === 'detail' ? rec.d : rec.it)[key];
}
export function publicView(kind, rec){
  const clean = o => o ? Object.fromEntries(Object.entries(o).filter(([k]) => !INTERNAL.includes(k))) : o;
  return { ...clean(rec.it), ...(rec.d ? { detail: clean(rec.d) } : {}) };
}
/* validates one change; returns {ok, important, value, error} */
export function checkChange(kind, rec, ch, options, site){
  const map = FIELDS[kind][ch.field] || FIELDS[kind]['*'];
  if (!map) return { ok: false, error: `Unknown field "${ch.field}"` };
  const srcs = (ch.sources || []).filter(u => /^https?:\/\//.test(u));
  if (!srcs.length) return { ok: false, error: 'At least one source URL is required' };
  const important = IMPORTANT.has(ch.field);
  if (important){
    const hosts = [...new Set(srcs.map(host).filter(Boolean))];
    const indep = hosts.filter(h => !sameSite(h, site));
    if (hosts.length < 2 || !indep.length) return { ok: false, error: 'Important change: needs 2+ sources from different sites, at least one independent of the company (e.g. the regulator register)' };
  }
  let v = ch.value; const t = map[2];
  if (t === 'a'){ if (!Array.isArray(v)) v = String(v).split(/;\s*|,\s*/).filter(Boolean); }
  if (t === 'n'){ v = v === null || v === '' ? null : Number(v); if (v !== null && !isFinite(v)) return { ok: false, error: 'Number expected' }; }
  if (t === 'tri'){ if (!['Yes', 'No', 'Unknown'].includes(v)) return { ok: false, error: 'Use Yes, No or Unknown' }; }
  if (t === 'obj' && (typeof v !== 'object' || Array.isArray(v))) return { ok: false, error: 'Object expected, e.g. {"X":"https://x.com/..."}' };
  if (t === 'areaobj'){ const CONT = ['Africa', 'Asia', 'Australia and Oceania', 'Europe', 'North America', 'South America']; if (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k => !CONT.includes(k))) return { ok: false, error: `Object by continent expected: {"Europe":["Austria",...]}. Continents: ${CONT.join(', ')}` }; }
  const allowed = options && options[ch.field];
  if (allowed){ const bad = (Array.isArray(v) ? v : [v]).filter(x => x != null && x !== '' && !allowed.includes(x)); if (bad.length) return { ok: false, error: `Not in the dictionary: ${bad.join(', ')}. Use get_field_options.` }; }
  return { ok: true, important, value: v, sources: srcs };
}
export function applyChange(kind, rec, field, v){
  const map = FIELDS[kind][field] || FIELDS[kind]['*']; const [at, key, t] = map;
  const tri = x => x === 'Yes' ? true : x === 'No' ? false : null;
  if (at === 'attrs'){ (rec.it.attrs ||= {})[field] = v; return; }
  const tgt = at === 'detail' ? (rec.d ||= {}) : rec.it;
  if (t === 'areaobj'){ tgt.area = Object.fromEntries(Object.entries(v).filter(([, l]) => l && l.length).map(([k, l]) => [k, (Array.isArray(l) ? l : [l]).join(', ')])); return; }
  if (t === 'tri') tgt[key] = tri(v);
  else if (key === 'license' && kind === 'bank') tgt[key] = Array.isArray(v) ? v[0] || '' : v;
  else if ((key === 'tvl' || key === 'margin') && Array.isArray(v)) tgt[key] = v[0] || '';
  else tgt[key] = v;
}
export async function saveItem(env, kind, id, rec, note){
  const stmts = [env.DB.prepare("INSERT INTO items (kind, id, data, updated_at) VALUES (?1, ?2, ?3, datetime('now')) ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(kind, String(id), JSON.stringify(rec.it))];
  if (rec.d) stmts.push(env.DB.prepare("INSERT INTO items (kind, id, data, updated_at) VALUES ('detail', ?1, ?2, datetime('now')) ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(String(id), JSON.stringify(rec.d)));
  if (note) stmts.push(env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind('Claude', note));
  await env.DB.batch(stmts);
}
