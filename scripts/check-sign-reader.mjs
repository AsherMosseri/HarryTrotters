// How well the sign reader (src/components/scout/signRead.js) finds a team
// from a picture of its sign: makes up signs (fonts, colors, angles, slant,
// blur, shadows, busy pits around them), reads each one in a real browser, and
// counts the right guesses, the wrong "best guesses" and the ones it couldn't
// read. Needs the app running (npx vite --port 5680) and playwright.
//   node scripts/check-sign-reader.mjs --port 5680 [--n 60] [--seed 7] [--save folder] [--hard]
// Not part of npm test: it takes a few minutes, and a picture is never the
// same twice in real life. It fails under the rates at the bottom.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
function playwright() {
  for (const paths of [null, ['/opt/node-tools/node_modules'], ['/usr/local/lib/node_modules']]) {
    try {
      return require(paths ? require.resolve('playwright', { paths }) : 'playwright');
    } catch {
      /* next */
    }
  }
  throw new Error('Playwright is needed (npm i -g playwright, or /opt/node-tools)');
}

const arg = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const port = arg('port', 5680);
const N = Number(arg('n', 60));
const save = arg('save', '');
const TEAMS = [
  [7244, 'Out of the Box'], [9794, 'Cardboard Dynamics'], [14270, 'Red Hot Cobalt'], [11115, 'Plan B Robotics'], [20409, 'Loose Screws'], [5961, 'Bolt Bakery'], [24601, 'Night Shift'], [16236, 'Gear Goblins'],
  [18042, 'Torque of the Town'], [13380, 'Quantum Quokkas'], [21777, 'Steel Serpents'], [8812, 'The Overclockers'], [19265, 'Static Shock'], [12508, 'Iron Otters'], [15903, 'Rogue Rivets'], [17384, 'Cosmic Cogs'],
  [22190, 'Binary Bears'], [10631, 'Voltage Vikings'], [6547, 'Hex Nuts'], [23056, 'Duct Tape Dragons'], [14899, 'Pixel Pirates'], [11842, 'Falcon Forge'], [20713, 'Kinetic Krakens'], [9306, 'Lunar Lemurs'],
  [18575, 'Copper Coyotes'], [16630, 'Turbo Turtles'], [13021, 'Mecha Mules'], [25118, 'Solder Soldiers'], [7719, 'Clockwork Crew'], [21364, 'Ratchet Rebels'], [12277, 'Zero Gravity'], [19841, 'Atomic Alpacas'],
].map(([number, name]) => ({ number, name }));

const { chromium } = playwright();
const browser = await chromium.launch();
const page = await (await browser.newContext()).newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(`http://localhost:${port}/?demo`);
await page.evaluate(async (teams) => {
  const mod = await import('/src/components/scout/signRead.js');
  window.TEAMS = teams;
  window.rnd = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // One made-up photo of a sign.
  window.sign = (seed, hard) => {
    const r = window.rnd(seed);
    const pick = (l) => l[Math.floor(r() * l.length)];
    const team = pick(teams);
    const W = 1600;
    const H = 1200;
    const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const g = c.getContext('2d');
    // The pit behind it: bars, boxes, other writing.
    const bg = g.createLinearGradient(0, 0, W * r(), H);
    bg.addColorStop(0, `hsl(${r() * 360} 15% ${30 + r() * 40}%)`);
    bg.addColorStop(1, `hsl(${r() * 360} 15% ${20 + r() * 50}%)`);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `hsl(${r() * 360} ${r() * 60}% ${15 + r() * 70}% / ${0.3 + r() * 0.6})`;
      g.save();
      g.translate(r() * W, r() * H);
      g.rotate((r() - 0.5) * 0.6);
      g.fillRect(0, 0, 20 + r() * 320, 10 + r() * 200);
      g.restore();
    }
    for (let i = 0; i < (hard ? 7 : 3); i++) {
      g.fillStyle = r() > 0.5 ? '#eee' : '#222';
      g.font = `${18 + r() * 26}px sans-serif`;
      g.fillText(pick(['TOOLS', 'DANGER', 'No food here', 'batteries', '18 in', 'PIT 24', 'safety glasses', '2026', 'Hex 5.5']), r() * W, r() * H);
    }
    // The sign.
    const sw = 760 + r() * 480;
    const sh = sw * (0.34 + r() * 0.34);
    const s = Object.assign(document.createElement('canvas'), { width: sw, height: sh });
    const t = s.getContext('2d');
    const [paper, ink] = pick([['#fff', '#111'], ['#fff', '#b3141c'], ['#fff', '#123a8c'], ['#14284b', '#fff'], ['#111', '#ffd21f'], ['#b3141c', '#fff'], ['#ffd21f', '#111'], ['#0c6b3a', '#fff'], ['#5b21b6', '#fff'], ['#f3ead7', '#3a2a1a'], ['#ff7a1a', '#fff'], ['#dfe8f5', '#17325c']]);
    t.fillStyle = paper;
    t.fillRect(0, 0, sw, sh);
    if (r() > 0.6) {
      t.strokeStyle = ink;
      t.lineWidth = 10;
      t.strokeRect(12, 12, sw - 24, sh - 24);
    }
    if (r() > 0.55) {
      t.fillStyle = `hsl(${r() * 360} 60% 50%)`;
      t.beginPath();
      t.arc(sw * (r() > 0.5 ? 0.1 : 0.9), sh * 0.5, sh * 0.13, 0, 7);
      t.fill();
    }
    const font = pick(['DejaVu Sans', 'Liberation Sans', 'DejaVu Serif', 'Liberation Serif', 'DejaVu Sans Mono', 'Liberation Sans Narrow', 'Liberation Mono', 'Inter', 'Inter Display', 'Caladea', 'JetBrains Mono', 'FreeSans', 'sans-serif']);
    const weight = pick(['700', '700', '900', '400']);
    t.fillStyle = ink;
    t.textAlign = 'center';
    t.textBaseline = 'middle';
    const write = (text, y, size, room = 0.76) => {
      t.font = `${weight} ${size}px "${font}"`;
      const m = t.measureText(text).width;
      if (m > sw * room) t.font = `${weight} ${(size * sw * room) / m}px "${font}"`;
      t.fillText(text, sw / 2, y);
    };
    const style = pick(['number', 'number', 'both', 'both', 'both', 'name', 'only', 'wrap', 'nameonly']);
    const no = pick([String(team.number), String(team.number), `#${team.number}`, `Team ${team.number}`, `FTC ${team.number}`]);
    const name = r() > 0.5 ? team.name.toUpperCase() : team.name;
    if (style === 'number') {
      write(no, sh * 0.4, sh * 0.5);
      write(name, sh * 0.8, sh * 0.17);
    } else if (style === 'both') {
      write(no, sh * 0.34, sh * 0.34);
      write(name, sh * 0.7, sh * 0.25);
    } else if (style === 'name') {
      write(name, sh * 0.36, sh * 0.36);
      write(no, sh * 0.76, sh * 0.22);
    } else if (style === 'only') write(String(team.number), sh * 0.5, sh * 0.62);
    else if (style === 'nameonly') write(name, sh * 0.5, sh * 0.4);
    else {
      const w = name.split(' ');
      const half = Math.ceil(w.length / 2);
      write(w.slice(0, half).join(' '), sh * 0.22, sh * 0.24);
      write(w.slice(half).join(' '), sh * 0.48, sh * 0.24);
      write(no, sh * 0.8, sh * 0.22);
    }
    // Onto the picture: turned, seen from the side (each strip a bit smaller), out of focus.
    const turn = ((r() * 2 - 1) * 20 * Math.PI) / 180;
    const side = (r() * 2 - 1) * (hard ? 0.34 : 0.2);
    const blur = r() * (hard ? 4 : 2.2);
    g.save();
    g.translate(W * (0.44 + r() * 0.12), H * (0.42 + r() * 0.16));
    g.rotate(turn);
    const size = 0.72 + r() * 0.45;
    g.scale(size * (1 - Math.abs(side) * 0.5), size);
    g.filter = `blur(${blur}px)`;
    const flat = Object.assign(document.createElement('canvas'), { width: sw, height: sh * 1.3 });
    const f = flat.getContext('2d');
    for (let x = 0; x < sw; x += 2) {
      const k = 1 + side * (x / sw - 0.5);
      f.drawImage(s, x, 0, 2, sh, x, sh * 0.65 - (sh * k) / 2, 2.6, sh * k);
    }
    g.drawImage(flat, -sw / 2, -sh * 0.65);
    g.restore();
    // A shadow over part of it, and the camera's noise.
    const a = r() * 6.28;
    const shade = g.createLinearGradient(W / 2 - Math.cos(a) * 500, H / 2 - Math.sin(a) * 500, W / 2 + Math.cos(a) * 500, H / 2 + Math.sin(a) * 500);
    shade.addColorStop(0, 'rgb(0 0 0 / 0)');
    shade.addColorStop(0.5, `rgb(0 0 0 / ${r() * (hard ? 0.6 : 0.4)})`);
    shade.addColorStop(1, `rgb(0 0 0 / ${r() * (hard ? 0.7 : 0.5)})`);
    g.fillStyle = shade;
    g.fillRect(0, 0, W, H);
    const d = g.getImageData(0, 0, W, H);
    const grain = r() * (hard ? 46 : 26);
    for (let i = 0; i < d.data.length; i += 4) {
      const e = (r() - 0.5) * grain;
      d.data[i] += e;
      d.data[i + 1] += e;
      d.data[i + 2] += e;
    }
    g.putImageData(d, 0, 0);
    return { c, team: team.number, about: `${style} "${no}" "${name}" ${font} ${weight} ${ink} on ${paper}, turned ${Math.round((turn * 180) / Math.PI)}, side ${side.toFixed(2)}, blur ${blur.toFixed(1)}` };
  };
  window.one = async (seed, hard, shot) => {
    const { c, team, about } = window.sign(seed, hard);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8));
    const reads = [];
    const t = performance.now();
    const found = await mod.readSign(blob, window.TEAMS, { reads });
    const small = shot ? await new Promise((ok) => c.toBlob((b) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }, 'image/jpeg', 0.7)) : '';
    return { team, about, ms: Math.round(performance.now() - t), found: found.map((f) => [f.team.number, f.score]), reads: reads.slice(0, 14), small };
  };
}, TEAMS);

if (save) mkdirSync(save, { recursive: true });
const seed0 = Number(arg('seed', 7));
const hard = process.argv.includes('--hard');
let [first, top3, wrong, sureWrong, none] = [0, 0, 0, 0, 0];
const times = [];
for (let i = 0; i < N; i++) {
  const x = await page.evaluate(([s, h, shot]) => window.one(s, h, shot), [seed0 * 1000 + i, hard, !!save]);
  times.push(x.ms);
  const at = x.found.findIndex(([n]) => n === x.team);
  if (at === 0) first++;
  if (at >= 0 && at < 4) top3++;
  if (!x.found.length) none++;
  else if (at !== 0) {
    wrong++;
    if (x.found[0][1] >= 60) sureWrong++;
  }
  if (at !== 0 || process.argv.includes('--all')) console.log(`${i} ${at === 0 ? 'ok   ' : at > 0 ? 'LATER' : x.found.length ? 'WRONG' : 'NONE '} ${x.team} → ${x.found.map((f) => f.join(':')).join(' ') || 'nothing'}  ${x.ms} ms  ${x.about}\n      ${x.reads.map((r) => `${r.text.replace(/\n/g, ' / ').slice(0, 40)} (${Math.round(r.sure * 100)})`).join(' | ').slice(0, 400)}`);
  if (save) writeFileSync(`${save}/${i}-${at === 0 ? 'ok' : 'miss'}-${x.team}.jpg`, Buffer.from(x.small.split(',')[1], 'base64'));
}
await browser.close();
times.sort((a, b) => a - b);
const pct = (n) => `${Math.round((100 * n) / N)}%`;
console.log(`${N} signs${hard ? ' (hard)' : ''}: best guess right ${first} (${pct(first)}), among the guesses ${top3} (${pct(top3)}), nothing found ${none} (${pct(none)}), best guess wrong ${wrong} (${pct(wrong)}, ${sureWrong} of them with a high score). Time: middle ${times[N >> 1]} ms, slowest ${times[N - 1]} ms.`);
const ok = hard ? first / N >= 0.5 : first / N >= 0.8 && wrong / N <= 0.08;
console.log(ok ? 'ok' : 'NOT good enough');
process.exit(ok ? 0 : 1);
