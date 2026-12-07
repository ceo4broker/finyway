// One-off: writes data/state.json from the data embedded in src/app.html (the prototype's data).
// After launch the admin (D1) is the source and the build reads STATE_URL instead.
import fs from 'node:fs'; import path from 'node:path';
import { openApp } from './render.mjs';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dom = await openApp(ROOT, null);
fs.mkdirSync(`${ROOT}/data`, { recursive: true });
fs.writeFileSync(`${ROOT}/data/state.json`, dom.window.eval('JSON.stringify(snapshot())'));
console.log('data/state.json written', fs.statSync(`${ROOT}/data/state.json`).size, 'bytes');
dom.window.close();
