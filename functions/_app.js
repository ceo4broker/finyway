// Helpers for the mobile-app API (/api/v1). Same accounts, sessions and data as the website; the app sends
// "Authorization: Bearer <token>" instead of the session cookie. Described in docs/APP-API.md.
import { json, sha, currentUser } from './_auth.js';

export const API_VERSION = 1;
export const KINDS = { bank: 'bank', exchange: 'exchange', converter: 'converter' };
export const APP_SESSION_DAYS = 180;

export const err = (status, code, message) => json({ error: message, code }, status);
export async function body(request){ try { return await request.json(); } catch (e) { return {}; } }

/* a new session; the app keeps the token in the phone's secure storage */
export async function createSession(env, userId, days = APP_SESSION_DAYS){
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join('');
  const expires = Date.now() + days * 864e5;
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)').bind(await sha(token), userId, expires).run();
  return { token, expiresAt: new Date(expires).toISOString() };
}
export const bearer = request => { const m = (request.headers.get('authorization') || '').match(/^Bearer\s+([a-f0-9]{64})$/i); return m ? m[1].toLowerCase() : null; };
export async function requireUser(request, env){
  const u = await currentUser(request, env);
  return u || null;
}
export const userJson = u => u && ({ id: u.id, email: u.email, name: u.name, kind: u.kind, company: u.company || null, newsletter: !!u.newsletter, createdAt: u.created_at });
export async function loadUser(env, id){ return env.DB.prepare('SELECT id, email, name, kind, company, newsletter, created_at FROM site_users WHERE id = ?1').bind(id).first(); }

/* simple fixed-window limits (per IP, per email…) kept in D1 */
export async function rateLimit(env, key, limit, windowSec){
  const now = Date.now(), reset = now + windowSec * 1000;
  const row = await env.DB.prepare(`INSERT INTO rate_limits (key, n, reset_at) VALUES (?1, 1, ?2)
    ON CONFLICT(key) DO UPDATE SET n = CASE WHEN reset_at < ?3 THEN 1 ELSE n + 1 END, reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END RETURNING n`).bind(key, reset, now).first();
  return !row || row.n <= limit;
}
export const ip = request => request.headers.get('cf-connecting-ip') || 'local';

/* ---- ID tokens from the native "Sign in with Apple" / "Google Sign-In" (signature checked against the provider's public keys) ---- */
const JWKS = new Map();
const b64urlBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function keysOf(url, fetcher = fetch){
  const c = JWKS.get(url); if (c && c.exp > Date.now()) return c.keys;
  const r = await fetcher(url); if (!r.ok) throw new Error('jwks ' + r.status);
  const keys = (await r.json()).keys || []; JWKS.set(url, { keys, exp: Date.now() + 3600e3 }); return keys;
}
export async function verifyIdToken(token, { jwks, issuers, audiences, now = Math.floor(Date.now() / 1000) }){
  const parts = String(token || '').split('.'); if (parts.length !== 3) return null;
  let head, claims; try { head = JSON.parse(new TextDecoder().decode(b64urlBytes(parts[0]))); claims = JSON.parse(new TextDecoder().decode(b64urlBytes(parts[1]))); } catch (e) { return null; }
  if (head.alg !== 'RS256') return null;
  let keys = await keysOf(jwks); let jwk = keys.find(k => k.kid === head.kid);
  if (!jwk){ JWKS.delete(jwks); keys = await keysOf(jwks); jwk = keys.find(k => k.kid === head.kid); }   /* keys rotate */
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok || !issuers.includes(claims.iss) || !(claims.exp > now - 60) || !claims.sub) return null;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.some(a => audiences.includes(a))) return null;
  return claims;
}
export const sha256hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

/* ---- push notifications through Expo (one API for iPhone and Android; Expo talks to APNs and FCM) ---- */
export async function sendPush(env, userIds, { title, body, data }){
  const ids = [...new Set(userIds.filter(Boolean))]; if (!ids.length) return { sent: 0 };
  const rows = (await env.DB.prepare(`SELECT token FROM devices WHERE provider = 'expo' AND user_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results;
  return pushTo(env, rows.map(r => r.token), { title, body, data });
}
export async function pushTo(env, tokens, { title, body, data }){
  let sent = 0;
  for (let i = 0; i < tokens.length; i += 100){
    const chunk = tokens.slice(i, i + 100);
    const r = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...(env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify(chunk.map(to => ({ to, title, body, data: data || {}, sound: 'default' }))) }).catch(() => null);
    if (!r || !r.ok) continue;
    const tickets = ((await r.json().catch(() => ({}))).data) || [];
    for (let n = 0; n < tickets.length; n++){
      if (tickets[n].status === 'ok') sent++;
      else if (tickets[n].details && tickets[n].details.error === 'DeviceNotRegistered') await env.DB.prepare('DELETE FROM devices WHERE token = ?1').bind(chunk[n]).run();
    }
  }
  return { sent };
}
