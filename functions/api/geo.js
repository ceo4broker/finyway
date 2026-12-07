// Visitor's country from Cloudflare (no cookies, no lookup service): {"country":"RS"}
export function onRequestGet({ request }){
  const c = (request.cf && request.cf.country) || request.headers.get('cf-ipcountry') || '';
  return new Response(JSON.stringify({ country: /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : '' }), { headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=3600' } });
}
