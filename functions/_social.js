// One publisher, six channels. A channel without its keys is skipped. Each adapter returns {ok, id|error}.
const cut = (s, n) => s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
export const CHANNELS = {
  telegram: { keys: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'], limit: 4000,
    async send(env, p){ const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: `<b>${esc(p.title)}</b>\n\n${esc(cut(p.text, 3500))}\n\n${p.url}`, parse_mode: 'HTML' }) }); const j = await r.json().catch(() => ({}));
      return j.ok ? { ok: true, id: String(j.result && j.result.message_id) } : { ok: false, error: j.description || r.status }; } },
  bluesky: { keys: ['BLUESKY_HANDLE', 'BLUESKY_APP_PASSWORD'], limit: 300,
    async send(env, p){ const s = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: env.BLUESKY_HANDLE, password: env.BLUESKY_APP_PASSWORD }) });
      const sj = await s.json().catch(() => ({})); if (!sj.accessJwt) return { ok: false, error: 'login failed' };
      const record = { $type: 'app.bsky.feed.post', text: cut(p.text, 280), createdAt: new Date().toISOString(), embed: { $type: 'app.bsky.embed.external', external: { uri: p.url, title: cut(p.title, 200), description: cut(p.text, 280) } } };
      const r = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${sj.accessJwt}` }, body: JSON.stringify({ repo: sj.did, collection: 'app.bsky.feed.post', record }) });
      const j = await r.json().catch(() => ({})); return j.uri ? { ok: true, id: j.uri } : { ok: false, error: j.message || r.status }; } },
  mastodon: { keys: ['MASTODON_INSTANCE', 'MASTODON_TOKEN'], limit: 500,
    async send(env, p){ const r = await fetch(`${env.MASTODON_INSTANCE.replace(/\/$/, '')}/api/v1/statuses`, { method: 'POST', headers: { authorization: `Bearer ${env.MASTODON_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ status: `${cut(p.title + ' — ' + p.text, 499 - p.url.length)}\n${p.url}` }) }); const j = await r.json().catch(() => ({})); return j.id ? { ok: true, id: j.id } : { ok: false, error: j.error || r.status }; } },
  facebook: { keys: ['FACEBOOK_PAGE_ID', 'FACEBOOK_PAGE_TOKEN'], limit: 5000,
    async send(env, p){ const v = env.META_GRAPH_VERSION || 'v21.0';
      const r = await fetch(`https://graph.facebook.com/${v}/${env.FACEBOOK_PAGE_ID}/feed`, { method: 'POST', body: new URLSearchParams({ message: `${p.title}\n\n${cut(p.text, 4500)}`, link: p.url, access_token: env.FACEBOOK_PAGE_TOKEN }) });
      const j = await r.json().catch(() => ({})); return j.id ? { ok: true, id: j.id } : { ok: false, error: (j.error && j.error.message) || r.status }; } },
  threads: { keys: ['THREADS_USER_ID', 'THREADS_TOKEN'], limit: 500,
    async send(env, p){ const base = `https://graph.threads.net/v1.0/${env.THREADS_USER_ID}`;
      const c = await fetch(`${base}/threads`, { method: 'POST', body: new URLSearchParams({ media_type: 'TEXT', text: `${cut(p.title + ' — ' + p.text, 499 - p.url.length)}\n${p.url}`, access_token: env.THREADS_TOKEN }) });
      const cj = await c.json().catch(() => ({})); if (!cj.id) return { ok: false, error: (cj.error && cj.error.message) || c.status };
      const r = await fetch(`${base}/threads_publish`, { method: 'POST', body: new URLSearchParams({ creation_id: cj.id, access_token: env.THREADS_TOKEN }) });
      const j = await r.json().catch(() => ({})); return j.id ? { ok: true, id: j.id } : { ok: false, error: (j.error && j.error.message) || r.status }; } },
  pinterest: { keys: ['PINTEREST_TOKEN', 'PINTEREST_BOARD_ID'], limit: 500,
    async send(env, p){ const img = p.image || env.PINTEREST_DEFAULT_IMAGE; if (!img) return { ok: false, error: 'Pinterest needs an image (set PINTEREST_DEFAULT_IMAGE)' };
      const r = await fetch('https://api.pinterest.com/v5/pins', { method: 'POST', headers: { authorization: `Bearer ${env.PINTEREST_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({ board_id: env.PINTEREST_BOARD_ID, title: cut(p.title, 100), description: cut(p.text, 480), link: p.url, media_source: { source_type: 'image_url', url: img } }) });
      const j = await r.json().catch(() => ({})); return j.id ? { ok: true, id: j.id } : { ok: false, error: j.message || r.status }; } }
};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const configured = env => Object.fromEntries(Object.entries(CHANNELS).map(([k, c]) => [k, c.keys.every(x => env[x])]));
export async function enqueue(env, { url, title, text, image }){
  if (!/^https?:\/\//.test(url || '') || !title || !text) throw new Error('url, title and text are required');
  await env.DB.prepare('INSERT INTO social_posts (url, title, text, image) VALUES (?1, ?2, ?3, ?4)').bind(url, String(title).slice(0, 300), String(text).slice(0, 4000), image || null).run();
}
/* sends up to `max` queued posts to every configured channel (free-plan friendly) */
export async function processQueue(env, max = 2){
  const rows = (await env.DB.prepare("SELECT * FROM social_posts WHERE status = 'queued' ORDER BY id LIMIT ?1").bind(max).all()).results, on = configured(env), done = [];
  for (const p of rows){
    const results = {};
    /* each network gets the link with its own utm_source, so clicks from it show up under that channel in Partner clicks */
    const tag = k => { try { const u = new URL(p.url); if (!u.searchParams.has('utm_source')){ u.searchParams.set('utm_source', k); u.searchParams.set('utm_medium', 'social'); } return u.toString(); } catch (e) { return p.url; } };
    for (const [k, c] of Object.entries(CHANNELS)){ if (!on[k]) continue; try { results[k] = await c.send(env, { ...p, url: tag(k) }); } catch (e) { results[k] = { ok: false, error: e.message }; } }
    const ok = Object.values(results).some(r => r.ok);
    await env.DB.prepare("UPDATE social_posts SET status = ?1, results = ?2, posted_at = datetime('now') WHERE id = ?3").bind(Object.keys(results).length ? (ok ? 'posted' : 'failed') : 'no channels', JSON.stringify(results), p.id).run();
    done.push({ id: p.id, results });
  }
  return done;
}
