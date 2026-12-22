// The old address's "We moved" site (scripts/moved-site.mjs, deploy.yml MOVED):
// the page at the root, at next/ and as the 404 page, the kill switch off, and
// a version.json that open pages see as a plain update (new code and now, the
// same log), so they reload into the page.
//   node scripts/test-moved-site.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { movedSite } from './moved-site.mjs';

let passed = 0;
const ok = (cond, what) => {
  assert.ok(cond, what);
  passed++;
};

const dir = mkdtempSync(join(tmpdir(), 'moved-'));
const app = join(dir, 'dist');
const out = join(dir, 'pages');
const live = { version: 'rabc', code: 'abc123', log: 'L1', now: 'N1', plain: true, release: '4.0.0', changelog: [] };
mkdirSync(app);
writeFileSync(join(app, 'version.json'), JSON.stringify(live));
writeFileSync(join(app, 'icon-192.png'), 'png');
movedSite(app, out);

const page = readFileSync('moved/index.html', 'utf8');
for (const d of ['', 'next']) {
  const at = (f) => join(out, d, f);
  ok(readFileSync(at('index.html'), 'utf8') === page, `${d || 'root'}: the moved page`);
  ok(JSON.parse(readFileSync(at('offline.json'), 'utf8')).enabled === false, `${d || 'root'}: kill switch off`);
  const v = JSON.parse(readFileSync(at('version.json'), 'utf8'));
  ok(v.code !== live.code && v.version !== live.version, `${d || 'root'}: new code`);
  ok(v.now !== live.now && v.log === live.log, `${d || 'root'}: a plain update (same log, new now)`);
  ok(v.release === live.release, `${d || 'root'}: same release`);
  ok(existsSync(at('icon-192.png')), `${d || 'root'}: icon`);
}
ok(readFileSync(join(out, '404.html'), 'utf8') === page, 'old links: the moved page');
ok(!existsSync(join(out, 'sw.js')), 'no worker (the old one turns itself off)');

// The page itself: the new address, and the Home Screen steps.
ok(page.includes('https://harrytrotters.vercel.app'), 'points at the new address');
ok(/Add to Home Screen/.test(page), 'says how to add the new Home Screen app');
ok(!/github\.io/.test(page.replace(/<!--[\s\S]*?-->/g, '')), 'no old address shown');

console.log(`test-moved-site: ${passed} passed`);
