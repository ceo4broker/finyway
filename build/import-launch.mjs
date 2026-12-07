// Adds the launch bloggers (data/launch/bloggers.json) to the site data.
//   node build/import-launch.mjs            → merges authors and articles into data/state.json (for a first upload with `npm run seed`)
//                                             and writes data/launch/bloggers.sql (for a database that already has data)
// Articles carry publishAt: the build and the API hide each one until its time; the cron publishes it then.
// Authors' work emails stay in the internal `notes` field; the Author logins go to the users table only.
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const L = JSON.parse(fs.readFileSync(`${ROOT}/data/launch/bloggers.json`, 'utf8'));
const statePath = `${ROOT}/data/state.json`;
const s = JSON.parse(fs.readFileSync(statePath, 'utf8'));
const merge = (list, add, key) => { const m = new Map((list || []).map(x => [x[key], x])); for (const x of add) m.set(x[key], x); return [...m.values()]; };
s.authors = merge(s.authors, L.authors, 'name');
s.articles = merge(s.articles, L.articles, 'slug');
fs.writeFileSync(statePath, JSON.stringify(s));
const q = v => `'${String(v).replace(/'/g, "''")}'`;
const sql = [
  ...L.authors.map(a => `INSERT OR REPLACE INTO items (kind, id, data) VALUES ('author', ${q(a.name)}, ${q(JSON.stringify(a))});`),
  ...L.articles.map(a => `INSERT OR REPLACE INTO items (kind, id, data) VALUES ('article', ${q(a.slug)}, ${q(JSON.stringify(a))});`),
  ...L.users.map(u => `INSERT OR IGNORE INTO users (email, name, role, companies) VALUES (${q(u.email.toLowerCase())}, ${q(u.name)}, 'Author', ${q(JSON.stringify(u.companies))});`)
];
fs.writeFileSync(`${ROOT}/data/launch/bloggers.sql`, sql.join('\n') + '\n');
console.log(`state.json: ${s.authors.length} authors, ${s.articles.length} articles; bloggers.sql: ${sql.length} statements`);
