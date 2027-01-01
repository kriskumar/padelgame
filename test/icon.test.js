import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8');
const pngSize = file => { const b = readFileSync(file); assert.equal(b.toString('latin1', 1, 4), 'PNG'); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };

test('the iPhone home screen gets an icon and a short name', () => {
  const icon = html.match(/<link rel="apple-touch-icon" href="([^"?]+)\?v=\d+">/)?.[1];
  assert.ok(icon, 'no versioned apple-touch-icon link');
  assert.equal(pngSize(icon), '180x180');
  assert.equal(readFileSync(icon)[25], 2, 'must be opaque, iPhones paint transparency black');
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="Vidrio Padel">/);
});
test('the web app manifest lists icons that exist at their stated size', () => {
  const file = html.match(/<link rel="manifest" href="([^"]+)">/)?.[1];
  assert.ok(file, 'no manifest link');
  const m = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.deepEqual(m.icons.map(i => i.sizes), ['192x192', '512x512']);
  for (const i of m.icons) assert.equal(pngSize(i.src), i.sizes);
});
