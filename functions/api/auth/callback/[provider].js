// Step 2: the provider sends the visitor back with a code (Google: GET, Apple: form POST). Exchange it for an ID token,
// check it, find or create the account, start the session and return to the page the visitor came from.
import { PROVIDERS, COOKIE, cookieOf, idClaims, appleClientSecret, signIn, redirect, redirectUri, safeReturn, clearStateCookie } from '../../../_oauth.js';
async function finish(request, env, provider, data){
  const p = PROVIDERS[provider], saved = (cookieOf(request, COOKIE) || '').split('|'), [sp, state, verifier] = saved, ret = safeReturn(saved.slice(3).join('|'));
  const fail = why => redirect(ret + (ret.includes('?') ? '&' : '?') + 'auth_error=' + why, [clearStateCookie]);
  if (!p || !p.on(env)) return fail('unavailable');
  if (data.error) return fail(data.error === 'access_denied' || data.error === 'user_cancelled_authorize' ? 'cancelled' : 'provider');
  if (sp !== provider || !state || data.state !== state || !data.code) return fail('state');
  const form = new URLSearchParams({ grant_type: 'authorization_code', code: data.code, redirect_uri: redirectUri(request, provider), client_id: p.clientId(env) });
  if (provider === 'google'){ form.set('client_secret', env.GOOGLE_CLIENT_SECRET); form.set('code_verifier', verifier); }
  else form.set('client_secret', await appleClientSecret(env));
  const r = await fetch(p.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: form });
  const tok = r.ok ? await r.json().catch(() => ({})) : {}, c = idClaims(tok.id_token);
  const now = Math.floor(Date.now() / 1000);
  if (!c || !p.issuers.includes(c.iss) || (Array.isArray(c.aud) ? !c.aud.includes(p.clientId(env)) : c.aud !== p.clientId(env)) || !(c.exp > now) || c.nonce !== state || !c.sub) return fail('token');
  const verified = c.email_verified === true || c.email_verified === 'true';
  /* Apple sends the name only once, in the form, the first time someone signs in */
  let name = c.name || [c.given_name, c.family_name].filter(Boolean).join(' ');
  if (!name && data.user){ try { const u = JSON.parse(data.user); name = [u.name && u.name.firstName, u.name && u.name.lastName].filter(Boolean).join(' '); } catch (e) {} }
  const res = await signIn(env, { provider, sub: String(c.sub), email: verified ? c.email : '', name });
  if (res.error) return fail(res.error);
  return redirect(ret, [res.cookie, clearStateCookie]);
}
export async function onRequestGet({ request, env, params }){ return finish(request, env, params.provider, Object.fromEntries(new URL(request.url).searchParams)); }
export async function onRequestPost({ request, env, params }){ const f = await request.formData().catch(() => null); return finish(request, env, params.provider, f ? Object.fromEntries(f) : {}); }
