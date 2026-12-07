// DeFi data from DefiLlama (free, no key). Runs at the start of every build; if DefiLlama is unreachable the previous data/defi.json is kept.
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), OUT = `${ROOT}/data/defi.json`;
export function shapeDefi(protocols, fees){
  const feeBy = Object.fromEntries((fees || []).map(f => [String(f.name || '').toLowerCase(), f.total30d || null]));
  const slugs = new Set();
  return protocols.filter(p => p.category !== 'CEX' && p.category !== 'Chain' && (p.tvl || 0) > 0)
    .sort((a, b) => b.tvl - a.tvl).slice(0, 300)
    .filter(p => !slugs.has(p.slug) && slugs.add(p.slug))
    .map(p => ({ slug: p.slug, name: p.name, logo: p.logo, category: p.category, chains: p.chains || [], tvl: Math.round(p.tvl), change_1d: p.change_1d ?? null, change_7d: p.change_7d ?? null,
      fees30: feeBy[String(p.name).toLowerCase()] || null, audits: +p.audits || 0, audit_links: (p.audit_links || []).slice(0, 8), listedAt: p.listedAt || null, url: p.url || '', twitter: p.twitter || '',
      github: Array.isArray(p.github) ? p.github.slice(0, 3) : [], description: (p.description || '').slice(0, 600), symbol: p.symbol || '', mcap: p.mcap || null }));
}
if (import.meta.url === `file://${process.argv[1]}` && process.env.DEFI_DATA_PERMISSION !== 'yes'){
  /* DefiLlama's terms forbid republishing their data commercially without written consent. Off until permission is granted. */
  fs.writeFileSync(OUT, JSON.stringify({ updated: '', protocols: [] })); console.log('DeFi section off: set DEFI_DATA_PERMISSION=yes once DefiLlama has given written permission');
}
else if (import.meta.url === `file://${process.argv[1]}`){
  try {
    const [protocols, fees] = await Promise.all([fetch('https://api.llama.fi/protocols').then(r => { if (!r.ok) throw new Error('protocols ' + r.status); return r.json(); }),
      fetch('https://api.llama.fi/overview/fees?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true').then(r => r.ok ? r.json() : { protocols: [] }).catch(() => ({ protocols: [] }))]);
    const list = shapeDefi(protocols, fees.protocols);
    fs.writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), protocols: list }));
    console.log(`DefiLlama: ${list.length} protocols`);
  } catch (e) { console.warn('DefiLlama unreachable, keeping previous data:', e.message); if (!fs.existsSync(OUT)) fs.writeFileSync(OUT, JSON.stringify({ updated: '', protocols: [] })); }
}
