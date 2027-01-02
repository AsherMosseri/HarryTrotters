// The Scout page (4.0) when people slip, in a real browser with real touches:
// a double tap, two people on the same team, no Wi-Fi, the clock running out
// while the auto is drawn, a robot that isn't in the match, a phone on its
// side. What every screen looks like: check-scout.mjs.
//   npx vite --port 5681 --strictPort
//   node scripts/check-scout-slips.mjs --port 5681 [--only 'pit,sign'] [--shots folder] [--no-sign] [--size 320x640] [--dark]
import { mkdirSync } from 'node:fs';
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
const port = arg('port', 5681);
const only = arg('only', '').split(',').filter(Boolean);
const shots = arg('shots', '');
const noSign = process.argv.includes('--no-sign');
if (shots) mkdirSync(shots, { recursive: true });
const { chromium, devices } = playwright();
const iPhone = { ...devices['iPhone 13'], deviceScaleFactor: 2, viewport: { width: 390, height: 844 } };
const [sw, sh] = arg('size', '390x844').split('x').map(Number);
iPhone.viewport = { width: sw, height: sh };
if (process.argv.includes('--dark')) iPhone.colorScheme = 'dark';
const DB = 'ftc32313-demo-v14';
const now = new Date();
const newYear = String(now.getFullYear() + (now.getMonth() > 6 ? 1 : 0));
const SEEN = { 'new-year-seen:asher-mosseri': newYear, 'new-year-seen': newYear, 'welcome-seen-v1': 'true', 'seen-version': '"4.0.0"', 'seen-log-3.0': 'true', 'versions-renumbered': '1', 'v246-merged': '1', 'look-picker': JSON.stringify({ first: true, season: String(now.getFullYear() - (now.getMonth() < 6 ? 1 : 0)) }) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64');

let passed = 0;
let failed = 0;
const browser = await chromium.launch();
async function scene(name, fn, { store = {}, size = iPhone, sign = false } = {}) {
  if ((only.length && !only.some((o) => name.includes(o))) || (sign && noSign)) return;
  const ok = (x, what) => {
    if (x) passed++;
    else {
      failed++;
      console.log(`FAIL ${name}: ${what}`);
    }
  };
  const ctx = await browser.newContext(size);
  await ctx.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, { ...SEEN, ...store });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const at = async (sel, text) => {
    const r = await (text ? p.locator(sel, { hasText: text }) : p.locator(sel)).first().boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const finger = async (pt) => {
    await touch('touchStart', [pt]);
    await sleep(35);
    await touch('touchEnd', []);
  };
  const t = {
    ok, p, ctx, touch, at, finger, errors,
    // Two quick taps in the same place, the way a finger bounces.
    twice: async (sel, text, gap = 110) => {
      const pt = await at(sel, text);
      await finger(pt);
      await sleep(gap);
      await finger({ x: pt.x + 4, y: pt.y + 3 });
    },
    tap: (sel, text) => (text ? p.locator(sel, { hasText: text }) : p.locator(sel)).first().click(),
    has: (sel, text) => (text ? p.locator(sel, { hasText: text }) : p.locator(sel)).count(),
    db: () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB),
    // What's saved, changed while the app is closed: fn is the text of (d, a) => …
    change: (fn, a) =>
      p.evaluate(([k, f, x]) => {
        const d = JSON.parse(localStorage.getItem(k));
        new Function('d', 'a', f)(d, x);
        localStorage.setItem(k, JSON.stringify(d));
      }, [DB, fn, a]),
    // Somebody else saves while this page is open.
    other: (fn, a) =>
      p.evaluate(async ([f, x]) => {
        const m = await import('/src/data/demoStore.js');
        const store = m.demoStore || m.default || Object.values(m).find((v) => v?.subscribeScoutData);
        await new Function('store', 'a', `return (async () => { ${f} })()`)(store, x);
      }, [fn, a]),
    open: async (url = '?demo&open=view:scout') => {
      await p.goto(`http://localhost:${port}/${url}`);
      await p.locator('.sq-bot').first().waitFor({ timeout: 60000 });
      await sleep(1000);
    },
    pit: async () => {
      await p.locator('[data-tour=scout-tab-pit]').click();
      await p.locator('.sq-pit .sq-find input').waitFor();
      await sleep(600);
    },
    team: async (n) => {
      await p.locator('.sq-pit .sq-find input').fill(String(n));
      await p.locator(`.sq-found [data-team="${n}"]`).click();
      await p.locator('.sq-pitone').waitFor();
      await sleep(300);
    },
    shot: async (n) => shots && (await p.screenshot({ path: `${shots}/${n}.png` })),
  };
  try {
    await t.open();
    await fn(t);
    ok(!errors.length, `no errors on the page (${errors[0]})`);
  } catch (e) {
    ok(false, String(e.message).split('\n').slice(0, 3).join(' '));
    await t.shot(`FAILED-${name.replace(/\W+/g, '-')}`);
  }
  await ctx.close();
}
const pitsOf = async (t, team) => (await t.db()).scoutData.filter((x) => x.kind === 'pit' && x.team === team);
const EMMA = { by: 'Emma Novak', byUid: 'demo-emma-novak' };
const ROBOT = { id: 'x', path: 'scout/emma1', url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', thumbUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' };
const eventOf = (t, team) => t.db().then((d) => d.scoutTeams.find((x) => x.number === team)?.event);
const pic = (t, buffer = PNG) => t.p.locator('.sq-photos input[type=file]').last().setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer });
const offline = (t) => t.p.locator('button', { hasText: 'Pretend to be offline' }).click();
const online = (t) => t.p.evaluate(() => import('/src/connection.js').then((m) => m.simulateOffline(false)));
// The store behaves differently from here on: code is the text of (s) => …
const stub = (t, code) => t.p.evaluate((c) => import('/src/data/demoStore.js').then((m) => new Function('s', c)(m.demoStore)), code);
const DENY = "Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })";
// Photos still on the device.
const onDevice = (p) =>
  p.evaluate(
    () =>
      new Promise((yes) => {
        const r = indexedDB.open('scout-photos', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'key' });
        r.onsuccess = () => {
          r.result.transaction('photos').objectStore('photos').getAll().onsuccess = (e) => (r.result.close(), yes(e.target.result));
        };
      }),
  );
const photosOn = async (t, team) => (await pitsOf(t, team)).flatMap((x) => x.d.photos || []).length;
const MINE = { by: 'Asher Mosseri', byUid: 'an-older-sign-in' };
const addPit = async (t, x) => {
  await t.change('d.scoutData.push({ kind: "pit", team: 5961, event: a.event, at: Date.now() - 1000, ...a.x })', { event: await eventOf(t, 5961), x });
  await t.open();
};
const deleted = (t) => t.p.evaluate(() => globalThis.__scoutPhotosDeleted || []);

/* ---------- pits: nobody's answers are written over ---------- */
await scene('1 pit: a leftover draft', async (t) => {
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await t.tap('.sq-flow .sq-back');
  await sleep(300);
  await t.change('d.scoutData.push({ ...a.who, id: "emmaPit", kind: "pit", team: 5961, event: a.event, at: Date.now(), d: { drivetrain: "Mecanum", parksAtEnd: true, extraNotes: "Intake jams", photos: [a.photo] } })', { who: EMMA, event: await eventOf(t, 5961), photo: ROBOT });
  await t.open();
  await t.pit();
  await t.team(5961);
  t.ok(await t.has('.sq-note-box', 'Emma saved this team'), 'says Emma saved it too');
  await t.shot('pit-two-people');
  await t.tap('.sq-save');
  await sleep(400);
  const pits = await pitsOf(t, 5961);
  const hers = pits.find((x) => x.id === 'emmaPit');
  t.ok(hers?.d.drivetrain === 'Mecanum' && hers.d.extraNotes === 'Intake jams' && hers.d.photos?.length === 1, `Emma’s is as she left it (${JSON.stringify(hers?.d)?.slice(0, 120)})`);
  t.ok(pits.length === 2 && pits.some((x) => x.d.drivetrain === 'Tank' && x.by === 'Asher Mosseri'), 'yours is next to it');
  t.ok(await t.has('.sq-saved', 'kept next to theirs'), 'and it says so after');
  t.ok(!(await deleted(t)).length, 'no photo was deleted');
  await t.shot('pit-two-people-saved');
});
await scene('1 pit: a form that was open', async (t) => {
  await t.pit();
  const event = await eventOf(t, 24601);
  await t.team(24601);
  const before = (await pitsOf(t, 24601)).find((x) => x.event === event);
  await t.tap('.sq-opt', 'Swerve');
  await t.other('const was = a.was; await (store.saveScoutPit ? store.saveScoutPit(was.id, { team: was.team, event: was.event, d: { ...was.d, extraNotes: "Now with a new arm" }, prev: was }, { name: was.by, uid: was.byUid }) : store.updateScoutPit(was.id, { set: { extraNotes: "Now with a new arm" } }));', { was: before });
  await sleep(300);
  t.ok(await t.has('.sq-opt.on', 'Swerve'), 'what you had stays in the form');
  await t.tap('.sq-save');
  await sleep(400);
  const pits = (await pitsOf(t, 24601)).filter((x) => x.event === event);
  t.ok(pits.find((x) => x.id === before.id)?.d.extraNotes === 'Now with a new arm' && pits.find((x) => x.id === before.id)?.d.drivetrain === 'Mecanum', 'the changed one is not written over');
  t.ok(pits.length === 2, 'yours is its own');
  // Nobody in between: it's simply changed.
  const was = (await pitsOf(t, 16236))[0];
  await t.team(16236);
  await t.tap('.sq-opt', 'Swerve');
  await t.tap('.sq-save');
  await sleep(300);
  const after = await pitsOf(t, 16236);
  t.ok(after.length === 1 && after[0].id === was.id && after[0].by === was.by && after[0].d.drivetrain === 'Swerve' && after[0].d.extraNotes === was.d.extraNotes, 'with nobody in between it is changed in place');
});
await scene('1 pit: only photos you took out', async (t) => {
  await t.pit();
  await t.team(24601);
  await t.tap('[aria-label="Take this photo out"]');
  const mine = (await pitsOf(t, 24601)).find((x) => x.d.photos?.length).d.photos[0].path;
  t.ok(!(await deleted(t)).length, 'not before it is saved');
  await t.tap('.sq-save');
  await sleep(400);
  const gone = await deleted(t);
  t.ok(gone.length === 1 && gone[0] === mine, `the one taken out is deleted (${gone})`);
});
await scene('8 pit: a photo two of them use', async (t) => {
  const event = await eventOf(t, 5961);
  await t.change('for (const id of ["one", "two"]) d.scoutData.push({ ...a.who, id, kind: "pit", team: 5961, event: a.event, at: Date.now() - 1000, d: { drivetrain: "Tank", photos: [a.photo] } })', { who: EMMA, event, photo: ROBOT });
  await t.open();
  await t.tap('[data-tour=scout-tab-teams]');
  await t.p.locator('.sq-find-box input').fill('5961');
  await t.tap('.sc-team');
  const del = async () => {
    await t.tap('[aria-label="Delete this pit scout"]');
    await sleep(200);
    await t.shot('pit-delete');
    await t.p.locator('[role=alertdialog] .btn, [role=dialog] .btn', { hasText: 'Delete' }).last().click();
    await sleep(300);
  };
  await del();
  t.ok((await pitsOf(t, 5961)).length === 1, 'one is deleted');
  t.ok(!(await deleted(t)).length, 'the photo stays for the other');
  await del();
  t.ok(String(await deleted(t)) === ROBOT.path, 'it goes with the last one');
});
await scene('9 pit: a slow photo', async (t) => {
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await t.p.locator('.sq-photos input[type=file]').last().setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: PNG });
  await t.p.locator('.sq-photo').first().waitFor();
  await sleep(500);
  await t.shot('pit-photo-uploading');
  t.ok(await t.p.locator('.sq-save').isEnabled(), 'Save works while it uploads');
  await t.tap('.sq-save');
  await t.p.locator('.sq-saved', { hasText: 'Saved 5961' }).waitFor();
  t.ok((await pitsOf(t, 5961))[0]?.d.drivetrain === 'Tank', 'the answers are saved at once');
  await sleep(1900);
  t.ok(await t.has('.sq-upline', 'uploading'), 'a plain line says it is on its way');
  await t.shot('pit-photo-waiting');
  await sleep(6500);
  t.ok((await pitsOf(t, 5961))[0]?.d.photos?.length === 1, 'then it is with their pit scout');
  t.ok(!(await t.has('.sq-upline')), 'and the line is gone');
}, { store: { 'demo-upload-lag': '8000' } });
await scene('9 pit: a photo with no Wi-Fi', async (t) => {
  await t.p.locator('button', { hasText: 'Pretend to be offline' }).click();
  await sleep(300);
  await t.pit();
  await t.team(5961);
  await t.p.locator('.sq-photos input[type=file]').last().setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: PNG });
  await sleep(900);
  t.ok(await t.has('.sq-photo img'), 'it shows, kept on the device');
  await t.shot('pit-photo-offline');
  await t.tap('.sq-opt', 'Tank');
  await t.tap('.sq-save');
  await sleep(2000);
  t.ok(await t.has('.sq-upline', 'waiting for Wi-Fi'), 'says it is waiting');
  await t.shot('pit-photo-offline-saved');
  // The app closes and opens again, somewhere else than Scout, with Wi-Fi.
  await t.p.goto(`http://localhost:${port}/?demo&open=view:today`);
  await t.p.locator('.app').waitFor({ timeout: 60000 });
  await sleep(4000);
  t.ok((await pitsOf(t, 5961))[0]?.d.photos?.length === 1, 'it goes up once the app opens with Wi-Fi');
});
await scene('9 pit: a photo with the app open twice', async (t) => {
  await t.pit();
  await t.team(5961);
  await t.p.locator('.sq-photos input[type=file]').last().setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: PNG });
  await t.p.locator('.sq-photo.up').waitFor();
  const two = await t.ctx.newPage();
  await two.goto(`http://localhost:${port}/?demo&open=view:scout`);
  await two.locator('.sq-bot').first().waitFor({ timeout: 60000 });
  await sleep(1500);
  await two.evaluate(() => import('/src/data/demoStore.js').then((m) => Object.values(m).filter((x) => x?.uploadScoutPhoto).forEach((x) => { const was = x.uploadScoutPhoto; x.uploadScoutPhoto = (...a) => ((globalThis.__sent = (globalThis.__sent || 0) + 1), was.apply(x, a)); })));
  await t.p.locator('.sq-photo:not(.up) img').waitFor({ timeout: 20000 });
  await two.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await sleep(1500);
  t.ok(!(await two.evaluate(() => globalThis.__sent)), 'the other window doesn’t send it again');
}, { store: { 'demo-upload-lag': '9000' } });
await scene('9 pit: leaving with a photo', async (t) => {
  await t.pit();
  await t.team(5961);
  await t.p.locator('.sq-photos input[type=file]').last().setInputFiles({ name: 'r.png', mimeType: 'image/png', buffer: PNG });
  await sleep(600);
  await t.tap('.sq-flow .sq-back');
  await sleep(300);
  t.ok(await t.has('.sq-list .sq-row', 'You started this one'), 'a team with only a photo is kept as started');
  await sleep(3500);
  await t.tap('.sq-list .sq-row', 'You started this one');
  await sleep(300);
  t.ok((await t.has('.sq-photo img')) === 1 && !(await t.has('.sq-photo.up')), 'the photo went in its answers');
}, { store: { 'demo-upload-lag': '2500' } });
await scene('12 pit: start over', async (t) => {
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await t.tap('.sq-opt', 'Garden');
  await t.tap('.sq-flow .sq-back');
  await sleep(300);
  await t.team(5961);
  await t.tap('.sq-note-box .text-btn', 'Start over');
  await sleep(300);
  t.ok(!(await t.has('.sq-opt.on')) && !(await t.has('.sq-note-box', 'from before')), 'empty, and the line is gone');
  await t.shot('pit-start-over');
  await t.tap('.toast button', 'Undo');
  await sleep(300);
  t.ok((await t.has('.sq-opt.on')) === 2, 'Undo brings the answers back');
  await t.tap('.sq-note-box .text-btn', 'Start over');
  await sleep(200);
  await t.tap('.sq-flow .sq-back');
  await sleep(300);
  await t.tap('.toast button', 'Undo');
  await sleep(300);
  t.ok(await t.has('.sq-list .sq-row', 'You started this one'), 'also after leaving the form');
});

/* ---------- a photo leaves the device only when its pit has it ---------- */
await scene('21 photo: joining turned down', async (t) => {
  await offline(t);
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await sleep(300);
  await stub(t, `s.__was = s.updateScoutPit; s.updateScoutPit = async () => { throw ${DENY}; }`);
  await online(t);
  await sleep(2500);
  t.ok((await onDevice(t.p)).length === 1, 'it stays on the device');
  t.ok(await t.has('.sq-stuck', 'The photo of 5961 isn’t up yet'), 'and it says so');
  await t.shot('fix2-stuck-refused');
  await stub(t, 's.updateScoutPit = s.__was;');
  await t.tap('.sq-stuck .btn', 'Try again');
  await sleep(1000);
  t.ok((await photosOn(t, 5961)) === 1 && !(await onDevice(t.p)).length && !(await t.has('.sq-stuck')), 'Try again: it’s with its pit, and gone from here');
});
await scene('21 photo: no answer to joining', async (t) => {
  await stub(t, 's.updateScoutPit = () => new Promise(() => {});');
  await t.pit();
  await t.team(5961);
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await sleep(1500);
  t.ok((await onDevice(t.p)).length === 1, 'it stays on the device');
  await t.p.goto(`http://localhost:${port}/?demo&open=view:today`);
  await t.p.locator('.app').waitFor({ timeout: 60000 });
  await sleep(3500);
  t.ok((await photosOn(t, 5961)) === 1 && !(await onDevice(t.p)).length, 'and joins the next time');
});
for (const how of ['once', 'for good'])
  await scene(`22 photo: the device can’t be read ${how}`, async (t) => {
    await offline(t);
    await t.pit();
    await t.team(5961);
    await t.tap('.sq-opt', 'Tank');
    await pic(t);
    await sleep(700);
    await t.p.evaluate((all) => {
      const was = IDBDatabase.prototype.transaction;
      let left = all ? Infinity : 1;
      IDBDatabase.prototype.transaction = function (...a) {
        if (left-- > 0) throw new DOMException('Connection to Indexed Database server lost', 'InvalidStateError');
        return was.apply(this, a);
      };
    }, how === 'for good');
    await online(t);
    await sleep(2000);
    t.ok((await t.has('.sq-photo img')) === 1, 'the photo is still in the form');
    await t.tap('.sq-save');
    await sleep(1200);
    if (how === 'for good') {
      await t.p.goto(`http://localhost:${port}/?demo&open=view:today`);
      await t.p.locator('.app').waitFor({ timeout: 60000 });
      await sleep(3500);
    }
    t.ok((await photosOn(t, 5961)) === 1 && !(await onDevice(t.p)).length, `and ends up with its pit, once (${await photosOn(t, 5961)})`);
  });
await scene('23 photo: another window sends it', async (t) => {
  await offline(t);
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await pic(t);
  await sleep(700);
  const two = await t.ctx.newPage();
  await two.goto(`http://localhost:${port}/?demo&open=view:today`);
  await two.locator('.app').waitFor({ timeout: 60000 });
  await sleep(3500);
  await online(t);
  await sleep(1500);
  t.ok((await t.has('.sq-photo:not(.up) img')) === 1, 'the open form has it, up');
  await t.tap('.sq-save');
  await sleep(1000);
  t.ok((await photosOn(t, 5961)) === 1, `and so does the saved pit, once (${await photosOn(t, 5961)})`);
});
await scene('24 photo: the app as somebody else', async (t) => {
  await stub(t, `const was = s.uploadScoutPhoto; globalThis.__bad = true; s.uploadScoutPhoto = async (...a) => { if (globalThis.__bad) throw new Error('bad Wi-Fi'); return was.apply(s, a); };`);
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await sleep(400);
  await t.team(7244);
  await t.p.locator('.sq-flow .sq-note').fill('My own half done one');
  await t.tap('.sq-flow .sq-back');
  await t.tap('.sq-page .sq-back');
  await sleep(300);
  await t.tap('.phone-top .me-btn:visible, .me-chip:visible');
  await sleep(400);
  await t.p.locator('button:visible', { hasText: /^Controls/ }).first().click();
  await t.p.locator('.controls-page').waitFor();
  await sleep(500);
  await t.tap('.controls-page [data-page="people"]');
  await sleep(500);
  await t.tap('.ctl-person');
  await sleep(3000);
  t.ok(await t.has('.preview-strip'), '(looking at the app as somebody else)');
  t.ok((await onDevice(t.p)).length === 1, 'nothing is taken for sent');
  await t.p.evaluate(() => (globalThis.__bad = false));
  await t.p.locator('.preview-strip button:visible').first().click();
  // (It failed a moment ago, so it's tried again within half a minute.)
  for (let i = 0; i < 40 && (await onDevice(t.p)).length; i++) await sleep(1000);
  t.ok((await photosOn(t, 5961)) === 1 && !(await onDevice(t.p)).length, 'back as yourself it goes up');
  t.ok(await t.p.evaluate(() => Object.values(localStorage).some((v) => v.includes('My own half done one'))), 'and what you had started is still there');
});
await scene('25 photo: one that can’t go up', async (t) => {
  const red = Buffer.from(await t.p.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 300, height: 200 });
    c.getContext('2d').fillRect(0, 0, 150, 90);
    return c.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await stub(t, `const was = s.uploadScoutPhoto; let first = 0; s.uploadScoutPhoto = async (x, a) => { first ||= x.width; if (x.width === first) throw Object.assign(new Error('no'), { code: 'storage/unauthorized' }); return was.call(s, x, a); };`);
  await t.pit();
  await t.team(5961);
  await pic(t);
  await sleep(600);
  await pic(t, red);
  await sleep(1500);
  t.ok((await t.has('.sq-photo:not(.up) img')) === 1, 'the one behind it goes up');
  t.ok(await t.has('.sq-photo.up', 'Not up yet'), 'the form says which one doesn’t');
  await t.shot('fix2-stuck-form');
  await t.tap('.sq-save');
  await sleep(700);
  t.ok((await photosOn(t, 5961)) === 1, 'and joins its pit');
  t.ok(await t.has('.sq-stuck', 'photo storage said no'), 'after saving, the stuck one still shows, and why');
  await t.shot('fix2-stuck');
  await t.tap('.sq-page .sq-back');
  await sleep(300);
  t.ok(await t.has('.sq-row', '1 photo isn’t up yet'), 'the front page says so too');
  await t.shot('fix2-stuck-home');
  await t.pit();
  await t.tap('.sq-stuck .btn', 'Take it out');
  await sleep(300);
  t.ok(!(await t.has('.sq-stuck')) && (await onDevice(t.p)).length === 1, 'it can be taken out');
  await t.tap('.toast button', 'Undo');
  await sleep(300);
  t.ok(await t.has('.sq-stuck'), 'with Undo');
  await t.tap('.sq-stuck .btn', 'Take it out');
  await sleep(9500);
  t.ok(!(await onDevice(t.p)).length, 'and then it’s gone');
});
await scene('25 photo: a very old one', async (t) => {
  await offline(t);
  await t.pit();
  await t.team(5961);
  await pic(t);
  await sleep(700);
  await t.p.evaluate(
    () =>
      new Promise((yes) => {
        indexedDB.open('scout-photos', 1).onsuccess = (o) => {
          const s = o.target.result.transaction('photos', 'readwrite').objectStore('photos');
          s.getAll().onsuccess = (e) => e.target.result.forEach((x) => s.put({ ...x, event: 'USOLD', form: 'USOLD|5961', at: Date.now() - 40 * 86400000 }));
          s.transaction.oncomplete = () => (o.target.result.close(), yes());
        };
      }),
  );
  await t.open();
  await t.pit();
  await sleep(1500);
  t.ok((await onDevice(t.p)).length === 1 && (await t.has('.sq-stuck', 'A photo of 5961 was never saved')), 'is kept, and it says so');
  await t.shot('fix2-left');
});
await scene('26 photo: taken out, but shown by somebody else by then', async (t) => {
  await addPit(t, { ...MINE, id: 'mine', d: { drivetrain: 'Tank', photos: [ROBOT] } });
  await t.pit();
  await t.team(5961);
  await t.tap('[aria-label="Take this photo out"]');
  await stub(t, 'const was = s.updateScoutPit; s.updateScoutPit = async (...a) => { await new Promise((r) => setTimeout(r, 1500)); return was.apply(s, a); }');
  await t.tap('.sq-save');
  await sleep(300);
  await t.other('const d = { drivetrain: "Swerve", photos: [a.photo] }; await (store.createScoutPit ? store.createScoutPit("emma2", { team: 5961, event: "DEMO", d }, a.who) : 0)', { photo: ROBOT, who: { name: 'Emma Novak', uid: 'demo-emma-novak' } });
  await sleep(2200);
  t.ok(!(await deleted(t)).length, 'its file stays');
});
await scene('27 photo: a save turned down while it goes up', async (t) => {
  await stub(t, `s.createScoutPit = async () => { await new Promise((r) => setTimeout(r, 2500)); throw ${DENY}; }`);
  await offline(t);
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await sleep(200);
  await online(t);
  await sleep(5000);
  t.ok(!(await t.has('.sq-saved')), 'it doesn’t say Saved anymore');
  await t.team(5961);
  t.ok((await t.has('.sq-photo:not(.up) img')) === 1 && (await t.has('.sq-opt.on', 'Tank')), 'the photo and the answers are back in the form');
  t.ok(!(await deleted(t)).length, 'nothing was deleted');
}, { store: { 'demo-upload-lag': '3500' } });
await scene('28 a save turned down later than your next answers', async (t) => {
  await stub(t, `s.createScoutPit = async () => { await new Promise((r) => setTimeout(r, 2500)); throw ${DENY}; }`);
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await t.tap('.sq-opt', 'Hive');
  await t.tap('.sq-save');
  await sleep(300);
  await t.team(5961);
  await t.tap('.sq-opt', 'Swerve');
  await t.p.locator('.sq-flow .sq-note').fill('Second visit');
  await sleep(2800);
  const right = async () => (await t.has('.sq-opt.on', 'Swerve')) && !(await t.has('.sq-opt.on', 'Tank')) && (await t.has('.sq-opt.on', 'Hive')) && (await t.p.locator('.sq-flow .sq-note').inputValue()) === 'Second visit';
  t.ok(await right(), 'the newer answers stay, the older ones fill what was empty');
  await t.tap('.sq-flow .sq-back');
  await sleep(200);
  await t.team(5961);
  t.ok(await right(), 'and that is what’s kept');
});
await scene('29 a match save turned down during the next match', async (t) => {
  await stub(t, `s.__was = s.createScoutMatch; s.createScoutMatch = async () => { await new Promise((r) => setTimeout(r, 2000)); throw ${DENY}; }`);
  await t.tap('.sq-bot');
  for (let i = 0; i < 5; i++) await t.tap('[data-count=autoPollenHive]');
  await t.tap('.sq-over');
  await sleep(600);
  const first = (await t.p.locator('.sq-after .sq-head h2, .sq-after .sq-head-t').first().innerText()).match(/\d+/)[0];
  await t.tap('.sq-save');
  await sleep(600);
  await t.tap('.sq-bot');
  await sleep(2200);
  await t.tap('[data-count=autoHiveTips]');
  await t.tap('.sq-who .sq-back');
  await sleep(300);
  t.ok(await t.has('.sq-keep', `${first} in Q8 didn’t save`), 'it waits on the front page');
  t.ok(await t.has('.sq-keep', 'Keep going with'), 'next to the one you started');
  await t.shot('fix2-match-back');
  await stub(t, 's.createScoutMatch = s.__was;');
  await t.p.locator('.sq-keep', { hasText: 'didn’t save' }).locator('.btn', { hasText: 'Open it again' }).click();
  await sleep(600);
  t.ok(/5/.test(await t.p.locator('.sq-got-n').innerText()), 'with everything that was counted');
  await t.tap('.sq-save');
  await sleep(400);
  t.ok((await t.db()).scoutEntries.some((e) => String(e.team) === first && e.createdBy === 'Asher Mosseri' && e.match === 'Q8'), 'and saves');
  t.ok((await t.has('.sq-keep')) === 1, 'the other one is still there');
});
await scene('29 a change to a match turned down', async (t) => {
  await stub(t, `s.__was = s.updateScoutMatch; s.updateScoutMatch = async () => { await new Promise((r) => setTimeout(r, 1500)); throw ${DENY}; }`);
  await t.tap('[data-tour=scout-tab-teams]');
  await t.tap('.sc-team');
  await t.tap('[aria-label="Edit this match"]');
  await t.p.locator('.sq-flow .sq-note').fill('Changed here too.');
  await t.tap('.sq-save');
  await sleep(700);
  await t.p.goBack();
  await sleep(300);
  await t.p.goBack();
  await sleep(1500);
  t.ok(await t.has('.sq-keep', 'Your change to'), 'after you left the page, it waits on the front page');
  await stub(t, 's.updateScoutMatch = s.__was;');
  await t.tap('.sq-keep .btn', 'Open it again');
  await sleep(400);
  t.ok((await t.p.locator('.sq-flow .sq-note').inputValue()) === 'Changed here too.' && !(await t.has('.sq-flow', 'was changed after you wrote this')), 'it opens with your change in it');
  await t.shot('fix3-change-back');
  await t.tap('.sq-save');
  await sleep(400);
  t.ok((await t.db()).scoutEntries.some((e) => e.note === 'Changed here too.'), 'and saves');
  await t.p.goBack();
  await sleep(400);
  t.ok(!(await t.has('.sq-keep')), 'then its card is gone');
});
await scene('38 a change turned down, and the match changed since', async (t) => {
  await stub(t, `s.__was = s.updateScoutMatch; s.updateScoutMatch = async () => { await new Promise((r) => setTimeout(r, 1500)); throw ${DENY}; }`);
  const e = (await t.db()).scoutEntries.find((x) => x.createdBy);
  const openIt = async () => {
    await t.tap('[data-tour=scout-tab-teams]');
    await t.p.locator('.sq-find-box input').fill(String(e.team));
    await t.tap('.sc-team');
    await t.p.locator('.s2-look', { hasText: e.match }).locator('[aria-label="Edit this match"]').first().click();
    await sleep(300);
  };
  const home = async () => {
    for (let i = 0; i < 2; i++) await t.p.goBack(), await sleep(400);
  };
  const note = async () => (await t.db()).scoutEntries.find((x) => x.id === e.id).note;
  await openIt();
  await t.p.locator('.sq-flow .sq-note').fill('The old change');
  await t.tap('.sq-save');
  await sleep(500);
  await home();
  await sleep(1200);
  await stub(t, 's.updateScoutMatch = s.__was;');
  await openIt();
  await t.p.locator('.sq-flow .sq-note').fill('Newer, saved');
  await t.tap('.sq-save');
  await sleep(500);
  await home();
  await t.tap('.sq-keep .btn', 'Open it again');
  await sleep(400);
  t.ok((await t.has('.sq-flow', 'was changed after you wrote this')) && (await note()) === 'Newer, saved', 'it says so, and nothing is written over yet');
  await t.shot('fix3-change-older');
  await t.tap('.sq-flow .sq-back');
  await sleep(300);
  await t.p.goBack();
  await sleep(400);
  t.ok((await t.has('.sq-keep')) && (await note()) === 'Newer, saved', 'going back leaves both');
  await t.other('await store.deleteScoutMatch(a, true)', e.id);
  await sleep(300);
  await t.tap('.sq-keep .btn', 'Open it again');
  await sleep(300);
  t.ok((await t.has('.toast', 'isn’t here')) && !(await t.has('.sq-flow')) && (await t.has('.sq-keep')), 'a deleted one isn’t made again');
});
await scene('38 a change turned down, then sent after the app closed', async (t) => {
  await stub(t, `s.__was = s.updateScoutMatch; s.updateScoutMatch = async () => { await new Promise((r) => setTimeout(r, 1500)); throw ${DENY}; }`);
  await t.tap('[data-tour=scout-tab-teams]');
  await t.tap('.sc-team');
  await t.tap('[aria-label="Edit this match"]');
  await t.p.locator('.sq-flow .sq-note').fill('Sent later.');
  await t.tap('.sq-save');
  await sleep(500);
  for (let i = 0; i < 2; i++) await t.p.goBack(), await sleep(300);
  await sleep(1400);
  t.ok(await t.has('.sq-keep', 'Your change to'), 'its card is there');
  await stub(t, 's.updateScoutMatch = (...a) => (s.__was.apply(s, a), new Promise(() => {}));');
  await t.tap('.sq-keep .btn', 'Open it again');
  await sleep(300);
  await t.tap('.sq-save');
  await sleep(500);
  await t.open();
  t.ok((await t.db()).scoutEntries.some((e) => e.note === 'Sent later.') && !(await t.has('.sq-keep')), 'it got there: no card');
});
await scene('42 pit: Undo after somebody else saved that team', async (t) => {
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Swerve');
  await t.p.locator('.sq-flow .sq-note').fill('Two-stage arm');
  await t.tap('.sq-flow .sq-back');
  await sleep(200);
  await addPit(t, { ...EMMA, id: 'emma', d: { drivetrain: 'Tank', extraNotes: 'Hers' } });
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-note-box .text-btn', 'Start over');
  await sleep(300);
  await t.tap('.sq-opt', 'Garden');
  await sleep(200);
  await t.tap('.toast button', 'Undo');
  await sleep(400);
  const on = await t.p.locator('.sq-opt.on').allInnerTexts();
  t.ok(on.includes('Swerve') && on.includes('Garden') && !on.includes('Tank') && (await t.p.locator('.sq-flow .sq-note').inputValue()) === 'Two-stage arm', `yours are all back (${on})`);
  await t.tap('.sq-save');
  await sleep(600);
  const pits = await pitsOf(t, 5961);
  t.ok(pits.length === 2 && pits.find((x) => x.id === 'emma').d.extraNotes === 'Hers', 'and are kept next to hers');
});
// The device takes no more photos (it's full).
const FULL = () => {
  const was = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    const r = was.apply(this, a);
    if (a[0]?.full) this.transaction.abort();
    return r;
  };
};
await scene('39 photo: the device is full', async (t) => {
  // One from before it was, and one from after.
  await offline(t);
  await t.pit();
  await t.team(5961);
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await sleep(300);
  await t.p.evaluate(FULL);
  await t.team(16236);
  await pic(t);
  await sleep(900);
  t.ok(await t.has('[data-tour=scout-pit-photos] small', 'leave the app open'), 'the form says so');
  await t.shot('fix3-full-form');
  await t.tap('.sq-save');
  await sleep(2200);
  t.ok(await t.has('.sq-upline', 'leave the app open'), 'so does the Pit page');
  await t.shot('fix3-full');
  await online(t);
  await sleep(3000);
  t.ok((await photosOn(t, 5961)) === 1 && (await photosOn(t, 16236)) === 1, `both go up (${await photosOn(t, 5961)}, ${await photosOn(t, 16236)})`);
  t.ok(!(await onDevice(t.p)).length && !(await t.has('.sq-upline')), 'and none is left here');
});
await scene('40 photo: the device never answers once', async (t) => {
  await offline(t);
  await t.pit();
  await t.team(5961);
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await t.p.evaluate(() => {
    const was = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
    let left = 1;
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', { configurable: true, get: was.get, set(f) { was.set.call(this, left-- > 0 ? null : f); } });
  });
  await online(t);
  await sleep(14000);
  t.ok((await photosOn(t, 5961)) === 1 && !(await onDevice(t.p)).length, 'it goes on after a moment');
});
await scene('41 photo: its pit scout never got there', async (t) => {
  await stub(t, 's.createScoutPit = () => new Promise(() => {});');
  await offline(t);
  await t.pit();
  await t.team(5961);
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await sleep(300);
  await t.open();
  await sleep(33000);
  t.ok((await onDevice(t.p)).length === 1 && !(await deleted(t)).length, 'the photo is kept');
  await t.pit();
  await t.team(5961);
  t.ok((await t.has('.sq-photo img')) === 1, 'and is in the team’s form again');
});
await scene('42 pit: Undo over what’s saved', async (t) => {
  await addPit(t, { ...MINE, id: 'mine', d: { drivetrain: 'Tank', parksAtEnd: true } });
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Swerve');
  await t.p.locator('.sq-flow .sq-note').fill('Two-stage arm');
  await t.tap('.sq-flow .sq-back');
  await sleep(200);
  await t.team(5961);
  await t.tap('.sq-note-box .text-btn', 'Start over');
  await sleep(300);
  await t.tap('.sq-opt', 'Garden');
  await sleep(200);
  await t.tap('.toast button', 'Undo');
  await sleep(400);
  const on = await t.p.locator('.sq-opt.on').allInnerTexts();
  t.ok(on.includes('Swerve') && on.includes('Garden') && !on.includes('Tank') && (await t.p.locator('.sq-flow .sq-note').inputValue()) === 'Two-stage arm', `your answers are back, the newer one stays (${on})`);
});
await scene('30 a photo still being made smaller', async (t) => {
  await t.p.evaluate(() => {
    const was = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...a) {
      return was.call(this, (x) => setTimeout(() => cb(x), 1500), ...a);
    };
  });
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await pic(t);
  await sleep(150);
  await t.tap('.sq-flow .sq-back');
  await sleep(150);
  await t.team(5961);
  await t.tap('.sq-opt', 'Garden');
  await t.p.locator('.sq-flow .sq-note').fill('typed after');
  await t.tap('.sq-flow .sq-back');
  await sleep(4500);
  await t.team(5961);
  t.ok((await t.p.locator('.sq-flow .sq-note').inputValue()) === 'typed after' && (await t.has('.sq-opt.on')) === 2, 'what was typed after stays');
  t.ok((await t.has('.sq-photo img')) === 1, 'and the photo is there');
});
await scene('31 Undo with the team open again', async (t) => {
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await t.p.locator('.sq-flow .sq-note').fill('Long careful note');
  await pic(t);
  await sleep(800);
  await t.tap('.sq-flow .sq-back');
  await sleep(200);
  await t.team(5961);
  await t.tap('.sq-note-box .text-btn', 'Start over');
  await sleep(200);
  await t.tap('.sq-flow .sq-back');
  await sleep(200);
  await t.team(5961);
  await t.tap('.toast button', 'Undo');
  await sleep(300);
  t.ok((await t.has('.sq-opt.on', 'Tank')) && (await t.has('.sq-photo img')) === 1, 'the open form gets them back');
  await t.tap('.sq-opt', 'Garden');
  await t.tap('.sq-flow .sq-back');
  await sleep(200);
  await t.team(5961);
  t.ok((await t.p.locator('.sq-flow .sq-note').inputValue()) === 'Long careful note' && (await t.has('.sq-opt.on')) === 2, 'and the next tap adds to them');
});
await scene('32 Undo of a match with the next one open', async (t) => {
  await t.tap('.sq-bot');
  for (let i = 0; i < 5; i++) await t.tap('[data-count=autoPollenHive]');
  await t.tap('.sq-who .sq-back');
  await sleep(300);
  await t.tap('.sq-keep .btn', 'Throw it away');
  await sleep(200);
  await t.p.locator('.sq-bot').nth(1).click();
  await sleep(200);
  await t.tap('.toast button', 'Undo');
  await sleep(200);
  await t.tap('[data-count=autoHiveTips]');
  await t.tap('.sq-who .sq-back');
  await sleep(300);
  t.ok((await t.has('.sq-keep')) === 2, 'both are there');
  await t.p.locator('.sq-keep .btn.primary').nth(1).click();
  await sleep(300);
  t.ok((await t.p.locator('[data-count=autoPollenHive]').innerText()).includes('5'), 'with what was counted');
});
await scene('33 photo: somebody else signs in here', async (t) => {
  await offline(t);
  await t.pit();
  await t.team(5961);
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await sleep(400);
  await t.p.evaluate(() => import('/src/components/scout/photoQueue.js').then((q) => q.startPhotos({}, 'Emma Novak')));
  await t.p.goto(`http://localhost:${port}/?demo&open=view:today`);
  await t.p.locator('.app').waitFor({ timeout: 60000 });
  await sleep(3500);
  t.ok((await photosOn(t, 5961)) === 1, 'yours still goes up when you’re back');
});
await scene('34 quick taps somewhere else', async (t) => {
  await t.p.evaluate(() => {
    document.body.insertAdjacentHTML('beforeend', '<div id="zz" style="position:fixed;inset:0;z-index:99999;background:#fff"><button id="a" style="position:absolute;left:20px;top:60px;width:120px;height:60px">a</button><label style="position:absolute;left:20px;top:400px;width:200px;height:60px;display:block"><input id="c" type="checkbox"> words</label><button id="b" style="position:absolute;left:220px;top:600px;width:120px;height:60px">b</button></div>');
    globalThis.n = 0;
    document.getElementById('b').onclick = () => globalThis.n++;
  });
  const settle = () => t.p.evaluate(() => import('/src/components/scout/secondTap.js').then((m) => m.settle(600)));
  await t.finger({ x: 60, y: 90 });
  await settle();
  await t.finger({ x: 150, y: 430 });
  await sleep(100);
  t.ok(await t.p.evaluate(() => document.getElementById('c').checked), 'a checkbox by its words');
  await sleep(700);
  await t.finger({ x: 60, y: 90 });
  await settle();
  for (let i = 0; i < 3; i++) {
    await t.finger({ x: 270, y: 630 });
    await sleep(50);
  }
  t.ok((await t.p.evaluate(() => globalThis.n)) === 3, `three quick ones on another button all count (${await t.p.evaluate(() => globalThis.n)})`);
});
await scene('35 deleting a pit that doesn’t go through', async (t) => {
  await addPit(t, { ...EMMA, id: 'hers', d: { drivetrain: 'Tank', photos: [ROBOT] } });
  await stub(t, `s.deleteScoutData = async () => { throw ${DENY}; }`);
  await t.tap('[data-tour=scout-tab-teams]');
  await t.p.locator('.sq-find-box input').fill('5961');
  await t.tap('.sc-team');
  await t.tap('[aria-label="Delete this pit scout"]');
  await sleep(200);
  await t.p.locator('[role=alertdialog] .btn, [role=dialog] .btn', { hasText: 'Delete' }).last().click();
  await sleep(500);
  t.ok((await pitsOf(t, 5961)).length === 1 && !(await deleted(t)).length, 'its photos stay with it');
});
await scene('36 photo: its pit was deleted', async (t) => {
  await offline(t);
  await t.pit();
  await t.team(5961);
  await t.tap('.sq-opt', 'Tank');
  await pic(t);
  await sleep(700);
  await t.tap('.sq-save');
  await sleep(300);
  const [{ id }] = await pitsOf(t, 5961);
  await t.other('await store.deleteScoutData(a)', id);
  // (What the rules answer a teammate for one that isn't there.)
  await stub(t, `const was = s.updateScoutPit; s.updateScoutPit = async (...a) => { try { return await was.apply(s, a); } catch { throw ${DENY}; } }`);
  await online(t);
  await sleep(2000);
  t.ok(!(await t.has('.toast')) && !(await t.has('.sq-stuck')), 'no message');
  await sleep(31000);
  t.ok(!(await onDevice(t.p)).length && (await deleted(t)).length === 1 && !(await t.has('.toast')) && !(await t.has('.sq-stuck')), 'it ends quietly, and its file goes');
});
await scene('37 photo: the app closed while changing a saved pit', async (t) => {
  await addPit(t, { ...MINE, id: 'mine', d: { drivetrain: 'Tank' } });
  await offline(t);
  await t.tap('[data-tour=scout-tab-teams]');
  await t.p.locator('.sq-find-box input').fill('5961');
  await t.tap('.sc-team');
  await t.tap('[aria-label="Edit this pit scout"]');
  await sleep(300);
  await pic(t);
  await sleep(700);
  await t.open();
  await sleep(2000);
  const [pit, more] = await pitsOf(t, 5961);
  t.ok(!more && pit.d.photos?.length === 1 && pit.d.drivetrain === 'Tank', 'it goes to that pit');
  await t.pit();
  t.ok(!(await t.has('.sq-row', 'You started this one')), 'and leaves no stray one');
});

/* ---------- matches ---------- */
await scene('2 an old match, changed', async (t) => {
  const old = await t.p.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    const ids = new Set(d.scoutData.map((x) => x.id));
    return d.scoutEntries.find((e) => !ids.has(e.id));
  }, DB);
  await t.change('const e = d.scoutEntries.find((x) => x.id === a); e.tags = ["brokeDown", "penalties", "autoScores", "fastCycles"];', old.id);
  await t.open();
  await t.tap('[data-tour=scout-tab-teams]');
  await t.p.locator('.sq-find-box input').fill(String(old.team));
  await t.tap('.sc-team');
  await t.p.locator('.s2-look', { hasText: old.match }).locator('[aria-label="Edit this match"]').first().click();
  await sleep(300);
  t.ok(await t.p.locator('.sq-flow .sq-ask', { hasText: 'Did it break down?' }).locator('.on', { hasText: 'Yes' }).count(), 'it opens with what was tagged');
  await t.p.locator('.sq-flow .sq-note').fill('Changed here.');
  await t.tap('.sq-save');
  await sleep(400);
  const d = await t.db();
  const e = d.scoutEntries.find((x) => x.id === old.id);
  const x = d.scoutData.find((y) => y.id === old.id);
  t.ok(e.note === 'Changed here.', 'the change is saved');
  t.ok(x?.team === old.team && x.event === old.event, `its details have a team and an event (${x?.team}, ${x?.event})`);
  t.ok(['brokeDown', 'penalties', 'autoScores', 'fastCycles'].every((k) => e.tags.includes(k)), `its tags are still there (${e.tags})`);
  t.ok(x?.d.brokeDown === true && x.d.lotsOfFouls === true, 'and are answers now');
});
await scene('2 a save that fails says so', async (t) => {
  await t.other('store.createScoutMatch = store.updateScoutMatch = () => { throw new Error("nope"); }');
  await t.tap('.sq-bot');
  await t.tap('[data-count=autoPollenHive]');
  await t.tap('.sq-over');
  await sleep(600);
  await t.tap('.sq-save');
  await sleep(400);
  t.ok(await t.has('.toast', 'didn’t save'), 'in plain words');
  t.ok(await t.has('.sq-keep'), 'and what you counted is still here');
  t.errors.length = 0;
});
await scene('3 two taps on Match over', async (t) => {
  await t.tap('.sq-bot');
  await sleep(300);
  await t.finger(await t.at('[data-count=autoPollenHive]'));
  const n = (await t.db()).scoutEntries.length;
  await t.twice('.sq-over');
  await sleep(400);
  t.ok((await t.has('.sq-after')) && (await t.db()).scoutEntries.length === n, 'the questions stay open, nothing is saved yet');
  // Any other tap works at once.
  await t.tap('.sq-back');
  await sleep(300);
  await t.finger(await t.at('.sq-over'));
  await sleep(120);
  await t.finger(await t.at('.sq-ask .sq-opt', 'Maybe'));
  await sleep(150);
  t.ok(await t.has('.sq-opt.on', 'Maybe'), 'an answer right away counts');
  await sleep(450);
  await t.finger(await t.at('.sq-save'));
  await sleep(400);
  t.ok((await t.db()).scoutEntries.length === n + 1, 'then one tap on Save saves');
});
await scene('3 by keyboard', async (t) => {
  await t.tap('.sq-bot');
  await t.tap('[data-count=autoPollenHive]');
  const n = (await t.db()).scoutEntries.length;
  await t.p.locator('.sq-over').focus();
  await t.p.keyboard.press('Enter');
  await t.p.locator('.sq-save').focus();
  await t.p.keyboard.press('Enter');
  await sleep(300);
  t.ok((await t.db()).scoutEntries.length === n + 1, 'keys are never held back');
});
await scene('4 two taps on Picked', async (t) => {
  await t.tap('[data-tour=scout-tab-picks]');
  await sleep(300);
  await t.tap('.sq-two .btn', 'At the table');
  await sleep(900);
  const taken = async () => ((await t.db()).scoutPicks.taken || []).length;
  const was = await taken();
  await t.twice('.sq-nextup-btn', undefined, 250);
  await sleep(300);
  t.ok((await taken()) === was + 1, `one team is picked (${(await taken()) - was})`);
  await sleep(400);
  await t.twice('.sq-trow-b', undefined, 250);
  await sleep(300);
  t.ok((await taken()) === was + 2, 'the same in the rows');
  await sleep(700);
  await t.finger(await t.at('.sq-nextup-btn'));
  await sleep(300);
  t.ok((await taken()) === was + 3, 'the next one a moment later counts');
});
await scene('5 the auto, drawn while the clock flips', async (t) => {
  await t.tap('.sq-bot');
  await t.tap('.sq-start');
  await t.tap('.s2-automap-small');
  await t.p.locator('.s2-start').first().dispatchEvent('pointerdown', { bubbles: true });
  const f = await t.p.locator('.s2-sheet-field svg').boundingBox();
  await t.finger({ x: f.x + f.width * 0.4, y: f.y + f.height * 0.5 });
  await sleep(38500);
  t.ok(await t.has('.s2-sheet'), 'still open when TeleOp starts');
  await t.shot('auto-drawing-at-flip');
  await t.tap('.s2-sheet-top .primary');
  await sleep(300);
  t.ok(await t.has('[data-count=teleopPollen]'), 'it goes to TeleOp once it’s closed');
  await t.tap('[data-count=teleopPollen]');
  await t.tap('.sq-over');
  await sleep(600);
  await t.tap('.sq-save');
  await sleep(300);
  t.ok((await t.db()).scoutData.some((x) => x.kind === 'match' && x.by === 'Asher Mosseri' && x.d.path && Date.now() - x.at < 9000), 'the path is saved');
});
await scene('6 running behind', async (t) => {
  const first = await t.p.locator('.sq-mstep-t input').inputValue();
  const min = Number((await t.p.locator('.sq-mstep-t span').innerText()).match(/in (\d+) min/)?.[1]);
  const set = 'const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date()); d.settings.compDelay = { mins: 25, day, at: Date.now(), ...a };';
  await t.change(set, {});
  await t.open();
  const sub = await t.p.locator('.sq-mstep-t span').innerText();
  const label = await t.p.locator('.sq-mstep-t input').inputValue();
  t.ok(label !== first || Math.abs(Number(sub.match(/in (\d+) min/)?.[1]) - min - 25) <= 1, `the times are 25 minutes later (${first} in ${min} min, now ${label}: ${sub})`);
  await t.shot('running-behind');
  const n = Number(first.slice(1)) + 2;
  await t.change(set, { onField: n });
  await t.open();
  t.ok((await t.p.locator('.sq-mstep-t input').inputValue()) === `Q${n}`, 'matches before the one on the field are over');
});
await scene('7 two taps on Save', async (t) => {
  await t.tap('.sq-bot');
  await t.tap('[data-count=autoPollenHive]');
  await t.tap('.sq-over');
  await sleep(700);
  const n = (await t.db()).scoutEntries.length;
  await t.twice('.sq-save');
  await sleep(700);
  t.ok((await t.db()).scoutEntries.length === n + 1 && (await t.has('.sq-saved')), 'saved, and still on Scout');
  // 10: the one you've just counted isn't next anymore.
  t.ok(!(await t.has('.sq-tonext')), `it doesn’t offer the match you just counted (${await t.p.locator('.sq-tonext').allInnerTexts()})`);
  await t.shot('saved-next');
  await t.tap('.sq-arrow >> nth=1');
  await sleep(200);
  t.ok(await t.has('.sq-tonext'), 'from another match there is a way back');
  await sleep(300);
  await t.finger(await t.at('.bottom-nav button', 'Chat'));
  await sleep(500);
  t.ok(!(await t.has('main.sq')), 'the tab bar works as always');
});
await scene('11 a robot that isn’t in the match', async (t) => {
  const label = await t.p.locator('.sq-mstep-t input').inputValue();
  const inIt = await t.p.locator('.sq-bot').evaluateAll((l) => l.map((x) => Number(x.dataset.robot)));
  const n = [5961, 9773, 3491, 8565, 7244].find((x) => !inIt.includes(x));
  await t.p.locator('.sq-home .sq-find input').fill(String(n));
  await sleep(200);
  t.ok(await t.has('.sq-found .sq-row', `Not in ${label}`), 'says so');
  await t.shot('not-in-match');
  await t.tap('.sq-found .sq-row');
  await t.tap('[data-count=autoPollenHive]');
  await t.tap('.sq-over');
  await sleep(600);
  await t.shot('which-match');
  t.ok((await t.p.locator('.sq-mline input').inputValue()) === '', 'the match is blank, for you to say');
  await t.p.locator('.sq-mline input').fill('31');
  await t.p.locator('.sq-mline input').blur();
  await t.tap('.sq-save');
  await sleep(400);
  const e = (await t.db()).scoutEntries.at(-1);
  t.ok(e.team === n && e.match === 'Q31', `filed where you said (${e.team} ${e.match})`);
});
await scene('18 a part never counted', async (t) => {
  await t.tap('.sq-bot');
  await t.tap('.sq-seg button', 'TeleOp');
  await t.tap('.sq-over');
  await sleep(600);
  t.ok(!/0 (Pollen|Nectar|Hive)/.test(await t.p.locator('.sq-got').innerText()), 'nothing counted isn’t 0');
  await t.shot('nothing-counted');
  await t.tap('.sq-back');
  await t.tap('.sq-seg button', 'Auto');
  await t.tap('[data-count=autoPollenHive]');
  await t.tap('.sq-over');
  await sleep(600);
  t.ok((await t.p.locator('.sq-got-n').innerText()).replace(/\s+/g, ' ').trim() === '1 Pollen', `only what was counted (${await t.p.locator('.sq-got-n').innerText()})`);
});

/* ---------- to tap ---------- */
// How much of a thing takes a tap: from its middle outward, whatever it looks like.
const reach = (t, sel) =>
  t.p.locator(sel).first().evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
    const own = (px, py) => {
      const hit = document.elementFromPoint(px, py);
      return !!hit && (el === hit || el.contains(hit) || el.closest('label')?.contains(hit));
    };
    const go = (dx, dy) => {
      let n = 0;
      while (n < 60 && own(x + dx * (n + 1), y + dy * (n + 1))) n++;
      return n;
    };
    return [go(-1, 0) + go(1, 0) + 1, go(0, -1) + go(0, 1) + 1];
  });
const roomy = async (t, sel, what) => {
  const [w, h] = await reach(t, sel);
  t.ok(w >= 44 && h >= 44, `${what} takes a tap of 44 px (${w} by ${h})`);
};
await scene('16 to tap', async (t) => {
  const box = await t.p.locator('.sq-mstep-t input').boundingBox();
  t.ok(box.height >= 44, `the match name is 44 px to tap (${Math.round(box.height)})`);
  await t.shot('front');
  await t.tap('.sq-rows .sq-row', 'Add a team');
  await sleep(400);
  await roomy(t, '.sc-add [aria-label=Close]', 'the Close of Add a team');
  await t.p.keyboard.press('Escape');
  await t.tap('[data-tour=scout-tab-picks]');
  await t.tap('.sq-pick-b');
  await sleep(500);
  await roomy(t, '.sheet .sheet-head [aria-label=Close], .sq-box [aria-label=Close]', 'a sheet’s Close');
  await t.shot('sheet-close');
  await t.p.keyboard.press('Escape');
  await sleep(300);
  await t.p.goBack();
  await sleep(300);
  await t.tap('[data-tour=scout-tab-teams]');
  await t.tap('.sc-team');
  await t.tap('.sc-season summary');
  await t.p.locator('.ts-foot a').waitFor();
  await roomy(t, '.ts-foot a', 'the FTCScout link');
});
for (const width of [640, 780])
  await scene(`17 on its side, ${width}`, async (t) => {
    await t.tap('.sq-bot');
    await sleep(500);
    for (const part of ['Auto', 'TeleOp']) {
      await t.tap('.sq-seg button', part);
      await sleep(150);
      const bad = await t.p.evaluate(() => {
        const out = [];
        const over = document.querySelector('.sq-over').getBoundingClientRect();
        if (over.bottom > innerHeight - 3) out.push(`Match over ends at ${Math.round(over.bottom)} of ${innerHeight}`);
        if (over.height < 44) out.push('Match over is small');
        for (const b of document.querySelectorAll('.sq-tap')) {
          const r = b.getBoundingClientRect();
          for (const x of b.children) {
            const q = x.getBoundingClientRect();
            if (q.top < r.top + 5 || q.bottom > r.bottom - 5 || q.left < r.left + 5 || q.right > r.right - 5) out.push(`"${b.textContent}" touches its box`);
          }
        }
        return [...new Set(out)];
      });
      t.ok(!bad.length, `${part}: ${bad.join('; ')}`);
      await t.shot(`side-${width}-${part}`);
    }
  }, { size: { ...iPhone, viewport: { width, height: 360 } } });
await scene('19 the star, picked up beside its handle', async (t) => {
  await t.tap('.sq-bot');
  await t.tap('[data-count=autoPollenHive]');
  await t.tap('.sq-over');
  await sleep(600);
  await t.tap('.sq-more');
  await t.p.locator('.sq-flow .rs-star').scrollIntoViewIfNeeded();
  await sleep(300);
  const line = (i) =>
    t.p.evaluate((k) => {
      const svg = document.querySelector('.sq-flow .rs-svg').getBoundingClientRect();
      const g = document.querySelectorAll('.sq-flow .rs-grip')[k];
      const dot = document.querySelectorAll('.sq-flow .rs-dot')[k * 5 + 4];
      return { now: g.getAttribute('aria-valuetext'), tip: { x: svg.left + Number(dot.getAttribute('cx')), y: svg.top + Number(dot.getAttribute('cy')) } };
    }, i);
  for (const i of [0, 1, 2, 3, 4]) {
    for (const off of [22, -12]) {
      await t.p.locator('.sq-flow .rs-grip').nth(i).focus();
      await t.p.keyboard.press('3');
      await sleep(500);
      const { tip: from } = await line(i);
      const d = await t.p.evaluate((k) => {
        const x = document.querySelectorAll('.sq-flow .rs-line')[k];
        const a = ['x1', 'y1', 'x2', 'y2'].map((n) => Number(x.getAttribute(n)));
        const n = Math.hypot(a[2] - a[0], a[3] - a[1]);
        return [(a[2] - a[0]) / n, (a[3] - a[1]) / n];
      }, i);
      const dot3 = await t.p.evaluate((k) => {
        const svg = document.querySelector('.sq-flow .rs-svg').getBoundingClientRect();
        const c = document.querySelectorAll('.sq-flow .rs-dot')[k * 5 + 2];
        return { x: svg.left + Number(c.getAttribute('cx')), y: svg.top + Number(c.getAttribute('cy')) };
      }, i);
      const grab = { x: dot3.x + d[0] * off, y: dot3.y + d[1] * off };
      await t.touch('touchStart', [grab]);
      for (let k = 1; k <= 12; k++) {
        await t.touch('touchMove', [{ x: grab.x + ((from.x - grab.x) * k) / 12, y: grab.y + ((from.y - grab.y) * k) / 12 }]);
        await sleep(12);
      }
      await t.touch('touchEnd', []);
      await sleep(150);
      t.ok((await line(i)).now === '5 of 5', `point ${i}, ${off} px off: at the tip it’s 5 (${(await line(i)).now})`);
    }
  }
});

/* ---------- the sign reader ---------- */
const signOf = (p, number, name) =>
  p.evaluate(([n, w]) => {
    const c = Object.assign(document.createElement('canvas'), { width: 1400, height: 1050 });
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 1400, 1050);
    g.fillStyle = '#12355f';
    g.textAlign = 'center';
    g.font = '800 300px Arial';
    g.fillText(n, 700, 540);
    g.font = '700 92px Arial';
    g.fillText(w, 700, 720);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  }, [number, name]).then((b) => ({ name: 'sign.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b, 'base64') }));
await scene('14 sign: a number that isn’t on the list', async (t) => {
  await t.pit();
  await t.p.locator('[data-sign-input]').setInputFiles(await signOf(t.p, '19784', 'Zigzag Yaks'));
  await t.p.locator('.sq-other', { hasText: '19784 isn’t on the list' }).waitFor({ timeout: 45000 });
  await t.shot('sign-not-on-list');
  await t.tap('.sq-other');
  await sleep(300);
  await t.shot('sign-add-team');
  t.ok((await t.p.locator('.sc-add input').first().inputValue()) === '19784', 'Add a team opens with it');
  await t.p.locator('.sc-add input').nth(1).fill('Zigzag Yaks');
  await t.tap('.sc-add .btn.primary');
  await t.p.locator('.sq-pitone h2', { hasText: '19784' }).waitFor();
  t.ok((await t.db()).scoutTeams.some((x) => x.number === 19784 && x.name === 'Zigzag Yaks'), 'it is on the list now, and their pit is open');
}, { sign: true });
await scene('14 sign: a slow first download', async (t) => {
  // 27 seconds to get the reader: more than the time it has to read.
  await t.ctx.route(/traineddata/, async (r) => {
    await sleep(27000);
    await r.continue().catch(() => {});
  });
  await t.pit();
  await t.p.locator('[data-sign-input]').setInputFiles(await signOf(t.p, '9773', 'Torque Titans'));
  await sleep(1500);
  t.ok(await t.has('.sq-sign-wait', 'Getting the sign reader ready'), 'says what it’s waiting for');
  await t.shot('sign-getting');
  await t.p.locator('.sq-guess b').waitFor({ timeout: 60000 }).catch(() => {});
  t.ok((await t.p.locator('.sq-guess b').textContent().catch(() => '')) === '9773', 'and still reads the sign');
}, { sign: true });
await scene('14 sign: leaving while it starts', async (t) => {
  const mine = () => t.p.workers().length;
  const before = mine();
  await t.pit();
  await sleep(4000); // (its files are here)
  await t.p.locator('[data-sign-input]').setInputFiles(await signOf(t.p, '9773', 'Torque Titans'));
  for (let i = 0; i < 400 && mine() === before; i++) await sleep(5);
  t.ok(mine() > before, 'the reader starts');
  await t.p.evaluate(() => (history.back(), setTimeout(() => history.back(), 60)));
  await t.p.locator('main.at-home').waitFor();
  await sleep(6000);
  t.ok(mine() === before, `nothing of it runs on after you leave (${mine() - before})`);
}, { sign: true });
await browser.close();
console.log(`${passed} ok, ${failed} failed`);
process.exit(failed ? 1 : 0);
