// Is there a published blog article with this slug? The database is checked first; before the admin's first setup
// (no `items` table yet) or for articles that exist only in the build, the static page /en/articles/{slug}/ decides.
export async function articleExists(env, request, slug){
  try {
    if (await env.DB.prepare("SELECT 1 FROM items WHERE kind = 'article' AND (id = ?1 OR json_extract(data, '$.slug') = ?1)").bind(slug).first()) return true;
  } catch (e) { /* no items table yet */ }
  if (!env.ASSETS) return false;
  try {
    const r = await env.ASSETS.fetch(new Request(new URL('/en/articles/' + slug, request.url), { method: 'GET', redirect: 'manual' }));
    return r.status < 400;   /* 200, or Pages' 308 between /slug/ and /slug */
  } catch (e) { return false; }
}
