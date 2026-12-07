// "Follow changes": tell me what changed in this company's profile.
// POST {kind, id, email?, mode?: 'all' | 'important' | 'alerts'} · GET ?unsubscribe=<token> stops it · GET ?token=<token>&mode=<mode> changes what is sent.
// Urgent alerts (licence or regulator removed, hack, profile withdrawn, sharp rating drop, warning) go out at once; the rest in one weekly email per person.
import { json, validEmail, turnstileOk, sendMail, currentUser } from '../_auth.js';
import { sendPush } from '../_app.js';
import { MODES, MODE_TEXT, ensureTables, startFollow, detectChanges } from '../_changes.js';
import { isLive } from '../_lib.js';
const KINDS = ['bank', 'exchange', 'converter'];
const slugify = t => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/* authors: items of kind "author" are stored by name; the public id is the profile slug */
export async function findAuthor(env, slug){ const rows = (await env.DB.prepare("SELECT data FROM items WHERE kind = 'author'").all()).results.map(r => JSON.parse(r.data)); return rows.find(a => (a.slug || slugify(a.name)) === slug) || null; }
const authorArticles = async (env, name) => (await env.DB.prepare("SELECT id, data FROM items WHERE kind = 'article'").all()).results.map(r => ({ id: r.id, a: JSON.parse(r.data) })).filter(x => x.a.author === name && !x.a.imported && isLive(x.a));
const PATH = { bank: 'bank-rating', exchange: 'crypto-exchanges', converter: 'converters-rating' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const siteOf = env => env.SITE_URL || 'https://www.finyway.com';
const modeLinks = (env, token, name) => { const s = siteOf(env);
  return `<p style="color:#777;font-size:13px">${name ? esc(name) + ': ' : ''}${MODES.map(m => `<a href="${s}/api/follow?token=${token}&mode=${m}">${MODE_TEXT[m]}</a>`).join(' · ')} · <a href="${s}/api/follow?unsubscribe=${token}">stop following</a></p>`; };

export async function onRequestPost({ request, env }){
  await ensureTables(env);
  const b = await request.json().catch(() => ({})), u = await currentUser(request, env);
  const email = String((u && u.email) || b.email || '').trim().toLowerCase(), mode = MODES.includes(b.mode) ? b.mode : 'important';
  const isAuthor = b.kind === 'author';
  if (!validEmail(email) || !(KINDS.includes(b.kind) || isAuthor) || !(isAuthor ? /^[a-z0-9-]{1,80}$/ : /^\d+$/).test(String(b.id || ''))) return json({ error: 'Enter a valid email' }, 400);
  if (!u && !(await turnstileOk(env, b.turnstile, request.headers.get('cf-connecting-ip')))) return json({ error: 'Please confirm you are not a robot' }, 400);
  if (isAuthor){ /* follow a person: one email per new article */
    const au = await findAuthor(env, String(b.id)); if (!au) return json({ error: 'Not found' }, 404);
    const token = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
    const r = await env.DB.prepare("INSERT OR IGNORE INTO follows (email, kind, item_id, token, last_sent, mode) VALUES (?1, 'author', ?2, ?3, datetime('now'), 'all')").bind(email, String(b.id), token).run();
    if ((r.meta ? r.meta.changes : r.changes) === 0) return json({ ok: true, already: true });
    const f = await env.DB.prepare("SELECT id FROM follows WHERE token = ?1").bind(token).first();
    for (const x of await authorArticles(env, au.name)) await env.DB.prepare('INSERT OR IGNORE INTO author_sent (follow_id, slug) VALUES (?1, ?2)').bind(f.id, String(x.id)).run();
    await sendMail(env, { to: email, subject: `You follow ${au.name} on Finyway`, html: `<p>We will email you when <b>${esc(au.name)}</b> publishes a new article on Finyway.</p><p style="color:#777;font-size:13px"><a href="${siteOf(env)}/api/follow?unsubscribe=${token}">Stop following</a></p>` });
    return json({ ok: true });
  }
  const item = await env.DB.prepare('SELECT data FROM items WHERE kind = ?1 AND id = ?2').bind(b.kind, String(b.id)).first(); if (!item) return json({ error: 'Not found' }, 404);
  const token = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
  const r = await env.DB.prepare('INSERT OR IGNORE INTO follows (email, kind, item_id, token, last_sent, mode) VALUES (?1, ?2, ?3, ?4, datetime(\'now\'), ?5)').bind(email, b.kind, String(b.id), token, mode).run();
  if ((r.meta ? r.meta.changes : r.changes) === 0){
    /* signed-in users can change the mode by following again; anonymous requests cannot change someone else's settings */
    if (u && b.mode) await env.DB.prepare('UPDATE follows SET mode = ?4 WHERE email = ?1 AND kind = ?2 AND item_id = ?3').bind(email, b.kind, String(b.id), mode).run();
    return json({ ok: true, already: true, mode });
  }
  await startFollow(env, email, b.kind, b.id);
  const name = JSON.parse(item.data).name;
  const what = { all: 'every change to the profile, with urgent alerts sent at once and the rest in a weekly email', important: 'important changes (rating, licences, regulators, fees, gifts) in a weekly email, and urgent alerts at once', alerts: 'urgent alerts only: a licence or regulator removed, a hack, a warning, a sharp rating drop or the profile withdrawn' }[mode];
  await sendMail(env, { to: email, subject: `You follow ${name} on Finyway`, html: `<p>You follow <b>${esc(name)}</b> on Finyway. We will send you ${what}.</p>${modeLinks(env, token)}` });
  return json({ ok: true, mode });
}
const page = (t) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Finyway</title><p style="font:16px system-ui;margin:40px;max-width:560px">${t} <a href="/en">Back to Finyway</a></p>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
export async function onRequestGet({ request, env }){
  const q = new URL(request.url).searchParams, t = q.get('unsubscribe') || q.get('token') || '';
  if (!/^[a-f0-9]{32}$/.test(t)) return page('This link is not valid.');
  if (q.get('unsubscribe')){ await env.DB.prepare('DELETE FROM follows WHERE token = ?1').bind(t).run(); return page('You will no longer receive updates about this company.'); }
  const mode = q.get('mode'); if (!MODES.includes(mode)) return page('This link is not valid.');
  await ensureTables(env);
  const r = await env.DB.prepare('UPDATE follows SET mode = ?2 WHERE token = ?1').bind(t, mode).run();
  return page((r.meta ? r.meta.changes : r.changes) ? `Saved. You will receive ${MODE_TEXT[mode]} about this company.` : 'You no longer follow this company.');
}

/* cron (every 15 minutes): record what changed, send urgent alerts at once; with {digest:true} (Monday morning) send the weekly email */
export async function notifyFollowers(env, { digest = false } = {}){
  await ensureTables(env); await detectChanges(env);
  const site = siteOf(env), url = (kind, id) => `${site}/en/${PATH[kind]}/${id}/overview`;
  const userId = async email => ((await env.DB.prepare('SELECT id FROM site_users WHERE email = ?1').bind(email).first()) || {}).id;
  let sent = 0;
  /* 1. urgent alerts, for every mode */
  const alerts = (await env.DB.prepare(`SELECT f.id fid, f.email, f.kind, f.item_id, f.token, f.email_on, f.push_on, c.id cid, c.text, i.data FROM follows f
    JOIN item_changes c ON c.kind = f.kind AND c.item_id = f.item_id AND c.level = 'alert' AND c.id > MAX(f.last_alert, f.last_change)
    JOIN items i ON i.kind = f.kind AND i.id = f.item_id ORDER BY f.id, c.id LIMIT 200`).all()).results;
  const byFollow = new Map(); for (const a of alerts){ if (!byFollow.has(a.fid)) byFollow.set(a.fid, { ...a, texts: [], max: 0 }); const g = byFollow.get(a.fid); g.texts.push(a.text); g.max = Math.max(g.max, a.cid); }
  for (const g of byFollow.values()){
    const name = JSON.parse(g.data).name, link = url(g.kind, g.item_id);
    if (g.push_on){ const uid = await userId(g.email); if (uid) await sendPush(env, [uid], { title: `⚠ ${name}`, body: g.texts.join(' · ').slice(0, 180), data: { kind: g.kind, id: g.item_id, url: link, level: 'alert' } }); }
    if (g.email_on !== 0) await sendMail(env, { to: g.email, subject: `⚠ ${name}: ${g.texts[0].slice(0, 80)}`, html: `<p>Important change in the <b>${esc(name)}</b> profile on Finyway:</p><ul>${g.texts.map(t => `<li>${esc(t)}</li>`).join('')}</ul><p><a href="${link}">Open the profile</a></p>${modeLinks(env, g.token, name)}` });
    await env.DB.prepare("UPDATE follows SET last_alert = ?2, last_sent = datetime('now') WHERE id = ?1").bind(g.fid, g.max).run(); sent++;
  }
  /* new articles by followed authors (any mode): one email per follower per run, listing the new ones */
  const af = (await env.DB.prepare("SELECT id, email, item_id, token, push_on, email_on FROM follows WHERE kind = 'author'").all()).results;
  if (af.length){ const arts = (await env.DB.prepare("SELECT id, data FROM items WHERE kind = 'article'").all()).results.map(r => ({ id: String(r.id), a: JSON.parse(r.data) })).filter(x => !x.a.imported && isLive(x.a));
    const authors = (await env.DB.prepare("SELECT data FROM items WHERE kind = 'author'").all()).results.map(r => JSON.parse(r.data));
    for (const f of af){ const au = authors.find(a => (a.slug || slugify(a.name)) === f.item_id); if (!au) continue;
      const done = new Set((await env.DB.prepare('SELECT slug FROM author_sent WHERE follow_id = ?1').bind(f.id).all()).results.map(r => r.slug));
      const fresh = arts.filter(x => x.a.author === au.name && !done.has(x.id)); if (!fresh.length) continue;
      const link = x => site + (x.a.kind === 'news' && x.a.id ? `/en/news/${x.a.id}` : `/en/${x.a.kind === 'news' ? 'news' : 'articles'}/${x.a.slug}`);
      if (f.email_on !== 0) await sendMail(env, { to: f.email, subject: fresh.length === 1 ? `${au.name}: ${fresh[0].a.title}` : `${fresh.length} new articles by ${au.name}`, html: `<p>New on Finyway from <b>${esc(au.name)}</b>:</p><ul>${fresh.map(x => `<li><a href="${link(x)}">${esc(x.a.title)}</a>${x.a.lead ? `<br><span style="color:#555">${esc(String(x.a.lead).slice(0, 200))}</span>` : ''}</li>`).join('')}</ul><p style="color:#777;font-size:13px"><a href="${site}/api/follow?unsubscribe=${f.token}">Stop following ${esc(au.name)}</a></p>` });
      if (f.push_on){ const uid = await userId(f.email); if (uid) await sendPush(env, [uid], { title: au.name, body: fresh[0].a.title.slice(0, 160), data: { url: link(fresh[0]), level: 'author' } }); }
      for (const x of fresh) await env.DB.prepare('INSERT OR IGNORE INTO author_sent (follow_id, slug) VALUES (?1, ?2)').bind(f.id, x.id).run();
      sent++; } }
  if (!digest) return sent;
  /* 2. weekly email: one per person, every company they follow, filtered by their mode */
  const rows = (await env.DB.prepare(`SELECT f.email, f.kind, f.item_id, f.token, f.mode, f.email_on, f.push_on, c.level, c.text, c.id cid, f.last_alert, i.data FROM follows f
    JOIN item_changes c ON c.kind = f.kind AND c.item_id = f.item_id AND c.id > f.last_change
    JOIN items i ON i.kind = f.kind AND i.id = f.item_id
    WHERE f.mode != 'alerts' ORDER BY f.email, f.id, c.id`).all()).results
    .filter(r => (r.mode === 'all' || r.level !== 'minor'));
  const people = new Map();
  for (const r of rows){ const p = people.get(r.email) || people.set(r.email, { email: r.email, email_on: 0, push_on: 0, cos: new Map() }).get(r.email);
    p.email_on ||= r.email_on !== 0; p.push_on ||= !!r.push_on;
    const key = r.kind + ':' + r.item_id, co = p.cos.get(key) || p.cos.set(key, { name: JSON.parse(r.data).name, kind: r.kind, id: r.item_id, token: r.token, items: [] }).get(key);
    co.items.push((r.level === 'alert' ? '⚠ ' : '') + r.text); }
  for (const p of people.values()){
    const cos = [...p.cos.values()], n = cos.reduce((s, c) => s + c.items.length, 0);
    if (p.email_on) await sendMail(env, { to: p.email, subject: `This week on Finyway: ${cos.map(c => c.name).slice(0, 3).join(', ')}${cos.length > 3 ? '…' : ''}`,
      html: `<p>What changed this week in the companies you follow:</p>${cos.map(c => `<h3 style="margin:18px 0 6px"><a href="${url(c.kind, c.id)}">${esc(c.name)}</a></h3><ul>${c.items.map(t => `<li>${esc(t)}</li>`).join('')}</ul>${modeLinks(env, c.token)}`).join('')}` });
    if (p.push_on){ const uid = await userId(p.email); if (uid) await sendPush(env, [uid], { title: 'This week on Finyway', body: `${cos[0].name}: ${cos[0].items[0]}${n > 1 ? ` · +${n - 1} more` : ''}`.slice(0, 180), data: { url: url(cos[0].kind, cos[0].id), level: 'digest' } }); }
    sent++;
  }
  /* everything up to now counts as sent (also for "alerts only" and for changes the mode filtered out) */
  await env.DB.prepare("UPDATE follows SET last_change = COALESCE((SELECT MAX(id) FROM item_changes c WHERE c.kind = follows.kind AND c.item_id = follows.item_id), last_change), last_digest = datetime('now')").run();
  return sent;
}
