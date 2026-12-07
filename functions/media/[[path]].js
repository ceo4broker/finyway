// Uploaded images (/media/2026/12/name-hash.png). SVG files are served with a sandbox policy, so they can never run scripts.
export async function onRequestGet({ params, env }){
  const key = [].concat(params.path || []).join('/');
  if (!/^\d{4}\/\d{2}\/[a-z0-9-]+\.(png|jpg|webp|gif|svg|avif)$/.test(key)) return new Response('Not found', { status: 404 });
  let body = null, type = '';
  if (env.IMAGES){ const o = await env.IMAGES.get(key); if (o){ body = o.body; type = (o.httpMetadata && o.httpMetadata.contentType) || ''; } }
  if (!body){ const r = await env.DB.prepare('SELECT type, data FROM media WHERE key = ?1').bind(key).first().catch(() => null); if (r){ body = r.data instanceof ArrayBuffer ? r.data : new Uint8Array(r.data); type = r.type; } }
  if (!body) return new Response('Not found', { status: 404 });
  const h = { 'content-type': type || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' };
  if (type === 'image/svg+xml') h['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";
  return new Response(body, { headers: h });
}
