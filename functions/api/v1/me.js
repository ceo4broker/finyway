// GET /api/v1/me — the signed-in user. PATCH {name?, newsletter?}. DELETE {confirm: "DELETE"} — deletes the account
// and everything tied to it (App Store rule: accounts created in the app can be deleted in the app).
import { json, mailerliteAdd } from '../../_auth.js';
import { err, body, requireUser, loadUser, userJson } from '../../_app.js';
export async function onRequestGet({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  return json({ user: userJson(u) });
}
export async function onRequestPatch({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const b = await body(request);
  if (b.name !== undefined){ const n = String(b.name).trim().slice(0, 80); if (!n) return err(400, 'invalid_name', 'Enter your name'); await env.DB.prepare('UPDATE site_users SET name = ?1 WHERE id = ?2').bind(n, u.id).run(); }
  if (b.newsletter !== undefined){
    await env.DB.prepare('UPDATE site_users SET newsletter = ?1 WHERE id = ?2').bind(b.newsletter ? 1 : 0, u.id).run();
    if (b.newsletter){ await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?1)').bind(u.email).run(); await mailerliteAdd(env, u.email, u.name); }
    else await env.DB.prepare('DELETE FROM subscribers WHERE email = ?1').bind(u.email).run();
  }
  return json({ user: userJson(await loadUser(env, u.id)) });
}
export async function onRequestDelete({ request, env }){
  const u = await requireUser(request, env); if (!u) return err(401, 'unauthorized', 'Log in first');
  const b = await body(request); if (b.confirm !== 'DELETE') return err(400, 'confirm_required', 'Send {"confirm":"DELETE"} to delete the account');
  const db = env.DB, id = u.id, email = u.email;
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM oauth_links WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM devices WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM favorites WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM comparisons WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM follows WHERE email = ?1').bind(email),
    db.prepare('DELETE FROM finder_results WHERE email = ?1').bind(email),
    db.prepare('DELETE FROM subscribers WHERE email = ?1').bind(email),
    db.prepare('DELETE FROM login_codes WHERE email = ?1').bind(email),
    /* reviews and comments are removed as the Privacy policy says (they leave the site at the next rebuild) */
    db.prepare("UPDATE reviews SET status = 'deleted' WHERE json_extract(data, '$.user_id') = ?1").bind(id),
    db.prepare("UPDATE comments SET status = 'deleted' WHERE json_extract(data, '$.user_id') = ?1").bind(id),
    db.prepare('DELETE FROM site_users WHERE id = ?1').bind(id),
    db.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind('app', `Account deleted by its owner (user ${id})`)
  ]);
  /* also forget the address in the newsletter service, if it is there */
  if (env.MAILERLITE_TOKEN) await fetch(`https://connect.mailerlite.com/api/subscribers/${encodeURIComponent(email)}`, { headers: { authorization: `Bearer ${env.MAILERLITE_TOKEN}`, accept: 'application/json' } })
    .then(r => r.ok ? r.json() : null).then(d => d && d.data && d.data.id ? fetch(`https://connect.mailerlite.com/api/subscribers/${d.data.id}/forget`, { method: 'POST', headers: { authorization: `Bearer ${env.MAILERLITE_TOKEN}` } }) : null).catch(() => {});
  return json({ ok: true, deleted: true });
}
