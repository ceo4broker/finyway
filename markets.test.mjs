// CoinGecko refresher: hourly volumes/share/trust, pairs round robin, no key → skipped
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const stmt = (q, args = []) => ({ bind: (...a) => stmt(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args), _exec(){ return sql.prepare(q).run(...args); } });
const DB = { prepare: q => stmt(q), batch: async l => { l.forEach(s => s._exec()); return []; } };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const calls = []; globalThis.fetch = async (u, o) => { calls.push([String(u), o.headers['x-cg-demo-api-key']]); u = String(u);
  if (u.includes('/exchanges?per_page')) return new Response(JSON.stringify([{ id: 'binance', trade_volume_24h_btc: 150000, trust_score: 10 }, { id: 'coinex', trade_volume_24h_btc: 4000, trust_score: 8 }, { id: 'other', trade_volume_24h_btc: 46000, trust_score: 6 }]));
  if (u.includes('simple/price')) return new Response(JSON.stringify({ bitcoin: { usd: 100000 } }));
  if (u.includes('/coins/markets')) return new Response(JSON.stringify([{ id: 'aave', market_cap: 4e9, price_change_percentage_7d_in_currency: 2.5, image: 'https://img/aave.png' }]));
  if (/\/coins\/aave\?/.test(u)) return new Response(JSON.stringify({ market_data: { total_value_locked: { usd: 3e10 } } }));
  if (/\/exchanges\/[\w-]+$/.test(u)) return new Response(JSON.stringify({ coins: 210, pairs: 1200, tickers: [{ base: 'BTC', target: 'USDT', converted_last: { usd: 97000 }, bid_ask_spread_percentage: 0.01, converted_volume: { usd: 1e8 }, trust_score: 'green' }, { base: 'X', target: 'Y', is_anomaly: true }] }));
  return new Response('{}', { status: 404 }); };
const { refreshMarkets } = await import('../functions/_markets.js');
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('exchange', '46', ?)").run(JSON.stringify({ name: 'CoinEx', cg: 'coinex' }));
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('exchange', '9001', ?)").run(JSON.stringify({ name: 'Binance', cg: 'binance' }));
ok((await refreshMarkets({ DB })).skipped, 'without a key nothing is requested');
const env = { DB, COINGECKO_KEY: 'demo-key' };
let r = await refreshMarkets(env); const M = () => JSON.parse(sql.prepare("SELECT data FROM sections WHERE name='markets'").get().data);
ok(r.list && M().ex['46'].vol24 === 400000000 && M().ex['46'].share === 2 && M().ex['46'].trust === 8 && M().ex['46'].rank === 2, 'volume in USD, market share, trust score and rank');
ok(r.tickers.length === 2 && M().ex['46'].pairs.length === 1 && M().ex['46'].pairs[0][0] === 'BTC', 'top pairs saved, anomalies dropped');
ok(M().ex['46'].nCoins === 210 && M().ex['46'].nPairs === 1200, 'number of coins and pairs saved');
ok(calls.every(c => c[1] === 'demo-key'), 'Demo key sent with every request');
const n = calls.length; r = await refreshMarkets(env); ok(!r.list && calls.length === n + 2, 'list not re-fetched within the hour; next pairs only');

ok(M().defi && M().defi.aave.mcap === 4e9 && M().defi.aave.ch7 === 2.5 && M().defi.aave.tvl === 3e10, 'DeFi: market cap, 7-day change and TVL from CoinGecko');
