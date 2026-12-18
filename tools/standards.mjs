// Builds public/standards.json from an iReal Pro playlist export (the "Jazz 1460" .html):
// node tools/standards.mjs path/to/Jazz_1460.html
// Each entry: [title, composer, style, key, part] — `part` is the song as it is in the link, read when it is opened.
import fs from 'node:fs';
import { parseIRealPart } from '../src/ireal.js';

const html = fs.readFileSync(process.argv[2], 'utf8');
const link = (html.match(/irealb:\/\/[^"'<>\s]+/) || [])[0];
if (!link) throw new Error('no irealb:// link');
let body = link.slice('irealb://'.length);
body = decodeURIComponent(body);
const out = [];
for (const part of body.split('===')) {
  const s = parseIRealPart(part);
  if (!s) continue;
  out.push([s.title, s.composer, s.styleName, s.key, part]);
}
out.sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }));
fs.writeFileSync(new URL('../public/standards.json', import.meta.url), JSON.stringify(out));
console.log(out.length, 'standards');
