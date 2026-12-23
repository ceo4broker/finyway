// Remote MCP server for Claude (Cowork custom connector): https://www.finyway.com/mcp/<AGENT_KEY>
// Streamable HTTP, stateless JSON-RPC. The secret key in the URL is the credential; rotate it by changing AGENT_KEY.
import { KIND, FIELDS, IMPORTANT, getItem, readField, publicView, checkChange, applyChange, saveItem, host } from '../_agent.js';
import { enqueue } from '../_social.js';
import { safeEq } from '../_lib.js';

const TOOLS = [
  { name: 'get_work_queue', description: 'Companies to check next: never verified or verified longest ago first. Returns id, name, completeness and last verified date.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['bank', 'exchange', 'converter', 'regulator'] }, limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 } }, required: ['kind'] } },
  { name: 'get_company', description: 'Full public data of one company or regulator (no partner links, rating or internal notes), plus the list of editable fields and their current values.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['bank', 'exchange', 'converter', 'regulator'] }, id: { type: 'string' } }, required: ['kind', 'id'] } },
  { name: 'get_field_options', description: 'Allowed values for a dictionary field (e.g. "License type", "Regulators", "Account Currency"). Values outside the dictionary are rejected.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['bank', 'exchange', 'converter'] }, field: { type: 'string' } }, required: ['kind', 'field'] } },
  { name: 'propose_update', description: 'Submit verified changes for one company. Every change needs source URLs and a short quote/evidence. Safe fields are applied at once; important fields (licence, regulators, name, country, company type, risk, AML) need 2+ sources from different sites, one of them independent of the company, and wait for human approval. Also marks the company as verified today.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['bank', 'exchange', 'converter', 'regulator'] }, id: { type: 'string' },
      changes: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, value: {}, sources: { type: 'array', items: { type: 'string' } }, evidence: { type: 'string' } }, required: ['field', 'value', 'sources', 'evidence'] } },
      verified_without_changes: { type: 'boolean', description: 'true when everything was checked and is still correct' } }, required: ['kind', 'id'] } },
  { name: 'add_company', description: 'Add a new company as a hidden DRAFT (a human publishes it). Requires name, website, country and 2+ sources, one of them a regulator register.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['bank', 'exchange', 'converter'] }, name: { type: 'string' }, website: { type: 'string' }, country: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, notes: { type: 'string' } }, required: ['kind', 'name', 'website', 'country', 'sources'] } },
  { name: 'check_links', description: 'Checks websites, app store links, social links and partner links of companies (oldest checks first). Returns broken links. Partner links are reported, never shown.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 60, default: 40 } } } },
  { name: 'report_issue', description: 'Flag something a human must look at (e.g. scam warning, licence revoked, broken partner link, contradictory sources).',
    inputSchema: { type: 'object', properties: { kind: { type: 'string' }, id: { type: 'string' }, message: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } } }, required: ['message'] } },
  { name: 'add_news', description: 'Publish a short ORIGINAL news item written by you (Finyway Editorial) about banks, payments, crypto or regulation. Never copy text from media: summarise in your own words, add analysis for Finyway readers, cite 2+ sources (URLs) from different sites, preferably including the primary source (regulator, company).',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, lead: { type: 'string', description: '1-2 sentence summary' }, body: { type: 'string', description: 'Plain text; "## " for subheadings, empty line between paragraphs, "1. " lines for numbered points' }, tag: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, companies: { type: 'array', items: { type: 'string' }, description: 'Names of companies from the rating mentioned in the news' } }, required: ['title', 'lead', 'body', 'sources'] } },
  { name: 'get_news_inbox', description: 'Official news imported from regulators and central banks that still need a Finyway analysis. Returns slug, title, official text and source link.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 } } } },
  { name: 'comment_news', description: 'Add your ORIGINAL analysis to an imported official news item: what it means for customers and companies, in your own words (60+ words), 2-4 key takeaways, and the rating companies it concerns. Only after this the page is indexed and shown on the home page.',
    inputSchema: { type: 'object', properties: { slug: { type: 'string' }, comment: { type: 'string' }, takeaways: { type: 'array', items: { type: 'string' } }, companies: { type: 'array', items: { type: 'string' }, description: 'Names exactly as in the rating, e.g. "Revolut UK"' }, sources: { type: 'array', items: { type: 'string' }, description: 'Extra sources you used, optional' } }, required: ['slug', 'comment', 'takeaways'] } },
  { name: 'set_affiliate_programme', description: 'Record whether a company pays for referred customers: status (Public programme / B2B partners / Referral only / None known), affiliate network (Impact, Awin, CJ, Partnerize, PartnerStack, FinanceAds, direct…), commission model, programme page, partnership contact. Use official pages first; at least one source.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['bank', 'exchange', 'converter'] }, id: { type: 'string' }, status: { type: 'string', enum: ['Public programme', 'B2B partners', 'Referral only', 'None known'] }, network: { type: 'string' }, commission: { type: 'string' }, url: { type: 'string' }, contact: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } } }, required: ['kind', 'id', 'status', 'sources'] } },
  { name: 'post_social', description: 'Queue a post for Telegram, Bluesky, Mastodon, Facebook, Threads and Pinterest (only connected channels are used). Write a short, useful text in your own words (max ~280 characters works everywhere) and give the page URL on finyway.com.',
    inputSchema: { type: 'object', properties: { url: { type: 'string' }, title: { type: 'string' }, text: { type: 'string' }, image: { type: 'string', description: 'optional image URL (needed by Pinterest)' } }, required: ['url', 'title', 'text'] } },
  { name: 'get_translation_queue', description: 'Bank profiles from the top 100 (by rating) whose description, "best for" line, pros and cons are not yet translated into the given language. Returns the English texts.',
    inputSchema: { type: 'object', properties: { lang: { type: 'string', enum: ['es', 'fr', 'ru', 'ar', 'zh'] }, limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 } }, required: ['lang'] } },
  { name: 'get_offers_translation_queue', description: 'Gifts, promotions, plans (tariffs) and bank products of published companies that are not yet translated (or changed since) into the given language. Returns the English rows; translate them with translate_offers.',
    inputSchema: { type: 'object', properties: { lang: { type: 'string', enum: ['es', 'fr', 'ru', 'ar', 'zh'] }, limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 } }, required: ['lang'] } },
  { name: 'translate_offers', description: 'Save your translation of a company\'s gifts, promotions, plans and products into es, fr, ru, ar or zh. Give every block you received, with the same number of rows in the same order. gifts: [title, description, conditions]; promotions: [title, description]; tariffs: [plan name, price, description, features] — keep "Name=Value; Name=Value" in features; products: [name, fee, rate, bonus, highlights, conditions, tariffs, description] — keep ";" lists and "Name=Value" pairs. Keep company names, numbers, currency signs and codes unchanged.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['bank', 'exchange', 'converter'] }, id: { type: 'string' }, lang: { type: 'string', enum: ['es', 'fr', 'ru', 'ar', 'zh'] }, gifts: { type: 'array', items: { type: 'array', items: { type: 'string' } } }, promotions: { type: 'array', items: { type: 'array', items: { type: 'string' } } }, tariffs: { type: 'array', items: { type: 'array', items: { type: 'string' } } }, products: { type: 'array', items: { type: 'array', items: { type: 'string' } } } }, required: ['kind', 'id', 'lang'] } },
  { name: 'get_article_translation_queue', description: 'Published articles and Finyway news (not imported press releases) that are missing a translation into one of the six site languages (en, es, fr, ru, ar, zh), other than the language they were written in. Returns the original title, lead and body (Markdown: ## headings, **bold**, - lists, | tables |). Order: articles already on the site (newest first), then scheduled ones (soonest first), so each translation is ready before or soon after its article appears.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 10, default: 3 }, slug: { type: 'string', description: 'Only this article' } } } },
  { name: 'translate_article', description: 'Save your translation of an article into one language. Keep the Markdown structure (headings, lists, tables, links) exactly, translate naturally for finance readers, keep company names, numbers, currency codes and regulator abbreviations unchanged.',
    inputSchema: { type: 'object', properties: { slug: { type: 'string' }, lang: { type: 'string', enum: ['en', 'es', 'fr', 'ru', 'ar', 'zh'] }, title: { type: 'string' }, lead: { type: 'string' }, body: { type: 'string' }, tag: { type: 'string' } }, required: ['slug', 'lang', 'title'] } },
  { name: 'translate_content', description: 'Save your translation of a bank profile into es, fr, ru, ar or zh. Translate faithfully and naturally for finance readers; keep company names, numbers, currency codes and regulator abbreviations unchanged. pros/cons are arrays of [title, text] in the same order as the English ones.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, lang: { type: 'string', enum: ['es', 'fr', 'ru', 'ar', 'zh'] }, desc: { type: 'string' }, bestFor: { type: 'string' }, pros: { type: 'array', items: { type: 'array', items: { type: 'string' } } }, cons: { type: 'array', items: { type: 'array', items: { type: 'string' } } } }, required: ['id', 'lang'] } },
  { name: 'publish', description: 'Rebuild the public site so applied changes go live. At most once every 6 hours; does nothing if nothing changed.', inputSchema: { type: 'object', properties: {} } }
];
const rpc = (id, result) => new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { headers: { 'content-type': 'application/json' } });
const rpcErr = (id, code, message) => new Response(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }), { headers: { 'content-type': 'application/json' } });
/* fingerprint of an article's original text: a translation made from an older text goes back to the queue */
const artHash = a => { const s = [a.title, a.lead, a.body].map(x => String(x || '')).join('\n'); let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const text = (obj, isError = false) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1) }], isError });
const today = () => new Date().toISOString().slice(0, 10);

async function optionsFor(env, kind){
  const row = await env.DB.prepare("SELECT data FROM sections WHERE name = 'adm'").first(); if (!row) return {};
  const adm = JSON.parse(row.data)[kind] || { fields: [] };
  return Object.fromEntries(adm.fields.filter(f => f.o).map(f => [f.n, f.o]));
}
async function completeness(kind, rec){ const keys = Object.keys(FIELDS[kind]).filter(k => k !== '*'); const filled = keys.filter(k => { const v = readField(kind, rec, k); return Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : v !== undefined && v !== null && v !== '' && v !== 'Unknown'; }).length; return Math.round(filled / keys.length * 100); }

async function call(env, name, a){
  const kindOf = k => KIND[k];
  if (name === 'get_work_queue'){
    const kind = kindOf(a.kind); if (!kind) return text('Unknown kind', true);
    const rows = (await env.DB.prepare('SELECT id, data FROM items WHERE kind = ?1').bind(kind).all()).results.map(r => { const it = JSON.parse(r.data);
      /* owner's priority (7 Dec 2026): DEX and hybrid exchanges without a rating are filled first, until their profile reaches 60% */
      const fill = kind === 'exchange' && [].concat(it.type || []).some(t => /DEX|Hybrid/.test(t)) && !(it.rating > 0) && it.status !== 'HIDDEN';
      return { id: r.id, name: it.name || it.abbr, verified: it.verified || null, status: it.status || 'PUBLISHED', ...(fill ? { priority: 'fill the profile to 60% (DEX / hybrid)' } : {}) }; });
    rows.sort((x, y) => (y.priority ? 1 : 0) - (x.priority ? 1 : 0) || (x.verified || '0').localeCompare(y.verified || '0'));
    return text(rows.slice(0, Math.min(a.limit || 30, 100)));
  }
  if (name === 'get_company'){
    const kind = kindOf(a.kind), rec = kind && await getItem(env, kind, a.id); if (!rec) return text('Not found', true);
    const fields = Object.fromEntries(Object.keys(FIELDS[kind]).filter(k => k !== '*').map(k => [k, readField(kind, rec, k) ?? null]));
    return text({ kind, id: a.id, completeness: await completeness(kind, rec), verified: rec.it.verified || null, sources: rec.it.source || null, important_fields: [...IMPORTANT], editable_fields: fields, attrs: rec.it.attrs || {}, data: publicView(kind, rec) });
  }
  if (name === 'get_field_options'){ const o = (await optionsFor(env, a.kind))[a.field]; return o ? text(o) : text(`No dictionary for "${a.field}" (free text field)`); }
  if (name === 'propose_update'){
    if (a.kind === 'converter') return text('Converters are maintained by the site owner in the admin; do not change them.', true);
    const kind = kindOf(a.kind), rec = kind && await getItem(env, kind, a.id); if (!rec) return text('Not found', true);
    const opts = kind === 'regulator' ? {} : await optionsFor(env, kind), site = host((rec.d && rec.d.website) || rec.it.site || '');
    const out = { applied: [], pending: [], rejected: [] }, stmts = [];
    for (const ch of a.changes || []){
      const c = checkChange(kind, rec, ch, opts, site);
      if (!c.ok){ out.rejected.push({ field: ch.field, error: c.error }); continue; }
      const old = readField(kind, rec, ch.field);
      if (JSON.stringify(old) === JSON.stringify(c.value)){ out.applied.push({ field: ch.field, note: 'unchanged' }); continue; }
      if (c.important){ stmts.push(env.DB.prepare('INSERT INTO proposals (kind, item_id, field, old_value, new_value, sources, evidence) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(kind, String(a.id), ch.field, JSON.stringify(old ?? null), JSON.stringify(c.value), JSON.stringify(c.sources), String(ch.evidence || '').slice(0, 1000))); out.pending.push(ch.field); }
      else { applyChange(kind, rec, ch.field, c.value); out.applied.push({ field: ch.field }); }
    }
    if (out.applied.length || a.verified_without_changes || out.pending.length){
      rec.it.verified = today(); if (rec.d && rec.d.src === 'claude-initial') rec.d.src = 'verified';
      const srcs = [...new Set((a.changes || []).flatMap(c => c.sources || []))].slice(0, 5); if (srcs.length) rec.it.source = srcs.join(' ');
      await saveItem(env, kind, a.id, rec, `Claude ${out.applied.filter(x => !x.note).length ? 'updated ' + out.applied.filter(x => !x.note).map(x => x.field).join(', ') : 'verified'} ${kind} ${rec.it.name || rec.it.abbr}${out.pending.length ? ' · proposed ' + out.pending.join(', ') : ''}`);
      if (out.applied.some(x => !x.note)) await env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'").run();
    }
    if (stmts.length) await env.DB.batch(stmts);
    return text(out);
  }
  if (name === 'add_company'){
    const kind = kindOf(a.kind); if (!kind || kind === 'regulator') return text('Unknown kind', true);
    const hosts = [...new Set((a.sources || []).map(host).filter(Boolean))]; if (hosts.length < 2) return text('Needs 2+ sources from different sites', true);
    const ids = (await env.DB.prepare('SELECT id FROM items WHERE kind = ?1').bind(kind).all()).results.map(r => +r.id).filter(isFinite);
    const dup = (await env.DB.prepare('SELECT id, data FROM items WHERE kind = ?1').bind(kind).all()).results.find(r => { const it = JSON.parse(r.data); return (it.name || '').toLowerCase() === a.name.toLowerCase() || host(it.site || '') === host(a.website); });
    if (dup) return text(`Already exists as id ${dup.id}. Use propose_update.`, true);
    const id = Math.max(0, ...ids) + 1;
    const it = kind === 'bank' ? { id, name: a.name, logo: '', rating: 0, country: a.country, seg: [], focus: [], ctype: [], license: '', cur: [], comm: '', crypto: null, status: 'DRAFT', verified: today(), source: a.sources.join(' ') }
      : { id, name: a.name, logoUrl: '', rating: 0, coins: null, pairs: null, type: ['CEX'], license: [], products: [], site: a.website, country: a.country, fiat: [], cryptos: [], area: [], features: [], networks: [], amm: [], earn: [], status: 'DRAFT', verified: today(), source: a.sources.join(' ') };
    await saveItem(env, kind, id, { it, d: kind === 'bank' ? { website: a.website } : null }, `Claude added ${kind} ${a.name} as draft`);
    return text({ id, status: 'DRAFT', next: 'Fill the profile with propose_update; a human publishes it.' });
  }
  if (name === 'check_links'){
    const items = (await env.DB.prepare("SELECT kind, id, data FROM items WHERE kind IN ('bank','detail','exchange','converter')").all()).results;
    const urls = [];
    for (const r of items){ const o = JSON.parse(r.data), kind = r.kind === 'detail' ? 'bank' : r.kind;
      for (const [f, u] of [['website', o.website || o.site], ['App Store link', o.ios], ['Google Play link', o.play], ['partner', o.partner], ...Object.entries(o.social || {}).map(([n, u]) => ['social ' + n, u])]) if (u && /^https?:\/\//.test(u)) urls.push({ kind, id: r.id, field: f, url: u }); }
    const last = new Map((await env.DB.prepare('SELECT url, checked_at FROM link_checks').all()).results.map(r => [r.url, r.checked_at]));
    urls.sort((x, y) => (last.get(x.url) || '0').localeCompare(last.get(y.url) || '0'));
    const batch = urls.slice(0, Math.min(a.limit || 40, 60)), broken = [];
    await Promise.all(batch.map(async l => {
      let status = 0, final = null;
      try { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
        let r = await fetch(l.url, { method: 'HEAD', redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': 'FinywayLinkCheck/1.0 (+https://www.finyway.com)' } });
        if (r.status === 405 || r.status === 403 || r.status === 404) r = await fetch(l.url, { method: 'GET', redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': 'FinywayLinkCheck/1.0 (+https://www.finyway.com)' } });
        clearTimeout(t); status = r.status; final = r.url; } catch (e) { status = 0; }
      const ok = status >= 200 && status < 400;
      await env.DB.prepare("INSERT INTO link_checks (url, kind, item_id, field, status, ok, final_url, checked_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, datetime('now')) ON CONFLICT(url) DO UPDATE SET status = excluded.status, ok = excluded.ok, final_url = excluded.final_url, checked_at = excluded.checked_at").bind(l.url, l.kind, String(l.id), l.field, status, ok ? 1 : 0, final).run();
      if (!ok) broken.push({ kind: l.kind, id: l.id, field: l.field, status, url: l.field === 'partner' ? '(partner link hidden)' : l.url });
    }));
    const never = urls.filter(u => !last.has(u.url)).length - batch.filter(u => !last.has(u.url)).length;
    return text({ checked: batch.length, never_checked_left: Math.max(0, never), broken });
  }
  if (name === 'report_issue'){
    await env.DB.prepare('INSERT INTO proposals (kind, item_id, field, old_value, new_value, sources, evidence) VALUES (?1, ?2, ?3, NULL, ?4, ?5, ?6)').bind(a.kind || '-', String(a.id || '-'), '⚠ Issue', JSON.stringify(a.message), JSON.stringify(a.sources || []), String(a.message).slice(0, 1000)).run();
    return text('Reported. A human will review it in the admin (Updates from Claude).');
  }
  if (name === 'add_news'){
    const hosts = [...new Set((a.sources || []).map(host).filter(Boolean))];
    if (hosts.length < 2) return text('Needs 2+ sources from different sites', true);
    if (String(a.body || '').split(/\s+/).length < 80) return text('Body too short: write at least ~80 words of original text', true);
    const slug = a.title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
    if (await env.DB.prepare("SELECT 1 FROM items WHERE kind = 'article' AND id = ?1").bind(slug).first()) return text('A news item with this title already exists', true);
    const art = { slug, kind: 'news', title: a.title.slice(0, 200), author: 'Finyway Editorial', source: 'finyway', lead: String(a.lead).slice(0, 600), body: String(a.body).slice(0, 12000) + '\n\nSources: ' + a.sources.join(' · '), sources: a.sources, tag: a.tag || 'News', date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), read: Math.max(1, Math.round(String(a.body).split(/\s+/).length / 220)) + ' min', art: ['street', 2], companies: a.companies || [] };
    await env.DB.batch([env.DB.prepare("INSERT INTO items (kind, id, data) VALUES ('article', ?1, ?2)").bind(slug, JSON.stringify(art)), env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"), env.DB.prepare("INSERT INTO audit_log (who, what) VALUES ('Claude', ?1)").bind('Wrote news: ' + art.title)]);
    return text({ slug, url: '/en/news/' + slug });
  }
  if (name === 'get_news_inbox'){
    const rows = (await env.DB.prepare("SELECT id, data FROM items WHERE kind = 'article'").all()).results.map(r => JSON.parse(r.data)).filter(a => a.needsComment).slice(0, Math.min(a.limit || 5, 20));
    return text(rows.map(x => ({ slug: x.slug, title: x.title, official_text: x.lead, source: x.author, source_url: x.sourceUrl, date: x.date })));
  }
  if (name === 'comment_news'){
    const row = await env.DB.prepare("SELECT data FROM items WHERE kind = 'article' AND id = ?1").bind(String(a.slug)).first(); if (!row) return text('Not found', true);
    if (String(a.comment || '').trim().split(/\s+/).length < 60) return text('Analysis too short: write at least ~60 words in your own words', true);
    const art = JSON.parse(row.data), tk = (a.takeaways || []).map(String).filter(Boolean).slice(0, 4);
    if (!tk.length) return text('Add 1-4 key takeaways', true);
    if (art.lead && String(a.comment).includes(art.lead.slice(0, 80))) return text('The analysis repeats the official text; write it in your own words', true);
    Object.assign(art, { comment: String(a.comment).slice(0, 6000), takeaways: tk, companies: (a.companies || []).slice(0, 10), sources: [...new Set([art.sourceUrl, ...(a.sources || [])].filter(Boolean))], needsComment: false, commentedAt: new Date().toISOString().slice(0, 10) });
    await env.DB.batch([env.DB.prepare("UPDATE items SET data = ?1, updated_at = datetime('now') WHERE kind = 'article' AND id = ?2").bind(JSON.stringify(art), art.slug), env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"), env.DB.prepare("INSERT INTO audit_log (who, what) VALUES ('Claude', ?1)").bind('Analysed official news: ' + art.title)]);
    return text({ ok: true, url: '/en/news/' + art.slug });
  }
  if (name === 'set_affiliate_programme'){
    const key = { bank: 'bank', exchange: 'exchanges', converter: 'converters' }[a.kind]; if (!key) return text('Unknown kind', true);
    const srcs = (a.sources || []).filter(u => /^https?:\/\//.test(u)); if (!srcs.length) return text('At least one source URL is required', true);
    const row = await env.DB.prepare("SELECT data FROM sections WHERE name = 'affp'").first(), all = row ? JSON.parse(row.data) : { bank: {}, exchanges: {}, converters: {} };
    (all[key] ||= {})[String(a.id)] = [a.status, a.network || '', a.commission || '', a.url || '', a.contact || '', srcs.map(host).join(', '), new Date().toISOString().slice(0, 10)];
    await env.DB.batch([env.DB.prepare("INSERT INTO sections (name, data) VALUES ('affp', ?1) ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = datetime('now')").bind(JSON.stringify(all)), env.DB.prepare("INSERT INTO audit_log (who, what) VALUES ('Claude', ?1)").bind(`Affiliate programme of ${a.kind} ${a.id}: ${a.status}`)]);
    return text({ ok: true });
  }
  if (name === 'post_social'){
    if (!/^https:\/\/(www\.)?finyway\.com\//.test(a.url || '')) return text('Only finyway.com pages can be shared', true);
    try { await enqueue(env, a); return text('Queued. It goes out within ~15 minutes to every connected channel.'); } catch (e) { return text(e.message, true); }
  }
  if (name === 'get_translation_queue'){
    const lang = a.lang; if (!['es', 'fr', 'ru', 'ar', 'zh'].includes(lang)) return text('Unknown language', true);
    const banks = (await env.DB.prepare("SELECT id, data FROM items WHERE kind = 'bank'").all()).results.map(r => ({ id: r.id, ...JSON.parse(r.data) })).filter(b => b.rating > 0 && b.status !== 'HIDDEN' && b.status !== 'DRAFT').sort((x, y) => y.rating - x.rating).slice(0, 100);
    const out = [];
    for (const b of banks){ if (out.length >= Math.min(a.limit || 5, 20)) break;
      const r = await env.DB.prepare("SELECT data FROM items WHERE kind = 'detail' AND id = ?1").bind(String(b.id)).first(); if (!r) continue; const d = JSON.parse(r.data);
      if (!d.desc || (d.i18n && d.i18n[lang] && d.i18n[lang].desc)) continue;
      out.push({ id: String(b.id), name: b.name, desc: d.desc, bestFor: d.bestFor || '', pros: d.pros || [], cons: d.cons || [] }); }
    return text(out);
  }
  if (name === 'get_offers_translation_queue' || name === 'translate_offers'){
    const lang = a.lang; if (!['es', 'fr', 'ru', 'ar', 'zh'].includes(lang)) return text('Unknown language', true);
    const row = await env.DB.prepare("SELECT data FROM sections WHERE name = 'extra'").first(), ex = row ? JSON.parse(row.data) : {};
    const KEY = { bank: 'bank', exchange: 'exchanges', converter: 'converters' }, COLS = { gifts: [0, 1, 2], promotions: [0, 1], tariffs: [0, 1, 2, 4], bprod: [0, 4, 5, 6, 7, 8, 9, 11] };
    const OUT = { gifts: 'gifts', promotions: 'promotions', tariffs: 'tariffs', bprod: 'products' };
    const h = v => { const s = JSON.stringify(v); let x = 5381; for (let i = 0; i < s.length; i++) x = (x * 33 ^ s.charCodeAt(i)) >>> 0; return x.toString(36); };
    const src = x => Object.fromEntries(Object.keys(COLS).filter(b => Array.isArray(x[b]) && x[b].length).map(b => [b, x[b].map(r => COLS[b].map(c => String(r[c] ?? '')))]));
    if (name === 'get_offers_translation_queue'){
      const out = [];
      for (const [kind, key] of Object.entries(KEY)){
        const live = new Set((await env.DB.prepare('SELECT id, data FROM items WHERE kind = ?1').bind(kind).all()).results.filter(r => { const d = JSON.parse(r.data); return d.status !== 'HIDDEN' && d.status !== 'DRAFT'; }).map(r => String(r.id)));
        for (const [id, x] of Object.entries(ex[key] || {})){ if (out.length >= Math.min(a.limit || 5, 20)) break; if (!live.has(String(id))) continue;
          const S = src(x); if (!Object.keys(S).length) continue; const t = (x.i18n || {})[lang] || {};
          if (Object.keys(S).every(b => t._h && t._h[b] === h(S[b]))) continue;
          const name = JSON.parse(((await env.DB.prepare('SELECT data FROM items WHERE kind = ?1 AND id = ?2').bind(kind, String(id)).first()) || { data: '{}' }).data).name;
          out.push({ kind, id: String(id), name, ...Object.fromEntries(Object.entries(S).map(([b, v]) => [OUT[b], v])) }); }
      }
      return text(out.length ? out : 'Everything is translated into ' + lang);
    }
    const key = KEY[a.kind], x = ex[key] && ex[key][String(a.id)]; if (!x) return text('Not found', true);
    const S = src(x), t = { ...((x.i18n || {})[lang] || {}), _h: { ...(((x.i18n || {})[lang] || {})._h || {}) } }; let saved = 0;
    for (const [b, out] of Object.entries(OUT)){ if (!Array.isArray(a[out])) continue; if (!S[b]) return text(`${out}: this company has none`, true);
      if (a[out].length !== S[b].length) return text(`${out}: give ${S[b].length} rows in the same order`, true);
      t[b] = a[out].map((r, n) => { const o = {}; COLS[b].forEach((c, i) => { const v = String((r || [])[i] ?? '').trim(); if (v && v !== S[b][n][i]) o[c] = v.slice(0, 2000); }); return o; });
      t._h[b] = h(S[b]); saved++; }
    if (!saved) return text('Nothing to save', true);
    x.i18n = { ...(x.i18n || {}), [lang]: t };
    await env.DB.batch([env.DB.prepare("UPDATE sections SET data = ?1, updated_at = datetime('now') WHERE name = 'extra'").bind(JSON.stringify(ex)), env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"), env.DB.prepare("INSERT INTO audit_log (who, what) VALUES ('Claude', ?1)").bind(`Translated offers of ${a.kind} ${a.id} into ${lang}`)]);
    return text({ ok: true, blocks: saved });
  }
  if (name === 'get_article_translation_queue'){
    const L = ['en', 'es', 'fr', 'ru', 'ar', 'zh'], out = [], hs = artHash;
    const now = Date.now(), at = x => Date.parse(x.publishAt || '') || Date.parse(String(x.date || '').replace(/^Updated\s+/, '')) || 0;
    const rows = (await env.DB.prepare("SELECT id, data FROM items WHERE kind = 'article'").all()).results.map(r => ({ id: r.id, a: JSON.parse(r.data) }))
      .filter(r => !a.slug || String(r.id) === String(a.slug))
      .sort((x, y) => { const tx = at(x.a), ty = at(y.a), fx = tx > now, fy = ty > now; return fx !== fy ? (fx ? 1 : -1) : fx ? tx - ty : ty - tx; });
    for (const { id, a: art } of rows){ if (out.length >= Math.min(a.limit || 3, 10)) break;
      if (art.imported || art.draft || ['draft', 'author'].includes(art.status) || !art.title || !(art.body || art.lead)) continue;
      const cur = hs(art), missing = L.filter(l => { if (l === (art.lang || 'en')) return false; const t = art.i18n && art.i18n[l]; return !(t && t.title) || (t.src && t.src !== cur); }); if (!missing.length) continue;
      out.push({ slug: String(id), kind: art.kind, written_in: art.lang || 'en', missing, title: art.title, lead: art.lead || '', body: art.body || '', tag: art.tag || '' }); }
    return text(out.length ? out : 'All articles are translated');
  }
  if (name === 'translate_article'){
    const lang = a.lang; if (!['en', 'es', 'fr', 'ru', 'ar', 'zh'].includes(lang)) return text('Unknown language', true);
    const row = await env.DB.prepare("SELECT data FROM items WHERE kind = 'article' AND id = ?1").bind(String(a.slug)).first(); if (!row) return text('Not found', true);
    const art = JSON.parse(row.data); if ((art.lang || 'en') === lang) return text('This is the language the article was written in', true);
    if (String(a.title).trim() === String(art.title).trim() && String(a.body || '').trim() === String(art.body || '').trim()) return text('This is the original text, not a translation', true);
    art.i18n = { ...(art.i18n || {}), [lang]: { src: artHash(art), title: String(a.title).slice(0, 200), lead: String(a.lead || '').slice(0, 1500), body: String(a.body || '').slice(0, 40000), ...(a.tag ? { tag: String(a.tag).slice(0, 60) } : {}) } };
    await env.DB.batch([env.DB.prepare("UPDATE items SET data = ?1, updated_at = datetime('now') WHERE kind = 'article' AND id = ?2").bind(JSON.stringify(art), String(a.slug)), env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"), env.DB.prepare("INSERT INTO audit_log (who, what) VALUES ('Claude', ?1)").bind(`Translated article ${a.slug} into ${lang}`)]);
    return text({ ok: true });
  }
  if (name === 'translate_content'){
    const lang = a.lang; if (!['es', 'fr', 'ru', 'ar', 'zh'].includes(lang)) return text('Unknown language', true);
    const r = await env.DB.prepare("SELECT data FROM items WHERE kind = 'detail' AND id = ?1").bind(String(a.id)).first(); if (!r) return text('Not found', true);
    const d = JSON.parse(r.data), t = {};
    if (a.desc){ if (a.desc.trim() === String(d.desc || '').trim()) return text('This is the English text, not a translation', true); t.desc = String(a.desc).slice(0, 4000); }
    if (a.bestFor) t.bestFor = String(a.bestFor).slice(0, 300);
    for (const k of ['pros', 'cons']) if (Array.isArray(a[k])){ if ((d[k] || []).length && a[k].length !== d[k].length) return text(`${k}: give ${d[k].length} items in the same order`, true); t[k] = a[k].map(x => [String(x[0] || '').slice(0, 120), String(x[1] || '').slice(0, 600)]); }
    if (!Object.keys(t).length) return text('Nothing to save', true);
    d.i18n = { ...(d.i18n || {}), [lang]: { ...((d.i18n || {})[lang] || {}), ...t } };
    await env.DB.batch([env.DB.prepare("UPDATE items SET data = ?1, updated_at = datetime('now') WHERE kind = 'detail' AND id = ?2").bind(JSON.stringify(d), String(a.id)), env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('dirty', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"), env.DB.prepare("INSERT INTO audit_log (who, what) VALUES ('Claude', ?1)").bind(`Translated bank ${a.id} into ${lang}`)]);
    return text({ ok: true });
  }
  if (name === 'publish'){
    const dirty = await env.DB.prepare("SELECT value FROM agent_meta WHERE key = 'dirty'").first();
    if (!dirty || dirty.value !== '1') return text('Nothing new to publish.');
    const lastPub = await env.DB.prepare("SELECT value FROM agent_meta WHERE key = 'last_publish'").first();
    if (lastPub && Date.now() - Date.parse(lastPub.value) < 6 * 3600 * 1000) return text('Published less than 6 hours ago; changes will go out with the next publish.');
    if (!env.DEPLOY_HOOK_URL) return text('DEPLOY_HOOK_URL is not set', true);
    await fetch(env.DEPLOY_HOOK_URL, { method: 'POST' });
    await env.DB.batch([env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('last_publish', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(new Date().toISOString()), env.DB.prepare("UPDATE agent_meta SET value = '0' WHERE key = 'dirty'"), env.DB.prepare("INSERT INTO audit_log (who, what) VALUES ('Claude', 'Published the site')")]);
    return text('Site rebuild started. Changes are live in 1–2 minutes.');
  }
  return text(`Unknown tool ${name}`, true);
}

export async function onRequest({ request, env, params }){
  if (!env.AGENT_KEY || !safeEq(params.key, env.AGENT_KEY)) return new Response('Not found', { status: 404 });
  if (request.method === 'GET') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const msg = await request.json().catch(() => null);
  if (!msg) return rpcErr(null, -32700, 'Parse error');
  if (Array.isArray(msg)) return rpcErr(null, -32600, 'Batching not supported');
  if (msg.id === undefined || msg.id === null) return new Response(null, { status: 202 });       // notifications
  if (msg.method === 'initialize') return rpc(msg.id, { protocolVersion: (msg.params && msg.params.protocolVersion) || '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'finyway', version: '1.0.0' },
    instructions: 'Finyway data maintenance. Verify every fact on the company site and at least one independent source (regulator register first). Never guess. Use get_field_options for dictionary fields.' });
  if (msg.method === 'ping') return rpc(msg.id, {});
  if (msg.method === 'tools/list') return rpc(msg.id, { tools: TOOLS });
  if (msg.method === 'tools/call'){ try { return rpc(msg.id, await call(env, msg.params.name, msg.params.arguments || {})); } catch (e) { return rpc(msg.id, text('Error: ' + e.message, true)); } }
  return rpcErr(msg.id, -32601, 'Method not found');
}
