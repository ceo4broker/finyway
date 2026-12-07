// GET /api/v1/config — what the app needs at start: minimum version (forced update), where the content lives, sign-in options, legal links.
import { json } from '../../_auth.js';
import { API_VERSION } from '../../_app.js';
export function onRequestGet({ request, env }){
  const site = env.SITE_URL || new URL(request.url).origin;
  return json({
    api: API_VERSION, maintenance: env.APP_MAINTENANCE === '1', message: env.APP_MESSAGE || null,
    minVersion: { ios: env.APP_MIN_IOS || '1.0.0', android: env.APP_MIN_ANDROID || '1.0.0' },
    latestVersion: { ios: env.APP_LATEST_IOS || null, android: env.APP_LATEST_ANDROID || null },
    stores: { ios: env.APP_STORE_URL || null, android: env.PLAY_STORE_URL || null },
    content: { base: `${site}/content/v1`, manifest: `${site}/content/v1/manifest.json` },
    auth: { email: true, apple: !!env.APPLE_BUNDLE_ID, google: !!(env.GOOGLE_IOS_CLIENT_ID || env.GOOGLE_ANDROID_CLIENT_ID || env.GOOGLE_CLIENT_ID) },
    push: { provider: 'expo' },
    languages: ['en', 'es', 'fr', 'ru', 'ar', 'zh'],
    links: { privacy: `${site}/en/pages/privacy-policy`, terms: `${site}/en/pages/terms-of-use`, cookies: `${site}/en/pages/cookie-policy`, howWeRate: `${site}/en/pages/how-we-rate`, support: 'mailto:support@finyway.com' }
  }, 200, { 'cache-control': 'public, max-age=300' });
}
