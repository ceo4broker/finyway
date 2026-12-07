// Writes functions/_schema.js (the statements of schema.sql) and functions/_seed-data.js (data/state.json + the launch
// authors' logins), so the admin's one-time setup can create the tables and load the data without the command line.
// Runs at the start of every build; after changing schema.sql or the data locally: node build/gen-schema.mjs (a test checks they match).
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const schemaStatements = sql => sql.split('\n').map(l => l.replace(/--.*$/, '')).join('\n').split(';').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
if (process.argv[1] && process.argv[1].endsWith('gen-schema.mjs')){
  const list = schemaStatements(fs.readFileSync(`${ROOT}/schema.sql`, 'utf8'));
  fs.writeFileSync(`${ROOT}/functions/_schema.js`, '// Generated from schema.sql by build/gen-schema.mjs — do not edit by hand.\nexport const SCHEMA = ' + JSON.stringify(list, null, 1) + ';\n');
  const state = JSON.parse(fs.readFileSync(`${ROOT}/data/state.json`, 'utf8'));
  const launch = fs.existsSync(`${ROOT}/data/launch/bloggers.json`) ? JSON.parse(fs.readFileSync(`${ROOT}/data/launch/bloggers.json`, 'utf8')) : {};
  /* ready-made SQL statements, so the setup spends no CPU preparing them (Workers Free: 10 ms per request) */
  const { seedStatements } = await import('../functions/_seed.js');
  fs.writeFileSync(`${ROOT}/functions/_seed-data.js`, '// Generated from data/state.json and data/launch/bloggers.json by build/gen-schema.mjs — do not edit by hand.\nexport const SEED = ' + JSON.stringify(seedStatements(state, launch.users || [])) + ';\n');
  console.log(`functions/_schema.js: ${list.length} statements; functions/_seed-data.js: ${(state.banks || []).length} banks, ${(state.articles || []).length} articles, ${(launch.users || []).length} logins`);
}
