// GET: full data for the admin. PUT: save the admin's changes to D1 (checked against the user's role).
import { json, adminRole, allowed, loadState, saveState, stripInternal } from '../../_lib.js';
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  const state = await loadState(env);
  if (!state) return json({ error: 'Database is empty. Run the seed or save from the admin once.' }, 404);
  /* partner links and internal notes go only to roles that may see them (Admin, Chief editor); authors, companies,
     moderators, copywriters and editors get the data without them */
  return json(allowed(who, 'internal') ? state : stripInternal(state));
}
export async function onRequestPut({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  const body = await request.json().catch(() => null); if (!body || !Array.isArray(body.banks)) return json({ error: 'Bad payload' }, 400);
  try { return json({ ok: true, changes: await saveState(env, body, who) }); }
  catch (e) { return json({ error: e.message }, e.status || 500); }
}
