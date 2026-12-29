// Judge interview practice and the outreach log (functions/shared/ftc.js):
// the question bank and its first-change seeding, who may change what,
// cleaning every input (junk, huge, negative, fractional, doubled), the
// practice stats and question picking, outreach totals, and the portfolio text.
// Run: node scripts/test-ftc.mjs
import * as F from '../functions/shared/ftc.js';
import { normalizeUrl } from '../functions/shared/wishlist.js';
import { readiness } from '../src/readiness.js';

let passes = 0;
let failures = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const err = (r) => r?.error || '';

// ---------- the default bank ----------
eq(F.DEFAULT_QUESTIONS.length, 25, '25 questions to start with');
eq(new Set(F.DEFAULT_QUESTIONS.map((q) => q.id)).size, 25, 'all different ids');
eq(F.DEFAULT_QUESTIONS.every((q) => F.TOPIC_IDS.includes(q.topic) && q.text.length <= F.QUESTION_MAX), true, 'each has a topic and fits');
eq(F.TOPIC_IDS.every((t) => F.DEFAULT_QUESTIONS.some((q) => q.topic === t)), true, 'every topic has questions');
eq(F.bankOf(null, []).length, 25, 'not seeded: the defaults');
eq(F.bankOf({ seeded: true }, []).length, 0, 'seeded and all removed: empty');
eq(F.bankOf({ seeded: true }, [{ id: 'b', order: 2 }, { id: 'a', order: 1 }]).map((q) => q.id), ['a', 'b'], 'seeded: the saved ones, in order');
eq(F.judgeSettings(null), { minutes: 10, presentMin: 5 }, 'default length: 10 minutes, 5 presenting');
eq(F.judgeSettings({ minutes: 8, presentMin: 9 }), { minutes: 8, presentMin: 8 }, 'presenting never longer than the whole');

// ---------- cleaning questions and settings ----------
eq(F.cleanQuestion({ text: '  How   do you test? ', topic: 'process', who: ['Maya Cohen', 'maya cohen', ' Sam Lee '] }).value, { text: 'How do you test?', topic: 'process', who: ['Maya Cohen', 'Sam Lee'] }, 'trimmed, one line, no doubled names');
eq(err(F.cleanQuestion({ text: '   ' })), 'Write the question first.', 'empty refused');
eq(!!err(F.cleanQuestion({ text: 'x'.repeat(301) })), true, 'too long refused');
eq(F.cleanQuestion({ text: 'Q', topic: 'nope' }).value.topic, 'other', 'unknown topic: other');
eq(!!err(F.cleanQuestion({ text: 'Q', who: Array.from({ length: 13 }, (_, i) => `P${i}`) })), true, 'more than 12 answerers refused');
eq(!!err(F.cleanQuestion({ text: 'Q', who: [5] })), true, 'a non-name refused');
eq(!!err(F.cleanQuestion({ text: 'Q', who: 'Maya' })), true, 'not a list refused');
eq(F.cleanSettings({ minutes: 12, presentMin: 4 }).value, { minutes: 12, presentMin: 4 }, 'settings saved');
for (const bad of [{ minutes: 0, presentMin: 0 }, { minutes: 31, presentMin: 1 }, { minutes: 10.5, presentMin: 5 }, { minutes: 10, presentMin: 10 }, { minutes: 10, presentMin: -1 }, { minutes: '10', presentMin: 5 }])
  eq(!!err(F.cleanSettings(bad)), true, `settings refused: ${JSON.stringify(bad)}`);
eq(F.cleanSettings({ minutes: 10, presentMin: 0 }).value.presentMin, 0, 'no presentation part is fine');

// ---------- a question's answer notes ----------
const withNotes = { text: 'Q?', topic: 'robot', who: [] };
eq(F.cleanQuestion({ ...withNotes, notes: ' Lead with the arm.\nThen the test. ' }).value.notes, 'Lead with the arm.\nThen the test.', 'notes: trimmed, lines kept');
eq('notes' in F.cleanQuestion(withNotes).value, false, 'no notes sent: none in the value (an older app doesn’t know about them)');
eq(F.cleanQuestion({ ...withNotes, notes: '  ' }).value.notes, '', 'emptied');
eq(!!err(F.cleanQuestion({ ...withNotes, notes: 'x'.repeat(F.ANSWER_MAX + 1) })), true, 'huge notes refused');
eq(!!err(F.cleanQuestion({ ...withNotes, notes: { a: 1 } })), true, 'junk notes refused');
{
  const ctx = { me: 'Kim Vale', admin: true, now: 5, newId: 'n9', settings: { seeded: true }, questions: [{ id: 'q1', text: 'Old', topic: 'robot', who: [], order: 3, notes: 'Keep me' }, { id: 'q2', text: 'Two', topic: 'robot', who: [], order: 1 }] };
  const saved = (d) => F.planFtc('question', d, ctx).writes?.at(-1).data;
  eq(saved({ ...withNotes, notes: 'New' }).notes, 'New', 'a new question with notes');
  eq('notes' in saved({ ...withNotes, notes: '' }), false, 'a new question without: no empty field saved');
  eq(saved({ id: 'q1', ...withNotes }).notes, 'Keep me', 'an edit from an older app keeps the notes');
  eq('notes' in saved({ id: 'q1', ...withNotes, notes: '' }), false, 'emptying the box takes them off');
  eq(saved({ id: 'q1', ...withNotes, notes: 'Better' }).notes, 'Better', 'changed');
  const moved = F.planFtc('order', { ids: ['q1', 'q2'] }, ctx).writes.find((w) => w.path === 'judging/q1');
  eq([moved.data.notes, moved.data.order], ['Keep me', 1], 'reordering keeps them');
  eq(err(F.planFtc('question', { id: 'q1', ...withNotes, notes: 'x' }, { ...ctx, admin: false })), 'Only team management can change the questions.', 'a teammate can’t write them');
}

// ---------- planFtc: the question bank ----------
const base = { me: 'Asher Mosseri', admin: true, now: 1000, newId: 'n1' };
let p = F.planFtc('question', { text: 'A new one?', topic: 'team', who: [] }, { ...base, settings: null, questions: [] });
eq(p.writes.length, 27, 'first change: 25 defaults + settings + the new question');
eq(p.writes.find((w) => w.path === 'judging/settings').data, { minutes: 10, presentMin: 5, seeded: true }, 'seeded, with the default length');
eq(p.writes.at(-1), { path: 'judging/n1', data: { text: 'A new one?', topic: 'team', who: [], order: 26, by: 'Asher Mosseri', at: 1000 } }, 'the new one goes last');
const seeded = { seeded: true, minutes: 10, presentMin: 5 };
const docs = F.DEFAULT_QUESTIONS.map((q) => ({ ...q }));
p = F.planFtc('question', { text: 'A new one?', topic: 'team' }, { ...base, settings: seeded, questions: docs });
eq(p.writes.map((w) => w.path), ['judging/n1'], 'after seeding: only the new question');
p = F.planFtc('question', { id: 'q03', text: 'Edited', topic: 'robot', who: ['Maya Cohen'] }, { ...base, settings: null, questions: [] });
eq(p.writes.find((w) => w.path === 'judging/q03').data.text, 'Edited', 'editing a default before seeding: seeded with the edit');
eq(p.writes.filter((w) => w.path === 'judging/q03').length, 1, 'and written once');
eq(p.writes.find((w) => w.path === 'judging/q03').data.order, 3, 'keeping its place');
eq(err(F.planFtc('question', { id: 'gone', text: 'x' }, { ...base, settings: seeded, questions: docs })), 'That question was removed.', 'editing a removed question refused');
p = F.planFtc('removeQuestion', { id: 'q05' }, { ...base, settings: null, questions: [] });
eq(p.writes.find((w) => w.path === 'judging/q05'), { path: 'judging/q05', remove: true }, 'removing a default before seeding: seeded without it');
eq(p.writes.length, 26, '24 defaults + settings + the removal');
eq(err(F.planFtc('removeQuestion', { id: 'q05' }, { ...base, settings: seeded, questions: docs.filter((q) => q.id !== 'q05') })), 'That question was already removed.', 'removing twice');
const ids = docs.map((q) => q.id).reverse();
p = F.planFtc('order', { ids }, { ...base, settings: seeded, questions: docs });
eq(p.writes.length, 24, 'reordering writes only what moved (the middle one stays)');
eq(p.writes.find((w) => w.path === 'judging/q25').data.order, 1, 'the last is first');
eq(p.writes.find((w) => w.path === 'judging/q25').data.id, undefined, 'no id field inside the doc');
p = F.planFtc('order', { ids }, { ...base, settings: null, questions: [] });
eq(p.writes.find((w) => w.path === 'judging/q01').data.order, 25, 'reordering before seeding: seeded in the new order');
eq(!!err(F.planFtc('order', { ids: ids.slice(1) }, { ...base, settings: seeded, questions: docs })), true, 'a missing id refused');
eq(!!err(F.planFtc('order', { ids: [...ids.slice(1), 'q24'] }, { ...base, settings: seeded, questions: docs })), true, 'a doubled id refused');
eq(!!err(F.planFtc('order', { ids: 'nope' }, { ...base, settings: seeded, questions: docs })), true, 'junk refused');
p = F.planFtc('settings', { minutes: 12, presentMin: 3 }, { ...base, settings: seeded, questions: docs });
eq(p.writes, [{ path: 'judging/settings', data: { minutes: 12, presentMin: 3, seeded: true, by: 'Asher Mosseri', at: 1000 } }], 'the length saved');
p = F.planFtc('settings', { minutes: 12, presentMin: 3 }, { ...base, settings: null, questions: [] });
eq(p.writes.filter((w) => w.path === 'judging/settings').length, 1, 'before seeding: one settings write');
eq(p.writes.find((w) => w.path === 'judging/settings').data.minutes, 12, 'with the new length');
const member = { me: 'Maya Cohen', admin: false, now: 1000, newId: 'n2', settings: seeded, questions: docs };
for (const a of ['question', 'removeQuestion', 'order', 'settings']) eq(err(F.planFtc(a, { id: 'q01', text: 'x', ids, minutes: 5, presentMin: 1 }, member)), 'Only team management can change the questions.', `a teammate can’t ${a}`);
const full = Array.from({ length: 200 }, (_, i) => ({ id: `x${i}`, text: 'x', order: i }));
eq(!!err(F.planFtc('question', { text: 'one more' }, { ...base, settings: seeded, questions: full })), true, 'at most 200 questions');
eq(err(F.planFtc('nope', {}, base)), 'That isn’t something this can do.', 'unknown action');
eq(err(F.planFtc('run', {}, { ...base, me: '' })), 'Sign in first.', 'nobody');
eq(err(F.planFtc('removeRun', { id: '../x' }, base)), 'That isn’t one of ours.', 'a bad id');
eq(F.targetPath('removeRun', { id: 'r1' }), 'judgeRuns/r1', 'the run to read');
eq(F.targetPath('outreach', { id: 'o1' }), 'outreach/o1', 'the event to read');
eq(F.targetPath('outreach', {}), null, 'a new event: nothing to read');
eq(F.targetPath('removeOutreach', { id: 'a/b' }), null, 'never a path with a slash');

// ---------- practice runs ----------
const run = { date: '2026-12-12', people: ['Maya Cohen', 'Sam Lee'], minutes: 10, presentMin: 5, presented: true, asked: [{ id: 'q01', text: 'Walk us…', rating: 4, note: ' Good ' }] };
eq(F.cleanRun(run).value.asked[0].note, 'Good', 'a run is cleaned');
p = F.planFtc('run', run, member);
eq(p.writes[0].path, 'judgeRuns/n2', 'anyone saves a run');
eq(p.writes[0].data.by, 'Maya Cohen', 'as themselves');
for (const [bad, why] of [
  [{ ...run, date: '2026-13-45' }, 'a bad date'],
  [{ ...run, people: [] }, 'nobody there'],
  [{ ...run, asked: [] }, 'no questions'],
  [{ ...run, asked: [{ ...run.asked[0], rating: 6 }] }, 'a 6'],
  [{ ...run, asked: [{ ...run.asked[0], rating: 0 }] }, 'a 0'],
  [{ ...run, asked: [{ ...run.asked[0], rating: 2.5 }] }, 'a fraction'],
  [{ ...run, asked: [{ ...run.asked[0], rating: '4' }] }, 'a string'],
  [{ ...run, asked: [{ ...run.asked[0], note: 'x'.repeat(501) }] }, 'a huge note'],
  [{ ...run, asked: [{ ...run.asked[0], id: '../../x' }] }, 'a bad question id'],
  [{ ...run, asked: Array.from({ length: 61 }, () => run.asked[0]) }, 'too many questions'],
  [{ ...run, minutes: 100 }, 'a huge length'],
])
  eq(!!err(F.cleanRun(bad)), true, `run refused: ${why}`);
eq(err(F.planFtc('removeRun', { id: 'r1' }, { ...member, target: null })), 'That run was already removed.', 'removing a gone run');
eq(!!err(F.planFtc('removeRun', { id: 'r1' }, { ...member, target: { by: 'Sam Lee' } })), true, 'a teammate can’t remove someone else’s run');
eq(F.planFtc('removeRun', { id: 'r1' }, { ...member, target: { by: 'Maya Cohen' } }).writes, [{ path: 'judgeRuns/r1', remove: true }], 'but can remove their own');
eq(F.planFtc('removeRun', { id: 'r1' }, { ...base, target: { by: 'Sam Lee' } }).writes.length, 1, 'team management removes any');

// ---------- stats and picking ----------
const runs = [
  { date: '2026-12-01', asked: [{ id: 'q01', rating: 2 }, { id: 'q02', rating: 5 }] },
  { date: '2026-12-05', asked: [{ id: 'q01', rating: 3 }, { id: 'q03', rating: 1 }, { id: 'q04', rating: 'x' }] },
];
const stats = F.questionStats(runs);
eq(stats.get('q01'), { asked: 2, ratings: [2, 3], last: '2026-12-05', avg: 2.5 }, 'asked twice, average 2.5, last practiced');
eq(stats.has('q04'), false, 'a broken rating doesn’t count');
const bank = F.bankOf(null, []);
eq(F.neverPracticed(bank, stats).length, 22, '22 never practiced');
eq(F.weakest(bank, stats).map((q) => q.id), ['q03', 'q01'], 'weakest first, a 5 isn’t weak');
eq(F.questionsFor([{ id: 'a', who: ['Maya Cohen'] }, { id: 'b', who: [] }], 'Maya Cohen').map((q) => q.id), ['a'], 'your questions');
const small = [
  { id: 'a', who: ['Maya Cohen'] },
  { id: 'b', who: ['Sam Lee'] },
  { id: 'c', who: [] },
];
const seq = (xs) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};
eq(F.pickQuestion(small, new Map(), { present: ['Maya Cohen'], asked: [], rand: () => 0 }).id, 'a', 'favors questions someone here answers');
const counts = {};
const r = seq(Array.from({ length: 300 }, (_, i) => i / 300));
for (let i = 0; i < 300; i++) {
  const q = F.pickQuestion(small, new Map(), { present: ['Maya Cohen'], rand: r });
  counts[q.id] = (counts[q.id] || 0) + 1;
}
eq(!counts.b && counts.a > 0 && counts.c > 0, true, 'never one only someone else answers while others are left', counts);
eq(F.pickQuestion(small, new Map(), { present: ['Maya Cohen'], asked: ['a', 'c'], rand: () => 0.5 }).id, 'b', 'when only theirs are left, those come up');
eq(F.pickQuestion(small, new Map(), { asked: ['a', 'b', 'c'] }), null, 'all asked: none left');
const st = new Map([['a', { avg: 5 }], ['c', { avg: 2 }]]);
const tally = { a: 0, b: 0, c: 0 };
const r2 = seq(Array.from({ length: 600 }, (_, i) => i / 600));
for (let i = 0; i < 600; i++) tally[F.pickQuestion(small, st, { present: ['Maya Cohen', 'Sam Lee'], rand: r2 }).id]++;
eq(tally.b > tally.c && tally.c > tally.a, true, 'never practiced most, weak next, strong least', tally);
eq(F.pickQuestion(small, new Map(), { rand: () => 1 }).id, 'c', 'rand 1 stays in range');
eq(F.pickQuestion(small, new Map(), { present: ['Maya Cohen'], rand: () => NaN }).id, 'a', 'junk random is 0');
// A whole run never repeats a question.
const askedIds = [];
for (let i = 0; i < 25; i++) askedIds.push(F.pickQuestion(bank, stats, { asked: askedIds }).id);
eq(new Set(askedIds).size, 25, '25 picks, 25 different questions');

// ---------- outreach: cleaning ----------
const ev = {
  title: ' Library demo ',
  date: '2026-11-08',
  place: 'Town library',
  kind: 'demo',
  hours: { 'Maya Cohen': 2, 'Sam Lee': '1.3' },
  reached: 40,
  note: 'Kids drove the robot.',
  link: 'https://example.org/post',
  photos: [{ id: 'p1', path: 'outreach/abc', url: 'https://firebasestorage.googleapis.com/x', thumbUrl: 'https://firebasestorage.googleapis.com/y', width: 1600, height: 1200 }],
};
const c = F.cleanOutreach(ev).value;
eq(c.title, 'Library demo', 'trimmed');
eq(c.hours, { 'Maya Cohen': 2, 'Sam Lee': 1.25 }, 'hours in quarter hours, from text too');
eq(c.photos[0].path, 'outreach/abc', 'the photo kept');
for (const [bad, why] of [
  [{ ...ev, title: '' }, 'no title'],
  [{ ...ev, title: 'x'.repeat(121) }, 'a long title'],
  [{ ...ev, date: 'yesterday' }, 'a bad date'],
  [{ ...ev, kind: 'party' }, 'an unknown kind'],
  [{ ...ev, hours: {} }, 'nobody went'],
  [{ ...ev, hours: [] }, 'hours as a list'],
  [{ ...ev, hours: { 'Maya Cohen': -1 } }, 'negative hours'],
  [{ ...ev, hours: { 'Maya Cohen': 0 } }, 'zero hours'],
  [{ ...ev, hours: { 'Maya Cohen': 25 } }, 'more than a day'],
  [{ ...ev, hours: { 'Maya Cohen': Infinity } }, 'infinite hours'],
  [{ ...ev, hours: { 'Maya Cohen': 0.1 } }, 'rounds to nothing'],
  [{ ...ev, hours: { 'Maya Cohen': '1e400' } }, 'a huge string'],
  [{ ...ev, hours: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`P${i}`, 1])) }, 'too many people'],
  [{ ...ev, reached: -5 }, 'negative reached'],
  [{ ...ev, reached: 2.5 }, 'fractional reached'],
  [{ ...ev, reached: 1e7 }, 'huge reached'],
  [{ ...ev, link: 'javascript:alert(1)' }, 'a script link'],
  [{ ...ev, link: 'ftp://x.org' }, 'not a web link'],
  [{ ...ev, note: 'x'.repeat(2001) }, 'a huge note'],
  [{ ...ev, photos: [{ ...ev.photos[0], path: 'avatars/asher' }] }, 'a photo from somewhere else'],
  [{ ...ev, photos: [{ ...ev.photos[0], url: 'http://evil.example/x' }] }, 'a photo over http'],
  [{ ...ev, photos: [{ ...ev.photos[0], url: 'data:image/png;base64,AAA' }] }, 'a data photo outside demo'],
  [{ ...ev, photos: Array.from({ length: 7 }, () => ev.photos[0]) }, 'too many photos'],
])
  eq(!!err(F.cleanOutreach(bad)), true, `outreach refused: ${why}`);
eq(F.cleanOutreach({ ...ev, reached: '' }).error, 'People reached has to be a whole number.', 'an empty reached (a string) is refused, not 0');
eq(F.cleanOutreach({ ...ev, reached: undefined }).value.reached, 0, 'no reached at all: 0');
eq(F.cleanOutreach({ ...ev, link: '' }).value.link, '', 'no link is fine');
eq(F.cleanOutreach({ ...ev, photos: [{ ...ev.photos[0], path: 'outreach/demo', url: 'data:image/jpeg;base64,AAA', thumbUrl: 'data:image/jpeg;base64,AAA' }] }, { allowData: true }).value.photos.length, 1, 'demo photos in demo mode');

// ---------- outreach: who may change what ----------
const own = { by: 'Maya Cohen', at: 5, title: 'x' };
p = F.planFtc('outreach', ev, member);
eq(p.writes[0].path, 'outreach/n2', 'anyone logs one');
eq(p.writes[0].data.by, 'Maya Cohen', 'as themselves (whatever they send as by)');
eq(F.planFtc('outreach', { ...ev, by: 'Asher Mosseri' }, member).writes[0].data.by, 'Maya Cohen', 'can’t log as someone else');
p = F.planFtc('outreach', { ...ev, id: 'o1' }, { ...member, target: own });
eq([p.writes[0].data.by, p.writes[0].data.at, p.writes[0].data.editedBy], ['Maya Cohen', 5, 'Maya Cohen'], 'edit your own: still yours, first logged time kept');
eq(!!err(F.planFtc('outreach', { ...ev, id: 'o1' }, { ...member, target: { ...own, by: 'Sam Lee' } })), true, 'can’t edit someone else’s');
eq(F.planFtc('outreach', { ...ev, id: 'o1' }, { ...base, target: { ...own, by: 'Sam Lee' } }).writes[0].data.by, 'Sam Lee', 'team management edits any (it stays theirs)');
eq(err(F.planFtc('outreach', { ...ev, id: 'o1' }, { ...member, target: null })), 'That event was removed.', 'editing a removed event');
eq(!!err(F.planFtc('removeOutreach', { id: 'o1' }, { ...member, target: { ...own, by: 'Sam Lee' } })), true, 'can’t remove someone else’s');
p = F.planFtc('removeOutreach', { id: 'o1' }, { ...member, target: { ...own, photos: [ev.photos[0]] } });
eq([p.writes, p.result.photos.length], [[{ path: 'outreach/o1', remove: true }], 1], 'remove your own; its photos come back to delete');
eq(F.planFtc('removeOutreach', { id: 'o1' }, { ...base, target: { ...own, by: 'Sam Lee' } }).writes.length, 1, 'team management removes any');
eq(err(F.planFtc('removeOutreach', { id: 'o1' }, { ...member, target: null })), 'That event was already removed.', 'removing twice');

// ---------- totals and the portfolio text ----------
const events = [
  { id: '1', ...c, at: 1 },
  { id: '2', title: 'Mentored FLL team', date: '2026-10-02', place: '', kind: 'mentoring', hours: { 'Maya Cohen': 1.5, 'Asher Mosseri': 1.5 }, reached: 8, note: '', link: '', photos: [] },
  { id: '3', title: 'Old season', date: '2025-05-01', kind: 'demo', hours: { 'Sam Lee': 3 }, reached: 100 },
  { id: '4', title: 'Broken', date: 'nope', kind: 'demo', hours: { 'Sam Lee': 3 }, reached: 100 },
];
const t = F.outreachTotals(events, { from: '2026-09-01' });
eq([t.events, t.hours, t.reached], [2, 6.25, 48], 'this season: 2 events, 6.25 hours, 48 people');
eq(t.people.map((x) => [x.name, x.hours, x.events]), [['Maya Cohen', 3.5, 2], ['Asher Mosseri', 1.5, 1], ['Sam Lee', 1.25, 1]], 'per person, most hours first');
eq(t.kinds.map((k) => [k.kind, k.events]), [['demo', 1], ['mentoring', 1]], 'by kind');
eq(F.outreachTotals(events).events, 3, 'everything (a broken date never counts)');
eq(F.outreachTotals([]).hours, 0, 'nothing: 0');
eq(F.hoursText(1.25), '1.25', '1.25');
eq(F.hoursText(2), '2', '2');
const text = F.outreachText(events, { from: '2026-09-01', to: '2026-12-12', team: 'Harry Trotters' });
eq(text.split('\n')[0], '# Harry Trotters outreach, Sep 1 2026 to Dec 12 2026', 'the heading');
eq(text.includes('2 events · 6.25 team hours · 48 people reached'), true, 'totals line');
eq(text.indexOf('## October 2026') < text.indexOf('## November 2026'), true, 'grouped by month, oldest first');
eq(text.includes('- Nov 8: Library demo (Robot demo, Town library)'), true, 'an event line');
eq(text.includes('Maya Cohen (2 h), Sam Lee (1.25 h)'), true, 'who went, with hours');
eq(text.includes('https://example.org/post') && text.includes('1 photo in the app'), true, 'the link and photo count');
eq(text.includes('Old season'), false, 'outside the range: left out');
eq(F.outreachText([], {}).includes('0 events'), true, 'nothing logged still reads');

// ---------- "Before the event" on Today ----------
const day = { today: '2026-12-01', eventDate: '2026-12-10' };
eq(readiness({ ...day }).ready, true, 'nothing open: ready (no Judging page: the interview isn’t asked)');
eq(readiness({ ...day, interviewRuns: 0 }).interview, { practiced: false }, 'never practiced: a line');
eq(readiness({ ...day, interviewRuns: 0 }).ready, false, 'and not ready yet');
eq(readiness({ ...day, interviewRuns: 2 }).ready, true, 'practiced: ready');
eq(readiness({ ...day, interviewRuns: null }).interview, null, 'without 4.0 (null): nothing about it');

// ---------- reordering while the bank changes ----------
{
  const bank = (...ids) => ids.map((id) => ({ id }));
  const order = (ids, now) => F.followOrder(ids, bank(...now)).map((q) => q.id);
  eq(order(['c', 'a', 'b'], ['a', 'b', 'c']), ['c', 'a', 'b'], 'the moves made so far');
  eq(order(['c', 'a', 'b'], ['a', 'b', 'c', 'd']), ['c', 'a', 'b', 'd'], 'one added meanwhile goes last, the moves stay');
  eq(order(['c', 'a', 'b'], ['b', 'c']), ['c', 'b'], 'one removed meanwhile is gone');
  eq(order(['c', 'a'], ['d', 'c', 'e']), ['c', 'd', 'e'], 'both, in the bank’s order');
  eq(order([], ['a', 'b']), ['a', 'b'], 'nothing moved yet');
}

// ---------- the outreach form ----------
{
  const ev = { title: 'Library demo', date: '2026-12-05', kind: 'demo', hours: { 'Kim Vale': 2 } };
  const link = (l) => F.cleanOutreach({ ...ev, link: l });
  eq(link('library.org/robots').value?.link, 'https://library.org/robots', 'a link typed without https:// gets it');
  eq(link(' www.library.org ').value?.link, 'https://www.library.org', 'spaces around it go');
  eq(link('http://library.org').value?.link, 'http://library.org', 'one with http:// stays as typed');
  eq(link('').value?.link, '', 'no link is fine');
  for (const bad of ['library', 'our site', 'javascript:alert(1)', 'https://']) eq(err(link(bad)), 'That link doesn’t look like a web address.', `refused: ${bad}`);
  eq(!!err(link(`https://a.org/${'x'.repeat(F.LINK_MAX)}`)), true, 'too long refused');
  for (const mail of ['me@school.org', 'mailto:me@school.org', 'https://me@school.org', 'me@school.org/robots']) eq(err(link(mail)), 'That looks like an email address. A link looks like library.org/robots.', `refused: ${mail}`);
  eq(link('medium.com/@robots/post').value?.link, 'https://medium.com/@robots/post', 'an @ after the first slash is fine');
  eq(normalizeUrl('me@school.org'), 'https://me@school.org', 'the Wishlist’s own check hasn’t changed');
  const miss = (form, goers) => F.outreachMissing({ title: 'Demo', date: '2026-12-05', reached: '', link: '', ...form }, goers);
  eq(miss({}, [['Kim Vale', '2']]), '', 'all there: nothing missing');
  eq(miss({ title: ' ' }, [['Kim Vale', '']]), 'Still needed: what it was, hours for Kim.', 'a name and hours');
  eq(miss({ date: '' }, []), 'Still needed: the date, who went.', 'the date and who went');
  eq(miss({}, [['Kim Vale', '2'], ['Ola Reed', ''], ['Rory Vale', '0']]), 'Still needed: hours for Ola and Rory.', 'two people without hours');
  eq(miss({}, [['Kim Vale', ''], ['Ola Reed', ''], ['Rory Vale', '']]), 'Still needed: hours for 3 people.', 'many: how many');
  eq(miss({}, [['Kim Vale', '30']]), 'Hours can be up to 24 for each person.', 'too many hours says so');
  eq(miss({ reached: '3.5' }, [['Kim Vale', '1']]), 'People reached has to be a whole number.', 'half a person');
  eq(miss({ link: 'our site' }, [['Kim Vale', '1']]), 'That link doesn’t look like a web address.', 'a link that isn’t one');
  eq(miss({ link: 'me@school.org' }, [['Kim Vale', '1']]), 'That looks like an email address. A link looks like library.org/robots.', 'an email address');
}

console.log(`${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
