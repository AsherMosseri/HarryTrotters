// Per-person local storage (src/personalKeys.js and src/drafts.js): keys
// that hold one person's data carry the person, the old shared key is read
// once and moved, Asher's preview doesn't take it, and a refused chat
// message comes back as the draft.
// Run: node scripts/test-personal-keys.mjs
class MemoryStorage {
  constructor() {
    this.m = new Map();
  }
  getItem(k) {
    return this.m.has(k) ? this.m.get(k) : null;
  }
  setItem(k, v) {
    this.m.set(k, String(v));
  }
  removeItem(k) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
}
globalThis.localStorage = new MemoryStorage();

const { personalKey } = await import('../src/personalKeys.js');
const { draftsFor, getDraft, setDraft, restoreDraft, onDraftRestored } = await import('../src/drafts.js');

let failures = 0;
let passes = 0;
const eq = (got, want, msg) => {
  const ok = Object.is(got, want) || JSON.stringify(got) === JSON.stringify(want);
  if (ok) passes++;
  else failures++;
  console.log(ok ? 'PASS' : 'FAIL', msg, ok ? '' : `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ls = globalThis.localStorage;

// ---------- the key ----------
{
  const s = new MemoryStorage();
  eq(personalKey('chat-read', 'Jane Doe', { storage: s }), 'chat-read:jane-doe', 'key: the person in it');
  eq(personalKey('chat-read', '', { storage: s }), 'chat-read', 'key: nobody signed in, the old key');
  eq(personalKey('chat-read', null, { storage: s }), 'chat-read', 'key: no name');
  eq(personalKey('seen-version', 'Ana-María O’Neil', { storage: s }), 'seen-version:ana-mar-a-o-neil', 'key: odd letters become dashes');
}

// ---------- moving the old key once ----------
{
  const s = new MemoryStorage();
  s.setItem('seen-version', '"3.12.0"');
  const k = personalKey('seen-version', 'Jane Doe', { storage: s });
  eq([s.getItem(k), s.getItem('seen-version')], ['"3.12.0"', null], 'move: the old value is now Jane\'s, the old key is gone');
  // Someone else signs in on the same iPad: they start fresh, Jane keeps hers.
  const k2 = personalKey('seen-version', 'Sam Lee', { storage: s });
  eq([s.getItem(k2), s.getItem(k)], [null, '"3.12.0"'], 'move: the next person starts fresh');
  // An old key that came back (an older tab) never overwrites what's there.
  s.setItem('seen-version', '"2.0"');
  personalKey('seen-version', 'Jane Doe', { storage: s });
  eq([s.getItem(k), s.getItem('seen-version')], ['"3.12.0"', '"2.0"'], 'move: never over a person\'s own value');
  // Preview: Asher looking as someone else doesn't take the shared key.
  const p = new MemoryStorage();
  p.setItem('chat-read', '{"general":5}');
  eq(personalKey('chat-read', 'Sam Lee', { storage: p, move: false }), 'chat-read:sam-lee', 'preview: still a key of its own');
  eq(p.getItem('chat-read'), '{"general":5}', 'preview: the shared key stays for its owner');
  // Storage that throws: just the key.
  const bad = { getItem: () => { throw new Error('blocked'); }, setItem() {}, removeItem() {} };
  eq(personalKey('chat-read', 'Jane Doe', { storage: bad }), 'chat-read:jane-doe', 'storage blocked: still works');
  eq(personalKey('chat-read', 'Jane Doe', { storage: null }), 'chat-read:jane-doe', 'no storage: still works');
}

// ---------- drafts follow the person ----------
{
  ls.clear();
  ls.setItem('chat-drafts', JSON.stringify({ general: 'half a thought' }));
  draftsFor('Jane Doe');
  eq(getDraft('general'), 'half a thought', 'drafts: the old drafts come along for the first person');
  eq(ls.getItem('chat-drafts'), null, 'drafts: the shared key is gone');
  setDraft('dm:x', 'hi');
  draftsFor('Sam Lee');
  eq([getDraft('general'), getDraft('dm:x')], ['', ''], 'drafts: the next person on the iPad sees none of them');
  setDraft('general', 'sam typing');
  draftsFor('Jane Doe');
  eq([getDraft('general'), getDraft('dm:x')], ['half a thought', 'hi'], 'drafts: back to Jane, hers are there');
  eq(JSON.parse(ls.getItem('chat-drafts:sam-lee')), { general: 'sam typing' }, 'drafts: Sam\'s saved under his key');
  draftsFor('Jane Doe');
  eq(getDraft('general'), 'half a thought', 'drafts: calling again changes nothing');
}

// ---------- a refused message comes back ----------
{
  ls.clear();
  draftsFor('Refused Test');
  const heard = [];
  const off = onDraftRestored((c, t) => heard.push([c, t]));
  eq(restoreDraft('general', 'see you at 4'), true, 'restore: the box was empty, the text comes back');
  eq([getDraft('general'), heard], ['see you at 4', [['general', 'see you at 4']]], 'restore: saved and the open box told');
  // The box hadn't saved its clearing yet: the same text counts as empty.
  eq(restoreDraft('general', 'see you at 4'), true, 'restore: the same text still there');
  setDraft('general', 'something new');
  eq(restoreDraft('general', 'see you at 4'), false, 'restore: never over something typed since');
  eq(getDraft('general'), 'something new', 'restore: the new text stays');
  eq(restoreDraft('general', '   '), false, 'restore: nothing to bring back');
  off();
  setDraft('dm:a', '');
  restoreDraft('dm:a', 'later');
  eq(heard.length, 2, 'restore: no listener after it stops listening');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
