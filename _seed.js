// The first data of the site (data/state.json + the launch authors' logins) as a list of SQL statements.
// Used by the admin's one-time setup (/api/admin/setup), so no command line is needed.
// Rows are written as literals in multi-row INSERTs of at most ~90 KB each (D1: 100 KB per statement).
const ARRAYS = { banks: 'bank', exch: 'exchange', conv: 'converter', regs: 'regulator', articles: 'article', authors: 'author' };
const SEED_SECTIONS = ['badges', 'pages', 'extra', 'companies', 'seo', 'adm', 'top3', 'markets'];
const q = v => `'${String(v).replace(/'/g, "''")}'`;
export function seedStatements(state, users = []){
  const items = [], sections = [];
  for (const [key, kind] of Object.entries(ARRAYS)) for (const o of state[key] || []) items.push(`(${q(kind)}, ${q(o.id ?? o.slug ?? o.name)}, ${q(JSON.stringify(o))})`);
  for (const [id, d] of Object.entries(state.detail || {})) items.push(`('detail', ${q(id)}, ${q(JSON.stringify(d))})`);
  for (const name of SEED_SECTIONS) if (state[name] !== undefined) sections.push(`(${q(name)}, ${q(JSON.stringify(state[name]))})`);
  const out = [], pack = (head, rows) => { let cur = [], size = 0;
    for (const r of rows){ if (cur.length && size + r.length > 90000){ out.push(head + cur.join(',\n')); cur = []; size = 0; } cur.push(r); size += r.length + 2; }
    if (cur.length) out.push(head + cur.join(',\n')); };
  pack('INSERT OR REPLACE INTO items (kind, id, data) VALUES\n', items);
  /* one section can be larger than a statement allows: those go alone (D1 accepts up to 100 KB; bigger ones are split by key below) */
  for (const s of sections) out.push('INSERT OR REPLACE INTO sections (name, data) VALUES\n' + s);
  pack('INSERT OR IGNORE INTO users (email, name, role, companies) VALUES\n', users.map(u => `(${q(String(u.email).toLowerCase())}, ${q(u.name || '')}, ${q(u.role || 'Author')}, ${q(JSON.stringify(u.companies || []))})`));
  return out;
}
