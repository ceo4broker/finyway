/* Content for the mobile app (React Native) and any other client: runs inside the site's own code at build time,
   after the rating formula, and returns clean, documented JSON (docs/APP-API.md). The app never needs the site's
   internal formats: every company carries ready "facets" — the exact values the site's filters match on — so the app
   filters like the site without repeating its logic (crypto + network pairs, area tree, tabs, toggles).
   Partner links never appear here: "go" URLs point to /go/…, which logs the click and redirects on the server. */
function __appExport(SITE){
  const abs = u => !u ? null : /^https?:\/\//.test(u) ? u : u.startsWith('/') ? SITE + u : u;
  const arr = v => v == null || v === '' ? [] : Array.isArray(v) ? v.filter(x => x != null && x !== '') : [v];
  const uniq = a => [...new Set(a)];
  const go = (kind, id, q) => `${SITE}/go/${kind}/${id}?src=app${q ? '&' + q : ''}`;
  const page = p => SITE + String(p || '').replace(/^#/, '');
  const flagUrl = iso => iso ? `${SITE}/flags/${String(iso).toLowerCase()}.svg` : null;
  const isoOf = c => { const r = REGS.find(x => x.country === c); return r ? r.iso : null; };
  const logoOf = b => abs(b.logoUrl || (b.logo ? LOGO + b.logo + '.webp' : ''));
  const num = v => v == null || v === '' || isNaN(+v) ? null : +v;
  const kv = s => String(s || '').split(';').map(x => x.trim()).filter(Boolean).map(x => { const i = x.indexOf('='); return i < 0 ? { name: x, value: '' } : { name: x.slice(0, i).trim(), value: x.slice(i + 1).trim() }; });
  const list = s => String(s || '').split(';').map(x => x.trim()).filter(Boolean);
  /* rows of the profile tables (admin "profile blocks") with stable field names */
  const ROWKEYS = {
    currencies: ['ticker', 'name', 'depositFee', 'withdrawalFee', 'minDeposit', 'minWithdrawal', 'depositTime', 'withdrawalTime'],
    pairs: ['send', 'get'], hacks: ['title', 'date', 'whatHappened', 'compensation', 'measures'], incidents: ['title', 'date', 'whatHappened', 'compensation', 'measures'],
    products: ['title', 'description', 'link'], promotions: ['title', 'terms', 'link'], tariffs: ['plan', 'price', 'description', 'popular', 'features'],
    methods: ['method', 'direction', 'min', 'fee', 'time'], cash: ['city', 'country', 'address', 'hours'], staking: ['asset', 'apy', 'lockup', 'minimum'],
    bprod: ['name', 'segment', 'category', 'type', 'fee', 'rate', 'rewards', 'highlights', 'conditions', 'tariffs', '_link', 'description'],
    gifts: ['title', 'description', 'conditions', 'validUntil', '_link'], agencies: ['agency', 'rating', 'outlook', 'date', 'comment'],
    licences: ['licence', 'number', 'regulator', 'since'], offices: ['title', 'address'], news: ['title', 'preview', 'date']
  };
  const BLOCKNAME = { bprod: 'bankProducts', tariffs: 'plans' };
  const blocks = (xkind, kind, id) => {
    const x = xh(xkind, id), out = {};
    for (const [t, keys] of Object.entries(ROWKEYS)){
      const rows = x[t]; if (!Array.isArray(rows) || !rows.length) continue;
      out[BLOCKNAME[t] || t] = rows.map((r, n) => { const o = {}; keys.forEach((k, i) => { if (!k.startsWith('_')) o[k] = r[i] ?? ''; });
        if (t === 'tariffs'){ o.popular = !!r[3]; o.features = kv(r[4]); }
        if (t === 'bprod'){ o.highlights = list(r[7]); o.conditions = kv(r[8]); o.tariffs = kv(r[9]); if (kind === 'bank') o.go = go('bank', id, 'p=' + n); }
        if (t === 'gifts') o.go = go(kind, id, 'g=' + n);
        return o; });
    }
    return out;
  };
  const reviewsOf = target => (REVIEWS[target] || []).filter(r => r.date !== 'Pending moderation').map(r => ({ id: r.id ?? null, author: r.author || '', stars: num(r.stars), date: r.date || '', review: r.review || '', pros: r.pros || '', cons: r.cons || '',
    scores: { easeOfUse: num(r.easy_of_use), verification: num(r.verification), valueForMoney: num(r.value_for_money), support: num(r.support) }, reply: r.reply ? { from: r.reply.by === 'company' ? 'company' : 'finyway', name: r.reply.by === 'company' ? (r.reply.name || '') : 'Finyway', text: r.reply.text || '', date: r.reply.date || '' } : null }));

  /* ---------- banks and other fintech companies ---------- */
  const bankFacets = b => Object.fromEntries([...GROUPS.map(([k]) => [k, uniq(arr(valuesOf(b, k)))]), ['tab', arr(b.ctype)]]);
  const bankSummary = b => { const d = det(b); return {
    id: b.id, name: b.name, logo: logoOf(b), rating: num(b.rating), rated: b.rating != null && b.rating > 0,
    country: b.country || null, countryIso: isoOf(b.country), flag: flagUrl(isoOf(b.country)), types: arr(b.ctype), segments: arr(b.seg), focus: arr(b.focus),
    license: b.license || null, commissions: b.comm || null, cryptoFriendly: b.crypto === true, currencies: arr(b.cur), regulators: arr(d.regulators),
    hasGift: !!(xh('bank', b.id).gifts || []).length, url: page(U.bank(b.id)), go: d.website || b.partner ? go('bank', b.id) : null, goOpen: d.website || b.partner ? go('bank', b.id, 'to=open') : null,
    facets: bankFacets(b) }; };
  const bankDetail = b => { const d = det(b), s = bankSummary(b), { facets, ...rest } = s;
    const known = new Set(['src', 'updated', 'desc', 'address', 'phone', 'idn', 'ceo', 'cob', 'email', 'fullName', 'website', 'social', 'swift', 'founded', 'features', 'languages', 'mobile', 'products', 'risk', 'aml', 'transfers', 'cards', 'regulators', 'auth', 'area', 'play', 'ios', 'pros', 'cons', 'i18n', 'iosBiz', 'playBiz']);
    return { ...rest, facets,
      description: d.desc || '', fullName: d.fullName || '', founded: d.founded || '', website: d.website || '', address: d.address || '', phone: d.phone || '', email: d.email || '',
      ceo: d.ceo || '', registrationNumber: d.idn || '', countryOfBusiness: d.cob || '', swift: d.swift || '', social: d.social || {}, languages: arr(d.languages),
      features: arr(d.features), mobileApp: arr(d.mobile), products: arr(d.products), riskAcceptance: d.risk || null, amlTolerance: d.aml || null, transfers: arr(d.transfers), cards: arr(d.cards),
      regulators: arr(d.regulators).map(t => { const r = REGS.find(x => x.abbr === String(t).split(' (')[0]); return { text: t, abbr: r ? r.abbr : String(t), slug: r ? slugify(r.name) : null, country: r ? r.country : null }; }),
      authorities: arr(d.auth), areaServed: d.area || {}, apps: { ios: d.ios || null, android: d.play || null, iosBusiness: d.iosBiz || null, androidBusiness: d.playBiz || null },
      pros: arr(d.pros), cons: arr(d.cons), updated: d.updated || null, translations: d.i18n || {},
      ...blocks('bank', 'bank', b.id), reviews: reviewsOf('bank-' + b.id),
      more: Object.fromEntries(Object.entries(d).filter(([k]) => !known.has(k))) };
  };

  /* ---------- crypto exchanges and swap services ---------- */
  const KIND = { exchanges: 'exchange', converters: 'converter' };
  const marketFacets = (k, i) => { const c = MK[k], f = {};
    allFilters(c).filter(x => c.filters.includes(x) || Object.values(c.tabFilters || {}).some(l => l.includes(x.k))).forEach(x => { f[x.k] = uniq(arr(x.get(i)).flatMap(v => v && typeof v === 'object' && !Array.isArray(v) ? [...Object.keys(v), ...Object.values(v).flat()] : [v]).map(String)); });
    (c.toggles || []).forEach(([key, , fn]) => f['toggle:' + key] = !!fn(i));
    f.tab = (c.tabs || []).map(t => t[0]).filter(t => t !== 'all' && c.tabOk(i, t));
    return f; };
  const marketSummary = (k, i) => ({ id: i.id, name: i.name, logo: logoOf(i), rating: num(i.rating), rated: i.rating != null && i.rating > 0,
    country: i.country || null, countryIso: isoOf(i.country), flag: flagUrl(isoOf(i.country)), types: arr(i.type), license: arr(i.license), products: arr(i.products),
    coins: num(i.coins), tradingPairs: num(i.pairs), fiat: arr(i.fiat), cryptoNetworks: pairsOf(i),
    hasGift: !!(xh(k, i.id).gifts || []).length, url: page(MK[k].one(i.id)), go: i.site || i.partner ? go(KIND[k], i.id) : null, facets: marketFacets(k, i) });
  const marketDetail = (k, i) => { const s = marketSummary(k, i), skip = new Set(['logoUrl', 'cg', 'attrs', 'partner', 'status']);
    return { ...s, description: i.desc || '', website: i.site ? 'https://' + String(i.site).replace(/^https?:\/\//, '') : '', founded: i.year_of_foundation || '', email: i.email || '', social: i.social || {},
      coinsList: arr(i.cryptos), blockchains: arr(i.networks), areaServed: i.area || {}, features: arr(i.features), pros: arr(i.pros), cons: arr(i.cons),
      apps: { ios: i.ios || null, android: i.play || null }, fields: i.attrs || {}, ...blocks(k, KIND[k], i.id), reviews: reviewsOf(k + '-' + i.id),
      more: Object.fromEntries(Object.entries(i).filter(([key]) => !skip.has(key) && !(key in s) && !['desc', 'site', 'year_of_foundation', 'email', 'social', 'cryptos', 'networks', 'area', 'features', 'pros', 'cons', 'ios', 'play'].includes(key))) };
  };

  /* ---------- filter definitions (the app draws the same filters as the site) ---------- */
  const optsFrom = (items, key, base) => { const cnt = {}; items.forEach(i => (i.facets[key] || []).forEach(v => cnt[v] = (cnt[v] || 0) + 1));
    const all = uniq([...(base || []), ...Object.keys(cnt)]); return all.map(v => ({ value: v, count: cnt[v] || 0 })).sort((a, b) => (b.count > 0) - (a.count > 0) || (base ? 0 : b.count - a.count)); };
  const areaTree = items => Object.entries(AREA).map(([cont, countries]) => ({ value: cont, count: items.filter(i => (i.facets.area || []).includes(cont)).length,
    children: L(countries).map(c => ({ value: c, count: items.filter(i => (i.facets.area || []).includes(c)).length })) }));
  const NOSEARCH = ['focus', 'ctype', 'license'];
  const bankFilters = items => ({ tabs: [{ key: 'all', label: 'All', count: items.length }, ...BANK_TABS.map(t => ({ key: t, label: t, count: items.filter(i => i.facets.tab.includes(t)).length }))],
    filters: GROUPS.map(([k, label]) => k === 'area' ? { key: k, label, kind: 'tree', search: true, options: areaTree(items) } : (() => { const options = optsFrom(items, k); return { key: k, label, kind: 'list', search: options.length > 12 && !NOSEARCH.includes(k), options }; })()),
    toggles: [{ key: 'cryptoFriendly', label: 'Crypto-Friendly', field: 'cryptoFriendly' }], range: { key: 'rating', label: 'Rating from', min: 0, max: 5, step: 0.5 },
    sorts: [{ key: 'rating', label: 'Rating', dir: 'desc' }, { key: 'name', label: 'Name', dir: 'asc' }], match: 'Within a filter any chosen value matches (OR); different filters must all match (AND).' });
  const marketFilters = (k, items) => { const c = MK[k];
    return { tabs: (c.tabs || []).map(([key, label]) => ({ key, label, count: key === 'all' ? items.length : items.filter(i => i.facets.tab.includes(key)).length })),
      /* only filters the site actually shows: the main list on every tab, the extra ones on the tabs that list them */
      defaultFilters: c.filters.map(f => f.k),
      filters: allFilters(c).filter(f => c.filters.includes(f) || Object.values(c.tabFilters || {}).some(l => l.includes(f.k))).map(f => {
        if (f.kind === 'tree') return { key: f.k, label: f.label, kind: 'tree', search: true, options: areaTree(items) };
        if (f.kind === 'cnet') return { key: f.k, label: f.label, kind: 'list', search: true, grouped: true, options: CNET_ROWS.map(r => ({ value: r.v, group: r.coin, count: items.filter(i => (i.facets[f.k] || []).includes(r.v)).length })) };
        const options = optsFrom(items, f.k, f.opts); return { key: f.k, label: f.label, kind: f.kind === 'pills' ? 'single' : 'list', search: options.length > 12 && f.k !== 'license', options };
      }),
      tabFilters: c.tabFilters || {}, toggles: (c.toggles || []).map(([key, label]) => ({ key, label, facet: 'toggle:' + key })),
      range: { key: 'rating', label: 'Rating from', min: 0, max: 5, step: 0.5 },
      sorts: [{ key: 'rating', label: 'Rating', dir: 'desc' }, { key: 'name', label: 'Name', dir: 'asc' }, ...(c.cols || []).filter(x => x.sort).map(x => ({ key: x.sort, label: x.h, dir: 'desc' }))],
      match: 'Within a filter any chosen value matches (OR); different filters must all match (AND). A tab listed in "tabFilters" shows exactly those filters, other tabs show "defaultFilters".' };
  };

  const banks = BANKS.filter(isPublic), exch = EXCH.filter(isPublic), conv = CONV.filter(isPublic);
  const bankList = banks.map(bankSummary), exList = exch.map(i => marketSummary('exchanges', i)), cvList = conv.map(i => marketSummary('converters', i));

  /* ---------- regulators, articles, gifts, home, pages ---------- */
  const regulators = REGS.map(r => ({ id: r.id, slug: slugify(r.name), abbr: r.abbr, name: r.name, country: r.country, countryIso: r.iso, flag: flagUrl(r.iso), logo: abs(regLogo(r)) || null,
    website: r.site || '', city: r.city || '', founded: r.founded || '', types: arr(r.types), description: r.desc || '', lat: num(r.lat), lon: num(r.lon),
    banks: regBanks(r.id).filter(isPublic).map(b => b.id), url: page(U.reg(r)) }));
  const artUrl = a => a.kind === 'news' ? `${SITE}/en/news/${a.id ?? a.slug}` : `${SITE}/en/articles/${a.slug}`;
  const articles = ARTICLES.filter(a => !a.draft && a.status !== 'draft').map(a => ({ id: a.id ?? null, slug: a.slug || null, kind: a.kind || 'blog', title: a.title || '', lead: a.lead || '', date: a.date || '', author: a.author || '',
    tag: a.tag || '', readMinutes: num(a.read), official: !!a.official, sourceName: a.source || '', companies: arr(a.companies), url: artUrl(a),
    body: a.art || '', takeaways: arr(a.takeaways), comment: a.comment || '', sources: arr(a.sources) }));
  const gifts = [['bank', 'bank', banks], ['exchanges', 'exchange', exch], ['converters', 'converter', conv]].flatMap(([xk, kind, items]) => items.flatMap(i => (xh(xk, i.id).gifts || []).map((g, n) => ({
    kind, companyId: i.id, company: i.name, logo: logoOf(i), title: g[0] || '', description: g[1] || '', conditions: g[2] || '', validUntil: g[3] || '', go: go(kind, i.id, 'g=' + n) }))));
  /* home page: Top-3 per section, as on the site */
  const top3 = Object.fromEntries(Object.entries(HOME_TABS).map(([k, T]) => [k, { label: T.label, title: T.title, categories: T.cats.map(([title, items, link]) => ({ title, ids: items.filter(Boolean).map(x => x.id), url: page(link) })) }]));
  const pages = Object.fromEntries(Object.entries(PAGES).map(([slug, p]) => [slug, { slug, title: p[0], text: p[1], format: 'Empty line = paragraph, "## " = heading, "- " = list item, **bold**', url: `${SITE}/en/pages/${slug}` }]));

  return {
    banks: { items: bankList, filters: bankFilters(bankList), details: Object.fromEntries(banks.map(b => [b.id, bankDetail(b)])) },
    exchanges: { items: exList, filters: marketFilters('exchanges', exList), details: Object.fromEntries(exch.map(i => [i.id, marketDetail('exchanges', i)])) },
    converters: { items: cvList, filters: marketFilters('converters', cvList), details: Object.fromEntries(conv.map(i => [i.id, marketDetail('converters', i)])) },
    regulators, articles, gifts, top3, pages,
    cryptoNetworks: Object.entries(COIN_NETS).map(([coin, networks]) => ({ coin, networks, values: networks.map(n => coin + ' ' + n) })),
    i18n: I18N
  };
}
