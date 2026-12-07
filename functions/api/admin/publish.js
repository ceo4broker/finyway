// Starts a rebuild of the static site (Cloudflare Pages deploy hook). Admin and Chief editor only.
import { json, adminRole, allowed } from '../../_lib.js';
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  if (!allowed(who, 'publish')) return json({ error: 'Your role cannot publish' }, 403);
  if (!env.DEPLOY_HOOK_URL) return json({ error: 'DEPLOY_HOOK_URL is not set' }, 500);
  const r = await fetch(env.DEPLOY_HOOK_URL, { method: 'POST' });
  await env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, 'Published the site').run();
  return json({ ok: r.ok });
}
