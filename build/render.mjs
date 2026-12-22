// Loads src/app.html (the same code as the prototype) in a headless DOM, so pages can be rendered at build time.
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
export async function openApp(root, state, url = 'https://www.finyway.com/en', logoBases = null){
  let html = fs.readFileSync(`${root}/src/app.html`, 'utf8');
  if (logoBases) for (const [from, to] of Object.entries(logoBases)) html = html.split(from).join(to);
  const dom = new JSDOM(html, {
    url, runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w){
      w.__FW_PROD__ = 1;
      w.__FW_PRERENDER__ = 1;   // build time: the full state is already loaded, so profiles draw at once (no per-profile fetch)
      w.fetch = async (u) => /state\.json|\/data\/core\.json|\/api\/admin\/state/.test(String(u)) ? ({ ok: !!state, json: async () => state }) : ({ ok: false, status: 404, json: async () => ({}) });
      w.IntersectionObserver = class { observe(){} disconnect(){} };
      w.matchMedia = () => ({ matches: false, addListener(){}, removeListener(){} });
      w.scrollTo = () => {};
      w.CSS = w.CSS || {}; w.CSS.escape = w.CSS.escape || (s => String(s).replace(/["\\]/g, '\\$&'));
      w.alert = () => {}; w.confirm = () => true; w.prompt = () => null;
    }
  });
  await new Promise(r => setTimeout(r, 300));   // initial state fetch + first render
  return dom;
}
export const settle = () => new Promise(r => setTimeout(r, 20));
