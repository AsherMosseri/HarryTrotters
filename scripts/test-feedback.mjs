// 4.0's Feedback (functions/shared/feedback.js): types, the grouped area tags
// (Asher's list), at most 3, old requests read as an Idea with no tags, the
// list's filters, and the words with and without 4.0.
// Rules: scripts/emu-requests.mjs (needs the emulators).
// Run: node scripts/test-feedback.mjs
import * as F from '../functions/shared/feedback.js';

let pass = 0;
let fail = 0;
const eq = (got, want, msg) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  if (!ok) console.log('FAIL', msg, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

eq(F.FEEDBACK_TYPES.map((t) => t.label), ['Bug', 'Idea', 'Change something'], 'three types');
eq(
  F.TAG_GROUPS.map((g) => [g.label, g.tags]),
  [
    ['Team work', ['Tasks', 'Milestones', 'Shifts and lab log', 'Check-ins', 'Chat', 'Notifications']],
    ['Robot and build', ['Robot', 'Code', 'CAD', 'Electrical', 'Parts', 'Resources', 'Learn']],
    ['Competition', ['Scout', 'Match log', 'Judging', 'Outreach']],
    ['Fun', ['Games', 'Casino', 'Pets', 'Pet City', 'Market', 'Coins']],
    ['The app', ['Looks and themes', 'Speed', 'Sign-in', 'Other']],
  ],
  'the groups and tags, verbatim',
);
eq(new Set(F.ALL_TAGS).size, F.ALL_TAGS.length, 'no tag in two groups');
eq(F.tagGroup('Chat'), 'team', 'Chat is Team work');
eq(F.tagGroup('Nope'), '', 'an unknown tag has no group');

// Old requests.
eq(F.typeOf({ text: 'x' }), 'idea', 'no type: an Idea');
eq(F.typeOf({ type: 'rant' }), 'idea', 'an unknown type: an Idea');
eq(F.typeOf({ type: 'bug' }), 'bug', 'a Bug');
eq(F.tagsOf({ text: 'x' }), [], 'no tags');
eq(F.tagsOf({ tags: ['Chat', 'Nope', 'Chat', 'Pets', 'Speed', 'Coins'] }), ['Chat', 'Pets', 'Speed'], 'known ones, no repeats, at most 3');
eq(F.tagsOf({ tags: 'Chat' }), [], 'not a list: none');

// Picking tags.
let t = [];
for (const x of ['Chat', 'Pets', 'Speed', 'Coins']) t = F.toggleTag(t, x);
eq(t, ['Chat', 'Pets', 'Speed'], 'a 4th tap does nothing');
eq(F.toggleTag(t, 'Pets'), ['Chat', 'Speed'], 'tap again: off');
eq(F.toggleTag([], 'Nope'), [], 'an unknown tag never goes on');

// What a new one saves.
eq(F.feedbackFields({ type: 'bug', tags: ['Chat'], shot: { id: 'p' } }), { type: 'bug', tags: ['Chat'], shot: { id: 'p' } }, 'a Bug keeps its screenshot');
eq(F.feedbackFields({ type: 'idea', tags: [], shot: { id: 'p' } }), { type: 'idea', tags: [] }, 'an Idea drops a screenshot');
eq(F.feedbackFields({}), { type: 'idea', tags: [] }, 'nothing picked: an Idea, no tags');
eq(F.feedbackFields({ type: 'x', tags: ['A', 'Chat', 'Pets', 'Speed', 'Coins'] }), { type: 'idea', tags: ['Chat', 'Pets', 'Speed'] }, 'cleaned');

// Filters.
const list = [
  { id: 'a', type: 'bug', tags: ['Chat'] },
  { id: 'b', type: 'idea', tags: ['Pets', 'Chat'] },
  { id: 'c' },
  { id: 'd', type: 'change', tags: ['Speed'] },
];
const ids = (f) => list.filter(F.feedbackFilter(f)).map((r) => r.id);
eq(ids({}), ['a', 'b', 'c', 'd'], 'no filter: all');
eq(ids({ type: 'idea' }), ['b', 'c'], 'Idea: an old one counts as an Idea');
eq(ids({ tags: ['Chat'] }), ['a', 'b'], 'Chat: both with it');
eq(ids({ tags: ['Speed', 'Pets'] }), ['b', 'd'], 'any of the tags');
eq(ids({ type: 'bug', tags: ['Pets'] }), [], 'type and tags together');

// Words.
eq(F.feedbackWords(true).title, 'Feedback', '4.0: Feedback');
eq(F.feedbackWords(false).title, 'Feature requests', 'before: Feature requests');
eq(F.feedbackWords(false).menu, 'Request a feature', 'before: the menu row as it was');
eq(F.requestNews('done', false), 'Your idea was added', 'before: the notification as it was');
eq(F.requestNews('done', true), 'Your feedback was added', '4.0: Your feedback was added');
eq(F.requestNews('planned', true), 'Your feedback is planned', '4.0: planned');
eq(F.requestNews('new', true), '', 'no news for new');
eq(F.newRequestTitle('Mia', { type: 'bug' }, false), 'Mia requested a feature', 'before: the owner’s notification as it was');
eq(F.newRequestTitle('Mia', { type: 'bug' }, true), 'Mia reported a bug', '4.0: a bug');
eq(F.newRequestTitle('Mia', {}, true), 'Mia sent an idea', '4.0: an old-style one is an idea');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
