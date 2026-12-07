// DefiLlama shaping: top protocols by TVL, CEX/chains excluded, fees joined, duplicates removed
const { shapeDefi } = await import('../build/fetch-defi.mjs');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const raw = [{ name: 'Binance CEX', slug: 'binance-cex', category: 'CEX', tvl: 9e10 }, { name: 'Aave', slug: 'aave', category: 'Lending', tvl: 3.8e10, chains: ['Ethereum'], audits: '2', listedAt: 1578000000 },
  { name: 'Tiny', slug: 'tiny', category: 'Dexs', tvl: 0 }, { name: 'Uniswap', slug: 'uniswap', category: 'Dexs', tvl: 5.6e9, audits: '2' }, { name: 'Aave dup', slug: 'aave', category: 'Lending', tvl: 1 }];
const out = shapeDefi(raw, [{ name: 'Aave', total30d: 95e6 }]);
ok(out.length === 2 && out[0].slug === 'aave' && out[1].slug === 'uniswap', 'CEX, zero TVL and duplicates removed; sorted by TVL');
ok(out[0].fees30 === 95e6 && out[0].audits === 2 && out[0].chains[0] === 'Ethereum', 'fees, audits and chains mapped');
