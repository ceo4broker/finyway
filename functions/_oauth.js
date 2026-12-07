// Sign-in with Google and Apple (OpenID Connect, authorization-code flow). Works next to the email code:
// the same account is found by the provider's user id, or by a verified email that already has an account.
// Keys (Cloudflare → Settings → Variables and Secrets):
//   Google: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
//   Apple:  APPLE_CLIENT_ID (Services ID), APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (contents of the .p8 file)
// Redirect URLs to register with the providers: https://www.finyway.com/api/auth/callback/google and …/callback/apple
import { sha } from './_auth.js';

export const PROVIDERS = {
  google: {
    on: env => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
    issuers: ['https://accounts.google.com', 'accounts.google.com'], clientId: env => env.GOOGLE_CLIENT_ID,
    params: () => ({ response_type: 'code', scope: 'openid email profile', prompt: 'select_account' }), pkce: true
  },
  apple: {
    on: env => !!(env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY),
    authorize: 'https://appleid.apple.com/auth/authorize', token: 'https://appleid.apple.com/auth/token',
    issuers: ['https://appleid.apple.com'], clientId: env => env.APPLE_CLIENT_ID,
    /* Apple sends the result back as a form POST when name/email are requested */
    params: () => ({ response_type: 'code', scope: 'name email', response_mode: 'form_post' }), pkce: false
  }
};
export const COOKIE = 'fw_oauth';
export const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = s => b64url(new TextEncoder().encode(s));
const fromB64url = s => atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export const pkceChallenge = async verifier => b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
/* only paths on this site: "/en/…", never "//evil.com" or a full URL */
export const safeReturn = r => typeof r === 'string' && /^\/(?!\/)[^\s\\]*$/.test(r) && r.length < 400 ? r : '/en';
export const redirectUri = (request, provider) => new URL(`/api/auth/callback/${provider}`, request.url).toString();
export const cookieOf = (request, name) => { const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`)); return m ? decodeURIComponent(m[1]) : null; };
/* the token comes straight from the provider over TLS, so its claims are checked (issuer, audience, expiry, nonce) without fetching signing keys */
export function idClaims(idToken){ try { return JSON.parse(fromB64url(String(idToken).split('.')[1])); } catch (e) { return null; } }

/* Apple's client secret is a short-lived JWT signed with your .p8 key (ES256) */
export async function appleClientSecret(env, now = Math.floor(Date.now() / 1000)){
  const pem = String(env.APPLE_PRIVATE_KEY).replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64urlText(JSON.stringify({ alg: 'ES256', kid: env.APPLE_KEY_ID }));
  const body = b64urlText(JSON.stringify({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: env.APPLE_CLIENT_ID }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

/* find or create the site account, start a 30-day session (same cookie as the email-code login) */
export async function signIn(env, { provider, sub, email, name }, { days = 30 } = {}){
  email = String(email || '').trim().toLowerCase();
  let link = await env.DB.prepare('SELECT user_id FROM oauth_links WHERE provider = ?1 AND sub = ?2').bind(provider, sub).first();
  let userId = link && link.user_id;
  if (!userId && email){ const u = await env.DB.prepare('SELECT id FROM site_users WHERE email = ?1').bind(email).first(); userId = u && u.id; }
  const existing = !!userId;
  if (!userId){
    if (!email) return { error: 'no-email' };
    await env.DB.prepare('INSERT INTO site_users (email, name, kind) VALUES (?1, ?2, ?3)').bind(email, String(name || email.split('@')[0]).trim().slice(0, 80) || email.split('@')[0], 'user').run();
    userId = (await env.DB.prepare('SELECT id FROM site_users WHERE email = ?1').bind(email).first()).id;
  }
  if (!link) await env.DB.prepare('INSERT OR IGNORE INTO oauth_links (provider, sub, user_id, email) VALUES (?1, ?2, ?3, ?4)').bind(provider, sub, userId, email || null).run();
  const user = await env.DB.prepare('SELECT banned FROM site_users WHERE id = ?1').bind(userId).first();
  if (user && user.banned) return { error: 'banned' };
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join('');
  const expires = Date.now() + days * 864e5;
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)').bind(await sha(token), userId, expires).run();
  /* the website uses the cookie; the mobile app takes the token itself (Authorization: Bearer) */
  return { userId, token, expiresAt: new Date(expires).toISOString(), isNew: !link && !existing, cookie: `fw_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${days * 86400}` };
}
export function redirect(to, cookies = []){
  const h = new Headers({ location: to, 'cache-control': 'no-store' }); cookies.forEach(c => h.append('set-cookie', c));
  return new Response(null, { status: 302, headers: h });
}
export const clearStateCookie = `${COOKIE}=; Path=/api/auth/callback; HttpOnly; Secure; SameSite=None; Max-Age=0`;
