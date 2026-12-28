// Help's search: finds a topic by what a teammate would type ("how do i clock
// in", "pfp", "notificatons"). No React here, so the test runs it in node.

// Words that say nothing about which topic.
const SKIP = new Set('a an and are at be can cant cannot do does doesnt for from get getting got how i im in into is it its me my not of off on or our out should so some someone something that the their them there this to up want was we what whats when where which who why will with you your change use app'.split(' '));

const plain = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f’'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const wordsOf = (s) => plain(s).split(' ').filter(Boolean);

// One letter wrong, missing, extra, or two swapped.
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const x = a.slice(i, a.length - j);
  const y = b.slice(i, b.length - j);
  return (x.length <= 1 && y.length <= 1) || (x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0]);
}
// "poll" for "polls", "scouting" for "scout" (a start of 3 letters or more).
const starts = (typed, word) => word.startsWith(typed) || (word.length >= 4 && typed.startsWith(word) && typed.length - word.length <= 3);

function match(typed, words, loose) {
  if (words.includes(typed)) return 1;
  if (typed.length >= 2 && words.some((w) => starts(typed, w))) return 0.7;
  return loose && typed.length >= 5 && words.some((w) => near(typed, w)) ? 0.5 : 0;
}

// Enough typed to say there's no help for it? One letter (or only symbols) is
// someone still typing: every topic stays up until then.
export const enoughTyped = (q) => plain(q).length >= 2;

// The topics that match, best first: the most of what was typed, then in the
// title before the extra words before the text.
export function searchTopics(topics, q) {
  const all = wordsOf(q);
  const useful = all.filter((w) => !SKIP.has(w));
  const typed = useful.length ? useful : all;
  if (!typed.length) return [];
  const look = (loose) =>
    topics.map((t, i) => {
      const title = wordsOf(t.title);
      const extra = wordsOf(t.words);
      const text = wordsOf(t.text);
      let hits = 0;
      let score = plain(t.title) === plain(q) ? 20 : 0;
      for (const w of typed) {
        const s = Math.max(5 * match(w, title, loose), 4 * match(w, extra, loose), 2 * match(w, text, loose));
        if (s) hits++;
        score += s;
      }
      return { t, i, hits, score };
    });
  let found = look(false);
  if (!found.some((f) => f.hits)) found = look(true); // a typo, maybe
  const most = Math.max(...found.map((f) => f.hits), 0);
  if (!most) return [];
  return found
    .filter((f) => f.hits === most)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((f) => f.t);
}
