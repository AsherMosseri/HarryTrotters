// What the first-open checks share (check-first-open.mjs): the real app built
// for production against the emulators, served the way the live site serves it
// (gzip, hashed files that are gone after a deploy, sw.js), over a network as
// slow as one bar, with a recorder that writes down what was on the screen
// and when. Nothing outside this computer is ever reached.
import { createServer } from 'node:http';
import { connect, createServer as tcpServer } from 'node:net';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const require = createRequire(import.meta.url);
export function playwright() {
  for (const paths of [null, ['/opt/node-tools/node_modules'], ['/usr/local/lib/node_modules']]) {
    try {
      return require(paths ? require.resolve('playwright', { paths }) : 'playwright');
    } catch {
      /* next */
    }
  }
  throw new Error('Playwright is needed (npm i -g playwright, or /opt/node-tools)');
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
// The live site: whatever folder was deployed last. Files of an older build are gone (404).
export async function site(dir) {
  let root = dir;
  const zipped = new Map();
  const hits = [];
  // hold: the page itself comes this late. under: the folder the app is in on
  // the live address. over: { 'index.html': dir } a file still served from an
  // older deploy. slow(rel): waits before that file.
  const at = { hold: 0, under: '/', over: {}, slow: null };
  const server = createServer(async (req, res) => {
    const whole = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!whole.startsWith(at.under)) return void res.writeHead(404).end('not found');
    const path = `/${whole.slice(at.under.length)}`;
    const rel = path.endsWith('/') ? `${path}index.html`.slice(1) : path.slice(1);
    const from = at.over[rel] || root;
    const file = join(from, rel);
    hits.push(path);
    if (path === '/' && at.hold) await sleep(at.hold);
    await at.slow?.(rel);
    if (!file.startsWith(from) || !existsSync(file) || statSync(file).isDirectory()) return void res.writeHead(404).end('not found');
    if (!zipped.has(file)) zipped.set(file, /\.(html|js|css|json|webmanifest|svg)$/.test(file) ? gzipSync(readFileSync(file)) : readFileSync(file));
    const gz = /\.(html|js|css|json|webmanifest|svg)$/.test(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600', ...(gz && { 'content-encoding': 'gzip' }) });
    res.end(zipped.get(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return Object.assign(at, { port: server.address().port, hits, deploy: (d) => (root = d), close: () => server.close() });
}

// A slow network in front of a port: every byte waits its turn on one shared
// line (kbps), and half the round trip each way. down: nothing gets through.
export class SlowNet {
  constructor() {
    this.kbps = 0; // 0: as fast as it goes
    this.rtt = 0;
    this.down = false;
    this.free = 0; // when the line is next free
    this.socks = new Set();
    this.servers = [];
  }
  set({ kbps = 0, rtt = 0 } = {}) {
    Object.assign(this, { kbps, rtt });
    this.free = 0;
  }
  offline(on) {
    this.down = on;
    if (on) for (const s of this.socks) s.destroy();
  }
  // host:port, slowed. Listens on `listen` (any free port when 0).
  async front(port, listen = 0, host = '127.0.0.1') {
    const server = tcpServer((a) => {
      if (this.down) return a.destroy();
      const b = connect(port, host);
      const pipe = (from, to, metered) => {
        let last = 0;
        from.on('data', (d) => {
          const now = Date.now();
          let at = now;
          if (metered && this.kbps) {
            this.free = Math.max(this.free, now) + (d.length * 8) / this.kbps;
            at = this.free;
          }
          at = Math.max(at + this.rtt / 2, last);
          last = at;
          if (at - now > 3000) from.pause(), setTimeout(() => from.resume(), at - now - 1500);
          setTimeout(() => !to.destroyed && to.write(d), at - now);
        });
        from.on('close', () => setTimeout(() => to.destroy(), Math.max(0, last - Date.now()) + 5));
        from.on('error', () => to.destroy());
      };
      // The connection itself takes a round trip (and one more for TLS on the live site).
      a.pause();
      setTimeout(() => a.resume(), this.rtt * 1.5);
      for (const s of [a, b]) {
        s.setNoDelay(true);
        this.socks.add(s);
        s.on('close', () => this.socks.delete(s));
      }
      pipe(a, b, false);
      pipe(b, a, true);
    });
    await new Promise((r) => server.listen(listen, '127.0.0.1', r));
    this.servers.push(server);
    return server.address().port;
  }
  close() {
    this.offline(true);
    this.servers.forEach((s) => s.close());
  }
}

// Runs in the page before anything else: what's on the screen, every frame,
// written down when it changes. window.__log(entry) is the check's.
export function recorder() {
  if (window.top !== window) return;
  const t0 = performance.timeOrigin;
  const say = (what, more = '') => window.__log?.({ at: t0 + performance.now(), what, more: String(more) });
  let was = '';
  const seen = () => {
    const shows = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    const splash = document.querySelector('#splash, .splash');
    const app = document.querySelector('.app');
    const today = document.querySelector('.content.today, .today-head, .t4');
    const text = (app?.innerText || '').replace(/\s+/g, ' ');
    const up = shows(splash) && !splash.closest('.leaving, [data-gone]');
    const card = document.querySelector('.gate .gate-card');
    if (up) return `loading screen: ${document.querySelector('.splash-step')?.textContent || splash.innerText.replace(/\s+/g, ' ').slice(0, 60)}`;
    if (!app) return card ? `card: ${card.innerText.replace(/\s+/g, ' ').slice(0, 80)}` : 'blank';
    if (/Loading…/.test(document.querySelector('.content')?.innerText || '') && !today) return 'app: Loading…';
    const head = document.querySelector('.phone-top .avatar, .sidebar .avatar, .sb-foot .avatar');
    const facts = [
      head ? (head.tagName === 'IMG' ? (/svg/.test(head.style.background) ? 'INITIALS (photo on its way)' : head.complete && head.naturalWidth ? 'photo' : 'plain circle (photo on its way)') : head.textContent.trim() ? 'INITIALS' : 'plain circle') : 'no picture',
      /Adopt a pet/i.test(text) ? 'ADOPT A PET' : /Biscuit/i.test(text) ? 'pet' : 'no pet line',
      /Nothing needs you|Nothing on your plate|all caught up/i.test(text) ? 'NOTHING NEEDS YOU' : '',
      /Charge the spare battery/.test(text) ? 'task' : 'no task',
    ];
    return `app: ${facts.filter(Boolean).join(', ')}`;
  };
  const look = () => {
    if (document.body) {
      const now = seen();
      if (now !== was) say(now), (was = now);
    }
    requestAnimationFrame(look);
  };
  say('page starts', location.search);
  requestAnimationFrame(look);
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => say(`paint: ${e.name}`))).observe({ type: 'paint', buffered: true });
  } catch {
    /* no paint timing */
  }
}
