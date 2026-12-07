// Blogger links: finyway.com/r/{code}[?to=/en/bank-rating/2/overview] → that page with ?ch=b-{code}.
// The channel then rides along the site's links to the partner click, so clicks and sub-IDs show which blogger brought the visitor (admin → Partnerships → Bloggers).
export async function onRequestGet({ params, request, env }){
  const code = String(params.code || '').toLowerCase(), q = new URL(request.url).searchParams;
  let to = String(q.get('to') || '/en'); if (!/^\/(en|es|fr|ru|ar|zh)(\/[\w\-./]*)?$/.test(to) || to.includes('..')) to = '/en';
  let ok = false;
  if (/^[a-z0-9-]{2,20}$/.test(code)){ const r = await env.DB.prepare("SELECT data FROM sections WHERE name = 'affp'").first().catch(() => null);
    try { ok = ((JSON.parse(r ? r.data : '{}')._bloggers) || []).some(b => b.code === code && b.active !== false); } catch (e) {} }
  const dest = ok ? `${to}${to.includes('?') ? '&' : '?'}ch=b-${code}` : to;
  return new Response(null, { status: 302, headers: { location: dest, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}
