// Mobile-app API (/api/v1): bearer sessions, email code, native Apple/Google sign-in, favorites, comparisons, follows with push,
// devices, reviews, account deletion, limits. Same database and accounts as the website.
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite'; import { createHash } from 'node:crypto';
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const stmt = (q, args = []) => ({ bind: (...a) => stmt(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args), _exec(){ return sql.prepare(q).run(...args); } });
const DB = { prepare: q => stmt(q), batch: async l => { l.forEach(s => s._exec()); return []; } };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const b64u = b => Buffer.from(b).toString('base64url');

/* provider keys made for the test (Apple and Google publish theirs as JWKS) */
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const sign = async (claims, key = kp.privateKey, kid = 'k1') => { const h = b64u(JSON.stringify({ alg: 'RS256', kid })), p = b64u(JSON.stringify(claims)); const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${h}.${p}`)); return `${h}.${p}.${b64u(new Uint8Array(s))}`; };
const now = () => Math.floor(Date.now() / 1000);

let lastCode = null, mails = [], pushes = [], deadToken = null;
globalThis.fetch = async (u, o = {}) => { u = String(u);
  if (u === 'https://appleid.apple.com/auth/keys' || u === 'https://www.googleapis.com/oauth2/v3/certs') return new Response(JSON.stringify({ keys: [jwk] }));
  if (u === 'https://api.brevo.com/v3/smtp/email'){ const b = JSON.parse(o.body); mails.push(b.to[0].email); const m = b.htmlContent.match(/>(\d{6})</); if (m) lastCode = m[1]; return new Response('{}'); }
  if (u === 'https://exp.host/--/api/v2/push/send'){ const msgs = JSON.parse(o.body); pushes.push(...msgs); return new Response(JSON.stringify({ data: msgs.map(m => m.to === deadToken ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: 'x' }) })); }
  return new Response('', { status: 404 }); };

const env = { DB, BREVO_KEY: 'k', SITE_URL: 'https://www.finyway.com', APPLE_BUNDLE_ID: 'com.finyway.app', GOOGLE_IOS_CLIENT_ID: 'ios-client', GOOGLE_CLIENT_ID: 'web-client' };
const mod = async p => import(`../functions/api/${p}.js`);
const call = async (p, method, { body, token, query = '', ip = '1.1.1.1' } = {}) => {
  const m = await mod(p), fn = m['onRequest' + method[0] + method.slice(1).toLowerCase()];
  const headers = { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const r = await fn({ request: new Request(`https://www.finyway.com/api/${p}${query}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), env });
  return { status: r.status, data: await r.json().catch(() => null) };
};

/* config */
let r = await call('v1/config', 'GET');
ok(r.data.api === 1 && r.data.content.base === 'https://www.finyway.com/content/v1' && r.data.auth.apple && r.data.auth.google && r.data.minVersion.ios, 'config: content location, sign-in options, minimum versions');

/* email code → bearer token */
r = await call('v1/auth/email/start', 'POST', { body: { email: 'Ann@Example.com' } });
ok(r.status === 200 && r.data.newAccount === true && /^\d{6}$/.test(lastCode || ''), 'email: code sent, new account detected');
r = await call('v1/auth/email/verify', 'POST', { body: { email: 'ann@example.com', code: lastCode === '000000' ? '111111' : '000000' } });
ok(r.status === 400 && r.data.code === 'wrong_code', 'email: wrong code refused with a machine-readable code');
r = await call('v1/auth/email/verify', 'POST', { body: { email: 'ann@example.com', code: lastCode, name: 'Ann' } });
const annToken = r.data.token;
ok(r.status === 200 && /^[a-f0-9]{64}$/.test(annToken) && r.data.isNew && r.data.user.name === 'Ann' && new Date(r.data.expiresAt) > new Date(Date.now() + 170 * 864e5), 'email: account created, 180-day app token returned');
r = await call('v1/me', 'GET', { token: annToken });
ok(r.status === 200 && r.data.user.email === 'ann@example.com', 'bearer token works for /api/v1/me');
const ME = await mod('auth/me'); const site = await (await ME.onRequestGet({ request: new Request('https://x/api/auth/me', { headers: { authorization: `Bearer ${annToken}` } }), env })).json();
ok(site.email === 'ann@example.com', 'the same token works for the website endpoints (reviews, comments, follow…)');
ok((await call('v1/me', 'GET')).status === 401, 'no token → 401');
r = await call('v1/me', 'PATCH', { token: annToken, body: { name: 'Ann Lee', newsletter: true } });
ok(r.data.user.name === 'Ann Lee' && r.data.user.newsletter === true && sql.prepare("SELECT 1 FROM subscribers WHERE email = 'ann@example.com'").get(), 'profile: name and newsletter updated');

/* native Sign in with Apple */
const raw = 'nonce-123', hashed = createHash('sha256').update(raw).digest('hex');
let t = await sign({ iss: 'https://appleid.apple.com', aud: 'com.finyway.app', exp: now() + 600, sub: 'apple-1', email: 'bob@icloud.com', email_verified: 'true', nonce: hashed });
r = await call('v1/auth/apple', 'POST', { body: { identityToken: t, rawNonce: raw, fullName: { givenName: 'Bob', familyName: 'K' } } });
ok(r.status === 200 && r.data.isNew && r.data.user.name === 'Bob K' && /^[a-f0-9]{64}$/.test(r.data.token), 'Apple: token checked with Apple keys, account created with the name from the first sign-in');
const bobToken = r.data.token;
r = await call('v1/auth/apple', 'POST', { body: { identityToken: t, rawNonce: 'other' } });
ok(r.status === 401 && r.data.code === 'invalid_nonce', 'Apple: wrong nonce refused (replay protection)');
r = await call('v1/auth/apple', 'POST', { body: { identityToken: await sign({ iss: 'https://appleid.apple.com', aud: 'com.someone.else', exp: now() + 600, sub: 'apple-1' }) } });
ok(r.status === 401, 'Apple: token for another app refused');
r = await call('v1/auth/apple', 'POST', { body: { identityToken: await sign({ iss: 'https://appleid.apple.com', aud: 'com.finyway.app', exp: now() + 600, sub: 'apple-1' }, other.privateKey) } });
ok(r.status === 401, 'Apple: forged signature refused');
r = await call('v1/auth/apple', 'POST', { body: { identityToken: await sign({ iss: 'https://appleid.apple.com', aud: 'com.finyway.app', exp: now() + 600, sub: 'apple-1' }) } });
ok(r.status === 200 && r.data.isNew === false && r.data.user.email === 'bob@icloud.com', 'Apple: returning user found by Apple id (no email the second time)');

/* native Google Sign-In, linked to the existing email account */
t = await sign({ iss: 'https://accounts.google.com', aud: 'web-client', azp: 'ios-client', exp: now() + 600, sub: 'g-9', email: 'ann@example.com', email_verified: true, name: 'Ann G' });
r = await call('v1/auth/google', 'POST', { body: { idToken: t } });
ok(r.status === 200 && r.data.isNew === false && r.data.user.id === 1, 'Google: linked to the account with the same verified email, no duplicate');
r = await call('v1/auth/google', 'POST', { body: { idToken: await sign({ iss: 'https://accounts.google.com', aud: 'web-client', exp: now() - 3600, sub: 'g-9', email: 'ann@example.com', email_verified: true }) } });
ok(r.status === 401, 'Google: expired token refused');

/* favorites and comparisons */
await call('v1/me/favorites', 'POST', { token: annToken, body: { kind: 'bank', id: 2 } });
await call('v1/me/favorites', 'POST', { token: annToken, body: { kind: 'exchange', id: 7 } });
await call('v1/me/favorites', 'POST', { token: annToken, body: { kind: 'bank', id: 2 } });
r = await call('v1/me/favorites', 'GET', { token: annToken });
ok(r.data.items.length === 2 && r.data.items.some(x => x.kind === 'bank' && x.id === 2), 'favorites: saved once each, ids come back as numbers');
await call('v1/me/favorites', 'DELETE', { token: annToken, query: '?kind=exchange&id=7' });
ok((await call('v1/me/favorites', 'GET', { token: annToken })).data.items.length === 1, 'favorites: removed');
ok((await call('v1/me/favorites', 'POST', { token: annToken, body: { kind: 'shop', id: 1 } })).status === 400, 'favorites: unknown kind refused');
r = await call('v1/me/comparisons', 'POST', { token: annToken, body: { kind: 'bank', ids: [2, 11, 12], name: 'UK banks' } });
ok(r.status === 200 && (await call('v1/me/comparisons', 'GET', { token: annToken })).data.items[0].ids.join() === '2,11,12', 'comparisons: saved and listed');
ok((await call('v1/me/comparisons', 'POST', { token: annToken, body: { kind: 'bank', ids: [2] } })).status === 400, 'comparisons: need 2–4 companies');
ok((await call('v1/me/comparisons', 'GET', { token: bobToken })).data.items.length === 0, 'comparisons: other users do not see them');

/* devices and follows with push */
sql.prepare("INSERT INTO items (kind, id, data, updated_at) VALUES ('bank', '2', ?1, datetime('now', '-1 day'))").run(JSON.stringify({ id: 2, name: 'Revolut UK', rating: 4.43 }));
r = await call('v1/devices', 'POST', { body: { token: 'ExponentPushToken[anon-device-0001]', platform: 'ios' } });
ok(r.status === 200 && r.data.linked === false, 'devices: a phone can register before signing in');
r = await call('v1/devices', 'POST', { token: annToken, body: { token: 'ExponentPushToken[anon-device-0001]', platform: 'ios', lang: 'ru', appVersion: '1.0.0' } });
ok(r.data.linked === true && sql.prepare("SELECT user_id FROM devices WHERE token = 'ExponentPushToken[anon-device-0001]'").get().user_id === 1, 'devices: linked to the user after sign-in');
await call('v1/devices', 'POST', { token: annToken, body: { token: 'ExponentPushToken[old-device-00002]', platform: 'android' } });
deadToken = 'ExponentPushToken[old-device-00002]';
ok((await call('v1/devices', 'POST', { body: { token: 'nope', platform: 'ios' } })).status === 400, 'devices: invalid token refused');
r = await call('v1/me/follows', 'POST', { token: annToken, body: { kind: 'bank', id: 2, push: true, email: false } });
ok(r.status === 200 && (await call('v1/me/follows', 'GET', { token: annToken })).data.items[0].push === true, 'follows: push on, email off');
ok((await call('v1/me/follows', 'GET', { token: annToken })).data.items[0].mode === 'important', 'follows: default mode is "important"');
ok((await call('v1/me/follows', 'POST', { token: annToken, body: { kind: 'bank', id: 2, mode: 'sometimes' } })).status === 400, 'follows: unknown mode refused');
sql.prepare("UPDATE items SET data = ?1, updated_at = datetime('now') WHERE id = '2' AND kind = 'bank'").run(JSON.stringify({ id: 2, name: 'Revolut UK', rating: 3.9 }));
mails = []; const F = await mod('follow'); await F.notifyFollowers(env);
ok(pushes.length === 2 && pushes[0].title === '⚠ Revolut UK' && /Rating down: 4\.43 → 3\.90/.test(pushes[0].body) && pushes[0].data.id === '2' && mails.length === 0, 'urgent change → push to both phones saying what changed, no email (email turned off)');
ok(!sql.prepare("SELECT 1 FROM devices WHERE token = ?1").get(deadToken), 'a phone that uninstalled the app is removed automatically');

/* reviews from the app go to moderation */
r = await call('v1/reviews', 'POST', { token: annToken, body: { target: 'bank-2', stars: 5, review: 'Great app and cards' } });
ok(r.data.status === 'pending' && (await call('v1/me/reviews', 'GET', { token: annToken })).data.items[0].status === 'pending', 'reviews: sent from the app, user sees "pending"');

/* limits */
let last; for (let i = 0; i < 11; i++) last = await call('v1/auth/email/start', 'POST', { body: { email: `x${i}@example.com` }, ip: '9.9.9.9' });
ok(last.status === 429, 'email codes: limited per IP (no captcha in the app)');

/* logout and account deletion */
r = await call('v1/auth/logout', 'POST', { token: bobToken });
ok(r.status === 200 && (await call('v1/me', 'GET', { token: bobToken })).status === 401, 'logout ends the session');
ok((await call('v1/me', 'DELETE', { token: annToken, body: {} })).status === 400, 'deletion needs explicit confirmation');
r = await call('v1/me', 'DELETE', { token: annToken, body: { confirm: 'DELETE' } });
const gone = q => !sql.prepare(q).get();
ok(r.data.deleted && gone("SELECT 1 FROM site_users WHERE email = 'ann@example.com'") && gone('SELECT 1 FROM favorites') && gone('SELECT 1 FROM comparisons') && gone("SELECT 1 FROM follows WHERE email = 'ann@example.com'") && gone('SELECT 1 FROM devices WHERE user_id = 1') && gone("SELECT 1 FROM oauth_links WHERE user_id = 1") && gone("SELECT 1 FROM subscribers WHERE email = 'ann@example.com'"),
  'account deleted with everything tied to it (favorites, comparisons, follows, phones, sign-in links, newsletter)');
ok(sql.prepare("SELECT status FROM reviews").get().status === 'deleted' && (await call('v1/me', 'GET', { token: annToken })).status === 401, 'their reviews are removed, the token stops working');
