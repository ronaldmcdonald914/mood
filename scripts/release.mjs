// Setzt eine neue Versionsnummer in index.html und in alle Importe unter js/.
// Damit lädt jedes Gerät nach einem Update garantiert alle Dateien neu
// (GitHub Pages lässt Browser Dateien bis zu 10 Minuten zwischenspeichern).
//
// Aufruf:  node scripts/release.mjs            -> Version aus Datum und laufender Nummer
//          node scripts/release.mjs 20270101-1 -> bestimmte Version
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const html = join(root, 'index.html');
let index = readFileSync(html, 'utf8');

let version = process.argv[2];
if (!version) {
  const d = new Date(), day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const cur = (index.match(/\?v=(\d{8})-(\d+)/) || []);
  version = `${day}-${cur[1] === day ? +cur[2] + 1 : 1}`;
}

index = index.replace(/\?v=[\w-]+/g, `?v=${version}`);
writeFileSync(html, index);

const files = [];
(function walk(dir) { for (const f of readdirSync(dir)) { const p = join(dir, f); statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') && files.push(p); } })(join(root, 'js'));
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  const out = src.replace(/(from\s+'\.{1,2}\/[^'?]+\.js)(\?v=[\w-]+)?'/g, `$1?v=${version}'`)
                 .replace(/(import\s+'\.{1,2}\/[^'?]+\.js)(\?v=[\w-]+)?'/g, `$1?v=${version}'`);
  if (out !== src) writeFileSync(f, out);
}
console.log('Version', version, '–', files.length, 'JS-Dateien');
