// Admin → Health check: which settings (environment keys) are set. Only names and yes/no — never the values.
import { json, adminRole } from '../../_lib.js';
const NAMES = ['ACCESS_TEAM','ACCESS_AUD','STATE_TOKEN','DEPLOY_HOOK_URL','ADMIN_EMAILS','CRON_TOKEN','AGENT_KEY','TURNSTILE_SECRET','BREVO_KEY','RESEND_KEY','MAIL_FROM','RESEND_FROM','MAILERLITE_TOKEN','MAILERLITE_GROUP',
  'COINGECKO_KEY','INDEXNOW_KEY','TELEGRAM_BOT_TOKEN','BLUESKY_APP_PASSWORD','MASTODON_TOKEN','FACEBOOK_PAGE_TOKEN','THREADS_TOKEN','PINTEREST_TOKEN',
  'GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','APPLE_CLIENT_ID','APPLE_TEAM_ID','APPLE_KEY_ID','APPLE_PRIVATE_KEY'];
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  return json({ keys: Object.fromEntries(NAMES.map(n => [n, !!(env[n] && String(env[n]).trim())])) });
}
