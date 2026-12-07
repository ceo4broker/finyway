// Image upload from the admin (logos, regulator logos, pictures inside articles).
// POST the file itself as the body (content-type = the image type, x-filename = original name). Returns { url: '/media/…' }.
// Stored in R2 when the IMAGES bucket is bound (wrangler.toml), otherwise in D1 (table media, files up to 1 MB).
import { json, adminRole, allowed } from '../../_lib.js';
export const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/avif': 'avif' };
const MAX = 2 * 1024 * 1024, MAX_D1 = 1024 * 1024;
const sniff = (b, type) => { const h = [...b.slice(0, 12)];
  if (type === 'image/png') return h[0] === 0x89 && h[1] === 0x50; if (type === 'image/jpeg') return h[0] === 0xff && h[1] === 0xd8;
  if (type === 'image/gif') return h[0] === 0x47 && h[1] === 0x49; if (type === 'image/webp') return h[8] === 0x57 && h[9] === 0x45;
  if (type === 'image/avif') return h[4] === 0x66 && h[5] === 0x74; if (type === 'image/svg+xml'){ const t = new TextDecoder().decode(b.slice(0, 2048)).toLowerCase(); return t.includes('<svg'); } return false; };
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!who) return json({ error: 'Unauthorized' }, 401);
  if (!allowed(who, 'companies') && !allowed(who, 'content') && !allowed(who, 'regs')) return json({ error: 'Forbidden' }, 403);
  const type = String(request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), ext = TYPES[type];
  if (!ext) return json({ error: 'Only PNG, JPG, WebP, GIF, AVIF or SVG images' }, 415);
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length) return json({ error: 'Empty file' }, 400);
  if (buf.length > MAX) return json({ error: 'The image is larger than 2 MB' }, 413);
  if (!sniff(buf, type)) return json({ error: 'The file is not a valid ' + ext.toUpperCase() + ' image' }, 415);
  if (type === 'image/svg+xml' && /<script|\son[a-z]+\s*=|javascript:|<foreignobject/i.test(new TextDecoder().decode(buf))) return json({ error: 'SVG with scripts is not allowed' }, 415);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].slice(0, 6).map(x => x.toString(16).padStart(2, '0')).join('');
  const base = String(request.headers.get('x-filename') || 'image').replace(/\.[a-z0-9]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image';
  const d = new Date(), key = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${base}-${hash}.${ext}`;
  if (env.IMAGES) await env.IMAGES.put(key, buf, { httpMetadata: { contentType: type } });
  else {
    if (buf.length > MAX_D1) return json({ error: 'Without an R2 bucket images up to 1 MB can be uploaded (see README: IMAGES)' }, 413);
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS media (key TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, size INTEGER, uploaded_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime(\'now\')))').run();
    await env.DB.prepare('INSERT OR REPLACE INTO media (key, type, data, size, uploaded_by) VALUES (?1, ?2, ?3, ?4, ?5)').bind(key, type, buf, buf.length, who.email).run();
  }
  return json({ ok: true, url: '/media/' + key, size: buf.length, type });
}
