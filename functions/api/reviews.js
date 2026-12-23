// New review from the site → pending moderation
import { json } from '../_lib.js';
import { currentUser } from '../_auth.js';
import { isBanned } from '../_lib.js';
export async function onRequestPost({ request, env }){
  const u = await currentUser(request, env); if (!u) return json({ error: 'Log in to write a review' }, 401);
  if (await isBanned(env, u.id)) return json({ error: 'Your account is blocked. Contact support@finyway.com if you think this is a mistake.' }, 403);
  const b = await request.json().catch(() => null); if (b) b.author = u.name;
  const ok = b && /^[\w-]{1,60}$/.test(b.target || '') && b.review && b.stars >= 1 && b.stars <= 5;
  /* every score is a whole number from 1 to 5; a missing or wrong one takes the overall stars */
  const score = (v, d) => { const n = Math.round(+v); return n >= 1 && n <= 5 ? n : Math.round(+d); };
  if (!ok) return json({ error: 'Invalid review' }, 400);
  const clean = { author: String(b.author).slice(0, 80), user_id: u.id, review: String(b.review).slice(0, 4000), pros: String(b.pros || '').slice(0, 500), cons: String(b.cons || '').slice(0, 500), stars: Math.round(+b.stars),
    easy_of_use: score(b.easy_of_use, b.stars), verification: score(b.verification, b.stars), value_for_money: score(b.value_for_money, b.stars), support: score(b.support, b.stars), date: new Date().toISOString().slice(0, 10) };
  await env.DB.prepare('INSERT INTO reviews (target, data) VALUES (?1, ?2)').bind(b.target, JSON.stringify(clean)).run();
  return json({ ok: true, status: 'pending' });
}
