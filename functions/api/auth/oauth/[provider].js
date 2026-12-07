// Step 1 of "Continue with Google / Apple": remember a one-time state (and PKCE verifier) in a short cookie, send the visitor to the provider.
import { PROVIDERS, COOKIE, randomToken, pkceChallenge, safeReturn, redirectUri, redirect } from '../../../_oauth.js';
export async function onRequestGet({ request, env, params }){
  const p = PROVIDERS[params.provider], ret = safeReturn(new URL(request.url).searchParams.get('return'));
  if (!p || !p.on(env)) return redirect(ret + (ret.includes('?') ? '&' : '?') + 'auth_error=unavailable');
  const state = randomToken(24), verifier = p.pkce ? randomToken(48) : '';
  const q = new URLSearchParams({ client_id: p.clientId(env), redirect_uri: redirectUri(request, params.provider), state, nonce: state, ...p.params() });
  if (p.pkce){ q.set('code_challenge', await pkceChallenge(verifier)); q.set('code_challenge_method', 'S256'); }
  /* SameSite=None: Apple returns with a cross-site form POST, which drops Lax cookies */
  const cookie = `${COOKIE}=${encodeURIComponent([params.provider, state, verifier, ret].join('|'))}; Path=/api/auth/callback; HttpOnly; Secure; SameSite=None; Max-Age=600`;
  return redirect(`${p.authorize}?${q}`, [cookie]);
}
