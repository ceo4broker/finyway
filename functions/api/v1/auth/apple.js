// POST /api/v1/auth/apple {identityToken, rawNonce?, fullName?} — native "Sign in with Apple" (expo-apple-authentication).
// The token is checked against Apple's public keys; audience = the app's bundle ID (APPLE_BUNDLE_ID).
import { json } from '../../../_auth.js';
import { signIn } from '../../../_oauth.js';
import { err, body, verifyIdToken, sha256hex, loadUser, userJson, APP_SESSION_DAYS } from '../../../_app.js';
export async function onRequestPost({ request, env }){
  if (!env.APPLE_BUNDLE_ID) return err(503, 'unavailable', 'Sign in with Apple is not set up yet');
  const b = await body(request);
  const c = await verifyIdToken(b.identityToken, { jwks: 'https://appleid.apple.com/auth/keys', issuers: ['https://appleid.apple.com'], audiences: String(env.APPLE_BUNDLE_ID).split(',').map(s => s.trim()) }).catch(() => null);
  if (!c) return err(401, 'invalid_token', 'Could not verify the Apple sign-in');
  if (c.nonce && (!b.rawNonce || (await sha256hex(String(b.rawNonce))) !== c.nonce)) return err(401, 'invalid_nonce', 'Could not verify the Apple sign-in');
  const verified = c.email_verified === true || c.email_verified === 'true';
  const name = b.fullName ? [b.fullName.givenName, b.fullName.familyName].filter(Boolean).join(' ') : '';
  const r = await signIn(env, { provider: 'apple', sub: String(c.sub), email: verified ? c.email : '', name }, { days: APP_SESSION_DAYS });
  if (r.error) return err(r.error === 'banned' ? 403 : 400, r.error, r.error === 'banned' ? 'This account is blocked.' : 'Apple did not share an email address. Use your email instead.');
  return json({ ok: true, token: r.token, expiresAt: r.expiresAt, isNew: r.isNew, user: userJson(await loadUser(env, r.userId)) });
}
