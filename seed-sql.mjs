// Turns data/state.json into data/seed.sql for the first upload to D1.
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const s = JSON.parse(fs.readFileSync(`${ROOT}/data/state.json`, 'utf8'));
const q = v => `'${String(v).replace(/'/g, "''")}'`;
const ARRAYS = { banks: 'bank', exch: 'exchange', conv: 'converter', regs: 'regulator', articles: 'article', authors: 'author' };
const out = [];
for (const [key, kind] of Object.entries(ARRAYS)) for (const o of s[key] || []) out.push(`INSERT OR REPLACE INTO items (kind, id, data) VALUES (${q(kind)}, ${q(o.id ?? o.slug ?? o.name)}, ${q(JSON.stringify(o))});`);
for (const [id, d] of Object.entries(s.detail || {})) out.push(`INSERT OR REPLACE INTO items (kind, id, data) VALUES ('detail', ${q(id)}, ${q(JSON.stringify(d))});`);
for (const name of ['badges', 'pages', 'extra', 'companies', 'seo', 'adm', 'top3', 'markets']) if (s[name] !== undefined) out.push(`INSERT OR REPLACE INTO sections (name, data) VALUES (${q(name)}, ${q(JSON.stringify(s[name]))});`);
fs.writeFileSync(`${ROOT}/data/seed.sql`, out.join('\n') + '\n');
console.log(`data/seed.sql: ${out.length} statements`);
