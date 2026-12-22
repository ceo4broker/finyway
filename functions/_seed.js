// The first data of the site (data/state.json + the launch authors' logins) as a list of SQL statements.
// Used by the admin's one-time setup (/api/admin/setup), so no command line is needed.
// Rows are written as literals in multi-row INSERTs of at most ~80 KB in UTF-8 bytes each (D1: 100 KB per statement); a bigger section goes as a bound value.
const ARRAYS = { banks: 'bank', exch: 'exchange', conv: 'converter', regs: 'regulator', articles: 'article', authors: 'author' };
const SEED_SECTIONS = ['badges', 'pages', 'extra', 'companies', 'seo', 'adm', 'top3', 'markets'];
const q = v => `'${String(v).replace(/'/g, "''")}'`;
export function seedStatements(state, users = []){
  const items = [];
  for (const [key, kind] of Object.entries(ARRAYS)) for (const o of state[key] || []) items.push(`(${q(kind)}, ${q(o.id ?? o.slug ?? o.name)}, ${q(JSON.stringify(o))})`);
  for (const [id, d] of Object.entries(state.detail || {})) items.push(`('detail', ${q(id)}, ${q(JSON.stringify(d))})`);
  /* D1 accepts SQL statements up to 100 KB, counted in UTF-8 bytes: translations (Cyrillic, Arabic, Chinese) take 2–3 bytes a character,
     so statements are packed by bytes, with room to spare */
  const bytes = t => new TextEncoder().encode(t).length, LIMIT = 80000;
  const out = [], pack = (head, rows) => { let cur = [], size = 0;
    for (const r of rows){ const n = bytes(r) + 2; if (cur.length && size + n > LIMIT){ out.push(head + cur.join(',\n')); cur = []; size = 0; } cur.push(r); size += n; }
    if (cur.length) out.push(head + cur.join(',\n')); };
  pack('INSERT OR REPLACE INTO items (kind, id, data) VALUES\n', items);
  /* one section can be larger than a statement allows: those go alone (D1 accepts up to 100 KB; bigger ones are split by key below) */
  /* a section too big for one statement goes with its data as a bound value (bound values are not counted in the statement length) */
  for (const name of SEED_SECTIONS) if (state[name] !== undefined){ const row = `(${q(name)}, ${q(JSON.stringify(state[name]))})`;
    out.push(bytes(row) < LIMIT ? 'INSERT OR REPLACE INTO sections (name, data) VALUES\n' + row : { sql: 'INSERT OR REPLACE INTO sections (name, data) VALUES (?1, ?2)', args: [name, JSON.stringify(state[name])] }); }
  pack('INSERT OR IGNORE INTO users (email, name, role, companies) VALUES\n', users.map(u => `(${q(String(u.email).toLowerCase())}, ${q(u.name || '')}, ${q(u.role || 'Author')}, ${q(JSON.stringify(u.companies || []))})`));
  return out;
}
