// Site accounts: email codes (Brevo first, Resend on "resend"), sessions, reviews/comments need login.
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const stmt = (q, args = []) => ({ bind: (...a) => stmt(q, a), all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) ?? null, run: async () => sql.prepare(q).run(...args), _exec(){ return sql.prepare(q).run(...args); } });
const DB = { prepare: q => stmt(q), batch: async l => { sql.exec('BEGIN'); try { l.forEach(s => s._exec()); sql.exec('COMMIT'); } catch(e){ sql.exec('ROLLBACK'); throw e; } return []; } };
const mails = []; let brevoUp = true, mlAdds = 0;
globalThis.fetch = async (u, o = {}) => { u = String(u);
  if (u.includes('turnstile')) return new Response(JSON.stringify({ success: String(o.body).includes('response=good') }));
  if (u.includes('api.brevo.com')){ if (!brevoUp) return new Response('down', { status: 500 }); { const j = JSON.parse(o.body); mails.push(['brevo', j.subject, j.htmlContent || j.html || '']); } return new Response('{}'); }
  if (u.includes('api.resend.com')){ { const j = JSON.parse(o.body); mails.push(['resend', j.subject, j.html || '']); } return new Response('{}'); }
  if (u.includes('mailerlite')){ mlAdds++; return new Response('{}'); }
  return new Response('', { status: 404 }); };
const env = { DB, TURNSTILE_SECRET: 's', BREVO_KEY: 'b', RESEND_KEY: 'r', MAILERLITE_TOKEN: 'm' };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const START = await import('../functions/api/auth/start.js'), VER = await import('../functions/api/auth/verify.js'), ME = await import('../functions/api/auth/me.js'), RV = await import('../functions/api/reviews.js'), CM = await import('../functions/api/comments.js'), SUB = await import('../functions/api/subscribe.js');
const post = (mod, body, headers = {}) => mod.onRequestPost({ request: new Request('https://x', { method: 'POST', headers, body: JSON.stringify(body) }), env });
const codeOf = () => mails.at(-1)[1].match(/(\d{6})/)[1];
ok((await post(START, { email: 'ann@x.com', name: 'Ann', mode: 'signup', turnstile: 'bad' })).status === 400, 'bots are stopped by Turnstile');
ok((await post(START, { email: 'ann@x.com', name: 'Ann', mode: 'signup', turnstile: 'good' })).status === 200 && mails.at(-1)[0] === 'brevo', 'sign-up code sent through Brevo');
await post(START, { email: 'ann@x.com', name: 'Ann', mode: 'signup', resend: true });
ok(mails.at(-1)[0] === 'resend', '“Resend the code” goes through Resend');
ok((await post(VER, { email: 'ann@x.com', code: '000000', mode: 'signup', name: 'Ann' })).status === 400, 'wrong code refused');
const v = await post(VER, { email: 'ann@x.com', code: codeOf(), mode: 'signup', name: 'Ann', newsletter: true });
const cookie = v.headers.get('set-cookie').split(';')[0];
ok(v.status === 200 && /HttpOnly/.test(v.headers.get('set-cookie')), 'account created, secure session cookie set');
ok(mlAdds === 1 && sql.prepare('SELECT COUNT(*) n FROM subscribers').get().n === 1, 'newsletter opt-in saved and sent to MailerLite');
ok((await (await ME.onRequestGet({ request: new Request('https://x', { headers: { cookie } }), env })).json()).name === 'Ann', 'session restores the user');
ok((await post(START, { email: 'ann@x.com', name: 'Ann', mode: 'signup', turnstile: 'good' })).status === 409, 'second sign-up with the same email refused');
brevoUp = false; ok((await post(START, { email: 'ann@x.com', mode: 'login', turnstile: 'good' })).status === 200 && mails.at(-1)[0] === 'resend', 'if Brevo fails, Resend delivers the login code');
ok((await post(RV, { target: 'bank-2', review: 'Good', stars: 4 })).status === 401, 'review without login refused');
ok((await post(RV, { target: 'bank-2', review: 'Good', stars: 4, author: 'Fake name' }, { cookie })).status === 200 && JSON.parse(sql.prepare('SELECT data FROM reviews').get().data).author === 'Ann', 'review saved under the account name');
ok((await post(CM, { slug: 'x', text: 'Hi' })).status === 401 && (await post(CM, { slug: 'x', text: 'Hi' }, { cookie })).status === 200, 'comments need login');
ok((await post(SUB, { email: 'b@x.com', turnstile: 'bad' })).status === 400 && (await post(SUB, { email: 'b@x.com', turnstile: 'good' })).status === 200, 'newsletter form protected by Turnstile');
await ME.onRequestDelete({ request: new Request('https://x', { method: 'DELETE', headers: { cookie } }), env });
ok((await ME.onRequestGet({ request: new Request('https://x', { headers: { cookie } }), env })).status === 401, 'log out ends the session');
/* finder: shortlist by email */
const FI = await import('../functions/api/finder.js');
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('bank', '2', ?)").run(JSON.stringify({ id: 2, name: 'Revolut UK', rating: 4.43 }));
brevoUp = true; const before = mails.length, mlBefore = mlAdds;
ok((await post(FI, { email: 'x@y.com', kind: 'bank', ids: [2], turnstile: 'bad' })).status === 400, 'finder email protected by Turnstile');
ok((await post(FI, { email: 'x@y.com', kind: 'bank', ids: [2], answers: { who: 'personal' }, newsletter: true, turnstile: 'good' })).status === 200 && mails.length === before + 1 && mails.at(-1)[1] === 'Your Finyway shortlist', 'shortlist emailed through Brevo');
ok(sql.prepare('SELECT COUNT(*) n FROM finder_results').get().n === 1 && mlAdds === mlBefore + 1, 'finder lead stored and newsletter opt-in sent to MailerLite');
/* follow changes + IndexNow + click placement */
const FO = await import('../functions/api/follow.js'), IX = await import('../functions/api/cron/indexnow.js'), GO = await import('../functions/go/[kind]/[id].js');
sql.prepare("UPDATE items SET updated_at = datetime('now', '-1 day') WHERE kind = 'bank' AND id = '2'").run();
ok((await post(FO, { email: 'f@x.com', kind: 'bank', id: 2, turnstile: 'good' })).status === 200 && mails.at(-1)[1].includes('You follow Revolut UK'), 'follow saved, confirmation email sent');
ok((await (await post(FO, { email: 'f@x.com', kind: 'bank', id: 2, turnstile: 'good' })).json()).already, 'second follow is recognised');
env.CRON_TOKEN = 'c'; env.INDEXNOW_KEY = 'abc12345key';
const cron = () => IX.onRequestPost({ request: new Request('https://x', { method: 'POST', headers: { authorization: 'Bearer c' } }), env });
let cj = await (await cron()).json(); ok(cj.followers === 0, 'no email while the profile has not changed');
/* a sharp rating drop is an urgent alert (sent at once); a new fee text is important (weekly email); a new description is minor */
sql.prepare("UPDATE follows SET last_sent = datetime('now', '-2 hours')").run();
sql.prepare("UPDATE items SET data = ?1, updated_at = datetime('now') WHERE kind = 'bank' AND id = '2'").run(JSON.stringify({ id: 2, name: 'Revolut UK', rating: 3.81, comm: 'From €5 a month', license: 'EMI' }));
const nBefore = mails.length; let ixBody = null; const of = globalThis.fetch; globalThis.fetch = async (u, o) => { if (String(u).includes('indexnow')){ ixBody = JSON.parse(o.body); return new Response('', { status: 202 }); } return of(u, o); };
cj = await (await cron()).json();
ok(cj.followers === 1 && mails.length === nBefore + 1 && mails.at(-1)[1].startsWith('⚠ Revolut UK: Rating down') && mails.at(-1)[2].includes('4.43 → 3.81'), 'urgent alert at once, saying what changed (rating 4.43 → 3.81)');
ok(!mails.at(-1)[2].includes('Commissions'), 'the alert carries only urgent changes; fees wait for the weekly email');
const chg = sql.prepare('SELECT level, text FROM item_changes ORDER BY id').all();
ok(chg.some(c => c.level === 'important' && c.text.startsWith('Commissions')) && chg.some(c => c.level === 'important' && c.text === 'Licence added: EMI'), 'changes recorded with their level (fees, licence added → important)');
ok(cj.indexnow === 1 && ixBody.urlList[0].endsWith('/en/bank-rating/2/overview') && ixBody.keyLocation.endsWith('/abc12345key.txt'), 'changed page submitted to IndexNow');
cj = await (await cron()).json(); ok(cj.followers === 0, 'no repeat email for the same change');
let nM = mails.length; ok(await FO.notifyFollowers(env, { digest: true }) === 1 && mails.length === nM + 1 && mails.at(-1)[1].startsWith('This week on Finyway: Revolut UK'), 'weekly email: one per person');
ok(mails.at(-1)[2].includes('Commissions: — → From €5 a month') && mails.at(-1)[2].includes('⚠ Rating down'), 'weekly email lists the important changes (and repeats the alert, marked)');
nM = mails.length; ok(await FO.notifyFollowers(env, { digest: true }) === 0 && mails.length === nM, 'nothing new → no weekly email');
/* "urgent alerts only": the weekly email skips this person, alerts still come */
const tk = sql.prepare('SELECT token FROM follows').get().token;
await FO.onRequestGet({ request: new Request(`https://x/api/follow?token=${tk}&mode=alerts`), env });
ok(sql.prepare('SELECT mode FROM follows').get().mode === 'alerts', 'mode changed by the link in the email');
sql.prepare("UPDATE items SET data = ?1, updated_at = datetime('now') WHERE kind = 'bank' AND id = '2'").run(JSON.stringify({ id: 2, name: 'Revolut UK', rating: 3.84, comm: 'From €7 a month', license: '' }));
nM = mails.length; await FO.notifyFollowers(env, { digest: true });
ok(mails.length === nM + 1 && mails.at(-1)[1].startsWith('⚠ Revolut UK: Licence removed'), 'alerts-only: licence removed → alert; the fee change is not emailed');
const tok = tk;
await FO.onRequestGet({ request: new Request('https://x/api/follow?unsubscribe=' + tok), env }); ok(sql.prepare('SELECT COUNT(*) n FROM follows').get().n === 0, 'one-click unsubscribe');
/* follow an author: an email for each new article, not for the old ones */
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('author', 'Anna Petrova', ?1)").run(JSON.stringify({ name: 'Anna Petrova', slug: 'anna-petrova' }));
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('article', 'old-post', ?1)").run(JSON.stringify({ slug: 'old-post', kind: 'blog', title: 'Old post', author: 'Anna Petrova' }));
ok((await post(FO, { email: 'r@x.com', kind: 'author', id: 'anna-petrova', turnstile: 'good' })).status === 200 && mails.at(-1)[1] === 'You follow Anna Petrova on Finyway', 'follow an author: confirmation email');
let nA = mails.length; await FO.notifyFollowers(env); ok(mails.length === nA, 'no email for articles that existed before following');
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('article', 'draft-post', ?1)").run(JSON.stringify({ slug: 'draft-post', kind: 'blog', title: 'Draft', author: 'Anna Petrova', status: 'author' }));
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('article', 'new-post', ?1)").run(JSON.stringify({ slug: 'new-post', kind: 'blog', title: 'How to open a business account in Lithuania', author: 'Anna Petrova', lead: 'Step by step.' }));
nA = mails.length; await FO.notifyFollowers(env);
ok(mails.length === nA + 1 && mails.at(-1)[1] === 'Anna Petrova: How to open a business account in Lithuania' && !mails.at(-1)[2].includes('Draft'), 'new article → email; drafts waiting for the author are not announced');
nA = mails.length; await FO.notifyFollowers(env); ok(mails.length === nA, 'each article is announced once');
globalThis.fetch = of;
sql.prepare("INSERT OR REPLACE INTO items (kind, id, data) VALUES ('detail', '2', ?)").run(JSON.stringify({ website: 'https://revolut.com' }));
await GO.onRequestGet({ request: new Request('https://x/go/bank/2?src=sticky'), env, params: { kind: 'bank', id: '2' } });
ok(sql.prepare("SELECT place FROM clicks ORDER BY id DESC").get().place === 'sticky', 'click placement stored');
{ /* senders: Brevo sends from MAIL_FROM, Resend from RESEND_FROM (another domain) */
  const { sendMail } = await import('../functions/_auth.js'); const seen = []; const f0 = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => { const j = JSON.parse(o.body); seen.push(String(u).includes('brevo') ? ['brevo', j.sender.email] : ['resend', j.from]); return new Response('down', { status: String(u).includes('brevo') ? 500 : 200 }); };
  await sendMail({ BREVO_KEY: 'b', RESEND_KEY: 'r', MAIL_FROM: 'Finyway <no-reply@mail.finyway.com>', RESEND_FROM: 'Finyway <no-reply@contact.finyway.com>' }, { to: 'a@x.com', subject: 's', html: 'h' });
  ok(seen[0][1] === 'no-reply@mail.finyway.com' && seen[1][1] === 'Finyway <no-reply@contact.finyway.com>', 'Brevo sends from MAIL_FROM, Resend falls back from RESEND_FROM');
  globalThis.fetch = f0; }
