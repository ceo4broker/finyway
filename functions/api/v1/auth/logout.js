// POST /api/v1/auth/logout {pushToken?} — ends this session (and unlinks this phone from push notifications).
import { json, sha } from '../../../_auth.js';
import { bearer, body } from '../../../_app.js';
export async function onRequestPost({ request, env }){
  const t = bearer(request), b = await body(request);
  if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(await sha(t)).run();
  if (b.pushToken) await env.DB.prepare('UPDATE devices SET user_id = NULL WHERE token = ?1').bind(String(b.pushToken)).run();
  return json({ ok: true });
}
