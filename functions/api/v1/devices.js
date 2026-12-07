// Push notifications. POST {token, platform: "ios"|"android", provider?: "expo", lang?, appVersion?} — registers this phone
// (linked to the user when signed in). DELETE {token} — stops notifications on this phone.
import { json } from '../../_auth.js';
import { err, body, requireUser, rateLimit, ip } from '../../_app.js';
export async function onRequestPost({ request, env }){
  const b = await body(request), token = String(b.token || '');
  if (!/^(ExponentPushToken|ExpoPushToken)\[[\w-]{10,}\]$/.test(token) && !/^[\w:.-]{20,4096}$/.test(token)) return err(400, 'invalid_token', 'Invalid push token');
  if (!['ios', 'android'].includes(b.platform)) return err(400, 'invalid_platform', 'platform must be ios or android');
  if (!(await rateLimit(env, 'dev-ip:' + ip(request), 30, 3600))) return err(429, 'rate_limited', 'Too many requests');
  const u = await requireUser(request, env), provider = ['expo', 'apns', 'fcm'].includes(b.provider) ? b.provider : 'expo';
  await env.DB.prepare(`INSERT INTO devices (token, user_id, platform, provider, lang, app_version, last_seen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, datetime('now'))
    ON CONFLICT(token) DO UPDATE SET user_id = COALESCE(?2, user_id), platform = ?3, provider = ?4, lang = ?5, app_version = ?6, last_seen = datetime('now')`)
    .bind(token, u ? u.id : null, b.platform, provider, String(b.lang || 'en').slice(0, 5), String(b.appVersion || '').slice(0, 20)).run();
  return json({ ok: true, linked: !!u });
}
export async function onRequestDelete({ request, env }){
  const b = await body(request); if (!b.token) return err(400, 'invalid_token', 'token is required');
  await env.DB.prepare('DELETE FROM devices WHERE token = ?1').bind(String(b.token)).run();
  return json({ ok: true });
}
