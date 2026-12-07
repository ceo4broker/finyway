// Changes proposed by Claude that need a human decision, and the link-health report.
import { json, adminRole, allowed } from '../../_lib.js';
import { getItem, applyChange, saveItem } from '../../_agent.js';
export async function onRequestGet({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'review')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  const proposals = (await env.DB.prepare("SELECT * FROM proposals WHERE status = 'pending' ORDER BY id DESC LIMIT 500").all()).results;
  const links = (await env.DB.prepare('SELECT kind, item_id, field, status, url, checked_at FROM link_checks WHERE ok = 0 ORDER BY checked_at DESC LIMIT 500').all()).results
    .map(l => l.field === 'partner' && !allowed(who, 'internal') ? { ...l, url: '(partner link)' } : l);
  return json({ proposals, links });
}
export async function onRequestPost({ request, env }){
  const who = await adminRole(request, env); if (!allowed(who, 'review')) return json({ error: 'Forbidden' }, who ? 403 : 401);
  const b = await request.json().catch(() => null); if (!b || !b.id || !['approve', 'reject'].includes(b.decision)) return json({ error: 'Bad request' }, 400);
  const p = await env.DB.prepare("SELECT * FROM proposals WHERE id = ?1 AND status = 'pending'").bind(b.id).first(); if (!p) return json({ error: 'Not found' }, 404);
  if (b.decision === 'approve' && p.field === '★ Company update'){
    const A = JSON.parse(p.new_value), stmts = [env.DB.prepare("UPDATE items SET data = ?1, updated_at = datetime('now') WHERE kind = ?2 AND id = ?3").bind(JSON.stringify(A.it), p.kind, p.item_id)];
    if (A.d) stmts.push(env.DB.prepare("INSERT INTO items (kind, id, data) VALUES ('detail', ?1, ?2) ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')").bind(p.item_id, JSON.stringify(A.d)));
    stmts.push(env.DB.prepare('INSERT INTO audit_log (who, what) VALUES (?1, ?2)').bind(who.email, `Approved company update of ${p.kind} ${p.item_id}`));
    await env.DB.batch(stmts);
  } else if (b.decision === 'approve' && p.field !== '⚠ Issue'){
    const rec = await getItem(env, p.kind, p.item_id); if (!rec) return json({ error: 'Company not found' }, 404);
    applyChange(p.kind, rec, p.field, JSON.parse(p.new_value));
    await saveItem(env, p.kind, p.item_id, rec, `${who.email} approved Claude's change: ${p.field} of ${p.kind} ${p.item_id}`);
  }
  await env.DB.prepare("UPDATE proposals SET status = ?1, decided_by = ?2, decided_at = datetime('now') WHERE id = ?3").bind(b.decision === 'approve' ? 'approved' : 'rejected', who.email, b.id).run();
  return json({ ok: true });
}
