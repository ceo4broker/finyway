// Who is signed in and with which role
import { json, adminRole } from '../../_lib.js';
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env);
  return who ? json(who) : json({ error: 'Not an admin user' }, 403);
}
