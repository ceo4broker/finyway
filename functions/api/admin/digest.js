// GET: preview of this week's digest. POST: create it as a MailerLite draft (you review and send it in MailerLite).
import { json, adminRole, allowed } from '../../_lib.js';
import { buildDigest, draftCampaign } from '../../_digest.js';
export async function onRequestGet({ request, env }){ const who = await adminRole(request, env); if (!allowed(who, 'subs')) return json({ error: 'Forbidden' }, who ? 403 : 401); return json(await buildDigest(env)); }
export async function onRequestPost({ request, env }){ const who = await adminRole(request, env); if (!allowed(who, 'subs')) return json({ error: 'Forbidden' }, who ? 403 : 401); return json(await draftCampaign(env, await buildDigest(env))); }
