// One-time setup from the admin, without the command line: creates the tables and loads the first data
// (companies, regulators, authors, articles from data/state.json + the authors' logins).
// Only the owners listed in ADMIN_EMAILS can run it, and only while the database is empty. It runs in steps
// (a few statements per call) to stay within D1's per-request limits; the admin page calls it until it is done.
import { json, adminRole } from '../../_lib.js';
import { SCHEMA } from '../../_schema.js';
import { SEED } from '../../_seed-data.js';

const PER_CALL = 12;
const JOBS = [...SCHEMA, ...SEED], jobs = () => JOBS;
const owner = (who, env) => !!who && String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean).includes(who.email);
async function status(env){
  let tables = false, items = 0, done = false, step = 0;
  try { items = ((await env.DB.prepare('SELECT COUNT(*) AS n FROM items').first()) || {}).n || 0; tables = true; } catch (e) {}
  try { const m = Object.fromEntries((await env.DB.prepare("SELECT key, value FROM agent_meta WHERE key IN ('setup_done', 'setup_step')").all()).results.map(r => [r.key, r.value])); done = m.setup_done === '1'; step = +m.setup_step || 0; } catch (e) {}
  return { tables, items, done, step };
}
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  if (!env.DB) return json({ needed: false, error: 'The D1 database is not connected to the project (binding DB).' });
  const s = await status(env), total = jobs().length;
  return json({ needed: !s.done && (!s.tables || s.items === 0 || s.step > 0), owner: owner(who, env), total, ...s });
}
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  if (!owner(who, env)) return json({ error: 'Only the owners listed in ADMIN_EMAILS can run the setup.' }, 403);
  if (!env.DB) return json({ error: 'The D1 database is not connected to the project (binding DB).' }, 400);
  const s = await status(env);
  if (s.done) return json({ error: 'The setup has already been done.' }, 409);
  if (s.tables && s.items > 0 && s.step === 0) return json({ error: 'The database already has data; the setup only runs on an empty database.' }, 409);
  const list = jobs(), from = s.step, to = Math.min(list.length, from + PER_CALL);
  /* the progress marker and the log live in tables the schema creates later in the list: make sure they exist first */
  const base = SCHEMA.filter(q => /^CREATE TABLE IF NOT EXISTS (agent_meta|audit_log) /.test(q));
  /* a job is SQL text, or { sql, args } for data too big to sit inside the statement */
  const prep = q => typeof q === 'string' ? env.DB.prepare(q) : env.DB.prepare(q.sql).bind(...q.args);
  try { await env.DB.batch([...base, ...list.slice(from, to)].map(prep)); }
  catch (e){ return json({ error: 'Step ' + (from + 1) + '–' + to + ' of ' + list.length + ' failed: ' + String(e && e.message || e).slice(0, 300) }, 500); }
  const finished = to >= list.length;
  await env.DB.batch([
    env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('setup_step', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(finished ? 0 : to)),
    ...(finished ? [env.DB.prepare("INSERT INTO agent_meta (key, value) VALUES ('setup_done', '1') ON CONFLICT(key) DO UPDATE SET value = '1'"),
      env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, 'First setup: tables created and data loaded')] : [])
  ]);
  return json({ ok: true, done: to, total: list.length, finished });
}
