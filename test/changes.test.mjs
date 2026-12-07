// Follow changes: which differences count as urgent, important or minor, and that internal fields never show up.
import { snapshot, diff } from '../functions/_changes.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const lv = (ch, level, re) => ch.some(([l, , t]) => l === level && re.test(t));
const A = snapshot('bank', { id: 1, name: 'Bank A', rating: 4.2, license: 'Bank', comm: 'Free', partner: 'https://aff.example/x', desc: 'Old' }, { regulators: ['FCA', 'PRA'], website: 'https://a.com' }, {});
let B = snapshot('bank', { id: 1, name: 'Bank A', rating: 4.25, license: 'Bank', comm: 'Free', partner: 'https://aff.example/y', desc: 'New text' }, { regulators: ['FCA'], website: 'https://a.com' }, { gifts: [['€50 bonus', '', '', '', '']] });
let ch = diff('bank', A, B);
ok(lv(ch, 'alert', /^Regulators removed: PRA/), 'regulator removed → urgent');
ok(lv(ch, 'important', /^Rating up: 4\.20 → 4\.25/) && lv(ch, 'important', /^New gift or promotion: €50 bonus/), 'rating change and new gift → important');
ok(lv(ch, 'minor', /^Also updated: Description$/), 'other public field → minor, name only');
ok(!JSON.stringify(ch).includes('aff.example') && !/partner/i.test(JSON.stringify(ch)) && !JSON.stringify(B).includes('aff.example'), 'partner links are never compared or mentioned');
ok(diff('bank', A, A).length === 0, 'no change → nothing');
const E1 = snapshot('exchange', { id: 7, name: 'Ex', rating: 4.0, license: ['VASP'] }, null, { hacks: [] });
const E2 = snapshot('exchange', { id: 7, name: 'Ex', rating: 3.4, license: ['VASP'], status: 'HIDDEN' }, null, { hacks: [['Exchange heist', 'Oct 2026', 'desc']] });
ch = diff('exchange', E1, E2);
ok(lv(ch, 'alert', /^New security incident: Exchange heist · Oct 2026/), 'new hack → urgent');
ok(lv(ch, 'alert', /withdrawn/) && lv(ch, 'alert', /^Rating down: 4\.00 → 3\.40/), 'profile withdrawn and a 0.6 rating drop → urgent');
ok(diff('exchange', E1, snapshot('exchange', { id: 7, name: 'Ex', rating: 4.03, license: ['VASP'] }, null, {})).length === 0, 'rating moves under 0.05 are ignored');
if (fail){ console.log(fail + ' FAILED'); process.exit(1); }
