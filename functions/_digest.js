// Weekly digest: built from the database, created as a MailerLite campaign DRAFT for the owner to review and send.
const PATH = { bank: id => `/en/bank-rating/${id}/overview`, exchange: id => `/en/crypto-exchanges/${id}/overview`, converter: id => `/en/converters-rating/${id}/overview` };
const e = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
export async function buildDigest(env){
  const site = env.SITE_URL || 'https://www.finyway.com';
  const arts = (await env.DB.prepare("SELECT id, data FROM items WHERE kind = 'article' AND updated_at > datetime('now', '-7 days') ORDER BY updated_at DESC LIMIT 30").all()).results.map(r => JSON.parse(r.data)).filter(a => !(a.imported && !a.comment)).slice(0, 5);
  const upd = (await env.DB.prepare("SELECT kind, id, data FROM items WHERE kind IN ('bank','exchange') AND updated_at > datetime('now', '-7 days') ORDER BY updated_at DESC LIMIT 40").all()).results.map(r => ({ ...JSON.parse(r.data), _k: r.kind, _id: r.id })).filter(x => x.rating > 0).slice(0, 5);
  const ex = await env.DB.prepare("SELECT data FROM sections WHERE name = 'extra'").first(), extra = ex ? JSON.parse(ex.data) : {};
  const gifts = []; for (const [k, key] of [['bank', 'bank'], ['exchange', 'exchanges'], ['converter', 'converters']]) for (const [id, x] of Object.entries(extra[key] || {})) (x.gifts || []).forEach(g => gifts.push({ k, id, title: g[0], desc: g[1] }));
  const artUrl = a => site + (a.kind === 'news' && a.id ? `/en/news/${a.id}` : `/en/${a.kind === 'blog' ? 'articles' : 'news'}/${a.slug}`);
  const sec = (t, html) => html ? `<h2 style="font:600 20px system-ui;margin:28px 0 10px">${t}</h2>${html}` : '';
  const html = `<div style="font:16px/1.5 system-ui;color:#111;max-width:600px">
    <h1 style="font:700 26px system-ui">This week on Finyway</h1>
    ${sec('🎁 Gifts and welcome bonuses', gifts.slice(0, 3).map(g => `<p><b>${e(g.title)}</b><br>${e(g.desc)}<br><a href="${site}/go/${g.k}/${g.id}?src=digest">Get the gift</a></p>`).join(''))}
    ${sec('📰 What changed and what it means', arts.map(a => `<p><a href="${artUrl(a)}"><b>${e(a.title)}</b></a><br>${e(a.lead || a.comment || '').slice(0, 220)}</p>`).join(''))}
    ${sec('🏦 Updated profiles', upd.map(x => `<p><a href="${site}${PATH[x._k](x._id)}"><b>${e(x.name)}</b></a> — Finyway rating ${Number(x.rating).toFixed(2)}/5</p>`).join(''))}
    <p style="margin-top:28px"><a href="${site}/en/finder">Find your bank, exchange or converter in 60 seconds →</a></p></div>`;
  return { subject: `Finyway weekly: ${gifts.length ? gifts.length + ' gifts, ' : ''}${arts.length} updates`, html, counts: { gifts: gifts.length, articles: arts.length, profiles: upd.length } };
}
export async function draftCampaign(env, d){
  if (!env.MAILERLITE_TOKEN || !env.MAILERLITE_GROUP) return { ok: false, error: 'Set MAILERLITE_TOKEN and MAILERLITE_GROUP' };
  const r = await fetch('https://connect.mailerlite.com/api/campaigns', { method: 'POST', headers: { authorization: `Bearer ${env.MAILERLITE_TOKEN}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ name: d.subject + ' ' + new Date().toISOString().slice(0, 10), type: 'regular', groups: [env.MAILERLITE_GROUP], emails: [{ subject: d.subject, from_name: 'Finyway', from: env.MAILERLITE_FROM || 'news@finyway.com', content: d.html }] }) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? { ok: true, id: j.data && j.data.id } : { ok: false, error: j.message || `MailerLite answered ${r.status}` };
}
