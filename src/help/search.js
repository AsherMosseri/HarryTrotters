// Help's search: finds a topic by what a teammate would type ("how do i clock
// in", "pfp", "notificatons"). No React here, so the test runs it in node.

// Words that say nothing about which topic…
const SKIP = new Set('a an and are at be can cant cannot do does doesnt for from get getting got had has have he hello help her hey hi him his how i im in into is it its me my not of on or our please she should so some someone something tell that the their them then there these they this those to us was we were what whats when where which who why will with would you your'.split(' '));
// …and words that say a little: only used when there's nothing better.
const WEAK = new Set('app change off out up use want'.split(' '));

const plain = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f’'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const wordsOf = (s) => plain(s).split(' ').filter(Boolean);

// One letter wrong, missing, extra, or two swapped. A 4-letter word is only
// ever two swapped ("taks"): with one letter changed, "slow" is "show" and
// "math" is "match", which looks random.
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  if (a.length < 5 && (a.length !== b.length || [...a].sort().join() !== [...b].sort().join())) return false;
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
  if (words.some((w) => w === typed || w === `${typed}s`)) return 1;
  // Two letters are a whole word ("dm", "xp") or someone still typing.
  if (typed.length >= 3 && words.some((w) => starts(typed, w))) return 0.7;
  return loose && typed.length >= 4 && words.some((w) => near(typed, w)) ? 0.5 : 0;
}

const useful = (s) => wordsOf(s).filter((w) => !SKIP.has(w));
// What was typed that can say which topic.
const usefulIn = (q) => {
  // Two words that mean one thing, and one that's really two.
  const all = useful(plain(q).replace(/\b(log|sign)(ging|ing)? ?out\b/g, 'logout').replace(/\blablogs?\b/g, 'lab log'));
  const good = all.filter((w) => !WEAK.has(w));
  return good.length ? good : all;
};

// Enough typed to say there's no help for it? A letter or two, "what", or the
// start of a word like it is someone still typing: the list stays up until then.
export const enoughTyped = (q) => {
  const typed = usefulIn(q);
  return typed.some((w) => w.length >= 3) && !(typed.length === 1 && [...SKIP].some((s) => s.startsWith(typed[0])));
};

// The topics that match, best first: the most of what was typed, then in the
// title before the extra words before the text. One that only mentions the
// word stays out when others are about it.
export function searchTopics(topics, q) {
  const typed = usefulIn(q);
  if (!typed.length) return [];
  const look = (loose) =>
    topics.map((t, i) => {
      const title = useful(t.title);
      const extra = useful(t.words);
      const text = useful(t.text);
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
  const best = found.filter((f) => f.hits === most);
  const top = Math.max(...best.map((f) => f.score));
  return best
    .filter((f) => f.score >= top * 0.5 || f.score >= 2.8 * most)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((f) => f.t);
}
