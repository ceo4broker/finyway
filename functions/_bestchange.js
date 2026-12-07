// Live exchange directions of swap services listed on BestChange (Russian-speaking exchangers such as E-obmen and Prostocash).
// Once a day the cron downloads BestChange's public rates archive (info.zip), finds our swap services in it and stores, per service,
// which coin+network pairs, fiat currencies and directions it currently offers (sections.markets.bc). Rates themselves are not stored or shown.
// The site uses these only where the owner left the fields empty (the owner's own values always win). Off by default: set BESTCHANGE=1 to turn the daily update on.
const CRYPTO = { BTC: 'BTC Bitcoin', BTCLN: 'BTC Lightning', ETH: 'ETH ERC-20', USDTTRC20: 'USDT TRC-20', USDTERC20: 'USDT ERC-20', USDTBEP20: 'USDT BEP-20', USDTSOL: 'USDT SPL',
  USDTTON: 'USDT TON', USDTPOL: 'USDT Polygon', USDTMATIC: 'USDT Polygon', USDTARB: 'USDT Arbitrum', USDCERC20: 'USDC ERC-20', USDCBEP20: 'USDC BEP-20', USDCSOL: 'USDC SPL', USDCPOL: 'USDC Polygon',
  LTC: 'LTC Litecoin', TRX: 'TRX Tron', TON: 'TON TON', SOL: 'SOL Solana', XRP: 'XRP XRP Ledger', DOGE: 'DOGE Dogecoin', BCH: 'BCH Bitcoin Cash', ADA: 'ADA Cardano', DOT: 'DOT Polkadot',
  BNBBEP20: 'BNB BEP-20', DAIERC20: 'DAI ERC-20', DAI: 'DAI ERC-20', AVAX: 'AVAX Avalanche C-Chain', SHIBERC20: 'SHIB ERC-20', LINK: 'LINK ERC-20' };
const OTHER_CRYPTO = /^(XMR|ZEC|DASH|ETC|XLM|ATOM|NEAR|ALGO|XTZ|EOS|NEO|WAVES|VET|FTM|KAS|NOT|APT|SUI|PAXG|XAUT)/;
const FIAT = ['RUB', 'USD', 'EUR', 'UAH', 'KZT', 'BYN', 'GBP', 'TRY', 'AZN', 'AMD', 'GEL', 'UZS', 'KGS', 'TJS', 'MDL', 'PLN', 'CNY', 'AED', 'THB', 'INR', 'CAD', 'CHF', 'CZK', 'IDR', 'VND', 'BRL', 'ARS', 'MXN'];
const kindOf = code => CRYPTO[code] ? 'crypto' : OTHER_CRYPTO.test(code) ? 'crypto' : /^CASH/.test(code) ? 'cash' : FIAT.includes(code.slice(-3)) ? 'fiat' : null;
const norm = s => String(s || '').toLowerCase().replace(/\.(com|net|org|io|ru|cc|pro|me|biz)$/, '').replace(/[^a-z0-9]/g, '');
const latin1 = b => { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; };   // ASCII files (codes, exchanger names) — no Cyrillic needed

/* minimal ZIP reader: central directory → entries; deflate via DecompressionStream */
export async function unzip(buf, names){
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = {};
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50){ eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  let p = dv.getUint32(eocd + 16, true); const n = dv.getUint16(eocd + 10, true);
  for (let k = 0; k < n; k++){
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = latin1(u8.subarray(p + 46, p + 46 + nlen)); p += 46 + nlen + elen + clen;
    if (!names.includes(name)) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = u8.subarray(start, start + csize);
    if (method === 0){ out[name] = latin1(data); continue; }
    if (method !== 8) continue;
    const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    out[name] = latin1(new Uint8Array(await new Response(ds).arrayBuffer()));
  }
  return out;
}
const rows = t => String(t || '').split(/\r?\n/).filter(Boolean).map(l => l.split(';'));

/* from the archive files to what each of our swap services offers */
export function directionsFor(files, convs){
  const exch = rows(files['bm_exch.dat']).map(r => ({ id: r[0], name: r[1] })), codes = Object.fromEntries(rows(files['bm_cycodes.dat']).map(r => [r[0], String(r[1] || '').toUpperCase()]));
  const want = convs.map(c => ({ id: c.id, keys: [norm(c.bcName || ''), norm(c.name), norm((c.site || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0])].filter(Boolean) }));
  const match = {}; for (const e of exch){ const k = norm(e.name); const w = want.find(x => x.keys.includes(k)); if (w && !match[e.id]) match[e.id] = w.id; }
  const res = {};
  for (const r of rows(files['bm_rates.dat'])){
    const cid = match[r[2]]; if (cid == null) continue;
    const give = codes[r[0]], get = codes[r[1]]; if (!give || !get) continue;
    const kg = kindOf(give), kt = kindOf(get); if (!kg || !kt) continue;
    const x = res[cid] ||= { cnets: new Set(), fiat: new Set(), dirs: new Set(), pairs: 0, top: [] };
    x.pairs++; if (x.top.length < 40) x.top.push([give, get]);
    for (const [c, k] of [[give, kg], [get, kt]]){ if (k === 'crypto' && CRYPTO[c]) x.cnets.add(CRYPTO[c]); if (k === 'fiat' || k === 'cash') x.fiat.add(c.slice(-3)); }
    const D = { 'crypto>crypto': 'Crypto → Crypto', 'crypto>fiat': 'Crypto → Fiat', 'fiat>crypto': 'Fiat → Crypto', 'crypto>cash': 'Crypto → Cash', 'cash>crypto': 'Cash → Crypto' }[kg + '>' + kt]; if (D) x.dirs.add(D);
  }
  return Object.fromEntries(Object.entries(res).map(([id, x]) => [id, { cnets: [...x.cnets].sort(), fiat: [...x.fiat].sort(), dirs: [...x.dirs], pairs: x.pairs, top: x.top }]));
}

export async function refreshBestChange(env){
  if (env.BESTCHANGE !== '1') return { skipped: 'BESTCHANGE is not 1' };
  const convs = (await env.DB.prepare("SELECT id, data FROM items WHERE kind = 'converter'").all()).results.map(r => ({ id: r.id, ...JSON.parse(r.data) })).filter(c => c.status !== 'HIDDEN')
    .map(c => ({ id: String(c.id), name: c.name, site: c.site || '', bcName: (c.attrs || {})['BestChange name'] || '' }));
  const r = await fetch(env.BESTCHANGE_URL || 'http://api.bestchange.ru/info.zip', { headers: { 'user-agent': 'Finyway (finyway.com)' } });
  if (!r.ok) return { error: 'BestChange ' + r.status };
  const files = await unzip(await r.arrayBuffer(), ['bm_rates.dat', 'bm_exch.dat', 'bm_cycodes.dat']);
  if (!files['bm_rates.dat'] || !files['bm_exch.dat'] || !files['bm_cycodes.dat']) return { error: 'archive without the expected files' };
  const ex = directionsFor(files, convs);
  const row = await env.DB.prepare("SELECT data FROM sections WHERE name = 'markets'").first(), M = row ? JSON.parse(row.data) : {};
  M.bc = { updated: new Date().toISOString(), source: 'https://www.bestchange.com', ex };
  await env.DB.prepare("INSERT INTO sections (name, data) VALUES ('markets', ?1) ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = datetime('now')").bind(JSON.stringify(M)).run();
  return { matched: Object.keys(ex).length };
}
