// News import from official feeds. Tier "full": the text may be republished with attribution; tier "summary": headline + short excerpt + link.
export const DEFAULT_SOURCES = {
  finyway: { name: 'Finyway Editorial', url: 'https://www.finyway.com', joined: '2024', desc: 'News and analysis written by the Finyway team: banking, payments, crypto and regulation.' },
  sec:  { name: 'U.S. Securities and Exchange Commission', url: 'https://www.sec.gov', feed: 'https://www.sec.gov/news/pressreleases.rss', reuse: 'full', official: true, tag: 'Regulation', note: 'U.S. government work, free to reuse.' },
  cftc: { name: 'U.S. Commodity Futures Trading Commission', url: 'https://www.cftc.gov', feed: 'https://www.cftc.gov/RSS/RSSGP/rssgp.xml', reuse: 'full', official: true, tag: 'Regulation', note: 'U.S. government work, free to reuse.' },
  fed:  { name: 'Federal Reserve Board', url: 'https://www.federalreserve.gov', feed: 'https://www.federalreserve.gov/feeds/press_all.xml', reuse: 'full', official: true, tag: 'Central banks', note: 'U.S. government work, free to reuse.' },
  fdic: { name: 'Federal Deposit Insurance Corporation', url: 'https://www.fdic.gov', feed: 'https://www.fdic.gov/news/press-releases/rss.xml', reuse: 'full', official: true, tag: 'Banking', note: 'U.S. government work, free to reuse.' },
  ecb:  { name: 'European Central Bank', url: 'https://www.ecb.europa.eu', feed: 'https://www.ecb.europa.eu/rss/press.html', reuse: 'full', official: true, tag: 'Central banks', note: 'Reproduction is permitted provided that the source is acknowledged (ECB).' },
  esma: { name: 'European Securities and Markets Authority', url: 'https://www.esma.europa.eu', feed: 'https://www.esma.europa.eu/rss.xml', reuse: 'summary', official: true, tag: 'Regulation' },
  eba:  { name: 'European Banking Authority', url: 'https://www.eba.europa.eu', feed: 'https://www.eba.europa.eu/rss.xml', reuse: 'summary', official: true, tag: 'Banking' },
  fca:  { name: 'Financial Conduct Authority', url: 'https://www.fca.org.uk', feed: 'https://www.fca.org.uk/news/rss.xml', reuse: 'summary', official: true, tag: 'Regulation' },
  boe:  { name: 'Bank of England', url: 'https://www.bankofengland.co.uk', feed: 'https://www.bankofengland.co.uk/rss/news', reuse: 'summary', official: true, tag: 'Central banks' }
};
const dec = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? m[1] : ''; };
/* RSS 2.0 and Atom, no XML library (fits the free-plan CPU budget) */
export function parseFeed(xml){
  const items = [], blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks.slice(0, 20)){
    const link = dec(tag(b, 'link')) || ((b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '');
    const title = dec(tag(b, 'title')), date = dec(tag(b, 'pubDate') || tag(b, 'updated') || tag(b, 'published') || tag(b, 'dc:date'));
    const desc = dec(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content'));
    if (title && /^https?:\/\//.test(link)) items.push({ title, link, date, desc });
  }
  return items;
}
export const slugify = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
export function toArticle(key, src, it){
  const words = it.desc.split(' ');
  const lead = src.reuse === 'full' ? it.desc : words.slice(0, 45).join(' ') + (words.length > 45 ? '…' : '');
  const d = it.date ? new Date(it.date) : new Date();
  return { slug: slugify(it.title) + '-' + key, kind: 'news', title: it.title.slice(0, 200), author: src.name, source: key, official: !!src.official, imported: true,
    sourceUrl: it.link, date: (isNaN(d) ? new Date() : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), read: Math.max(1, Math.round(it.desc.split(' ').length / 220)) + ' min',
    art: ['street', 2], tag: src.tag || 'News', lead: lead.slice(0, 1500), body: '', needsComment: true };
}
