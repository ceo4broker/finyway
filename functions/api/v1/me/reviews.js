// GET /api/v1/me/reviews — the user's own reviews with their moderation status (published ones are also in the company file).
// New reviews: POST /api/v1/reviews (same rules as on the website).
import { json } from '../../../_auth.js';
import { err, requireUser } from '../../../_app.js';
export async function onRequestGet({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const rows = (await env.DB.prepare("SELECT id, target, data, status, created_at FROM reviews WHERE json_extract(data, '$.user_id') = ?1 AND status != 'deleted' ORDER BY id DESC").bind(u.id).all()).results;
  return json({ items: rows.map(r => { const d = JSON.parse(r.data); return { id: r.id, target: r.target, status: r.status, stars: d.stars, review: d.review, pros: d.pros, cons: d.cons, date: d.date, reply: d.reply || null }; }) });
}
