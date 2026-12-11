// Merges profile translations from data/i18n/bank-<lang>.json into data/state.json (detail[id].i18n[lang]).
// File shape: {"<id>": {"desc": "...", "pros": [["title","text"]], "cons": [["title","text"]]}}
import fs from 'fs';
const ROOT = new URL('..', import.meta.url).pathname, STATE = `${ROOT}/data/state.json`, DIR = `${ROOT}/data/i18n`;
const LANGS = ['es', 'fr', 'ru', 'ar', 'zh'], KEYS = ['desc', 'pros', 'cons', 'bestFor'];
const s = JSON.parse(fs.readFileSync(STATE, 'utf8'));
let n = 0;
for (const l of LANGS){
  const f = `${DIR}/bank-${l}.json`; if (!fs.existsSync(f)) continue;
  const tr = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const [id, t] of Object.entries(tr)){
    const d = s.detail[id]; if (!d) { console.log(`skip ${l} ${id}: no profile`); continue; }
    const en = d, ok = {};
    for (const k of KEYS) if (t[k] !== undefined){
      if ((k === 'pros' || k === 'cons') && (!Array.isArray(t[k]) || t[k].length !== (en[k] || []).length)) { console.log(`skip ${l} ${id}.${k}: count differs from English`); continue; }
      ok[k] = t[k];
    }
    d.i18n = d.i18n || {}; d.i18n[l] = { ...(d.i18n[l] || {}), ...ok }; n++;
  }
}
fs.writeFileSync(STATE, JSON.stringify(s));
console.log(`i18n: ${n} profile translations merged`);
