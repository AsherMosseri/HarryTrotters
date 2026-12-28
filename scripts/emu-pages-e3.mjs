// Emulator check for Resources, the electrical diagram, the Roster, the Lab
// log and the Wishlist (4.0) through the real app: what each save leaves in
// Firestore, and what two people see. Above all, the electrical editor never
// changes a wire by itself: Tidy up saves nothing until Keep, and then only
// where the parts sit.
// Names are made up. Run inside:
//   timeout 600 npx firebase-tools@15.39.0 emulators:exec --only firestore,auth --project demo-fixe3 "node scripts/emu-pages-e3.mjs"
import { registerHooks } from 'node:module';
import { checks } from './assert.mjs';
import { db, idOf, realApp, sleep } from './real-app.mjs';

// electrical.js imports the hub photos; Node just needs a name for them.
registerHooks({
  load: (url, context, next) =>
    url.endsWith('.webp') ? { format: 'module', source: `export default ${JSON.stringify(url)}`, shortCircuit: true } : next(url, context),
});
const { defaultDiagram } = await import('../src/electrical.js');

const { eq, ok, done } = checks();
const DAY = 86400000;
const now = Date.now();
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-CA');
const get = async (path) => (await db.doc(path).get()).data();
const all = async (col) => (await db.collection(col).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms;
  let got = await fn();
  while (!got && Date.now() < end) {
    await sleep(200);
    got = await fn();
  }
  return got;
};

await db.doc('settings/controls').set({ v4Live: true, v4LiveAt: now - 40 * DAY });
// A messy drawing: every part somewhere odd, the wires as they are for real.
const start = defaultDiagram();
const messy = start.parts.map((p, i) => ({ ...p, x: ((i * 379) % 900) - 200, y: ((i * 631) % 1200) - 100 }));
const older = { parts: start.parts, wires: start.wires.slice(1), by: 'Rory Vale', at: now - 9 * DAY };
await db.doc('diagrams/electrical').set({ parts: messy, wires: start.wires, history: [older], updatedBy: 'Rory Vale', updatedAt: now - 3 * DAY });
await db.doc('roles/kim-vale').set({ name: 'Kim Vale', title: '', subteams: ['Team Management', 'Electrical'], responsibilities: [], grade: 11 });
await db.doc('roles/ola-reed').set({ name: 'Ola Reed', title: '', subteams: ['CAD'], responsibilities: ['CAD', 'Prints the plates'], grade: 9 });
await db.doc('roles/rory-vale').set({ name: 'Rory Vale', title: 'Builder', subteams: ['Assembly'], responsibilities: ['Keeps the bolts sorted'], grade: 10, addedAt: 1700000000000 });
// Marked active: with no lab time at all they'd be folded under Inactive.
await db.doc('settings/team').set({ inactive: { 'rory-vale': { name: 'Rory Vale', mode: 'active', at: now } } }, { merge: true });
await db.collection('tasks').add({ title: 'Print plates', status: 'todo', assignees: ['Rory Vale'], dueDate: '2026-11-02', createdBy: 'Kim Vale', createdAt: now - 60 * DAY, order: 1 });
// Three days of logs: one last week, one five weeks ago, one the day the lab log started.
const logOn = async (ms, person, note, more = {}) => {
  const day = dayOf(ms);
  const id = `${day}_${idOf(person)}`;
  await db.doc(`labLogs/${id}`).set({ day, person, uid: idOf(person), areas: ['cad'], tasks: [], note, photos: [], shiftIds: [], at: ms, ...more });
  return id;
};
const newest = await logOn(now - 8 * DAY, 'Rory Vale', 'Cut the side plates');
await logOn(now - 9 * DAY, 'Ola Reed', 'Drew the intake');
const first = await logOn(Date.parse('2026-10-29T18:00:00Z'), 'Ola Reed', 'Found the oldest bracket', { tasks: [{ id: null, title: 'Bracket', area: 'cad', outcome: 'stuck', blocker: 'No screws' }] });
for (const id of [newest, first])
  await db.doc(`channels/lab-log/messages/labentry-${id}`).set({ text: '', by: 'Trotbot', byUid: 'trotbot', bot: true, at: now - 8 * DAY, four: true, labEntry: true, labLog: id, mentions: [], taskIds: [], replyTo: null, photo: null, reactions: { '👏': { kim: 'Kim Vale' } } });

const app = await realApp();
const kim = await app.open('Kim Vale', { manager: true });
const ola = await app.open('Ola Reed', { vp: 'phone' });
const click = (p, sel) => p.locator(sel).first().click();
const step = async (name, p, fn) => {
  try {
    await fn();
  } catch (e) {
    await p.screenshot({ path: `${process.env.SHOTS || '/tmp'}/emu-e3-${name}.png` }).catch(() => {});
    ok(false, `${name}: ran to the end`, String(e).slice(0, 500));
  }
};

await step('diagram', kim, async () => {
  const wires = JSON.stringify(start.wires);
  const strip = (parts) => JSON.stringify(parts.map(({ x, y, side, ...rest }) => rest)); // eslint-disable-line no-unused-vars
  const saved = () => get('diagrams/electrical');
  const at = (await saved()).updatedAt;
  await kim.go('resources');
  await click(kim, '.res-diagram-pic');
  await kim.locator('.dg-screen').waitFor();
  await sleep(1500);
  eq((await saved()).updatedAt, at, 'opening and looking at the diagram saves nothing');
  const tool = (t) => click(kim, `.dg4-tools button:has-text("${t}")`);
  await click(kim, '.dg4-head button:has-text("Edit")');
  await tool('Tidy');
  await kim.locator('.dg4-keep').waitFor();
  await sleep(2500);
  eq((await saved()).updatedAt, at, 'Tidy up on its own saves nothing');
  await tool('Put back');
  await sleep(2500);
  eq((await saved()).updatedAt, at, 'Put back: still nothing saved');
  await tool('Tidy');
  await kim.locator('.dg4-keep').waitFor();
  await tool('Keep');
  await until(async () => (await saved()).updatedAt !== at);
  let d = await saved();
  ok(d.updatedAt !== at && d.updatedBy === 'Kim Vale', 'Keep saves it');
  eq(JSON.stringify(d.wires), wires, 'Keep: every wire is exactly as it was');
  eq(strip(d.parts), strip(messy), 'Keep: every part is the same; only where it sits changed');
  ok(JSON.stringify(d.parts) !== JSON.stringify(messy), 'Keep: they did move');
  eq(JSON.stringify([d.history[0].parts, d.history[0].wires, d.history[0].by]), JSON.stringify([messy, start.wires, 'Rory Vale']), 'the version from before is kept in Versions');
  await tool('Undo');
  await until(async () => JSON.stringify((await saved()).parts) === JSON.stringify(messy));
  eq(JSON.stringify((await saved()).parts), JSON.stringify(messy), 'one Undo puts every part back');
  // Restore asks first.
  const before = JSON.stringify((await saved()).wires);
  const restore = async () => {
    await click(kim, '.dg4-head .row-menu-btn');
    await click(kim, '.row-menu-pop button:has-text("Versions")');
    await kim.locator('.dg-history button').last().click();
    await sleep(500);
  };
  await restore();
  await kim.locator('.dialog').last().getByRole('button', { name: 'Cancel' }).click();
  await sleep(2500);
  eq(JSON.stringify((await saved()).wires), before, 'Restore, then Cancel: nothing changed');
  await kim.locator('.dg-history button').last().click();
  await sleep(500);
  await kim.locator('.dialog').last().locator('button').last().click();
  await until(async () => (await saved()).wires.length === start.wires.length - 1);
  d = await saved();
  eq(JSON.stringify([d.parts, d.wires]), JSON.stringify([older.parts, older.wires]), 'Restore, then yes: exactly that version');
});

await step('resources', ola, async () => {
  await ola.go('resources');
  await click(ola, 'button:has-text("Add link")');
  await ola.fill('#rs4-url', 'cad.example.com/robot');
  await ola.fill('#rs4-title', 'Robot CAD');
  await click(ola, '.d4-go');
  const mine = await until(async () => (await all('resources'))[0]);
  eq([mine?.title, mine?.url, mine?.by], ['Robot CAD', 'https://cad.example.com/robot', 'Ola Reed'], 'a link added');
  ok(!(await ola.locator('.rs4-links >> text=Remove').count()), 'Edit and Remove are out of the way');
  await click(ola, '.rs4-head button:has-text("Edit")');
  await ola.locator('main button', { hasText: /^Edit$/ }).last().click();
  await ola.fill('#rs4-title', 'Robot CAD v2');
  await click(ola, '.d4-go');
  await until(async () => (await all('resources'))[0]?.title === 'Robot CAD v2');
  eq((await all('resources')).map((r) => [r.title, r.url, r.by]), [['Robot CAD v2', 'https://cad.example.com/robot', 'Ola Reed']], 'a link edited');
});

await step('roster', kim, async () => {
  await kim.go('team');
  const row = (p, n) => p.locator('.rt4-row', { hasText: n }).first();
  await row(kim, 'Rory Vale').click();
  const sheet = kim.locator('.rt4-sheet');
  const text = await sheet.innerText();
  ok(/1 open/.test(text), 'team management sees open tasks', text);
  const late = /overdue/.test(text);
  await sheet.locator('button:has-text("Edit")').click();
  await kim.fill('#p4-role', 'Build lead');
  await click(kim, '.d4-go');
  await until(async () => (await get('roles/rory-vale')).title === 'Build lead');
  const { updatedAt, updatedBy, ...r } = await get('roles/rory-vale'); // eslint-disable-line no-unused-vars
  eq(r, { name: 'Rory Vale', title: 'Build lead', subteams: ['Assembly'], responsibilities: ['Keeps the bolts sorted'], grade: 10, addedAt: 1700000000000, removed: false }, 'editing a role changes only the role');
  // A teammate: open tasks, never how many are late (it's a break when nothing turns late).
  await ola.go('team');
  await row(ola, 'Rory Vale').click();
  const seen = await ola.locator('.rt4-sheet').innerText();
  ok(/1 open/.test(seen) && !/overdue/.test(seen), `a teammate doesn’t see the overdue count (team management ${late ? 'does' : 'has none to see today'})`, seen);
  ok(!(await ola.locator('.rt4-sheet button:has-text("Edit")').count()), 'and has no Edit');
  await kim.go('team');
  await click(kim, 'button:has-text("Add a person")');
  await kim.fill('#p4-who', 'Pat Moss');
  await kim.locator('.sub-toggle:has-text("CAD")').click();
  await click(kim, '.d4-go');
  const pat = await until(async () => (await all('roles')).find((x) => x.name === 'Pat Moss'));
  eq([pat?.subteams, pat?.title, pat?.responsibilities], [['CAD'], '', []], 'a person added with a name and a subteam');
});

await step('lablog', ola, async () => {
  await ola.go('lablog');
  await ola.locator('.llp-entry').first().waitFor();
  const card = ola.locator('.llp-day', { hasText: 'Cut the side plates' });
  await card.locator('.llp-react.has').waitFor();
  eq(await card.locator('.llp-react').count(), 2, 'under a log: the reaction someone left, and one button to add yours');
  await card.locator('.llp-react-add').click();
  await ola.locator('.llp-react[aria-label^="💡"]').first().click();
  const got = await until(async () => (await get(`channels/lab-log/messages/labentry-${newest}`)).reactions?.['💡']);
  eq(Object.values(got || {}), ['Ola Reed'], 'the reaction is saved');
  await ola.locator('.llp-react.mine').first().click();
  await until(async () => !Object.keys((await get(`channels/lab-log/messages/labentry-${newest}`)).reactions?.['💡'] || {}).length);
  eq(Object.keys((await get(`channels/lab-log/messages/labentry-${newest}`)).reactions?.['💡'] || {}), [], 'and taken back with one tap');
  // Older logs aren't loaded at first; search, Blockers and the streak still reach them.
  await ola.locator('.llp-search input').fill('oldest bracket');
  await ola.locator('.llp-entry', { hasText: 'Found the oldest bracket' }).waitFor({ timeout: 20000 });
  ok(true, 'search finds a log from the first week');
  await ola.locator('.llp-search input').fill('');
  await ola.locator('.llp-tabs [role=tab]', { hasText: 'Blockers' }).click();
  await ola.locator('.llp-blocker', { hasText: 'No screws' }).waitFor({ timeout: 20000 });
  ok(true, 'Blockers has the one from the first week');
  // Team management's week: nobody has logged this week, so it opens on the last one that has logs.
  await kim.go('lablog');
  await kim.locator('.llp-tabs [role=tab]', { hasText: 'Team' }).click();
  await kim.locator('.llp-week .stat-tiles').waitFor();
  const who = await kim.locator('.llp-week').innerText();
  ok(/Rory/.test(who) && !/This week/.test(who), 'the summary opens on the latest week with logs', who);
});

await step('wishlist', kim, async () => {
  await ola.go('wishlist');
  await ola.locator('.empty-card').waitFor();
  eq(await ola.locator('main.wishlist button').count(), 1, 'an empty wishlist: the card and its one button');
  await click(ola, 'button:has-text("Add a wish")');
  // As people type it: no https://.
  await ola.locator('.wish-dialog input[inputmode=url]').fill('www.gobilda.com/mecanum-wheel-set/');
  await click(ola, '.wish-dialog button:has-text("Add wish")');
  const w = await until(async () => (await all('wishes'))[0]);
  eq([w?.name, w?.url, w?.category, w?.price, w?.by, w?.status], ['Mecanum wheel set', 'https://www.gobilda.com/mecanum-wheel-set/', 'other', null, 'Ola Reed', 'wished'], 'a wish from a link alone: named, no category picked goes to Other');
  eq(await ola.locator('.wish-card a[href]').first().getAttribute('href'), 'https://www.gobilda.com/mecanum-wheel-set/', 'its link on the card opens the store');
  await db.doc(`wishes/${w.id}`).update({ category: 'tools' });
  await kim.go('wishlist');
  await kim.locator('.wish4-top .row-menu-btn').click();
  await kim.getByRole('menuitem', { name: 'Categories' }).click();
  const names = await kim.locator('.wc4-name').allInnerTexts();
  await kim.locator('.wc4-main', { hasText: 'Tools' }).click();
  await click(kim, '.wc4-delete');
  await sleep(400);
  await kim.locator('.dialog').last().getByRole('button', { name: 'Cancel' }).click();
  eq(await kim.locator('.wc4-name').allInnerTexts(), names, 'Delete, then Cancel: still there');
  await click(kim, '.wc4-delete');
  await sleep(400);
  await kim.locator('.dialog').last().getByRole('button', { name: 'Delete' }).click();
  await sleep(400);
  eq((await get('settings/wishlist')) || null, null, 'nothing is saved before Save');
  await kim.locator('.wc4-row').first().locator('.cl-grip').press('ArrowDown');
  await click(kim, '.wc4 .d4-go');
  const cats = await until(async () => (await get('settings/wishlist'))?.categories);
  const want = names.filter((n) => n !== 'Tools');
  eq(cats?.map((c) => c.name), [want[1], want[0], ...want.slice(2)], 'the new list, in the new order');
  await until(async () => (await get(`wishes/${w.id}`)).category === 'other');
  eq([(await get(`wishes/${w.id}`)).category, (await get(`wishes/${w.id}`)).name], ['other', 'Mecanum wheel set'], 'the deleted category’s wish is in Other');
});

// Two people with the category editor open at once.
const lee = await app.open('Lee Hart', { manager: true });
const saved = async () => (await get('settings/wishlist')).categories.map((c) => c.name);
const openCats = async (p) => {
  await p.locator('.wish4-top .row-menu-btn').click();
  await p.getByRole('menuitem', { name: 'Categories' }).click();
  await p.locator('.wc4').waitFor();
};
const rename = async (p, from, to) => {
  await p.locator('.wc4-main', { hasText: from }).click();
  await p.locator('.wc4-edit input').fill(to);
};
const save = (p) => click(p, '.wc4 .d4-go');
const closed = (p) => p.locator('.wc4').waitFor({ state: 'detached' });
await step('categories', kim, async () => {
  await lee.go('wishlist');
  await kim.go('wishlist');
  await openCats(kim);
  await openCats(lee);
  await lee.locator('.wc4-add').click();
  await lee.locator('.wc4-edit input').fill('Field parts');
  await save(lee);
  await closed(lee);
  const field = (await until(async () => (await get('settings/wishlist')).categories.find((c) => c.name === 'Field parts')))?.id;
  const [w] = await all('wishes');
  await db.doc(`wishes/${w.id}`).update({ category: field });
  await kim.locator('.wish-group', { hasText: 'Field parts' }).waitFor();
  const was = await saved();
  await rename(kim, 'Intake', 'Pickup');
  await save(kim);
  await closed(kim);
  eq(await saved(), was.map((n) => (n === 'Intake' ? 'Pickup' : n)), 'a category someone added while the editor was open stays, with the rename');
  eq((await get(`wishes/${w.id}`)).category, field, 'and so does the wish in it');

  // They delete one and rename another; I move one.
  await openCats(kim);
  await openCats(lee);
  await lee.locator('.wc4-main', { hasText: 'Spares' }).click();
  await click(lee, '.wc4-delete');
  await lee.locator('.dialog').last().getByRole('button', { name: 'Delete' }).click();
  await sleep(400);
  await rename(lee, 'Software', 'Apps');
  await save(lee);
  await closed(lee);
  const theirs = await saved();
  await kim.locator('.wc4-row').first().locator('.cl-grip').press('ArrowDown');
  await save(kim);
  await closed(kim);
  eq(await saved(), [theirs[1], theirs[0], ...theirs.slice(2)], 'deleted and renamed by the other: still so, and my move counts');
  ok(!theirs.includes('Spares') && theirs.includes('Apps'), 'theirs had saved', theirs);

  // Both press Save at the same moment, a few times.
  for (const n of [1, 2, 3]) {
    await openCats(kim);
    await openCats(lee);
    await rename(kim, n === 1 ? 'Pickup' : `Pickup ${n - 1}`, `Pickup ${n}`);
    await rename(lee, n === 1 ? 'Arm & lift' : `Arm ${n - 1}`, `Arm ${n}`);
    await Promise.all([save(kim), save(lee)]);
    await Promise.all([closed(kim), closed(lee)]);
    const now = await saved();
    ok(now.includes(`Pickup ${n}`) && now.includes(`Arm ${n}`), `two saves at the same moment: neither is lost (${n})`, now);
  }

  // Offline: the editor closes, and it's sent when the Wi-Fi is back.
  await openCats(kim);
  await kim.context().setOffline(true);
  await rename(kim, 'Pickup 3', 'Roller');
  await save(kim);
  await closed(kim);
  await kim.locator('.wc4').waitFor({ state: 'detached' });
  ok(!(await saved()).includes('Roller'), 'offline: not sent yet');
  await kim.context().setOffline(false);
  ok(await until(async () => (await saved()).includes('Roller'), 30000), 'back online: sent');
  eq((await get(`wishes/${w.id}`)).category, field, 'and the wish is still in its category');
});

// The Lab log with no connection: what this device has, and never "that's all of them".
await step('offline', lee, async () => {
  const page = (name) => lee.locator('.sidebar').getByRole('button', { name, exact: true }).first().click();
  const end = lee.locator('.llp-end');
  const said = (t) => end.locator('p', { hasText: t }).waitFor({ timeout: 30000 });
  const find = (t) => lee.locator('.llp-search input').fill(t);
  const oldestLog = lee.locator('.llp-entry', { hasText: 'Found the oldest bracket' });
  const exportNow = async () => {
    await lee.locator('.llp-export').first().click();
    await lee.locator('.nb-dialog').getByRole('radio', { name: 'This season' }).click();
    await lee.locator('.nb-dialog select').last().selectOption('');
    await sleep(2500);
    const got = [await lee.locator('.nb-dialog .nb-short').allInnerTexts(), await lee.locator('.nb-out').inputValue()];
    await lee.locator('.nb-dialog').getByRole('button', { name: 'Close' }).click();
    return { warns: got[0].join(), text: got[1] };
  };
  // This device has only ever seen the last month's logs.
  await lee.go('today');
  await sleep(3000);
  await lee.context().setOffline(true);
  await page('Lab log');
  await said('You’re offline');
  ok((await lee.locator('.llp-entry', { hasText: 'Cut the side plates' }).count()) === 1, 'offline: the logs saved on the device are there');
  ok(!/every log/.test(await end.innerText()), 'offline: it doesn’t say that’s every log', await end.innerText());
  await find('oldest bracket');
  await sleep(1500);
  ok(!(await lee.locator('.empty-card').count()), 'offline: a search with no match doesn’t say there are none');
  await find('');
  await lee.locator('.llp-tabs [role=tab]', { hasText: 'Blockers' }).click();
  await sleep(500);
  const blocked = await lee.locator('.llp-blockers').innerText();
  ok(!/Nothing’s blocked/.test(blocked), 'offline: Blockers doesn’t say nothing’s blocked', blocked);
  await lee.locator('.llp-tabs [role=tab]', { hasText: 'Team' }).click();
  await sleep(500);
  const team = await lee.locator('.llp-missing').innerText();
  ok(!/Everyone’s logged/.test(team), 'offline: Team doesn’t say everyone’s logged', team);
  await lee.locator('.llp-tabs [role=tab]', { hasText: 'Days' }).click();
  let out = await exportNow();
  ok(/may be missing logs/.test(out.warns) && /side plates/.test(out.text) && !/oldest bracket/.test(out.text), 'offline: Export has what’s saved, and says it may be missing logs', out);

  await lee.context().setOffline(false);
  await said('every log');
  await find('oldest bracket');
  await oldestLog.waitFor();
  ok(true, 'back online: the rest loads by itself, and then that’s every log');
  await find('');
  out = await exportNow();
  ok(!out.warns && /oldest bracket/.test(out.text), 'back online: Export has them all and no warning', out.warns);

  // Offline again, on a page opened fresh: the older ones were saved by now.
  await page('Roster');
  await sleep(500);
  await lee.context().setOffline(true);
  await page('Lab log');
  await said('You’re offline');
  await find('oldest bracket');
  await oldestLog.waitFor();
  ok(true, 'offline later: older logs saved on the device show too');
  await lee.context().setOffline(false);
  await said('every log');

  await lee.goto(new URL(`/?open=${encodeURIComponent('labpage:log/2026-11-05_nobody-here')}`, lee.url()).href);
  await lee.locator('.llp-note', { hasText: 'That log isn’t there' }).waitFor();
  await lee.goto(new URL(`/?open=${encodeURIComponent(`labpage:log/${first}`)}`, lee.url()).href);
  await lee.locator('.llp-dialog', { hasText: 'Found the oldest bracket' }).waitFor();
  ok(!(await lee.locator('.llp-note').count()), 'a link to a log that’s gone says so; one to an old log opens it');
});

// The same fixes for everyone who doesn't have 4.0 yet.
await step('before4', ola, async () => {
  await db.doc('settings/controls').set({ v4Live: false });
  await db.doc('roles/ola-reed').update({ subteams: ['CAD', 'Electrical'] });
  await kim.go('team');
  ok(await until(async () => !(await kim.locator('.rt4-row').count()), 20000), 'without 4.0: the Roster as it was');
  await kim.locator('main button', { hasText: 'Add person' }).click();
  await kim.locator('.dialog input.input').first().fill('Sam Birch');
  await kim.locator('.dialog button', { hasText: 'Add to team' }).click();
  ok(!!(await until(async () => (await all('roles')).find((x) => x.name === 'Sam Birch'))), 'without 4.0: a person can be added too');
  // The older category editor: asks before a category goes, and again before its wishes move.
  const [w] = await all('wishes');
  await db.doc(`wishes/${w.id}`).update({ category: 'gear' });
  await kim.go('wishlist');
  const open = async () => {
    await kim.locator('main button', { hasText: 'Categories' }).first().click();
    await kim.locator('.wish-cats-dialog').waitFor();
  };
  const ask = async (name) => {
    await kim.locator('.ask, .dialog').last().getByRole('button', { name, exact: true }).click();
    await sleep(400);
  };
  await open();
  const cats = await saved();
  const list = (await get('settings/wishlist')).categories;
  await db.doc('settings/wishlist').update({ categories: [...list.slice(0, -1), { id: 'c-late', name: 'Added late', color: '#dc2626', icon: '🏁' }, list.at(-1)] });
  await kim.getByRole('button', { name: 'Remove Team gear' }).click();
  await ask('Delete');
  await kim.locator('.wish-cats-dialog .btn.primary').click();
  await sleep(400);
  const q = await kim.locator('.dialog').last().innerText();
  ok(/Move 1 wish to Other\?/.test(q), 'without 4.0: Save asks before a wish moves', q);
  await ask('Cancel');
  ok((await saved()).includes('Team gear') && (await get(`wishes/${w.id}`)).category === 'gear', 'Cancel: nothing saved or moved');
  await kim.locator('.wish-cats-dialog .btn.primary').click();
  await sleep(400);
  await ask('Save');
  await kim.locator('.wish-cats-dialog').waitFor({ state: 'detached' });
  eq(await saved(), [...cats.filter((n) => n !== 'Team gear' && n !== 'Other'), 'Added late', 'Other'], 'then yes: only that one went; one added meanwhile stays');
  eq((await get(`wishes/${w.id}`)).category, 'other', 'and its wish is in Other');
  await ola.go('resources');
  await click(ola, '.res-diagram-pic');
  await ola.locator('.dg-screen').waitFor();
  const was = JSON.stringify(await get('diagrams/electrical'));
  await ola.locator('.dg-screen button', { hasText: 'Versions' }).click();
  await ola.locator('.dg-history button').last().click();
  await sleep(500);
  await ola.locator('.dialog').last().getByRole('button', { name: 'Cancel' }).click();
  await sleep(2500);
  eq(JSON.stringify(await get('diagrams/electrical')), was, 'without 4.0: Restore asks first too, and Cancel changes nothing');
});

for (const [n, p] of [['Kim', kim], ['Ola', ola], ['Lee', lee]]) ok(!p.errors.length, `no errors on ${n}’s pages`, p.errors);
await app.close();
done();
