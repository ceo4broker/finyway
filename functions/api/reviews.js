// New review from the site → pending moderation
import { json } from '../_lib.js';
import { currentUser } from '../_auth.js';
import { isBanned } from '../_lib.js';
export async function onRequestPost({ request, env }){
  const u = await currentUser(request, env); if (!u) return json({ error: 'Log in to write a review' }, 401);
  if (await isBanned(env, u.id)) return json({ error: 'Your account is blocked. Contact support@finyway.com if you think this is a mistake.' }, 403);
  const b = await request.json().catch(() => null); if (b) b.author = u.name;
  const ok = b && /^[\w-]{1,60}$/.test(b.target || '') && b.review && b.stars >= 1 && b.stars <= 5;
  if (!ok) return json({ error: 'Invalid review' }, 400);
  const clean = { author: String(b.author).slice(0, 80), user_id: u.id, review: String(b.review).slice(0, 4000), pros: String(b.pros || '').slice(0, 500), cons: String(b.cons || '').slice(0, 500), stars: +b.stars,
    easy_of_use: +b.easy_of_use || +b.stars, verification: +b.verification || +b.stars, value_for_money: +b.value_for_money || +b.stars, support: +b.support || +b.stars, date: new Date().toISOString().slice(0, 10) };
  await env.DB.prepare('INSERT INTO reviews (target, data) VALUES (?1, ?2)').bind(b.target, JSON.stringify(clean)).run();
  return json({ ok: true, status: 'pending' });
}
