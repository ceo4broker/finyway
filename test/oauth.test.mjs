// "Continue with Google / Apple": redirect with state (+PKCE for Google), callback checks, account linking, sessions.
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const stmt = (q, args = []) => ({ bind: (...a) => stmt(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args), _exec(){ return sql.prepare(q).run(...args); } });
const DB = { prepare: q => stmt(q), batch: async l => { l.forEach(s => s._exec()); return []; } };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = claims => `${b64u({ alg: 'RS256' })}.${b64u(claims)}.sig`;

/* an Apple-style .p8 key made for the test */
const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64')}\n-----END PRIVATE KEY-----`;
const env = { DB, GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret', APPLE_CLIENT_ID: 'com.finyway.web', APPLE_TEAM_ID: 'TEAM123', APPLE_KEY_ID: 'KEY123', APPLE_PRIVATE_KEY: pem };

let next = null, lastBody = null, appleSecretOk = null;
globalThis.fetch = async (u, o = {}) => { u = String(u); lastBody = new URLSearchParams(String(o.body));
  if (u === 'https://oauth2.googleapis.com/token' || u === 'https://appleid.apple.com/auth/token'){
    if (u.includes('apple')){ const [h, b, s] = lastBody.get('client_secret').split('.');
      appleSecretOk = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${b}`)) && JSON.parse(Buffer.from(b, 'base64url')).sub === 'com.finyway.web'; }
    return new Response(JSON.stringify({ id_token: jwt(next) })); }
  return new Response('', { status: 404 }); };

const START = await import('../functions/api/auth/oauth/[provider].js'), CB = await import('../functions/api/auth/callback/[provider].js'), PR = await import('../functions/api/auth/providers.js'), ME = await import('../functions/api/auth/me.js');
const start = async (provider, ret, e = env) => { const r = await START.onRequestGet({ request: new Request(`https://www.finyway.com/api/auth/oauth/${provider}?return=${encodeURIComponent(ret)}`), env: e, params: { provider } });
  const loc = new URL(r.headers.get('location'), 'https://www.finyway.com'), cookie = (r.headers.get('set-cookie') || '').split(';')[0]; return { r, loc, cookie, state: loc.searchParams.get('state') }; };
const now = () => Math.floor(Date.now() / 1000);

ok(JSON.stringify(await (await PR.onRequestGet({ env })).json()) === '{"google":true,"apple":true}' && JSON.stringify(await (await PR.onRequestGet({ env: { DB } })).json()) === '{"google":false,"apple":false}', 'login window learns which providers are configured');
let s = await start('google', '/en/bank-rating/2/overview');
ok(s.r.status === 302 && s.loc.origin === 'https://accounts.google.com' && s.loc.searchParams.get('code_challenge_method') === 'S256' && s.loc.searchParams.get('redirect_uri') === 'https://www.finyway.com/api/auth/callback/google', 'Google: redirect with PKCE and the registered callback URL');
ok(/HttpOnly/.test(s.r.headers.get('set-cookie')) && /SameSite=None/.test(s.r.headers.get('set-cookie')), 'state kept in a short HttpOnly cookie');
const cb = (provider, query, cookie, method = 'GET') => method === 'GET'
  ? CB.onRequestGet({ request: new Request(`https://www.finyway.com/api/auth/callback/${provider}?${new URLSearchParams(query)}`, { headers: { cookie } }), env, params: { provider } })
  : CB.onRequestPost({ request: new Request(`https://www.finyway.com/api/auth/callback/${provider}`, { method: 'POST', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(query) }), env, params: { provider } });

next = { iss: 'https://accounts.google.com', aud: 'g-id', exp: now() + 600, sub: 'g-1', email: 'Ann@Gmail.com', email_verified: true, name: 'Ann Lee', nonce: s.state };
let r = await cb('google', { code: 'c1', state: 'forged' }, s.cookie);
ok(r.status === 302 && r.headers.get('location').includes('auth_error=state'), 'a forged state is refused (CSRF)');
r = await cb('google', { code: 'c1', state: s.state }, s.cookie);
const session = (r.headers.get('set-cookie') || '').match(/fw_session=[a-f0-9]{64}/);
ok(r.headers.get('location') === '/en/bank-rating/2/overview' && session && lastBody.get('code_verifier'), 'Google: code exchanged with the PKCE verifier, session started, back on the same page');
const me = await (await ME.onRequestGet({ request: new Request('https://x', { headers: { cookie: session[0] } }), env })).json();
ok(me.email === 'ann@gmail.com' && me.name === 'Ann Lee' && me.kind === 'user', 'new account created from the Google profile');

/* an existing email-code account is reused, not duplicated */
sql.prepare("INSERT INTO site_users (email, name) VALUES ('bob@icloud.com', 'Bob')").run();
s = await start('apple', '/en');
ok(s.loc.origin === 'https://appleid.apple.com' && s.loc.searchParams.get('response_mode') === 'form_post', 'Apple: redirect asks for a form POST back');
next = { iss: 'https://appleid.apple.com', aud: 'com.finyway.web', exp: now() + 600, sub: 'a-1', email: 'bob@icloud.com', email_verified: 'true', nonce: s.state };
r = await cb('apple', { code: 'c2', state: s.state, user: JSON.stringify({ name: { firstName: 'Bobby', lastName: 'K' } }) }, s.cookie, 'POST');
ok(r.status === 302 && /fw_session=/.test(r.headers.get('set-cookie')) && appleSecretOk, 'Apple: client secret signed with the .p8 key (ES256), session started');
ok(sql.prepare("SELECT COUNT(*) n FROM site_users WHERE email = 'bob@icloud.com'").get().n === 1 && sql.prepare("SELECT user_id FROM oauth_links WHERE provider = 'apple' AND sub = 'a-1'").get(), 'Apple sign-in linked to the existing account with the same email');

/* second Apple sign-in: Apple hides the email this time, the link by user id still works */
s = await start('apple', '/en/gifts');
next = { iss: 'https://appleid.apple.com', aud: 'com.finyway.web', exp: now() + 600, sub: 'a-1', nonce: s.state };
r = await cb('apple', { code: 'c3', state: s.state }, s.cookie, 'POST');
ok(r.headers.get('location') === '/en/gifts' && /fw_session=/.test(r.headers.get('set-cookie')), 'returning Apple user signs in by Apple user id');

s = await start('google', '/en');
next = { iss: 'https://accounts.google.com', aud: 'someone-else', exp: now() + 600, sub: 'g-2', email: 'x@y.com', email_verified: true, nonce: s.state };
ok((await cb('google', { code: 'c4', state: s.state }, s.cookie)).headers.get('location').includes('auth_error=token'), 'a token issued for another app is refused');
s = await start('google', '/en');
next = { iss: 'https://accounts.google.com', aud: 'g-id', exp: now() + 600, sub: 'g-3', email: 'eve@x.com', email_verified: false, nonce: s.state };
ok((await cb('google', { code: 'c5', state: s.state }, s.cookie)).headers.get('location').includes('auth_error=no-email'), 'an unverified email does not create or take over an account');
sql.prepare("UPDATE site_users SET banned = 1 WHERE email = 'ann@gmail.com'").run();
s = await start('google', '/en');
next = { iss: 'https://accounts.google.com', aud: 'g-id', exp: now() + 600, sub: 'g-1', email: 'ann@gmail.com', email_verified: true, nonce: s.state };
ok((await cb('google', { code: 'c6', state: s.state }, s.cookie)).headers.get('location').includes('auth_error=banned'), 'blocked users cannot sign in with Google');
s = await start('google', 'https://evil.example/');
ok(s.cookie.includes(encodeURIComponent('|/en')), 'return address limited to pages of this site');
const off = await start('google', '/en', { DB });
ok(off.loc.pathname === '/en' && off.loc.search.includes('auth_error=unavailable'), 'without keys the button returns with a clear message');
