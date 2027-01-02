// What's on each page of the owner's Controls (components/ControlsPage.jsx),
// and the math behind its switches. No React here, so the test
// (scripts/test-controls.mjs) runs it in node.
//
// Every switch is on exactly one page. What's saved (settings/controls: off,
// tabsOff, channelsOff) and what each id does are in src/controls.js.
import { FEATURES } from '../controls.js';

// One switch: `id` in the saved list `key`. words: what else someone might
// type to find it.
const FEATURE = new Map(FEATURES.map(([id, title, hint]) => [id, { kind: 'switch', key: 'off', id, title, hint }]));
const WORDS = {
  gifs: 'giphy animated',
  photos: 'pictures images camera',
  files: 'attachments pdf',
  teamEmoji: 'custom emojis',
  reactions: 'emoji',
  editing: 'edit',
  everyone: 'ping whole team announce',
  mentions: 'ping tag',
  makeTask: 'button',
  profilePictures: 'pfp avatar photos',
  gifAvatars: 'pfp avatar animated',
  decorations: 'pfp avatar stickers',
  nameEffects: 'animated colored names',
  fonts: 'name text',
  casinoOnShift: 'clocked in gambling arcade',
  jackpot: 'tickets lottery',
  bigWins: 'trotbot arcade casino',
  petBattles: 'cat fight',
  coins: 'jackson coins casino money',
  catParty: 'logo easter egg',
  requests: 'feature requests ideas bugs',
  channelRequests: 'new private public channel',
  requiredPolls: 'announcements must answer',
  checkins: 'check in going to the lab',
  electrical: 'wiring resources',
  themes: 'colors look',
};
const f = (id, more = {}) => ({ ...FEATURE.get(id), words: WORDS[id] || '', ...more });
const group = (id, title, hint, ids, words = '') => ({ kind: 'group', id, title, hint, words, items: ids.map((x) => f(x)) });

// views: [[id, label]], channels: [{ id, name }]. A page: { id, label, icon,
// words, items, links: pages inside it, all: has a "turn everything off" at the bottom }.
export function controlsPages({ views = [], channels = [] } = {}) {
  return [
    {
      id: 'tabs',
      label: 'Tabs',
      icon: 'sidebar',
      words: 'pages menu',
      all: true,
      items: views.map(([id, label]) => ({ kind: 'switch', key: 'tabsOff', id, title: label, icon: id, words: 'tab page' })),
    },
    {
      id: 'chat',
      label: 'Chat',
      icon: 'chat',
      words: 'messages channels dms',
      all: true,
      items: [
        {
          kind: 'group',
          id: 'g-channels',
          title: 'Channels',
          hint: 'Pick which channels people have',
          words: 'chat',
          items: channels.map((c) => ({ kind: 'switch', key: 'channelsOff', id: c.id, title: `#${c.name}`, words: 'channel' })),
        },
        { kind: 'switch', key: 'off', id: 'dms', title: 'Direct messages', hint: 'Sending and reading DMs', words: 'dms private' },
        group('g-files', 'Photos and files', 'Photos, videos and files, old ones too', ['photos', 'files']),
        group('g-gifs', 'GIFs, stickers and emoji', 'GIFs, stickers and the team’s own emoji', ['gifs', 'stickers', 'teamEmoji']),
        group('g-polls', 'Polls and required polls', 'All polls, and the ones people have to answer', ['polls', 'requiredPolls']),
        group('g-mentions', 'Mentions', '@someone, and @everyone', ['mentions', 'everyone']),
        group('g-tools', 'Message tools', 'Reactions, replies, editing, pins and more', ['reactions', 'replies', 'editing', 'pins', 'search', 'linkPreviews', 'formatting', 'makeTask']),
        f('channelRequests'),
      ],
    },
    {
      id: 'looks',
      label: 'Looks and fun',
      icon: 'sparkle',
      words: 'profiles',
      all: true,
      items: [
        group('g-pictures', 'Profile pictures', 'Off shows initials', ['profilePictures', 'gifAvatars'], 'pfp avatar'),
        group(
          'g-looks',
          'Profile looks',
          'Name fonts, borders, banners and more',
          ['status', 'decorations', 'nameEffects', 'nameplates', 'fonts', 'borders', 'banners', 'profileEffects', 'profileColors'],
          'cosmetics',
        ),
        f('themes'),
        f('catParty'),
      ],
    },
    {
      id: 'coins',
      label: 'Coins and Arcade',
      icon: 'arcade',
      words: 'casino games money',
      items: [
        f('coins'),
        group('g-extras', 'Coin extras', 'Goals, jackpot, hidden coins, win posts', ['goals', 'jackpot', 'hiddenCoins', 'bigWins']),
        f('casinoOnShift'),
        f('petBattles'),
        { kind: 'loans', id: 'loansOn', title: 'Loans', hint: 'From the bank or a teammate', words: 'borrow lend bank' },
      ],
      links: ['loans', 'cointools', 'season'],
    },
    {
      id: 'lab',
      label: 'Lab and team',
      icon: 'wrench',
      words: 'tools shifts',
      items: [
        { kind: 'lablog', id: 'labLog', title: 'Lab log', words: 'shift end required optional' },
        f('checkins'),
        { kind: 'flag', key: 'checkinPopup', id: 'checkinPopup', title: 'Check-in pop-up', hint: 'Off: people with a usual answer get a card on Today', words: 'lab check in ask' },
        f('requests'),
        f('electrical'),
      ],
    },
    { id: 'ads', label: 'Ads', icon: 'announce', words: 'advertisements', items: [f('ads')], links: ['adsettings'] },
    { id: 'people', label: 'See the app as a teammate', icon: 'eye', words: 'view as preview someone else member', items: [] },
    { id: 'accounts', label: 'Accounts', icon: 'lock', words: 'passwords reset sign in login', items: [] },
    { id: 'shutdown', label: 'Shutdown', icon: 'power', words: 'close the app turn off everyone', items: [] },
    {
      id: 'more',
      label: 'More',
      icon: 'more',
      words: '',
      items: [{ kind: 'flag', key: 'applyToMe', id: 'applyToMe', title: 'Apply to me too', hint: 'What’s off for everyone is off for you as well', words: 'my switches owner' }],
      links: ['commands', 'gifs', 'move'],
    },
  ];
}
// The front page's list, under these names.
export const FRONT = [
  ['What everyone sees', ['tabs', 'chat', 'looks', 'coins', 'lab', 'ads']],
  ['People', ['people', 'accounts']],
  ['Everything else', ['launch', 'shutdown', 'more']],
];
// Pages inside a page, and tools that open over Controls (open: true).
export const SUBPAGES = {
  launch: { label: 'Launch 4.0', icon: 'flag', words: 'film play turn off version' },
  loans: { label: 'Loan settings', icon: 'bank', in: 'coins', words: 'bank rate lengths borrow' },
  cointools: { label: 'Coin tools', icon: 'coin', in: 'coins', words: 'give take coins settings prices bets limits earning weekly prize jackpot ticket balance' },
  season: { label: 'Coin season', icon: 'trophy', in: 'coins', words: 'reset new start over hundred' },
  adsettings: { label: 'Ad settings', icon: 'sliders', in: 'ads', words: 'how many who sees brands', open: true },
  commands: { label: 'Commands', icon: 'code', in: 'more', words: 'slash trotbot casino odds', open: true },
  gifs: { label: 'GIF lookup', icon: 'gif', in: 'more', words: 'giphy search find' },
  move: { label: 'Move old coin cards', icon: 'swap', in: 'more', words: 'arcade casino game cards channel' },
};

// ---------- on and off ----------
const KEYS = ['off', 'tabsOff', 'channelsOff'];
// Every single switch in an item, a page or a list of either.
export const switchesIn = (x) => (Array.isArray(x) ? x.flatMap(switchesIn) : x.kind === 'switch' ? [x] : switchesIn(x.items || []));
export const isOff = (doc, s) => (doc?.[s.key] || []).includes(s.id);
// Which of them are off, and whether that's 'on' (none), 'mixed' or 'off' (all).
export function stateOf(doc, x) {
  const all = switchesIn(x);
  const off = all.filter((s) => isOff(doc, s));
  return { all, off, state: !off.length ? 'on' : off.length === all.length ? 'off' : 'mixed' };
}
// Turn them on or off. patch: what to save (only the lists it touches).
export function flip(doc, x, on) {
  const patch = {};
  const list = switchesIn(x);
  for (const key of KEYS) {
    const ids = list.filter((s) => s.key === key).map((s) => s.id);
    if (!ids.length) continue;
    const cur = doc?.[key] || [];
    patch[key] = on ? cur.filter((id) => !ids.includes(id)) : [...new Set([...cur, ...ids])];
  }
  return { patch };
}
// Undo that: these switches as they were in `before`, and every other one as it
// is `now` (something else may have been switched since, on another device).
export function unflip(before, now, x) {
  const patch = {};
  const list = switchesIn(x);
  for (const key of KEYS) {
    const ids = list.filter((s) => s.key === key).map((s) => s.id);
    if (!ids.length) continue;
    const was = before?.[key] || [];
    const cur = now?.[key] || [];
    patch[key] = [...was.filter((id) => ids.includes(id) || cur.includes(id)), ...cur.filter((id) => !ids.includes(id) && !was.includes(id))];
  }
  return patch;
}
// "Judging off", "3 off": a page's few words on the front. A long name is "1
// off", so it fits beside the page's name on a phone.
export function offWords(off) {
  return !off.length ? '' : off.length === 1 && off[0].title.length <= 12 ? `${off[0].title} off` : `${off.length} off`;
}

// ---------- search ----------
// Everything there is to find: { id, title, words, text, item or page, where }.
export function searchList(pages, { has = () => true } = {}) {
  const out = [];
  for (const p of pages) {
    if (!has(p.id)) continue;
    out.push({ id: `p-${p.id}`, title: p.label, words: p.words, text: '', page: p.id });
    for (const i of p.items) {
      if (!has(i.id)) continue;
      // One of a group before the group: "gif" is most likely just GIFs.
      for (const s of i.items || []) out.push({ id: `${s.key}-${s.id}`, title: s.title, words: s.words, text: s.hint || '', item: s, where: `${p.label}, ${i.title}` });
      out.push({ id: i.kind === 'switch' ? `${i.key}-${i.id}` : i.id, title: i.title, words: i.words, text: i.hint || '', item: i, where: p.label });
    }
  }
  for (const [id, s] of Object.entries(SUBPAGES)) if (has(id)) out.push({ id: `p-${id}`, title: s.label, words: s.words, text: '', page: id });
  return out;
}
