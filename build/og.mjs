// Social share images (1200×630 PNG) drawn at build time with resvg and the bundled Poppins font.
import { Resvg } from '@resvg/resvg-js';
import path from 'node:path';
const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'fonts');
const FONTS = [`${DIR}/Poppins-Bold.ttf`, `${DIR}/Poppins-Medium.ttf`];
const x = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function wrap(text, max, lines){ const words = String(text).split(/\s+/), out = []; let cur = '';
  for (const w of words){ if ((cur + ' ' + w).trim().length > max){ if (cur) out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); if (out.length === lines) break; }
  if (out.length < lines && cur) out.push(cur); if (out.length === lines && words.join(' ').length > out.join(' ').length) out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…'; return out; }
export function ogPng({ title, sub, rating }){
  const t = wrap(title, 26, 2), s = wrap(sub || '', 60, 2), big = t.length === 1 ? 78 : 66;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E3F6F3"/><stop offset="1" stop-color="#F7FBFA"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#g)"/><circle cx="1120" cy="70" r="230" fill="#0F766F" opacity=".07"/>
  <text x="72" y="104" font-family="Poppins" font-weight="700" font-size="34" fill="#0F766F" letter-spacing="2">FINYWAY</text>
  ${t.map((l, i) => `<text x="72" y="${250 + i * (big + 10)}" font-family="Poppins" font-weight="700" font-size="${big}" fill="#0B1F1E">${x(l)}</text>`).join('')}
  ${s.map((l, i) => `<text x="72" y="${250 + t.length * (big + 10) + 30 + i * 40}" font-family="Poppins" font-weight="500" font-size="30" fill="#4B5F5D">${x(l)}</text>`).join('')}
  ${rating ? `<rect x="72" y="500" width="300" height="72" rx="36" fill="#0F766F"/><path transform="translate(112 518) scale(1.5)" fill="#fff" d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/><text x="236" y="548" text-anchor="middle" font-family="Poppins" font-weight="700" font-size="34" fill="#fff">${x(rating)} / 5</text>` : ''}
  <text x="${rating ? 400 : 72}" y="548" font-family="Poppins" font-weight="500" font-size="26" fill="#4B5F5D">Independent rating · finyway.com</text></svg>`;
  return new Resvg(svg, { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'Poppins' } }).render().asPng();
}
