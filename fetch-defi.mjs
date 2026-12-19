// DeFi data = Finyway's own research (functions/_defi_list.js: categories, chains, audits, incidents, sources)
// + market numbers from CoinGecko (TVL, market cap, 7-day change, logo) that the cron keeps in sections.markets.defi.
// DefiLlama is not used: its terms forbid republishing its data without written consent.
import { DEFI_LIST, DEFI_CHECKED } from '../functions/_defi_list.js';
export function buildDefi(market = {}){
  const at = Object.values(market).map(m => m && m.at).filter(Boolean).sort().pop() || '';
  return { updated: at, checked: DEFI_CHECKED, source: 'finyway', protocols: DEFI_LIST.map(p => {
    const m = (p.cg && market[p.cg]) || {};
    return { slug: p.slug, name: p.name, logo: m.logo || '', category: p.category, chains: p.chains, launched: p.launched, url: p.url, twitter: p.twitter, github: p.github, symbol: p.symbol, cg: p.cg,
      description: p.description, audits: p.audits.firms.length || (p.audits.reports ? Math.min(p.audits.reports, 3) : 0), auditFirms: p.audits.firms, auditReports: p.audits.reports, audit_links: p.audits.links,
      incidents: p.incidents, refs: p.refs, unverified: p.unverified || [],
      tvl: m.tvl || null, mcap: m.mcap || null, change_7d: m.ch7 ?? null, tvlAt: m.tvlAt || '', marketAt: m.at || '' };
  }) };
}
if (import.meta.url === `file://${process.argv[1]}`) console.log(`DeFi: ${DEFI_LIST.length} protocols from Finyway research (market numbers come from the cron)`);
