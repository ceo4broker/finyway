// Copies company groups (holding → brands → legal entities → partners) from data/groups.json into data/state.json (extra.groups).
// Run after import-companies. Every profile id in a group must exist.
import fs from 'fs';
const ROOT = new URL('..', import.meta.url).pathname, STATE = `${ROOT}/data/state.json`, SRC = `${ROOT}/data/groups.json`;
const s = JSON.parse(fs.readFileSync(STATE, 'utf8')), G = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const ids = new Set(s.banks.map(b => b.id)), seen = new Map();
for (const [gid, g] of Object.entries(G)){
  const all = [...(g.holding.profiles || []), ...g.members.flatMap(m => m.profiles || [])];
  for (const id of all){
    if (!ids.has(id)) throw new Error(`group ${gid}: profile ${id} does not exist`);
    if (seen.has(id) && seen.get(id) !== gid) throw new Error(`profile ${id} is in two groups: ${seen.get(id)} and ${gid}`);
    seen.set(id, gid);
  }
  if (!(g.sources || []).length) throw new Error(`group ${gid}: no sources`);
}
s.extra = s.extra || {}; s.extra.groups = G;
/* deposit protection: schemes by country, e-money safeguarding, per-profile overrides (data/protection.json) */
const PR = JSON.parse(fs.readFileSync(`${ROOT}/data/protection.json`, 'utf8'));
for (const [id, o] of Object.entries(PR.profiles)){ if (!ids.has(+id)) throw new Error(`protection: profile ${id} does not exist`); if (o.kind !== 'skip' && !(o.src || []).length && !o.scheme) throw new Error(`protection: profile ${id} has no source`); }
s.extra.protection = PR;
fs.writeFileSync(STATE, JSON.stringify(s));
console.log(`groups: ${Object.keys(G).length} groups, ${seen.size} profiles; protection: ${Object.keys(PR.schemes).length} schemes, ${Object.keys(PR.profiles).length} overrides`);
