// Chat: what counts as unread, the 4.0 conversation list (its order and the
// folded rows), the one-line preview of a message, and how messages group
// into bubbles. Pure, with no imports, so the app, the demo and the tests
// (scripts/test-chat-list.mjs) share it.

export const ARCADE = 'arcade';
export const LAB_LOG = 'lab-log';
// A channel whose newest message is older than this folds under "Quiet
// channels" on its own (unless you keep it in the list).
export const QUIET_DAYS = 7;
// Messages from the same person this close together share one bubble group.
export const GROUP_MINUTES = 5;
const DAY = 86400000;

// Trotbot's day cards in #lab-log (one per day, filled in as people end their
// shifts) aren't something to read right away, so they never count as
// unread: not on the Chat badge, Today's Unread line, or the list. People's
// own messages in #lab-log still do. For everyone, with or without 4.0.
export function countsAsUnread(m, conv) {
  if (!m || typeof m !== 'object') return false;
  if (m.bot && (conv === LAB_LOG || m.cmd?.name === 'labday')) return false;
  return true;
}

// Your own choice for a conversation in the list: 'fold' (under Quiet
// channels), 'hide' (under Hidden at the very bottom), 'keep' (always in the
// main list, even when it's quiet), or '' (the app decides).
export const LIST_PREFS = ['fold', 'hide', 'keep'];
export const prefOf = (prefs, key) => (prefs && typeof prefs === 'object' && LIST_PREFS.includes(prefs[key]) ? prefs[key] : '');

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

// One row per conversation, sorted and split:
//   main    announcement channels (always first, never folded or hidden), then
//           someone mentioned you, then unread, then the most recent first
//   arcade  #arcade, always one folded row ("games and casino · 12 new")
//   labLog  #lab-log, a bot row that never counts as unread
//   quiet   folded under "Quiet channels": channels you folded, and channels
//           nobody has posted in for QUIET_DAYS (you can keep one in the list)
//   hidden  conversations you hid
// A mention always comes back to the top of the main list, wherever the
// conversation is folded or hidden.
// convs: [{ key, kind: 'channel' | 'dm', order?, lastAt? }]
// unread: { [key]: { count, pings, muted } } (pings: messages that mention
//   you, @everyone or one of your subteams)
// last: { [key]: newest message known ({ at, … }) }
// prefs: { [key]: 'fold' | 'hide' | 'keep' }
export function chatList(convs = [], { unread = {}, last = {}, prefs = {}, now = Date.now(), quietDays = QUIET_DAYS } = {}) {
  const out = { main: [], arcade: null, labLog: null, quiet: [], hidden: [] };
  const seen = new Set();
  const rows = [];
  (Array.isArray(convs) ? convs : []).forEach((conv, i) => {
    if (!conv || typeof conv.key !== 'string' || !conv.key || seen.has(conv.key)) return;
    seen.add(conv.key);
    const u = unread?.[conv.key] || {};
    const msg = last?.[conv.key] || null;
    const at = Math.max(num(msg?.at), num(conv.lastAt));
    const count = Math.max(0, Math.floor(num(u.count)));
    const pings = Math.max(0, Math.floor(num(u.pings)));
    rows.push({ key: conv.key, conv, count, pings, muted: !!u.muted, at, last: msg, pref: prefOf(prefs, conv.key), order: num(conv.order ?? i), i });
  });
  // Unread that you'd want to see: muted conversations only for a mention.
  const loud = (r) => r.pings > 0 || (r.count > 0 && !r.muted);
  const tier = (r) => (r.pings > 0 ? 0 : loud(r) ? 1 : 2);
  // Announcement channels always lead the list, whatever is unread.
  const pin = (r) => (r.conv.announce && r.conv.kind !== 'dm' ? 0 : 1);
  const byTier = (a, b) => pin(a) - pin(b) || tier(a) - tier(b) || b.at - a.at || a.order - b.order || a.i - b.i;
  for (const r of rows) {
    if (r.conv.announce && r.conv.kind !== 'dm') out.main.push(r);
    else if (r.pings > 0) out.main.push(r);
    else if (r.pref === 'hide') out.hidden.push(r);
    else if (r.key === ARCADE && r.conv.kind !== 'dm') out.arcade = r;
    else if (r.key === LAB_LOG && r.conv.kind !== 'dm') out.labLog = r;
    else if (r.pref === 'fold') out.quiet.push(r);
    else if (r.pref !== 'keep' && r.conv.kind !== 'dm' && !loud(r) && (!r.at || now - r.at > quietDays * DAY)) out.quiet.push(r);
    else out.main.push(r);
  }
  out.main.sort(byTier);
  out.quiet.sort(byTier);
  out.hidden.sort(byTier);
  return out;
}

// New messages in a folded group, for its row ("· 3 new"): muted ones aren't counted.
export const foldedNew = (rows = []) => (Array.isArray(rows) ? rows : rows ? [rows] : []).reduce((n, r) => n + (r && !r.muted ? r.count || 0 : 0), 0);

// Message text without formatting marks (the same as a notification's).
export function plainText(text) {
  return String(text || '')
    .replace(/\|\|[\s\S]*?\|\|/g, '(spoiler)')
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/^(#{1,3}|-#|>)\s+/gm, '')
    .replace(/(\*\*\*|\*\*|__|~~|\*|_|`)(\S(?:[\s\S]*?\S)?)\1/g, '$2')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// What a message says, in one short line for the list: its text, or what it
// is ("Poll: …", "Photo"). No name.
export function previewOf(m, max = 90) {
  if (!m || typeof m !== 'object') return '';
  const clip = (s) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
  if (m.deleted) return 'Message deleted';
  if (m.poll?.question) return clip(`Poll: ${plainText(m.poll.question)}`);
  if (m.cmd?.line) return clip(plainText(m.cmd.line));
  if (m.text) return clip(plainText(m.text));
  if (m.sticker) return 'Sticker';
  if (m.gif) return 'GIF';
  if (m.photo) return 'Photo';
  if (Array.isArray(m.files) && m.files.length) return clip(`File: ${m.files[0]?.name || 'file'}`);
  if (m.cmd) return 'Trotbot';
  return '';
}

// Who sent it, for the line in the list: "You", "Trotbot", or a first name.
export function senderOf(m, mine = false) {
  if (!m) return '';
  if (mine) return 'You';
  if (m.bot) return 'Trotbot';
  return String(m.by || '').split(' ')[0];
}

// Who a bubble group belongs to: Trotbot apart from people.
const sender = (m) => (m.bot ? '\u0000bot' : String(m.by || ''));
const dayKey = (at) => {
  const d = new Date(num(at));
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
// Something that stands on its own instead of sharing a group: a game or
// command card (not a /me line), or a poll.
const alone = (m) => !!(m.cmd && m.cmd.name !== 'me') || !!m.poll;

// Bubble groups, like a text thread: for each message, whether it starts a
// group (name and time over it) and whether it ends one (the avatar beside
// it). A group is one sender, each message within GROUP_MINUTES of the one
// before, on the same day. breaks: indexes that start a group anyway (the
// "New" line).
export function bubbleRuns(msgs = [], { gapMinutes = GROUP_MINUTES, breaks = [] } = {}) {
  const list = Array.isArray(msgs) ? msgs : [];
  const cut = new Set(breaks);
  const starts = list.map((m, i) => {
    const prev = list[i - 1];
    if (!prev || !m) return true;
    return (
      cut.has(i) ||
      sender(prev) !== sender(m) ||
      num(m.at) - num(prev.at) > gapMinutes * 60000 ||
      dayKey(prev.at) !== dayKey(m.at) ||
      alone(m) ||
      alone(prev)
    );
  });
  return list.map((m, i) => ({ first: starts[i], last: i === list.length - 1 || starts[i + 1] }));
}
