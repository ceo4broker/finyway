// Public data for the build (internal fields removed). Protected by a token so only the build can call it.
import { json, loadState, safeEq } from '../_lib.js';
export async function onRequestGet({ request, env }){
  if (!env.STATE_TOKEN || !safeEq(request.headers.get('authorization'), `Bearer ${env.STATE_TOKEN}`)) return json({ error: 'Unauthorized' }, 401);
  const state = await loadState(env, { publicOnly: true });
  return state ? json(state) : json({ error: 'empty' }, 404);
}
