// BestChange: reads the public archive (zip), finds our swap services, keeps only directions (no rates).
import zlib from 'node:zlib';
import { unzip, directionsFor } from '../functions/_bestchange.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
/* a small zip like info.zip */
function makeZip(files){
  const parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)){
    const raw = Buffer.from(text, 'latin1'), data = zlib.deflateRawSync(raw), nm = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, data); central.push(ch, nm); off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
const files = {
  'bm_exch.dat': '101;E-obmen\n102;Prostocash\n103;OtherSwap\n',
  'bm_cycodes.dat': '10;BTC\n36;USDTTRC20\n42;SBERRUB\n43;CASHUSD\n44;XMR\n',
  'bm_rates.dat': '36;42;101;1;95.5;100000;0.0;0;100;500000;0\n10;36;101;1;97000;5000;0.0;0;50;20000;0\n42;36;102;98;1;1000;0;0;1000;100000;0\n36;43;102;1;0.99;1;0;0;100;10000;1\n44;10;102;1;0.003;1;0;0;1;10;0\n10;36;103;1;1;1;0;0;1;1;0\n',
  'other.dat': 'x'
};
const buf = makeZip(files), got = await unzip(buf, ['bm_rates.dat', 'bm_exch.dat', 'bm_cycodes.dat']);
ok(got['bm_exch.dat'].startsWith('101;E-obmen') && !got['other.dat'], 'zip read: only the needed files');
const res = directionsFor(got, [{ id: '23', name: 'E-obmen', site: '' }, { id: '22', name: 'Prostocash', site: 'https://prostocash.com' }]);
ok(res['23'] && res['23'].dirs.includes('Crypto → Fiat') && res['23'].dirs.includes('Crypto → Crypto') && res['23'].cnets.join() === 'BTC Bitcoin,USDT TRC-20' && res['23'].fiat.join() === 'RUB', 'E-obmen: directions, coin+network pairs, fiat');
ok(res['22'] && res['22'].dirs.includes('Fiat → Crypto') && res['22'].dirs.includes('Crypto → Cash') && res['22'].fiat.includes('USD') && res['22'].pairs === 3, 'Prostocash: cash directions; a coin we do not list (XMR) still counts as a direction');
ok(!res['103'] && !JSON.stringify(res).includes('95.5'), 'services we do not list are ignored; no rates are kept');
if (fail){ console.log(fail + ' FAILED'); process.exit(1); }
