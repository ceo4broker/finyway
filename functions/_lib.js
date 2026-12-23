// Shared helpers for Pages Functions (D1 binding: env.DB)
/* compares a secret in constant time, so its value cannot be guessed from response times */
export const safeEq = (a, b) => { a = String(a ?? ''); b = String(b ?? ''); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0 && !!b; };
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export const ARRAYS = { banks: 'bank', exch: 'exchange', conv: 'converter', regs: 'regulator', articles: 'article', authors: 'author' };
export const SECTIONS = ['badges', 'pages', 'extra', 'companies', 'seo', 'adm', 'top3', 'sources', 'affp', 'markets', 'trash', 'tags', 'log'];
const INTERNAL = ['partner', 'partnerOpen', 'aff', 'affp', 'notes', 'adjReason', 'adjUntil', 'source', 'ratingBase', 'adj', 'verified'];
const INTERNAL_FIELDS = INTERNAL;
export const INTERNAL_KEYS = INTERNAL;
/* removes internal fields everywhere, and internal sections (partner links) */
export const stripInternal = st => { const go = o => Array.isArray(o) ? o.map(go) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => !INTERNAL.includes(k)).map(([k, v]) => [k, go(v)])) : o; const out = go(st); delete out.affp; return out; };
export const strip = o => Array.isArray(o) ? o.map(strip) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => !INTERNAL.includes(k)).map(([k, v]) => [k, strip(v)])) : o;

/* Defence against stored HTML/script injection: values that the pages print as short labels or put into links are cleaned
   when data is loaded. Labels lose < > " `; links must be http(s), a site path or an app route, and their quotes/brackets/spaces are encoded;
   a flag code must be letters. Real data never contains these characters here (checked 22.12.2026), so nothing visible changes. */
const SAN_TXT = new Set(['comm','ctype','cur','seg','risk','aml','type','updated','read','tag','license','focus','country','fiat','cryptos','products','features','transfers','cards','languages','mobile','regulators','auth']);
const SAN_URL = new Set(['site','website','logoUrl','url','link','sourceUrl','play','ios','href']);
const sanUrl = s => { const t = String(s).trim(); return /^(https?:\/\/|\/(?!\/)|#\/)/i.test(t) ? t.replace(/["'<>`\s]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) : ''; };
export const sanData = (o, k) => {
  if (Array.isArray(o)) return k === 'top3' ? o : o.map(v => sanData(v, k));
  if (o && typeof o === 'object'){ for (const kk of Object.keys(o)){ const v = o[kk];
      if (kk === 'top3' && v && typeof v === 'object') Object.values(v).forEach(l => Array.isArray(l) && l.forEach(r => { if (Array.isArray(r) && typeof r[2] === 'string') r[2] = sanUrl(r[2]); if (Array.isArray(r) && typeof r[0] === 'string') r[0] = r[0].replace(/[<>"`]/g, ''); }));
      else o[kk] = sanData(v, kk); }
    return o; }
  if (typeof o === 'string' && k){ if (k === 'iso') return /^[a-z]{2,3}(-[a-z0-9]+)?$/i.test(o) ? o : ''; if (SAN_URL.has(k)) return o ? sanUrl(o) : o; if (SAN_TXT.has(k)) return o.replace(/[<>"`]/g, ''); }
  return o;
};

/* Admin endpoints are protected by Cloudflare Access; Access adds this header after login */
/* The email header alone could be forged on a host that Access does not cover (for example *.pages.dev), so:
   - admin requests are accepted only on the site's own host (ADMIN_HOST, default www.finyway.com), where Access runs;
   - when ACCESS_TEAM and ACCESS_AUD are set, the signed Access token (Cf-Access-Jwt-Assertion) is verified as well. */
let _certs = null, _certsAt = 0;
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function accessEmail(request, env){
  const jwt = request.headers.get('cf-access-jwt-assertion') || ''; const [h, p, sig] = jwt.split('.'); if (!sig) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(b64u(h))), body = JSON.parse(new TextDecoder().decode(b64u(p)));
    if (!_certs || Date.now() - _certsAt > 3600e3){ _certs = (await (await fetch(`https://${env.ACCESS_TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`)).json()).keys || []; _certsAt = Date.now(); }
    const jwk = _certs.find(k => k.kid === head.kid); if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(sig), new TextEncoder().encode(h + '.' + p)))) return null;
    const aud = [].concat(body.aud || []); if (!aud.includes(env.ACCESS_AUD) || !(body.exp * 1000 > Date.now()) || !body.email) return null;
    return String(body.email).toLowerCase();
  } catch (e) { return null; }
}
export async function adminUser(request, env){
  if (env.ALLOW_NO_ACCESS === '1') return (request.headers.get('cf-access-authenticated-user-email') || 'local-dev').toLowerCase();
  if (new URL(request.url).hostname !== (env.ADMIN_HOST || 'www.finyway.com')) return null;
  if (env.ACCESS_TEAM && env.ACCESS_AUD) return accessEmail(request, env);
  const email = request.headers.get('cf-access-authenticated-user-email');
  return email ? email.toLowerCase() : null;
}
/* roles (same table as in the admin UI) */
export const ROLE_CAN = {
  'Admin': ['companies', 'review', 'internal', 'publish', 'content', 'moderate', 'users', 'dict', 'regs', 'top3', 'seo', 'subs'],
  'Chief editor': ['companies', 'review', 'internal', 'publish', 'content', 'moderate', 'dict', 'regs', 'top3', 'seo', 'subs'],
  'Editor': ['companies', 'review', 'content', 'dict', 'regs', 'top3', 'seo'],
  'Moderator': ['moderate'],
  'Copywriter': ['content'],
  'Company': ['own'],
  /* a blogger: own articles and own author profile only (users.companies = [author name]) */
  'Author': ['ownContent']
};
/* ADMIN_EMAILS (comma-separated) are always Admin, so the first login works before the users table is filled */
export async function adminRole(request, env){
  const email = await adminUser(request, env); if (!email) return null;
  const boot = String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
  if (boot.includes(email) || email === 'local-dev') return { email, role: 'Admin' };
  let row = null; try { row = await env.DB.prepare('SELECT role, companies FROM users WHERE email = ?1').bind(email).first(); } catch (e) { return null; }   /* no tables yet: only ADMIN_EMAILS get in */
  if (!row) return null; const companies = row.companies ? JSON.parse(row.companies) : [];
  return { email, role: row.role, companies, ...(row.role === 'Author' ? { author: String(companies[0] || '') } : {}) };
}
/* an article is on the public site when it is not a draft / awaiting its author and its scheduled time (publishAt) has come */
export const isLive = (a, now = Date.now()) => !!a && !['draft', 'author'].includes(a.status) && !(a.publishAt && Date.parse(a.publishAt) > now);
export const allowed = (who, action) => !!who && (ROLE_CAN[who.role] || []).includes(action);
export async function loadState(env, { publicOnly = false } = {}){
  const db = env.DB, state = {};
  const items = (await db.prepare('SELECT kind, id, data FROM items').all()).results;
  if (!items.length) return null;
  for (const [key, kind] of Object.entries(ARRAYS)) state[key] = items.filter(r => r.kind === kind).map(r => JSON.parse(r.data));
  state.detail = Object.fromEntries(items.filter(r => r.kind === 'detail').map(r => [r.id, JSON.parse(r.data)]));
  for (const r of (await db.prepare('SELECT name, data FROM sections').all()).results) state[r.name] = JSON.parse(r.data);
  const rv = (await db.prepare("SELECT id, target, data, status FROM reviews WHERE status != 'deleted' ORDER BY id DESC").all()).results;
  state.reviews = {};
  for (const r of rv){ if (publicOnly && r.status !== 'published') continue; (state.reviews[r.target] ||= []).push({ ...JSON.parse(r.data), id: r.id, date: r.status === 'pending' ? 'Pending moderation' : JSON.parse(r.data).date }); }
  const cm = (await db.prepare("SELECT id, slug, data FROM comments WHERE status = 'published' ORDER BY id").all()).results;
  state.comments = {};
  for (const c of cm) (state.comments[c.slug] ||= []).push({ ...JSON.parse(c.data), id: c.id });
  state.loadedAt = new Date().toISOString();
  if (publicOnly) state.articles = (state.articles || []).filter(a => isLive(a));
  /* real follower counts for author profiles (ProfilePage interactionStatistic); 0 is never shown */
  try { const fc = (await db.prepare("SELECT item_id, COUNT(*) AS n FROM follows WHERE kind = 'author' GROUP BY item_id").all()).results;
    const sl = x => String(x || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    (state.authors || []).forEach(a => { const r = fc.find(c => c.item_id === (a.slug || sl(a.name))); if (r) a.followers = r.n; }); } catch (e) {}
  sanData(state);
  return publicOnly ? strip({ ...state, log: [] }) : state;
}
/* puts back internal fields (deep) that a copy without them is missing; used for roles that never receive internal data
   (keys keep the stored order, so an unchanged record stays byte-for-byte the same) */
const mergeInt = (n, o) => { if (Array.isArray(n) && Array.isArray(o)) return n.map((v, i) => mergeInt(v, o[i]));
  if (n && o && typeof n === 'object' && typeof o === 'object' && !Array.isArray(n) && !Array.isArray(o)){ const out = {};
    for (const k of Object.keys(o)){ if (k in n) out[k] = mergeInt(n[k], o[k]); else if (INTERNAL.includes(k)) out[k] = o[k]; }
    for (const k of Object.keys(n)) if (!(k in out)) out[k] = n[k]; return out; }
  return n; };
export async function saveState(env, s, who){
  const db = env.DB, stmts = [], touched = new Set();
  const KIND_NEEDS = { bank: 'companies', exchange: 'companies', converter: 'companies', detail: 'companies', regulator: 'regs', article: 'content', author: 'content' };
  const SECTION_NEEDS = { tags: 'content', trash: 'companies', badges: 'companies', extra: 'companies', companies: 'companies', pages: 'content', sources: 'content', affp: 'internal', markets: 'companies', seo: 'seo', adm: 'dict', top3: 'top3' };
  const internalChanged = (a, b) => { try { const x = JSON.parse(a || '{}'), y = JSON.parse(b || '{}'); return INTERNAL_FIELDS.some(k => JSON.stringify(x[k]) !== JSON.stringify(y[k])); } catch (e) { return true; } };
  const existing = new Map((await db.prepare('SELECT kind, id, data FROM items').all()).results.map(r => [r.kind + ':' + r.id, r.data]));
  const seen = new Set();
  /* an Author may change only their own articles (author field stays theirs) and their own profile */
  const own = (kind, before, after) => { if (!who || who.role !== 'Author' || !who.author || !['article', 'author'].includes(kind)) return false; const f = kind === 'article' ? 'author' : 'name';
    let b = null; try { b = before ? JSON.parse(before) : null; } catch (e) { return false; } return (!b || b[f] === who.author) && after[f] === who.author; };
  const up = (kind, id, obj) => { const key = kind + ':' + id;
    /* the copy of a role without access to internal data never had internal fields: keep the stored ones */
    if (who && !allowed(who, 'internal') && existing.has(key)){ try { obj = mergeInt(obj, JSON.parse(existing.get(key))); } catch (e) {} }
    const data = JSON.stringify(obj); seen.add(key); if (existing.get(key) !== data){ touched.add(own(kind, existing.get(key), obj) ? 'ownContent' : KIND_NEEDS[kind]); if (internalChanged(existing.get(key), data)) touched.add('internal'); } if (existing.get(key) !== data) stmts.push(db.prepare("INSERT INTO items (kind, id, data, updated_at) VALUES (?1, ?2, ?3, datetime('now')) ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(kind, String(id), data)); };
  /* only what this admin session changed, so parallel edits (other editors, Claude) are never overwritten */
  const only = Array.isArray(s.changedKeys) ? new Set(s.changedKeys) : null;
  /* an Author's save can only touch articles and author profiles; everything else is left as stored */
  const authorOnly = who && who.role === 'Author', skip = kind => authorOnly && !['article', 'author'].includes(kind);
  /* …and an attempt to change anything else is refused, not silently dropped */
  const guard = (kind, id, obj) => { const prev = existing.get(kind + ':' + id); if (!prev) { touched.add(KIND_NEEDS[kind]); return; } try { const p = JSON.parse(prev), o2 = { ...obj }; for (const f of INTERNAL) if (p[f] !== undefined && o2[f] === undefined) o2[f] = p[f]; const norm = x => JSON.stringify(x, Object.keys(x).sort()); if (JSON.stringify(Object.keys(p).sort()) !== JSON.stringify(Object.keys(o2).sort()) || Object.keys(p).some(k => JSON.stringify(p[k]) !== JSON.stringify(o2[k]))) touched.add(KIND_NEEDS[kind]); } catch (e) { touched.add(KIND_NEEDS[kind]); } };
  for (const [key, kind] of Object.entries(ARRAYS)) (s[key] || []).forEach(o => { const id = o.id ?? o.slug ?? o.name; if (!skip(kind) && (!only || only.has(kind + ':' + id))) up(kind, id, o); else { seen.add(kind + ':' + id); if (skip(kind)) guard(kind, id, o); } });
  Object.entries(s.detail || {}).forEach(([id, d]) => { if (!skip('detail') && (!only || only.has('detail:' + id))) up('detail', id, d); else { seen.add('detail:' + id); if (skip('detail')) guard('detail', id, d); } });
  if (authorOnly) for (const key of existing.keys()) if (skip(key.split(':')[0])) seen.add(key);
  if (only) for (const key of existing.keys()) if (!seen.has(key) && !(s.deletedKeys || []).includes(key)) seen.add(key);
  for (const key of existing.keys()) if (!seen.has(key)){ const [kind, id] = key.split(/:(.*)/s); touched.add(KIND_NEEDS[kind]); stmts.push(db.prepare('DELETE FROM items WHERE kind = ?1 AND id = ?2').bind(kind, id)); }
  const storedSections = new Map((await db.prepare('SELECT name, data FROM sections').all()).results.map(r => [r.name, r.data]));
  /* a role without access to internal data received sections without internal fields (for example extra → verified): put the stored ones back */
  if (who && !allowed(who, 'internal')){
    for (const name of SECTIONS) if (s[name] !== undefined && storedSections.has(name)){ try { s[name] = mergeInt(s[name], JSON.parse(storedSections.get(name))); } catch (e) {} } }
  for (const name of SECTIONS) if (!authorOnly && s[name] !== undefined && name !== 'log' && storedSections.get(name) !== JSON.stringify(s[name])) touched.add(SECTION_NEEDS[name]);
  for (const name of SECTIONS) if (!authorOnly && s[name] !== undefined) stmts.push(db.prepare("INSERT INTO sections (name, data, updated_at) VALUES (?1, ?2, datetime('now')) ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at").bind(name, JSON.stringify(name === 'log' ? (s.log || []).slice(0, 500) : s[name])));
  /* reviews: approve / delete what the admin saw; never touch rows created after the admin loaded the page */
  const prevRv = new Map((await db.prepare("SELECT id, status FROM reviews WHERE status != 'deleted'").all()).results.map(r => [r.id, r.status]));
  const keepIds = new Set(); for (const [target, list] of Object.entries(s.reviews || {})) for (const r of list){ if (r.id){ keepIds.add(r.id); if (prevRv.get(r.id) !== (r.date === 'Pending moderation' ? 'pending' : 'published')) touched.add('moderate'); stmts.push(db.prepare('UPDATE reviews SET status = ?1, data = ?2 WHERE id = ?3').bind(r.date === 'Pending moderation' ? 'pending' : 'published', JSON.stringify({ ...r, id: undefined }), r.id)); } else stmts.push(db.prepare("INSERT INTO reviews (target, data, status) VALUES (?1, ?2, ?3)").bind(target, JSON.stringify(r), r.date === 'Pending moderation' ? 'pending' : 'published')); }
  if (s.loadedAt){ const old = (await db.prepare("SELECT id FROM reviews WHERE status != 'deleted' AND created_at <= ?1").bind(s.loadedAt.replace('T', ' ').slice(0, 19)).all()).results; for (const r of old) if (!keepIds.has(r.id)){ touched.add('moderate'); } for (const r of old) if (!keepIds.has(r.id)) stmts.push(db.prepare("UPDATE reviews SET status = 'deleted' WHERE id = ?1").bind(r.id)); }
  const keepC = new Set(); for (const [slug, list] of Object.entries(s.comments || {})) for (const c of list){ if (c.id) keepC.add(c.id); else stmts.push(db.prepare('INSERT INTO comments (slug, data) VALUES (?1, ?2)').bind(slug, JSON.stringify(c))); }
  if (s.loadedAt){ const old = (await db.prepare("SELECT id FROM comments WHERE status = 'published' AND created_at <= ?1").bind(s.loadedAt.replace('T', ' ').slice(0, 19)).all()).results; for (const c of old) if (!keepC.has(c.id)){ touched.add('moderate'); } for (const c of old) if (!keepC.has(c.id)) stmts.push(db.prepare("UPDATE comments SET status = 'deleted' WHERE id = ?1").bind(c.id)); }
  touched.delete(undefined);
  const denied = [...touched].filter(a => !allowed(who, a));
  if (denied.length){ const e = new Error('Not allowed for role ' + who.role + ': ' + denied.join(', ')); e.status = 403; throw e; }
  if (s.log && s.log[0]) stmts.push(db.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, String(s.log[0].what).replace(/<[^>]+>/g, '')));
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return stmts.length;
}

/* site users: a banned account cannot post reviews or comments (the column is added on first use for older databases) */
export async function ensureBanColumn(env){ try { await env.DB.prepare('ALTER TABLE site_users ADD COLUMN banned INTEGER NOT NULL DEFAULT 0').run(); } catch (e) {} }
export async function isBanned(env, userId){ try { const r = await env.DB.prepare('SELECT banned FROM site_users WHERE id = ?1').bind(userId).first(); return !!(r && r.banned); } catch (e) { return false; } }
