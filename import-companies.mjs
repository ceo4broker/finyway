// Adds or updates Banks & Fintechs profiles from data/companies/*.json (one file per company) in data/state.json.
// A file with "id" updates that company; without it the company is matched by name + country, or added with a new id.
// Values of the list fields are checked against those already used on the site, so filters keep working.
// Usage: node build/import-companies.mjs && npm run seed
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const STATE = `${ROOT}/data/state.json`, DIR = `${ROOT}/data/companies`;
const s = JSON.parse(fs.readFileSync(STATE, 'utf8'));
const ALLOWED = {
  seg: ['Individuals', 'Legal Entities'],
  ctype: ['Bank', 'Digital Bank', 'PSP', 'EMI', 'Digital Wallet', 'Payment Gateway', 'Card Issuer Processor', 'PI', 'Lending Platform', 'Open Banking Provider', 'Crypto Infrastructure', 'BaaS Provider', 'White-label BaaS Platform', 'Payment Processor', 'RegTech', 'Card Network'],
  focus: [...new Set(s.banks.flatMap(b => b.focus || []))],
  license: [...new Set(s.banks.map(b => b.license).filter(Boolean))],
  comm: ['Low', 'Medium-Low', 'Medium-High', 'High', null]
};
const DET_ALLOWED = {
  transfers: ['ACH Transfers', 'CHAPS Transfers', 'EFT Transfers', 'Faster Payments', 'SEPA / SEPA Instant', 'SEPA', 'SWIFT', 'Pix', 'SPEI', 'UPI', 'IMPS / NEFT', 'QRIS', 'BI-FAST', 'QR Ph', 'InstaPay', 'PESONet', 'PromptPay', 'PayNow', 'FAST (Singapore)', 'DuitNow', 'NIP (Nigeria)', 'M-Pesa', 'BLIK', 'PSE', 'Bre-B', 'Interac e-Transfer', 'NPP / PayID', 'FedNow', 'RTP', 'Fedwire', 'Bacs', 'FPS (Hong Kong)', 'CNAPS', 'Zengin', 'Swish', 'FAST (Turkey)', 'Aani', 'sarie', 'Raast', 'PayShap', 'Interbank Mobile Payments (Kazakhstan)'],
  cards: ['Alipay', 'American Express', 'Discover Financial Services', 'Japan Credit Bureau', 'Mastercard', 'Rupay', 'UnionPay', 'Visa'],
  features: ['ATM support', 'Acquiring bank', 'Cryptocurrency exchange', 'Cryptopayments', 'Currency exchange', 'Expense Management Tools', 'International Transfers', 'Overdrafts', 'Personal Manager'],
  mobile: ['iOS', 'Android', 'Web', 'Api'],
  products: ['CBDC', 'Loans - Car loans', 'Loans - Consumer loans', 'Loans - Microloans', 'Loans - Mortgage loans', 'Loans - Student loans', 'Payment Cards - CashbackCard', 'Payment Cards - Crypto', 'Payment Cards - Prepaid', 'Payment Cards - Travel', 'Time Deposits', 'Trading accounts'],
  auth: ['ACPR', 'AFE', 'AMF', 'ASIC', 'BaFin', 'CFTC', 'CONSOB', 'CySEC', 'FCA', 'FINMA', 'FINRA', 'FSA', 'FSCA', 'FSMA', 'HKMA', 'IFSC', 'MAS', 'MFSA', 'NFA', 'SEC', 'SFC'],
  aml: ['Low', 'Medium-Low', 'Medium-High', 'High'], risk: ['Low risk', 'Medium risk', 'High risk'],
  na: ['Authorities', 'Regulators', 'Card Networks / Card Schemes', 'International Transfers', 'Account Currency', 'Products', 'Mobile App', 'Features', 'Crypto-Friendly', 'Commissions', 'AML Tolerance', 'Risk']
};
const problems = [], key = b => `${b.name.toLowerCase()}|${b.country}`;
const byKey = new Map(s.banks.map(b => [key(b), b]));
let nextId = Math.max(...s.banks.map(b => b.id)) + 1, added = 0, updated = 0;
s.affp = s.affp || {}; s.affp.bank = s.affp.bank || {};
for (const f of fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort()){
  const c = JSON.parse(fs.readFileSync(`${DIR}/${f}`, 'utf8'));
  for (const k of ['seg', 'ctype', 'focus']) (c[k] || []).forEach(v => { if (!ALLOWED[k].includes(v)) problems.push(`${f}: ${k} "${v}" is not used on the site`); });
  if (c.license && !ALLOWED.license.includes(c.license)) problems.push(`${f}: license "${c.license}" is not used on the site`);
  if (!ALLOWED.comm.includes(c.comm ?? null)) problems.push(`${f}: comm "${c.comm}"`);
  if (!c.refs || c.refs.length < 2) problems.push(`${f}: fewer than two sources`);
  const dd = c.detail || {};
  for (const [k, list] of Object.entries(DET_ALLOWED)){ const v = dd[k]; if (v == null) continue; (Array.isArray(v) ? v : [v]).forEach(x => { if (!list.includes(x)) problems.push(`${f}: detail.${k} "${x}" is not an allowed value`); }); }
  let b = c.id != null ? s.banks.find(x => x.id === c.id) : byKey.get(key(c));
  const fields = { name: c.name, country: c.country, seg: c.seg || [], focus: c.focus || [], ctype: c.ctype || [], license: c.license || '', cur: c.cur || [], comm: c.comm ?? null, crypto: c.crypto ?? null, ...(c.multi != null ? { multi: c.multi } : {}) };
  if (b){ Object.assign(b, fields); updated++; }
  else { b = { id: nextId++, logo: '', rating: 0, attrs: {}, ratingBase: 0, ...fields }; s.banks.push(b); byKey.set(key(b), b); added++; }
  const d = s.detail[String(b.id)] = { ...(s.detail[String(b.id)] || {}), ...c.detail };
  d.refs = c.refs || []; d.src = 'sourced'; d.updated = new Date(c.checked || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (c.affp) s.affp.bank[String(b.id)] = c.affp;
}
fs.writeFileSync(STATE, JSON.stringify(s));
console.log(`companies: ${added} added, ${updated} updated, ${s.banks.length} in total`);
if (problems.length){ console.log('check:\n  ' + problems.join('\n  ')); }
