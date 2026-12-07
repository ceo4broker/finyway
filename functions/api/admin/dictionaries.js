// Admin → Dictionaries → "Update currency lists now"
import { json, adminRole, allowed } from '../../_lib.js';
import { updateDictionaries } from '../../_dicts.js';
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  if (!allowed(who, 'dict')) return json({ error: 'Not allowed' }, 403);
  return json(await updateDictionaries(env, who.email));
}
