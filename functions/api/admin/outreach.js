// Emails to companies in the rating ("your profile got N clicks — claim it / partner with us"). Sent one by one by an admin.
import { json, adminRole, allowed } from '../../_lib.js';
import { sendMail, validEmail } from '../../_auth.js';
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'internal')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  const clicks = (await env.DB.prepare("SELECT kind, item_id, COUNT(*) AS n FROM clicks WHERE created_at >= datetime('now', '-30 days') GROUP BY kind, item_id").all()).results;
  const follows = (await env.DB.prepare('SELECT kind, item_id, COUNT(*) AS n FROM follows GROUP BY kind, item_id').all()).results;
  const sent = (await env.DB.prepare('SELECT kind, item_id, MAX(created_at) AS at FROM outreach GROUP BY kind, item_id').all()).results;
  return json({ clicks, follows, sent });
}
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'internal')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  const b = await request.json().catch(() => ({}));
  if (!validEmail(b.to) || !b.subject || !b.text || !['bank', 'exchange', 'converter'].includes(b.kind)) return json({ error: 'Recipient, subject and text are required' }, 400);
  const recent = await env.DB.prepare("SELECT 1 FROM outreach WHERE kind = ?1 AND item_id = ?2 AND created_at > datetime('now', '-30 days')").bind(b.kind, String(b.id)).first();
  if (recent && !b.force) return json({ error: 'This company was already contacted in the last 30 days' }, 409);
  const html = String(b.text).replace(/&/g, '&amp;').replace(/</g, '&lt;').split(/\n\s*\n/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  const via = await sendMail(env, { to: b.to, subject: String(b.subject).slice(0, 200), html });
  if (!via) return json({ error: 'Could not send' }, 502);
  await env.DB.batch([env.DB.prepare('INSERT INTO outreach (kind, item_id, email, subject, sent_by) VALUES (?1, ?2, ?3, ?4, ?5)').bind(b.kind, String(b.id), b.to, b.subject, who.email), env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, `Outreach email to ${b.kind} ${b.id} (${b.to})`)]);
  return json({ ok: true, via });
}
