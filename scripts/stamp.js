// Puts a hash of the code into every file address in index.html, so browsers and CDNs never mix versions.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);

export function stamp(html) {
  const files = readdirSync(new URL('src/', root)).sort(), hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(new URL(`src/${f}`, root)));
  const v = hash.update(readFileSync(new URL('style.css', root))).digest('hex').slice(0, 10);
  return html
    .replace(/(<script type="importmap">)([\s\S]*?)(<\/script>)/, (_, open, json, close) => {
      const { three, trystero } = JSON.parse(json).imports, imports = { three, trystero };
      for (const f of files) if (f !== 'main.js') imports[`./src/${f}`] = `./src/${f}?v=${v}`;
      return `${open}${JSON.stringify({ imports }, null, 2)}${close}`;
    })
    .replace(/src\/main\.js(\?v=\w+)?"/, `src/main.js?v=${v}"`)
    .replace(/style\.css(\?v=\w+)?"/, `style.css?v=${v}"`);
}

if (process.argv[1]?.endsWith('scripts/stamp.js')) {
  const page = new URL('index.html', root);
  writeFileSync(page, stamp(readFileSync(page, 'utf8')));
}
