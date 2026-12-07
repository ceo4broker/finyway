// Sub-ID: every partner click carries its own label, so the affiliate network's report shows which page, language and channel brought the sign-up.
// The label looks like  table_en_telegram_k3x9q2m7ab  (place · language · channel · click id), at most 50 characters, letters, digits and "_".
// The same click id is stored in the clicks table, so a conversion in a network report can be matched to the click on Finyway.
export const NETWORKS = {
  impact:       { label: 'Impact',       param: 'subId1' },
  partnerize:   { label: 'Partnerize',   path: 'pubref' },
  awin:         { label: 'Awin',         param: 'clickref' },
  cj:           { label: 'CJ',           param: 'sid' },
  rakuten:      { label: 'Rakuten',      param: 'u1' },
  shareasale:   { label: 'ShareASale',   param: 'afftrack' },
  tradedoubler: { label: 'Tradedoubler', param: 'epi' },
  partnerstack: { label: 'PartnerStack', param: 'sid' },
  direct:       { label: 'Direct',       param: '' }
};
const CJ_HOSTS = ['anrdoezrs.net', 'jdoqocy.com', 'tkqlhce.com', 'dpbolvw.net', 'kqzyfj.com', 'emjcd.com'];
const endsWith = (h, d) => h === d || h.endsWith('.' + d);
/* network from the admin field ("Impact", "CJ Affiliate", …) or, if empty, from the link itself */
export function networkOf(link, declared){
  const n = String(declared || '').toLowerCase();
  for (const k of Object.keys(NETWORKS)) if (k !== 'direct' && n.includes(k === 'cj' ? 'cj' : k)) return k;
  if (n.includes('commission junction')) return 'cj';
  let u; try { u = new URL(link); } catch (e) { return null; }
  const h = u.hostname.toLowerCase();
  if (endsWith(h, 'prf.hn') || /\/camref:/.test(u.pathname)) return 'partnerize';
  if (endsWith(h, 'awin1.com')) return 'awin';
  if (CJ_HOSTS.some(d => endsWith(h, d))) return 'cj';
  if (endsWith(h, 'linksynergy.com')) return 'rakuten';
  if (endsWith(h, 'shareasale.com')) return 'shareasale';
  if (endsWith(h, 'tradedoubler.com')) return 'tradedoubler';
  if (/^\/c\/\d+\/\d+\/\d+/.test(u.pathname)) return 'impact';       // impact.com tracking links: /c/{partner}/{ad}/{campaign}
  return n.includes('direct') ? 'direct' : null;
}
const clean = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 14);
export function newClickId(){ return [...crypto.getRandomValues(new Uint8Array(10))].map(b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join(''); }
export function subIdValue({ place, lang, channel, clickId }){ return [clean(place) || 'na', clean(lang) || 'xx', clean(channel) || 'direct', clickId].join('_').slice(0, 50); }
/* the partner link with the label added in the place this network expects; a link that already has a value there is left as it is */
export function withSubId(link, net, value, customParam){
  let u; try { u = new URL(link); } catch (e) { return link; }
  const N = NETWORKS[net] || {};
  if (N.path === 'pubref'){
    if (/\/pubref:/.test(u.pathname)) return link;
    u.pathname = u.pathname.replace(/(\/camref:[^/]+)/, `$1/pubref:${value}`);
    return /\/pubref:/.test(u.pathname) ? u.toString() : link;
  }
  const p = String(customParam || N.param || '').trim(); if (!p || !/^[\w.-]{1,30}$/.test(p)) return link;
  if (u.searchParams.has(p) && u.searchParams.get(p)) return link;
  u.searchParams.set(p, value); return u.toString();
}
/* language of the page the click came from: /ru/…, /es/… (English when unknown) */
export function langOf(referer){ try { const m = new URL(referer).pathname.match(/^\/(en|es|fr|ru|ar|zh)(\/|$)/); return m ? m[1] : 'en'; } catch (e) { return 'en'; } }
