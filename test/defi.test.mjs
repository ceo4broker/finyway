// Finyway DeFi: own research list + CoinGecko market numbers; DefiLlama is not used
const { DEFI_LIST } = await import('../functions/_defi_list.js');
const { buildDefi } = await import('../build/fetch-defi.mjs');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
ok(DEFI_LIST.length >= 20 && new Set(DEFI_LIST.map(p => p.slug)).size === DEFI_LIST.length, 'protocol list present, slugs unique');
ok(DEFI_LIST.every(p => (p.refs || []).length >= 2 && p.refs.every(r => /^https:\/\//.test(r[1]))), 'every protocol has at least two sources');
ok(DEFI_LIST.every(p => p.audits && p.audits.links.length), 'every protocol links its audits');
ok(DEFI_LIST.every(p => (p.incidents || []).every(x => x.sources.length >= 2 && ['full', 'partial', 'none'].includes(x.compensation))), 'every incident has two sources and a compensation status');
ok(!JSON.stringify(DEFI_LIST).includes('llama.fi'), 'no DefiLlama data');
const d = buildDefi({ aave: { tvl: 3e10, mcap: 4e9, ch7: 2.5, logo: 'x.png', at: '2026-12-08T10:00:00Z', tvlAt: '2026-12-08T10:00:00Z' } });
const a = d.protocols.find(p => p.slug === 'aave');
ok(a.tvl === 3e10 && a.mcap === 4e9 && a.change_7d === 2.5 && a.logo === 'x.png' && d.updated === '2026-12-08T10:00:00Z', 'CoinGecko numbers merged by CoinGecko id');
ok(d.protocols.find(p => p.slug === 'lido').tvl === null, 'no market data → TVL empty, not invented');
