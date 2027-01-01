import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { stamp } from '../scripts/stamp.js';

const html = readFileSync('index.html', 'utf8');

test('index.html carries the current version stamp (run "npm run stamp" if this fails)', () => {
  assert.equal(html, stamp(html));
});
test('every script and the stylesheet is versioned, so caches cannot mix old and new files', () => {
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const v = html.match(/src\/main\.js\?v=([0-9a-f]{10})"/)[1];
  for (const f of readdirSync('src')) if (f !== 'main.js') assert.equal(map[`./src/${f}`], `./src/${f}?v=${v}`, f);
  assert.ok(html.includes(`style.css?v=${v}"`));
  assert.ok(map.three && map.trystero);
});
