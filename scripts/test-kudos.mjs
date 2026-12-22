// Kudos (4.0, functions/shared/kudos.js and functions/kudos.js): the one line
// (trimmed, newlines collapsed, 1 to 140 characters), who can get one (on
// the team now, not yourself), the limits (one per teammate a day, 10 a
// day), the ids (a double tap is one kudos), who can take one back, the
// notification, the 4.0 gate, and the server function on a pretend database
// (a double tap, give / take back / give again, moderation, the notification
// only for someone with 4.0 who hasn't switched it off). No coins anywhere.
// Made-up names only. Run: node scripts/test-kudos.mjs
import { checks } from './assert.mjs';
import * as K from '../functions/shared/kudos.js';
import { kudosFunctions } from '../functions/kudos.js';
import { teamDay } from '../functions/shared/coins.js';
import { readFileSync } from 'node:fs';

const { eq, ok, done } = checks();
const OWNER = 'Asher Mosseri';
const NOVA = 'Nova Quill';
const TESS = 'Tess Harbor';
const REMY = 'Remy Stone';
const GONE = 'Pip Larkin';
const team = {
  rename: (n) => (n === 'Tessa Harbor' ? TESS : n),
  roles: [{ name: NOVA }, { name: TESS }, { name: REMY }, { name: GONE, removed: true }],
  people: [],
  managers: [OWNER],
};
const send = (over = {}) => K.sendCheck({ me: NOVA, to: TESS, text: 'Fixed the intake jam before the meet', four: true, team, sent: [], ...over });

// ---------- the line ----------
eq(K.kudosLine('  Fixed   the intake\n\njam  '), 'Fixed the intake jam', 'newlines and runs of spaces become one space, trimmed');
eq(K.kudosLine('a\tb\r\nc\u2028d'), 'a b c d', 'tabs, Windows newlines and line separators too');
eq(K.kudosLine(null), '', 'nothing: empty');
eq(send().text, 'Fixed the intake jam before the meet', 'a good line goes through as it is');
eq(send({ text: 'Great\nwork\n' }).text, 'Great work', 'a pasted newline is collapsed');
eq(send({ text: '   ' }).error, 'Write one line about what they did.', 'only spaces: refused');
eq(send({ text: '\u200b\u200b' }).error, 'Write one line about what they did.', 'only invisible characters: refused');
eq(send({ text: 'x'.repeat(140) }).text?.length, 140, '140 characters is fine');
eq(send({ text: 'x'.repeat(141) }).error, 'That’s a bit long.', '141 is refused');
eq(send({ text: ` ${'x'.repeat(140)}  \n` }).text?.length, 140, 'spaces around 140 characters don’t count');
eq(K.kudosCount('x'.repeat(K.KUDOS_NEAR - 1)).show, false, 'the counter hides until near the limit');
eq(K.kudosCount('x'.repeat(K.KUDOS_NEAR)), { left: 140 - K.KUDOS_NEAR, show: true, over: false }, 'near the limit: the counter shows what’s left');
eq(K.kudosCount('x'.repeat(141)).over, true, 'over the limit');
eq(K.KUDOS_PLACEHOLDER.startsWith('What did they do?'), true, 'the placeholder asks what they did');

// ---------- who ----------
eq(send({ to: NOVA }).error, 'Kudos are for teammates.', 'not yourself');
eq(send({ to: ' nova  quill ' }).error, 'Kudos are for teammates.', 'not yourself under another spelling');
eq(send({ to: 'Zed Nobody' }).error, 'Zed isn’t on the team.', 'someone not on the team');
eq(send({ to: GONE }).error, 'Pip isn’t on the team.', 'someone team management removed');
eq(send({ to: 'Trotbot' }).error, 'Who are they for?', 'not Trotbot');
eq(send({ to: '' }).error, 'Who are they for?', 'nobody');
eq(send({ to: OWNER }).to, OWNER, 'team management counts as on the team');
eq(send({ to: 'Tessa Harbor' }).to, TESS, 'an old name is the person’s name now');
eq(send({ four: false }).error, 'Coming soon.', 'without 4.0: Coming soon');

// ---------- limits ----------
eq(send({ sent: ['tess-harbor'] }).error, 'You already gave Tess kudos today.', 'one per teammate a day');
eq(send({ sent: ['remy-stone'] }).to, TESS, 'someone else today: fine');
const nine = Array.from({ length: 9 }, (_, i) => `p${i}`);
eq(send({ sent: nine }).to, TESS, 'the 10th today is fine');
eq(send({ sent: [...nine, 'p9'] }).error, 'That’s 10 kudos today.', 'the 11th is refused');
eq(send({ sent: ['p1', 'p1', 'p1'] }).to, TESS, 'a doubled entry counts once');
eq(K.sentAfter(['remy-stone'], 'tess-harbor'), ['remy-stone', 'tess-harbor'], 'the day’s list grows');
eq(K.sentAfter(['tess-harbor'], 'tess-harbor'), ['tess-harbor'], 'and never doubles');

// ---------- ids ----------
eq(K.kudosId('2026-12-22', NOVA, TESS), '2026-12-22_nova-quill_tess-harbor', 'the day, the sender and the teammate');
eq(K.kudosId('2026-12-22', ' nova quill', 'TESS HARBOR'), K.kudosId('2026-12-22', NOVA, TESS), 'spellings make the same id');
eq(K.validKudosId('2026-12-22_nova-quill_tess-harbor'), true, 'a real id');
for (const bad of ['', 'x', '../kudos', '2026-12-22_a/b_c', 5, null]) eq(K.validKudosId(bad), false, `not an id: ${JSON.stringify(bad)}`);
eq(Object.keys(K.kudosDoc({ to: TESS, from: NOVA, text: 'hi', at: 1, coins: 50, xp: 9 })), ['to', 'from', 'text', 'at'], 'a kudos is only to, from, text and at: no coins, no XP');

// ---------- taking one back ----------
const k = { to: TESS, from: NOVA, text: 'hi', at: 1 };
eq(K.removeCheck({ kudos: k, me: NOVA }), null, 'the sender can take it back');
eq(K.removeCheck({ kudos: k, me: REMY, admin: true }), null, 'team management can (moderation)');
eq(K.removeCheck({ kudos: k, me: TESS })?.error, 'Only the person who gave it can take it back.', 'the teammate who got it can’t');
eq(K.removeCheck({ kudos: k, me: REMY })?.error, 'Only the person who gave it can take it back.', 'someone else can’t');
eq(K.removeCheck({ kudos: { ...k, from: 'Nova Q' }, me: NOVA, rename: (n) => (n === 'Nova Q' ? NOVA : n) }), null, 'the sender after a rename');
eq(K.removeCheck({ kudos: null, me: REMY }), null, 'already gone: nothing to refuse');
eq(K.removeCheck({ kudos: k, me: NOVA, four: false })?.error, 'Coming soon.', 'without 4.0: Coming soon');
eq(K.canRemove(k, { name: NOVA }), true, 'the remove control: the sender');
eq(K.canRemove(k, { name: REMY, admin: true }), true, 'the remove control: team management');
eq(K.canRemove(k, { name: TESS }), false, 'the remove control: not the teammate');

// ---------- the notification and the profile ----------
eq(
  K.kudosNote({ id: 'd_n_t', from: NOVA, to: TESS, text: 'Great work' }),
  { to: TESS, type: 'kudos', title: 'Kudos from Nova', body: 'Great work', open: 'kudos:d_n_t', by: NOVA, kudos: 'd_n_t' },
  'Kudos from Nova, the line, and it opens their profile at Kudos',
);
const list = [
  { id: 'a', to: TESS, from: NOVA, text: 'one', at: 10 },
  { id: 'b', to: REMY, from: NOVA, text: 'two', at: 30 },
  { id: 'c', to: 'Tessa Harbor', from: REMY, text: 'three', at: 20 },
  { id: 'd', to: TESS, from: REMY, at: 40 },
];
eq(K.kudosFor(list, TESS, team.rename).map((x) => x.id), ['c', 'a'], 'someone’s kudos, newest first, old names too, broken ones left out');
eq(K.kudosFor(null, TESS), [], 'nothing loaded yet');

// ---------- the server function, on a pretend database ----------
function fakeDb(seed = {}) {
  const docs = new Map(Object.entries(seed));
  const snap = (path) => {
    const data = docs.get(path);
    return { id: path.split('/').pop(), exists: data !== undefined, data: () => (data === undefined ? undefined : structuredClone(data)), get: (k) => data?.[k], ref: { delete: async () => docs.delete(path) } };
  };
  const ref = (path) => ({ path, get: async () => snap(path), set: async (d) => docs.set(path, structuredClone(d)), delete: async () => docs.delete(path) });
  const col = (path, filters = []) => ({
    doc: (id) => ({ ...ref(`${path}/${id}`), collection: (c) => col(`${path}/${id}/${c}`) }),
    where: (f, op, v) => col(path, [...filters, [f, v]]),
    get: async () => ({
      docs: [...docs.keys()]
        .filter((p) => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/'))
        .map(snap)
        .filter((s) => filters.every(([f, v]) => s.get(f) === v)),
    }),
  });
  let busy = Promise.resolve();
  return {
    docs,
    doc: ref,
    collection: (c) => col(c),
    // One transaction at a time, like Firestore retrying the second one.
    runTransaction(fn) {
      const run = busy.then(async () => {
        const writes = [];
        const tx = { get: (r) => r.get(), set: (r, d) => writes.push(() => docs.set(r.path, structuredClone(d))), delete: (r) => writes.push(() => docs.delete(r.path)) };
        const out = await fn(tx);
        writes.forEach((w) => w());
        return out;
      });
      busy = run.catch(() => {});
      return run;
    },
  };
}
const personId = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const rename = (n) => n;
rename.aliases = (n) => [n];
const who = (name, admin = false) => ({ uid: `u-${personId(name)}`, me: name, rename, admin, owner: false });
function server({ four = [NOVA, TESS, REMY], off = [], now = Date.UTC(2026, 11, 22, 17) } = {}) {
  const db = fakeDb({ 'roles/nova-quill': { name: NOVA }, 'roles/tess-harbor': { name: TESS }, 'roles/remy-stone': { name: REMY }, 'roles/pip-larkin': { name: GONE, removed: true } });
  const sent = [];
  let clock = now;
  const fns = kudosFunctions({
    db,
    renamer: async () => rename,
    personId,
    v4For: async (n) => four.includes(n),
    teamDay,
    managers: async () => [OWNER],
    clock: () => clock,
    notifyOn: async (n) => !off.includes(n),
    notify: async (notes) => {
      sent.push(...notes);
      for (const n of notes) await db.collection('inbox').doc(personId(n.to)).collection('items').doc(`i${sent.length}`).set({ ...n, read: false });
    },
  });
  return { db, sent, fns, later: (ms) => (clock += ms) };
}
{
  const s = server();
  const day = teamDay(Date.UTC(2026, 11, 22, 17));
  const id = K.kudosId(day, NOVA, TESS);
  const [a, b] = await Promise.all([
    s.fns.send({ to: TESS, text: 'Fixed the\nintake jam' }, who(NOVA)),
    s.fns.send({ to: TESS, text: 'Fixed the\nintake jam' }, who(NOVA)),
  ]);
  eq([a.ok, a.id, b.ok, b.already], [true, id, true, true], 'a double tap: one kudos, the second says already');
  eq(s.db.docs.get(`kudos/${id}`), { to: TESS, from: NOVA, text: 'Fixed the intake jam', at: Date.UTC(2026, 11, 22, 17) }, 'saved: to, from, the one line, the server’s time');
  eq(s.sent.length, 1, 'one notification');
  eq([s.sent[0].to, s.sent[0].title, s.sent[0].body, s.sent[0].open], [TESS, 'Kudos from Nova', 'Fixed the intake jam', `kudos:${id}`], 'to Tess, from Nova, the line, opening her profile');
  eq([...s.db.docs.keys()].some((p) => /bank|coins|wallet|ledger/.test(p)), false, 'nothing about coins was written');
  const no = await s.fns.remove({ id }, who(TESS));
  eq(no.note?.title, 'Only the person who gave it can take it back.', 'the teammate can’t take it back');
  const back = await s.fns.remove({ id }, who(NOVA));
  eq([back.ok, s.db.docs.has(`kudos/${id}`)], [true, false], 'the sender takes it back');
  eq([...s.db.docs.keys()].filter((p) => p.startsWith('inbox/tess-harbor/')).length, 0, 'its notification goes too');
  eq((await s.fns.remove({ id }, who(NOVA))).already, true, 'taking it back twice: already gone');
  const again = await s.fns.send({ to: TESS, text: 'Again' }, who(NOVA));
  eq(again.note?.title, 'You already gave Tess kudos today.', 'given, taken back, given again the same day: refused (no pile of notifications)');
  s.later(24 * 3600000);
  const tomorrow = await s.fns.send({ to: TESS, text: 'Again' }, who(NOVA));
  eq(tomorrow.ok, true, 'the next day: fine');
  eq(s.sent.length, 2, 'and she hears about it');
  const mod = await s.fns.remove({ id: tomorrow.id }, who(OWNER, true));
  eq(mod.ok, true, 'team management removes any (moderation)');
  eq((await s.fns.send({ to: NOVA, text: 'Me!' }, who(NOVA))).note?.title, 'Kudos are for teammates.', 'the server refuses yourself');
  eq((await s.fns.send({ to: GONE, text: 'Hi' }, who(NOVA))).note?.title, 'Pip isn’t on the team.', 'the server refuses someone removed');
  eq((await s.fns.send({ to: 'Zed Nobody', text: 'Hi' }, who(NOVA))).note?.title, 'Zed isn’t on the team.', 'the server refuses someone not on the team');
  eq((await s.fns.send({ to: REMY, text: 'y'.repeat(141) }, who(NOVA))).note?.title, 'That’s a bit long.', 'the server refuses 141 characters');
  let threw = '';
  try {
    await s.fns.remove({ id: '../members/x' }, who(OWNER, true));
  } catch (e) {
    threw = e.code || e.message;
  }
  eq(threw, 'invalid-argument', 'a made-up id path is refused');
}
{
  // Ten a day, across teammates.
  const roles = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`roles/mate-${i}`, { name: `Mate ${String.fromCharCode(65 + i)}` }]));
  const s = server();
  for (const [p, d] of Object.entries(roles)) s.db.docs.set(p, d);
  const results = [];
  for (let i = 0; i < 11; i++) results.push(await s.fns.send({ to: `Mate ${String.fromCharCode(65 + i)}`, text: 'Nice' }, who(NOVA)));
  eq(results.filter((r) => r.ok).length, 10, 'ten kudos a day');
  eq(results[10].note?.title, 'That’s 10 kudos today.', 'the 11th is refused');
  eq(s.sent.length, 0, 'teammates without 4.0 aren’t told (before the launch only the owner has it)');
}
{
  const s = server({ off: [TESS] });
  const r = await s.fns.send({ to: TESS, text: 'Nice' }, who(NOVA));
  eq([r.ok, s.sent.length], [true, 0], 'Kudos notifications switched off: saved, not sent');
}

// ---------- the gate and the wiring ----------
{
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const fn = read('functions/kudos.js');
  eq(/if \(!\(await v4For\(who\.me\)\)\) return note\(SOON\)/.test(fn), true, 'server: without 4.0 every call says Coming soon');
  eq(/await v4For\(r\.kudos\.to\)/.test(fn), true, 'server: only someone with 4.0 is told');
  eq(/\b(coins?|bank|xp|wallet|award\w*)\b/i.test(fn.replace(/^\/\/.*$/gm, '')), false, 'server: no coins, bank, XP or awards in the code');
  const idx = read('functions/index.js');
  eq(/export const \{ kudos \} = kudosFunctions\(\{[^}]*v4For/.test(idx), true, 'index.js exports it with the 4.0 check');
  const rules = read('firestore.rules');
  eq(/match \/kudos\/\{id\} \{\s*allow read: if isMember\(\);\s*allow write: if false;\s*\}/.test(rules), true, 'rules: the team reads kudos, nobody writes them');
  eq(/kudosDays/.test(rules), false, 'rules: the day counts are the server’s alone');
  const ws = read('src/components/Workspace.jsx');
  eq(/four && store\.subscribeKudos \?/.test(ws), true, 'app: kudos aren’t even read without 4.0');
  eq(/const kudos = useMemo\(\s*\(\) =>\s*four\s*\?/.test(ws), true, 'app: the profile gets Kudos only with 4.0');
  const ui = read('src/components/Kudos.jsx');
  eq(/if \(!kudos\?\.give \|\| name === actor\.name\) return null;/.test(ui), true, 'app: no Kudos button on your own profile');
  const help = read('src/components/Help.jsx');
  eq(/\/\^Kudos:\/,/.test(help), true, 'Help: the Kudos line is a 4.0 line');
  ok(!/coins?\b/i.test(read('functions/shared/kudos.js').replace(/^\/\/.*$/gm, '')), 'shared logic: nothing about coins');
}

done();
