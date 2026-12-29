// Emulator check for the Match log, Batteries, Guess the score, Judging and
// Outreach (4.0) through the real app, the real rules and the real functions:
// what each save leaves in Firestore and what a teammate sees. A run saved
// before is never filled in or changed by the form around it, and a canceled
// round pays nobody.
// Names are made up. Needs dummy FTC_API_USER and FTC_API_KEY in
// functions/.secret.local. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth,functions --project demo-fixe4 "node scripts/emu-pages-e4.mjs"
import { checks } from './assert.mjs';
import { db, idOf, realApp, sleep } from './real-app.mjs';

const { eq, ok, done } = checks();
const PROJECT = process.env.GCLOUD_PROJECT;
const DAY = 86400000;
const now = Date.now();
const get = async (path) => (await db.doc(path).get()).data();
const all = async (col) => (await db.collection(col).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  let got = await fn();
  while (!got && Date.now() < end) {
    await sleep(200);
    got = await fn();
  }
  return got;
};

await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: now - 40 * DAY });
const people = ['Kim Vale', 'Ola Reed', 'Rory Vale', 'Sam Ortiz'];
for (const name of people) await db.doc(`roles/${idOf(name)}`).set({ name, title: '', subteams: name === 'Kim Vale' ? ['Team Management'] : ['CAD'], responsibilities: [], grade: 10 });
// Two runs from before: one with a drive team, one from a past event without.
const roles = { driver: 'Ola Reed', operator: 'Rory Vale', coach: 'Kim Vale', human: '' };
const old = {
  withTeam: { date: '2026-12-05', type: 'match', matchNumber: 'Q12', result: 'win', drivers: ['Ola Reed', 'Rory Vale'], roles, auto: 16, teleop: 41, endgame: 10, issues: '', notes: '', createdAt: now - 20 * DAY, createdBy: 'Kim Vale' },
  without: { date: '2026-11-14', type: 'match', matchNumber: 'Q16', result: 'loss', drivers: [], auto: 11, teleop: 30, endgame: 5, issues: '', notes: '', createdAt: now - 40 * DAY, createdBy: 'Kim Vale' },
};
for (const [id, run] of Object.entries(old)) await db.doc(`runs/${id}`).set(run);

const app = await realApp();
const kim = await app.open('Kim Vale', { manager: true });
const ola = await app.open('Ola Reed', { vp: 'phone' });
// The functions emulator, for calls the app makes to the real address.
const token = {}; // each person's sign-in, for calls the app wouldn't make
for (const p of [kim, ola])
  await p.route(/cloudfunctions\.net\//, async (r) => {
    const req = r.request();
    const name = new URL(req.url()).pathname.split('/').pop();
    const auth = req.headers().authorization;
    if (auth) token[p === kim ? 'kim' : 'ola'] = auth;
    if (req.method() === 'OPTIONS')
      return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, content-type', 'access-control-allow-methods': 'POST' } });
    const res = await fetch(`http://127.0.0.1:5001/${PROJECT}/us-central1/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth && { authorization: auth }) }, body: req.postData() });
    return r.fulfill({ status: res.status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: await res.text() });
  });
const call = async (who, name, data) => {
  const res = await fetch(`http://127.0.0.1:5001/${PROJECT}/us-central1/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: token[who] }, body: JSON.stringify({ data }) });
  const body = await res.json();
  return body.result ?? body;
};
const click = (p, sel) => p.locator(sel).first().click();
const btn = (text) => `button:text-is("${text}")`;
const step = async (name, p, fn) => {
  try {
    await fn();
  } catch (e) {
    await p.screenshot({ path: `${process.env.SHOTS || '/tmp'}/emu-e4-${name}.png` }).catch(() => {});
    ok(false, `${name}: ran to the end`, String(e).slice(0, 500));
  }
};
const newRun = async (known) => until(async () => (await all('runs')).find((r) => !known.includes(r.id)));

await step('runs', kim, async () => {
  await kim.go('runs');
  const cell = (t) => kim.locator(`tr:has-text("${t}")`).first();
  await cell('Q12').waitFor();
  const known = ['withTeam', 'without'];
  // Points left empty: a run with no score, not a 0.
  await click(kim, btn('Log a run'));
  await kim.locator('#r-date').waitFor();
  eq(await kim.locator('select[aria-label="Driver"]').inputValue().catch(() => ''), 'Ola Reed', 'a new run starts with the last run’s drive team');
  await click(kim, '.panel-foot .btn.primary, .dialog button.primary');
  const blank = await newRun(known);
  eq([blank?.auto, blank?.teleop, blank?.endgame, blank?.scored], [0, 0, 0, false], 'points left empty: saved as not scored');
  eq(blank?.roles?.driver, 'Ola Reed', 'with the drive team that was shown');
  known.push(blank?.id);
  // A typed 0 is a real 0.
  await kim.locator('#r-date').waitFor({ state: 'detached' });
  await click(kim, btn('Log a run'));
  await kim.locator('.points-row input, input[inputmode="numeric"]').first().fill('0');
  await click(kim, '.panel-foot .btn.primary, .dialog button.primary');
  const zero = await newRun(known);
  eq([zero?.auto, zero?.scored], [0, true], 'a typed 0: scored');
  await kim.locator('#r-date').waitFor({ state: 'detached' });
  // An older run without a drive team: opened, a note added, nothing else moves.
  await cell('Q16').click();
  await kim.locator('#r-date').waitFor();
  eq(await kim.locator('select[aria-label="Driver"]').inputValue().catch(() => 'none'), '', 'an older run without a drive team opens without one');
  await kim.locator('.dialog textarea').last().fill('Checked');
  await click(kim, '.panel-foot .btn.primary, .dialog button.primary');
  const saved = await until(async () => { const r = await get('runs/without'); return r.updatedAt || r.updatedBy ? r : null; });
  eq([saved?.auto, saved?.teleop, saved?.endgame, saved?.matchNumber, saved?.result, saved?.date], [11, 30, 5, 'Q16', 'loss', '2026-11-14'], 'its points, match, result and day stay');
  eq(Object.values(saved?.roles || {}).some(Boolean), false, 'and nobody is filled in');
  eq(await get('runs/withTeam'), old.withTeam, 'the other older run isn’t touched');
});

await step('batteries', kim, async () => {
  await kim.go('runs');
  await click(kim, btn('Add a battery'));
  await kim.locator('.bat-swatch').nth(2).click();
  await click(kim, btn('Add another'));
  await until(async () => (await all('batteries')).length === 1);
  await sleep(300);
  await click(kim, btn('Add battery'));
  const two = await until(async () => { const l = await all('batteries'); return l.length === 2 && l; });
  eq((two || []).map((b) => b.label).sort(), ['1', '2'], 'two packs added in a row, numbered on');
});

await step('guess', ola, async () => {
  await kim.go('runs');
  await click(kim, 'button:has-text("Start guessing")');
  const round = await until(async () => (await all('predictions'))[0]);
  eq(round?.status, 'open', 'a round opens');
  await ola.go('runs');
  await ola.locator('.guess-form input').fill('42');
  await click(ola, btn('Guess'));
  await until(async () => (await get(`predictions/${round.id}`)).guessers?.length === 1);
  eq(await ola.locator(btn('Cancel round')).count(), 0, 'someone else has no Cancel round');
  const before = (await all('coinLedger')).length + (await all('coins')).length;
  eq((await call('ola', 'predict', { action: 'cancel', id: round.id })).error, 'Only whoever started it (or team management) can cancel it.', 'and the server refuses it from them');
  eq((await get(`predictions/${round.id}`)).status, 'open', 'still open');
  await click(kim, btn('Cancel round'));
  await click(kim, btn('Keep it'));
  await sleep(500);
  eq((await get(`predictions/${round.id}`)).status, 'open', 'Keep it: still open');
  await click(kim, btn('Cancel round'));
  await kim.locator(btn('Keep it')).waitFor();
  await kim.locator(btn('Cancel round')).last().click();
  const gone = await until(async () => { const r = await get(`predictions/${round.id}`); return r.status === 'void' && r; });
  eq([gone?.status, gone?.note], ['void', 'Canceled by Kim Vale'], 'canceled');
  await sleep(1500);
  eq((await all('coinLedger')).length + (await all('coins')).length, before, 'and no coins moved');
});

await step('judging', kim, async () => {
  await kim.go('judging');
  await click(kim, '[data-tour=judging-questions]');
  await click(kim, btn('Add a question'));
  await kim.locator('#jq-text').fill('What broke first?');
  await click(kim, '.jd-add-notes');
  await kim.locator('#jq-notes').fill('The string lift.\nThen the fix.');
  await click(kim, btn('Add question'));
  const q = await until(async () => (await all('judging')).find((x) => x.text === 'What broke first?'));
  eq(q?.notes, 'The string lift.\nThen the fix.', 'a question saved with its answer notes');
  // A teammate reads them, and can't change them.
  await ola.go('judging');
  await click(ola, '[data-tour=judging-questions]');
  const row = ola.locator('.jd-row', { hasText: 'What broke first?' });
  await row.locator('summary').click();
  ok(await row.locator('text=The string lift.').isVisible(), 'a teammate can read them');
  eq(await row.locator('.row-menu-btn').count(), 0, 'and has no Edit');
  eq((await call('ola', 'ftcTools', { action: 'question', id: q.id, text: q.text, topic: q.topic, who: [], notes: 'x' })).error?.message, 'Only team management can change the questions.', 'and the server refuses it from them');
  // An app from before the notes edits the question: they stay.
  await call('kim', 'ftcTools', { action: 'question', id: q.id, text: 'What broke first this year?', topic: q.topic, who: [] });
  eq([(await get(`judging/${q.id}`)).text, (await get(`judging/${q.id}`)).notes], ['What broke first this year?', q.notes], 'an edit from an older app keeps them');
  // Reorder: the last question to the top with the arrow key.
  await click(kim, '.jd-bar .row-menu-btn');
  await click(kim, 'button:has-text("Reorder questions")');
  const last = kim.locator('.jd-order-row .cl-grip').last();
  await last.focus();
  await kim.keyboard.press('ArrowUp');
  await sleep(300);
  await click(kim, '.dialog .d4-go');
  const moved = await until(async () => { const l = await all('judging'); const me = l.find((x) => x.id === q.id); return l.filter((x) => 'order' in x && x.order > me.order).length === 1 && me; });
  eq(moved?.notes, q.notes, 'moved up one, notes still there');
  // Emptied: gone.
  const mine = kim.locator('.jd-row', { hasText: 'What broke first this year?' });
  await mine.locator('.row-menu-btn').click();
  await click(kim, '.row-menu-pop button:has-text("Edit")');
  await kim.locator('#jq-notes').fill('');
  await click(kim, '.dialog .d4-go');
  ok(await until(async () => !('notes' in (await get(`judging/${q.id}`)))), 'emptying the box takes them off');
});

await step('outreach', kim, async () => {
  await kim.go('outreach');
  await kim.locator('.empty-card').waitFor();
  eq([await kim.locator(btn('Log an event')).count(), await kim.locator('button:has-text("Export")').count()], [1, 0], 'nothing logged: one button, no Export');
  await click(kim, btn('Log an event'));
  await kim.locator('#or-title').fill('Library demo');
  ok(await kim.locator('.d4-go').isDisabled(), 'no hours yet: Save is off');
  eq(await kim.locator('.or-missing').textContent(), 'Still needed: hours for Kim.', 'and it says why');
  await kim.locator('.or-hour-row input').first().fill('2');
  await click(kim, '.or-dialog .d4-more');
  await kim.locator('#or-link').fill('kim@example.org');
  eq(await kim.locator('.or-missing').textContent(), 'That looks like an email address. A link looks like library.org/robots.', 'an email address isn’t a link, and it says why');
  await kim.locator('#or-link').fill('localhost.example.org/robots');
  await click(kim, '.or-dialog .d4-go');
  const ev = await until(async () => (await all('outreach'))[0]);
  eq([ev?.link, ev?.hours], ['https://localhost.example.org/robots', { 'Kim Vale': 2 }], 'a link typed without https:// is saved with it');
  await ola.go('outreach');
  await ola.locator('.or-event').waitFor();
  eq(await ola.locator('a[href="https://localhost.example.org/robots"]').count(), 1, 'and a teammate’s link opens it');
  ok(await kim.locator('button:has-text("Export")').first().isEnabled(), 'Export is there now');
  const mail = await call('kim', 'ftcTools', { action: 'outreach', title: 'Fair', kind: 'demo', date: '2026-12-05', hours: { 'Kim Vale': 1 }, link: 'kim@example.org' });
  ok(/email address/.test(mail.error?.message || mail.error || ''), 'the server refuses it too', JSON.stringify(mail).slice(0, 200));
});

// The pit screen: only Win tapped isn't 0 points; a typed 0 is; an official
// score over the first one counts even though it was saved with no points.
await step('pit', ola, async () => {
  const event = { event: 'USFL2', red: [], blue: [] };
  await db.doc('matches/m1').set({ label: 'Q31', time: Date.now() - 20 * 60000, ...event });
  await db.doc('settings/team').set({ compMode: 'on', compModeAt: Date.now(), compEvent: { code: 'USFL2', name: 'League Meet 2' } }, { merge: true });
  const runOf = (id) => until(async () => (await all('runs')).find((r) => r.matchId === id));
  await ola.go('today');
  await ola.locator('.sp-result button').first().click();
  await click(ola, '.sp-save');
  const won = await runOf('m1');
  eq([won?.auto, won?.result, won?.scored], [0, 'win', false], 'only Win tapped on the pit screen: saved with no points');
  eq((await get('matches/m1')).ours?.scored, false, 'and the match says so');
  // Its note's added later: Update with the boxes still blank.
  const update = async (what) => {
    await ola.go('runs');
    await ola.go('today');
    await what();
    const was = (await get(`runs/${won.id}`)).updatedAt?.toMillis();
    await click(ola, '.sp-save');
    await until(async () => (await get(`runs/${won.id}`)).updatedAt?.toMillis() !== was);
    return get(`runs/${won.id}`);
  };
  const lost = await update(() => ola.locator('.sp-result button').nth(1).click());
  eq([lost.result, lost.scored], ['loss', false], 'changed to Loss: still no points');
  const zero = await update(() => click(ola, '.sp-key[aria-label="0"]'));
  eq([zero.auto, zero.scored], [0, true], 'a typed 0 is a score');
  // As the official sync writes it: over the run, saying it was scored.
  await db.doc(`runs/${won.id}`).set({ scored: false }, { merge: true });
  const row = kim.locator('tr:has-text("Q31")').first();
  await kim.go('runs');
  await row.waitFor();
  ok(await until(async () => (await row.locator('[title="No points entered"]').count()) === 1), 'the Match log shows no points for it');
  await db.doc(`runs/${won.id}`).set({ auto: 0, teleop: 0, endgame: 0, scored: true, source: 'official' }, { merge: true });
  ok(await until(async () => (await row.locator('[title="No points entered"]').count()) === 0), 'an official 0 over it shows as a 0');
});

for (const [who, p] of [['Kim', kim], ['Ola', ola]]) eq(p.errors, [], `${who}'s page: no errors`);
await app.close();
done();
