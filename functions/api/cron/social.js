import { safeEq } from '../../_lib.js';
// Called by the cron Worker: posts up to 2 queued items to all configured social channels.
import { processQueue } from '../../_social.js';
export async function onRequestPost({ request, env }){
  if (!env.CRON_TOKEN || !safeEq(request.headers.get('authorization'), `Bearer ${env.CRON_TOKEN}`)) return new Response('Unauthorized', { status: 401 });
  return new Response(JSON.stringify({ ok: true, posted: await processQueue(env, 2) }), { headers: { 'content-type': 'application/json' } });
}
