// Sub-ID on partner clicks: the label goes where each network expects it, the click is stored with the same id, links that already carry a value are left alone.
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
import { networkOf, withSubId, subIdValue } from '../functions/_subid.js';
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync('schema.sql', 'utf8'));
const DB = { prepare: q => { const st = sql.prepare(q); let a = []; const o = { bind: (...x) => { a = x; return o; }, run: async () => { st.run(...a); return {}; }, first: async () => st.get(...a) || null, all: async () => ({ results: st.all(...a) }) }; return o; } };
const env = { DB }; let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const v = subIdValue({ place: 'table', lang: 'ru', channel: 'telegram', clickId: 'k3x9q2m7ab' });
ok(v === 'table_ru_telegram_k3x9q2m7ab', 'label: place · language · channel · click id');
ok(subIdValue({ place: null, lang: '', channel: null, clickId: 'abc' }) === 'na_xx_direct_abc' && subIdValue({ place: 'x'.repeat(40), lang: 'en', channel: 'y'.repeat(40), clickId: 'k3x9q2m7ab' }).length <= 50, 'empty parts filled, label never longer than 50 characters');
ok(networkOf('https://revolut.ngih.net/c/123456/789/1234') === 'impact' && withSubId('https://revolut.ngih.net/c/123456/789/1234', 'impact', v) === 'https://revolut.ngih.net/c/123456/789/1234?subId1=' + v, 'Impact link recognised, label in subId1');
ok(withSubId('https://prf.hn/click/camref:1100lAbc', 'partnerize', v) === 'https://prf.hn/click/camref:1100lAbc/pubref:' + v, 'Partnerize: /pubref: right after camref');
ok(withSubId('https://prf.hn/click/camref:1100lAbc/destination:https%3A%2F%2Fwise.com%2Fbusiness', networkOf('https://prf.hn/click/camref:1100lAbc'), v).includes('/camref:1100lAbc/pubref:' + v + '/destination:'), 'Partnerize with a deep link keeps the order camref → pubref → destination');
ok(withSubId('https://www.awin1.com/cread.php?awinmid=1&awinaffid=2', networkOf('https://www.awin1.com/cread.php?awinmid=1'), v).endsWith('&clickref=' + v) && networkOf('https://www.anrdoezrs.net/click-1-2') === 'cj', 'Awin → clickref, CJ hosts recognised');
ok(withSubId('https://example.com/r?subId1=mine', 'impact', v) === 'https://example.com/r?subId1=mine', 'a value already in the link is not replaced');
ok(withSubId('https://bank.example/?ref=finyway', 'direct', v, 'sub1') === 'https://bank.example/?ref=finyway&sub1=' + v && withSubId('https://bank.example/?ref=finyway', 'direct', v, '') === 'https://bank.example/?ref=finyway', 'direct programme: only with a parameter from the admin');
ok(networkOf('https://bank.example/?ref=finyway', 'CJ Affiliate') === 'cj' && networkOf('https://bank.example/?ref=x') === null, 'network from the admin field wins; unknown link → unchanged');
/* through /go/ */
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('exchange', '7', ?1)").run(JSON.stringify({ id: 7, name: 'Ex', site: 'https://ex.com', partner: 'https://ex.sjv.io/c/111/222/333', aff: { network: 'Impact' } }));
sql.prepare("INSERT INTO items (kind, id, data) VALUES ('converter', '3', ?1)").run(JSON.stringify({ id: 3, name: 'Sw', site: 'https://sw.com' }));
const GO = await import('../functions/go/[kind]/[id].js');
const go = (kind, id, qs, ref) => GO.onRequestGet({ params: { kind, id }, request: new Request(`https://www.finyway.com/go/${kind}/${id}${qs}`, { headers: ref ? { referer: ref } : {} }), env });
let r = await go('exchange', '7', '?src=table&ch=telegram', 'https://www.finyway.com/ru/crypto-exchanges');
const loc = r.headers.get('location'), sub = new URL(loc).searchParams.get('subId1'), row = sql.prepare('SELECT * FROM clicks ORDER BY id DESC').get();
ok(r.status === 302 && /^table_ru_telegram_[a-z0-9]{10}$/.test(sub), 'partner click → network link with the label (place, page language, channel)');
ok(row.click_id === sub.split('_').pop() && row.lang === 'ru' && row.channel === 'telegram' && row.network === 'impact' && row.place === 'table', 'the same click id, language, channel and network stored in clicks');
r = await go('converter', '3', '?src=profile'); ok(r.headers.get('location') === 'https://sw.com' && sql.prepare('SELECT network FROM clicks ORDER BY id DESC').get().network === null, 'no partner link → the plain website, no label');
const CL = await import('../functions/api/admin/clicks.js'); env.ALLOW_NO_ACCESS = '1';
const found = await (await CL.onRequestGet({ request: new Request('https://x/api/admin/clicks?click=' + sub), env })).json();
ok(found.item_id === '7' && found.channel === 'telegram', 'admin: a sub-ID from a network report finds the click');
const byCh = await (await CL.onRequestGet({ request: new Request('https://x/api/admin/clicks?by=channel'), env })).json();
ok(byCh.some(x => x.value === 'telegram' && x.clicks === 1), 'admin: clicks by channel');
/* countries without crypto partner links */
sql.prepare("INSERT INTO sections (name, data) VALUES ('affp', ?1)").run(JSON.stringify({ bank: {}, exchanges: {}, converters: {}, _rules: { cryptoBlock: ['GB'] } }));
const goFrom = (cc, kind = 'exchange', id = '7') => GO.onRequestGet({ params: { kind, id }, request: { url: `https://www.finyway.com/go/${kind}/${id}?src=table`, headers: new Headers(), cf: { country: cc } }, env });
r = await goFrom('GB'); ok(r.headers.get('location') === 'https://ex.com' && sql.prepare('SELECT partner, network FROM clicks ORDER BY id DESC').get().network === 'geo-off', 'visitor from a listed country → plain website, no partner link (logged as geo-off)');
r = await goFrom('DE'); ok(/subId1=/.test(r.headers.get('location')), 'other countries keep the partner link');
/* blogger links */
sql.prepare("UPDATE sections SET data = ?1 WHERE name = 'affp'").run(JSON.stringify({ bank: {}, exchanges: {}, converters: {}, _rules: { cryptoBlock: [] }, _bloggers: [{ code: 'anna', name: 'Anna', active: true }, { code: 'old', name: 'Old', active: false }] }));
const R = await import('../functions/r/[code].js'), rr = (code, qs = '') => R.onRequestGet({ params: { code }, request: new Request(`https://www.finyway.com/r/${code}${qs}`), env });
ok((await rr('anna')).headers.get('location') === '/en?ch=b-anna', 'blogger link → home page with the blogger channel');
ok((await rr('anna', '?to=/ru/bank-rating/2/overview')).headers.get('location') === '/ru/bank-rating/2/overview?ch=b-anna', 'blogger link to a chosen page');
ok((await rr('anna', '?to=https://evil.example')).headers.get('location') === '/en?ch=b-anna' && (await rr('old')).headers.get('location') === '/en' && (await rr('nobody')).headers.get('location') === '/en', 'only site pages; switched-off or unknown blogger → no channel');
r = await go('exchange', '7', '?src=profile&ch=b-anna', 'https://www.finyway.com/en/crypto-exchanges/7/overview');
ok(/^profile_en_banna_[a-z0-9]{10}$/.test(new URL(r.headers.get('location')).searchParams.get('subId1')) && sql.prepare('SELECT channel FROM clicks ORDER BY id DESC').get().channel === 'b-anna', 'the blogger shows up in the click and in the network sub-ID');
if (fail){ console.log(fail + ' FAILED'); process.exit(1); }
