// Live exchange data from CoinGecko (free Demo key). Stored in the 'markets' section; the site shows it with "Data: CoinGecko".
import { DEFI_LIST } from './_defi_list.js';
const CG = 'https://api.coingecko.com/api/v3';
const get = (env, path) => fetch(CG + path, { headers: { 'x-cg-demo-api-key': env.COINGECKO_KEY || '', accept: 'application/json' } }).then(r => r.ok ? r.json() : Promise.reject(new Error('CoinGecko ' + r.status)));
export async function refreshMarkets(env){
  if (!env.COINGECKO_KEY) return { skipped: 'no COINGECKO_KEY' };
  const db = env.DB, row = await db.prepare("SELECT data FROM sections WHERE name = 'markets'").first();
  const M = row ? JSON.parse(row.data) : { ex: {}, cursor: 0 };
  const items = (await db.prepare("SELECT id, data FROM items WHERE kind = 'exchange'").all()).results.map(r => ({ id: r.id, ...JSON.parse(r.data) })).filter(i => i.cg);
  const out = { list: false, tickers: [] };
  /* hourly: volumes, trust score and market share for every mapped exchange */
  if (!M.listAt || Date.now() - Date.parse(M.listAt) > 55 * 60e3){
    const [list, price] = await Promise.all([get(env, '/exchanges?per_page=250&page=1'), get(env, '/simple/price?ids=bitcoin&vs_currencies=usd')]);
    const btc = price.bitcoin.usd, total = list.reduce((s, x) => s + (x.trade_volume_24h_btc || 0), 0), byId = Object.fromEntries(list.map((x, n) => [x.id, { ...x, rank: n + 1 }]));
    for (const i of items){ const x = byId[i.cg]; if (!x) continue;
      M.ex[i.id] = { ...(M.ex[i.id] || {}), vol24: Math.round((x.trade_volume_24h_btc || 0) * btc), share: total ? +(100 * x.trade_volume_24h_btc / total).toFixed(2) : 0, trust: x.trust_score || null, rank: x.rank }; }
    M.btcUsd = btc; M.listAt = new Date().toISOString(); out.list = true;
    /* DeFi rating: market cap, 7-day change and logo for every protocol (one call); TVL for three protocols per hour, round robin */
    try {
      const ids = DEFI_LIST.map(p => p.cg).filter(Boolean); M.defi = M.defi || {};
      if (ids.length){
        const mk = await get(env, `/coins/markets?vs_currency=usd&per_page=250&price_change_percentage=7d&ids=${ids.join(',')}`), now = new Date().toISOString();
        for (const c of mk || []) M.defi[c.id] = { ...(M.defi[c.id] || {}), mcap: c.market_cap || null, ch7: c.price_change_percentage_7d_in_currency ?? null, logo: c.image || '', at: now };
        for (let n = 0; n < 3; n++){
          const id = ids[(M.defiCursor || 0) % ids.length]; M.defiCursor = ((M.defiCursor || 0) + 1) % ids.length;
          try { const c = await get(env, `/coins/${encodeURIComponent(id)}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`);
            const tvl = c && c.market_data && c.market_data.total_value_locked && c.market_data.total_value_locked.usd;
            M.defi[id] = { ...(M.defi[id] || {}), tvl: tvl ? Math.round(tvl) : null, tvlAt: now }; } catch (e) {}
        }
        out.defi = true;
      }
    } catch (e) { out.defiError = e.message; }
  }
  /* every run: top pairs and coin/pair counts of two exchanges, round robin */
  if (items.length) for (let n = 0; n < 2; n++){
    const i = items[(M.cursor || 0) % items.length]; M.cursor = ((M.cursor || 0) + 1) % items.length;
    try {
      /* /exchanges/{id}: top 100 tickers by volume plus how many coins and pairs the exchange lists */
      const t = await get(env, `/exchanges/${encodeURIComponent(i.cg)}`);
      M.ex[i.id] = { ...(M.ex[i.id] || {}), ...(t.coins != null ? { nCoins: t.coins, nPairs: t.pairs, countsAt: new Date().toISOString() } : {}), pairs: (t.tickers || []).filter(x => !x.is_stale && !x.is_anomaly).slice(0, 15).map(x => [x.base, x.target, x.converted_last && x.converted_last.usd, x.bid_ask_spread_percentage, x.converted_volume && x.converted_volume.usd, x.trust_score]), pairsAt: new Date().toISOString() };
      out.tickers.push(i.cg);
    } catch (e) { out.error = e.message; }
  }
  M.updated = new Date().toISOString();
  await db.prepare("INSERT INTO sections (name, data) VALUES ('markets', ?1) ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = datetime('now')").bind(JSON.stringify(M)).run();
  return out;
}
