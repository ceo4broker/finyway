// POST /api/v1/auth/google {idToken} — native Google Sign-In (@react-native-google-signin). Checked against Google's public keys;
// audience = one of GOOGLE_CLIENT_ID (web, used as "webClientId" in the app), GOOGLE_IOS_CLIENT_ID, GOOGLE_ANDROID_CLIENT_ID.
import { json } from '../../../_auth.js';
import { signIn } from '../../../_oauth.js';
import { err, body, verifyIdToken, loadUser, userJson, APP_SESSION_DAYS } from '../../../_app.js';
export async function onRequestPost({ request, env }){
  const audiences = [env.GOOGLE_CLIENT_ID, env.GOOGLE_IOS_CLIENT_ID, env.GOOGLE_ANDROID_CLIENT_ID].filter(Boolean);
  if (!audiences.length) return err(503, 'unavailable', 'Google sign-in is not set up yet');
  const b = await body(request);
  const c = await verifyIdToken(b.idToken, { jwks: 'https://www.googleapis.com/oauth2/v3/certs', issuers: ['https://accounts.google.com', 'accounts.google.com'], audiences }).catch(() => null);
  if (!c) return err(401, 'invalid_token', 'Could not verify the Google sign-in');
  const verified = c.email_verified === true || c.email_verified === 'true';
  const r = await signIn(env, { provider: 'google', sub: String(c.sub), email: verified ? c.email : '', name: c.name || [c.given_name, c.family_name].filter(Boolean).join(' ') }, { days: APP_SESSION_DAYS });
  if (r.error) return err(r.error === 'banned' ? 403 : 400, r.error, r.error === 'banned' ? 'This account is blocked.' : 'Google did not share a verified email address. Use your email instead.');
  return json({ ok: true, token: r.token, expiresAt: r.expiresAt, isNew: r.isNew, user: userJson(await loadUser(env, r.userId)) });
}
