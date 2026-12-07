// "Send me this shortlist": emails the finder result (Brevo, Resend as fallback), stores the lead, optional newsletter opt-in.
import { json, validEmail, turnstileOk, sendMail, mailerliteAdd } from '../_auth.js';
const KIND = { bank: ['bank', '/en/bank-rating/%/overview'], exchange: ['exchange', '/en/crypto-exchanges/%/overview'], converter: ['converter', '/en/converters-rating/%/overview'] };
export async function onRequestPost({ request, env }){
  const b = await request.json().catch(() => ({})), email = String(b.email || '').trim().toLowerCase(), K = KIND[b.kind];
  if (!validEmail(email) || !K) return json({ error: 'Enter a valid email' }, 400);
  if (!(await turnstileOk(env, b.turnstile, request.headers.get('cf-connecting-ip')))) return json({ error: 'Please confirm you are not a robot' }, 400);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM finder_results WHERE email = ?1 AND created_at > datetime('now', '-1 hour')").bind(email).first();
  if (recent.n >= 5) return json({ error: 'Too many requests, try later' }, 429);
  const ids = (b.ids || []).slice(0, 3).map(String), items = [];
  for (const id of ids){ const r = await env.DB.prepare('SELECT data FROM items WHERE kind = ?1 AND id = ?2').bind(K[0], id).first(); if (r) items.push(JSON.parse(r.data)); }
  if (!items.length) return json({ error: 'Nothing to send' }, 400);
  const site = env.SITE_URL || 'https://www.finyway.com';
  const html = `<h2>Your Finyway shortlist</h2><ol>${items.map(i => `<li style="margin-bottom:10px"><a href="${site}${K[1].replace('%', i.id)}"><b>${String(i.name).replace(/</g, '&lt;')}</b></a>${i.rating ? ` — Finyway rating ${Number(i.rating).toFixed(2)}/5` : ''}<br><a href="${site}/go/${K[0]}/${i.id}">Go to website</a></li>`).join('')}</ol><p>Questions? Just reply to this email.</p>`;
  const sent = await sendMail(env, { to: email, subject: 'Your Finyway shortlist', html });
  await env.DB.prepare('INSERT INTO finder_results (email, kind, answers, ids, newsletter) VALUES (?1, ?2, ?3, ?4, ?5)').bind(email, b.kind, JSON.stringify(b.answers || {}), JSON.stringify(ids), b.newsletter ? 1 : 0).run();
  if (b.newsletter){ await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?1)').bind(email).run(); await mailerliteAdd(env, email); }
  return sent ? json({ ok: true }) : json({ error: 'Could not send the email, try again' }, 502);
}
