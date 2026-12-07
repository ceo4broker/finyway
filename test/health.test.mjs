// Health check endpoint: reports which settings exist, never their values; admins only
const H = await import('../functions/api/admin/health.js');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const env = { BREVO_KEY: 'secret-value-123', ADMIN_EMAILS: 'a@b.c', ALLOW_NO_ACCESS: '1', DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) } };
let r = await H.onRequestGet({ request: new Request('https://x/api/admin/health'), env: { ...env, ALLOW_NO_ACCESS: '' } });
ok(r.status === 401, 'not available without admin login');
r = await H.onRequestGet({ request: new Request('https://x/api/admin/health'), env });
const d = await r.json();
ok(d.keys && d.keys.BREVO_KEY === true && d.keys.RESEND_KEY === false, 'reports set and missing settings');
ok(!JSON.stringify(d).includes('secret-value-123'), 'never returns a value');
