// Keeps the currency dictionaries current: every ISO 4217 code the runtime knows (fiat) and the top-100 coins by
// market cap from CoinGecko (crypto). Only adds values; never removes or renames what editors have set.
const FIAT_FIELDS = { bank: ['Account Currency'], exchange: ['Supported Fiat'], converter: ['Fiat', 'Cash'] };
const CRYPTO_FIELDS = { exchange: ['Supported Crypto'], converter: ['Crypto'] };
export async function topCoins(env){
  if (!env.COINGECKO_KEY) return [];
  const r = await fetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1', { headers: { 'x-cg-demo-api-key': env.COINGECKO_KEY, accept: 'application/json' } });
  if (!r.ok) return [];
  return (await r.json()).map(c => String(c.symbol || '').toUpperCase()).filter(s => /^[A-Z0-9]{2,10}$/.test(s));
}
export function fiatCodes(){ try { return Intl.supportedValuesOf('currency'); } catch (e) { return []; } }
export async function updateDictionaries(env, who = 'Claude (monthly update)'){
  const row = await env.DB.prepare("SELECT data FROM sections WHERE name = 'adm'").first(); if (!row) return { error: 'No dictionaries saved yet' };
  const adm = JSON.parse(row.data), fiat = fiatCodes(), coins = await topCoins(env), added = {};
  const add = (kind, fields, values) => fields.forEach(n => { const f = ((adm[kind] || {}).fields || []).find(x => x.n === n); if (!f) return; f.o = f.o || [];
    const have = new Set(f.o.map(v => String(v).toUpperCase())), fresh = values.filter(v => !have.has(v)); if (fresh.length){ f.o.push(...fresh); added[`${kind}: ${n}`] = fresh; } });
  Object.entries(FIAT_FIELDS).forEach(([k, fs]) => add(k, fs, fiat));
  Object.entries(CRYPTO_FIELDS).forEach(([k, fs]) => add(k, fs, coins));
  const n = Object.values(added).flat().length;
  if (n){ await env.DB.batch([
    env.DB.prepare("UPDATE sections SET data = ?1, updated_at = datetime('now') WHERE name = 'adm'").bind(JSON.stringify(adm)),
    env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who, `Dictionaries: added ${n} values (${Object.entries(added).map(([k, v]) => k + ' +' + v.length).join(', ')})`),
    env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'")]); }
  return { added, total: n, coinsChecked: coins.length, fiatChecked: fiat.length };
}
