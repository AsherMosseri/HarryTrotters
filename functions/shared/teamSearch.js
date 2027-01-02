// Finding a team from what somebody typed, or from what was read off a photo
// of their sign. Nobody types a name right while walking: letters go missing
// or swap places, spaces are left out, a digit is wrong. So every team gets a
// score for how well it fits, and the best ones come first. An exact team
// number always wins. Pure, no page and no network (tests:
// scripts/test-team-search.mjs).
//
// teams are { number, name } (anything else on them is left alone).

const SMALL = new Set(['the', 'a', 'an', 'of', 'and', 'team', 'ftc', 'robotics']);

// "Les Mécaniques!" → "les mecaniques". Apostrophes close up (Rookie's →
// rookies), everything else that isn't a letter or a digit is a space.
export function plainName(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
const words = (plain) => (plain ? plain.split(' ') : []);
// The words that say which team it is. "The", "team" and "robotics" don't,
// unless that's all there is.
const mainWords = (list) => {
  const main = list.filter((w) => !SMALL.has(w));
  return main.length ? main : list;
};

// How many slips apart two words are: a letter wrong, missing, extra, or two
// next to each other swapped each count as one. Stops caring past `max`.
export function slips(a, b, max = 9) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row[j] = v;
      if (v < low) low = v;
    }
    if (low > max) return max + 1;
    before = prev;
    prev = row;
  }
  return prev[b.length];
}
// How many slips a word of this length may have and still be the same word.
const allowed = (len) => (len < 3 ? 0 : len < 5 ? 1 : len < 9 ? 2 : 3);

// How a word sounds, roughly: "kobalt" and "cobalt", "nite" and "night".
export function soundOf(word) {
  const s = word
    .replace(/ph/g, 'f')
    .replace(/igh/g, 'i')
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/ck/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/ch/g, 'x')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1');
  return s[0] === undefined ? '' : (/[aeiouy]/.test(s[0]) ? 'a' : s[0]) + s.slice(1).replace(/[aeiouyhw]/g, '');
}

// One typed word against one word of a name, 0 to 1. start: the word may not
// be finished yet, so it's also held against the beginning of the name's word.
function wordFit(q, w, start) {
  if (q === w) return 1;
  if (start && w.startsWith(q)) return 0.9 + 0.08 * (q.length / w.length);
  const max = allowed(q.length);
  let best = 0;
  // The end of a word written as one ("plane" for Airplanes), give or take its s.
  if (q.length >= 4 && w.length > q.length && (w.endsWith(q) || w.endsWith(`${q}s`))) best = 0.8;
  if (max) {
    const d = slips(q, w, max);
    // A three or four letter word with a slip has to keep its first letter:
    // "bat" isn't "cat".
    if (d <= max && (q.length > 4 || q[0] === w[0] || (d === 1 && q[0] === w[1] && q[1] === w[0]))) best = 1 - d / Math.max(q.length, w.length) - 0.08;
    if (start && q.length >= 4 && w.length > q.length) {
      // Unfinished and misspelled: the beginning of the word, give or take a letter.
      const m = Math.min(max, q.length < 6 ? 1 : 2);
      for (const len of [q.length - 1, q.length, q.length + 1]) {
        const e = slips(q, w.slice(0, len), m);
        if (e <= m) best = Math.max(best, 0.86 - e / q.length);
      }
    }
    if (best < 0.72 && q.length >= 4 && w.length >= 4 && Math.abs(q.length - w.length) <= 3) {
      const a = soundOf(q);
      if (a.length >= 2 && a === soundOf(w)) best = 0.72;
    }
  }
  return best;
}

// How well typed words fit a name, 0 to 1000.
function nameScore(query, name) {
  const q = plainName(query);
  const n = plainName(name);
  if (!q || !n) return 0;
  if (q === n) return 960;
  // Without "the", "team" and the like, and with them: "robotics" can be
  // misspelled too, and then it isn't left out.
  const all = words(q);
  const own = words(n);
  const main = mainWords(all);
  const best = wordsScore(main, mainWords(own));
  return main.length === all.length && mainWords(own).length === own.length ? best : Math.max(best, wordsScore(all, own) - 15);
}
function wordsScore(qw, nw) {
  const qj = qw.join('');
  const nj = nw.join('');
  if (qj === nj) return 950;
  let best = 0;
  if (nj.startsWith(qj)) best = 860 + 60 * (qj.length / nj.length);
  // Each typed word against its own word of the name, in any order.
  const left = nw.slice();
  let sum = 0;
  let weight = 0;
  let missed = 0;
  qw.forEach((w, i) => {
    let at = -1;
    let fit = 0;
    left.forEach((x, k) => {
      const f = wordFit(w, x, i === qw.length - 1 || w.length >= 3);
      if (f > fit) [fit, at] = [f, k];
    });
    if (at >= 0) left.splice(at, 1);
    if (fit < 0.5) {
      fit = 0;
      missed += w.length;
    }
    sum += fit * w.length;
    weight += w.length;
  });
  // A word that fits nothing may be there (a sign says more than a name does),
  // but most of what was typed has to fit.
  if (weight && missed / weight <= 0.34) {
    const fit = sum / weight;
    const share = qw.length / Math.max(qw.length, nw.length);
    best = Math.max(best, fit * 780 + 60 * share);
  }
  // Inside the name ("cobalt" typed as "balt"), or the first letters ("rhc").
  if (qj.length >= 3 && nj.includes(qj)) best = Math.max(best, 640 + 80 * (qj.length / nj.length));
  if (qj.length >= 2 && qw.length === 1 && nw.length >= 2) {
    const firsts = nw.map((w) => w[0]).join('');
    if (firsts === qj) best = Math.max(best, 600);
  }
  // Everything run together, misspelled too: "geargoblns", "redhot kobalt".
  if (qj.length >= 5) {
    const max = Math.min(4, Math.floor(qj.length / 3.5));
    const d = slips(qj, nj, max);
    if (d <= max) best = Math.max(best, 830 - 640 * (d / qj.length));
    if (nj.length > qj.length + 1) {
      const m = Math.min(max, qj.length < 8 ? 1 : 2);
      const e = Math.min(...[-1, 0, 1].map((k) => slips(qj, nj.slice(0, qj.length + k), m)));
      if (e <= m) best = Math.max(best, 700 - 640 * (e / qj.length));
    }
  }
  return Math.round(best);
}

// How well typed digits fit a team number, 0 to 1000.
export function digitScore(typed, number) {
  const q = String(typed);
  const n = String(number);
  if (!q || !n) return 0;
  if (q === n) return 1000;
  if (n.startsWith(q)) return 880 + Math.round(60 * (q.length / n.length));
  let best = 0;
  if (q.length >= 3) {
    const d = slips(q, n, 1);
    if (d === 1) {
      // Two swapped is the easiest slip to make, then one wrong, then one
      // missing or extra.
      const swapped = q.length === n.length && [...q].sort().join('') === [...n].sort().join('');
      best = swapped ? 760 : q.length === n.length ? 720 : 700;
    }
  }
  if (q.length >= 2 && n.endsWith(q)) best = Math.max(best, 600 + 20 * q.length);
  else if (q.length >= 3 && n.includes(q)) best = Math.max(best, 560 + 20 * q.length);
  // Still typing, with a slip in it already: 1632 for 16236.
  if (q.length >= 4 && n.length > q.length && slips(q, n.slice(0, q.length), 1) <= 1) best = Math.max(best, 520);
  if (!best && q.length >= 5 && q.length === n.length && q[0] === n[0] && slips(q, n, 2) === 2) best = 380;
  return best;
}

const LOOKALIKE = { o: '0', q: '0', d: '0', i: '1', l: '1', '|': '1', '!': '1', z: '2', s: '5', b: '8', g: '9' };
// What was typed, taken apart: { digits, text }. "#16236", "16 236" and
// "team 16236" are numbers, "16236 gear" is a number and a name, and "l6236"
// is a number with a letter that looks like a digit.
export function parseQuery(query) {
  const raw = String(query ?? '').normalize('NFKC').trim().toLowerCase();
  if (!raw) return { digits: '', text: '' };
  if (/^(?:team|ftc|no|nr|number|#|\.|:|\s)*[\d\s.,-]*\d[\d\s.,-]*$/.test(raw)) return { digits: raw.replace(/\D/g, '').replace(/^0+(?=\d)/, ''), text: '' };
  const one = raw.replace(/^#/, '');
  if (/^[\doqdil|!zsbg]{3,6}$/.test(one) && (one.match(/\d/g) || []).length >= Math.max(2, one.length - 2)) return { digits: [...one].map((c) => LOOKALIKE[c] ?? c).join(''), text: '' };
  const num = raw.match(/(?:^|[^\p{L}\p{N}])#?(\d{2,5})(?=$|[^\p{L}\p{N}])/u);
  const text = num ? raw.replace(num[1], ' ') : raw;
  return { digits: num ? num[1] : '', text: plainName(text) };
}
// The team number typed, when it's a whole one (1 to 5 digits), or 0: for
// "Scout 12345 anyway" when it isn't on the list.
export function typedNumber(query) {
  const { digits, text } = parseQuery(query);
  const n = text ? 0 : Number(digits);
  return n > 0 && n < 100000 ? n : 0;
}

// One team's score for a query, 0 (doesn't fit) to 1000 (that number exactly).
export function teamScore(query, team) {
  const { digits, text } = typeof query === 'string' ? parseQuery(query) : query;
  const byNumber = digits ? digitScore(digits, team.number) : 0;
  // Digits can be in a name too ("404 Found"). Never above the real number.
  const inName = digits && /\d/.test(team.name || '') ? Math.min(870, nameScore(text ? `${digits} ${text}` : digits, team.name)) : 0;
  if (!text) return Math.max(byNumber, inName);
  const byName = nameScore(text, team.name);
  if (!digits) return byName;
  if (byNumber === 1000) return 1000;
  // Both typed: both count, and a team that fits both beats one that fits one.
  if (byNumber && byName) return Math.min(995, Math.round(Math.max(byNumber, byName) + 60));
  return Math.max(Math.round(byNumber * 0.8), Math.round(byName * 0.9), inName);
}

const LOWEST = 330;
// The teams that fit, best first: [{ team, score }]. An exact number is always
// on top. A weak match only shows when nothing fits much better.
export function searchTeams(query, teams, { limit = 8 } = {}) {
  const q = parseQuery(query);
  if (!q.digits && !q.text) return [];
  const all = teams
    .map((team) => ({ team, score: teamScore(q, team) }))
    .filter((r) => r.score >= LOWEST)
    .sort((a, b) => b.score - a.score || Number(a.team.number) - Number(b.team.number));
  const top = all[0]?.score || 0;
  const floor = top >= 950 ? 560 : top >= 700 ? 450 : 0;
  return all.filter((r, i) => i === 0 || r.score >= floor).slice(0, limit);
}

/* ---------- read off a sign ---------- */
// reads: [{ text, sure }], one for each try at the picture (sure: 0 to 1, how
// sure the reader was). Digits count the most: five right digits can't be
// another team, while half a name can. Gives [{ team, score }], best first,
// 0 to 100, and nothing when nothing fits well enough to be worth asking.
export function teamsFromSign(reads, teams, { limit = 4 } = {}) {
  const total = new Map();
  const add = (team, kind, points) => {
    const t = total.get(team) || { digits: 0, name: 0, seen: 0 };
    if (points > t[kind]) t[kind] = points;
    t.seen += points / 100;
    total.set(team, t);
  };
  for (const { text, sure = 0.5 } of reads) {
    const trust = 0.55 + 0.45 * Math.max(0, Math.min(1, sure));
    const raw = String(text || '').normalize('NFKC');
    for (const line of raw.split(/\n+/)) {
      // Numbers on this line, with the letters that look like digits put right,
      // and with a gap closed up ("162 36").
      const runs = new Map();
      const put = (s, w) => s.length >= 2 && s.length <= 6 && runs.set(s, Math.max(runs.get(s) || 0, w));
      for (const m of line.matchAll(/\d+/g)) put(m[0], 1);
      for (const m of line.matchAll(/[\dOoQDIl|!ZzSsBGg]{3,6}/g)) if (/\d/.test(m[0])) put([...m[0]].map((c) => LOOKALIKE[c.toLowerCase()] ?? c).join(''), /\D/.test(m[0]) ? 0.9 : 1);
      for (const m of line.matchAll(/\d+(?: \d+)+/g)) put(m[0].replace(/ /g, ''), 0.92);
      for (const [run, w] of runs) {
        for (const team of teams) {
          const n = String(team.number);
          let p = 0;
          if (run === n) p = [0, 20, 40, 62, 88, 100][n.length] || 0;
          else if (n.length >= 4) {
            const d = slips(run, n, 2);
            if (d === 1) p = run.length === n.length ? 58 : 54;
            else if (d === 2 && n.length === 5 && run.length >= 4) p = 24;
            if (run.length > n.length && run.includes(n)) p = Math.max(p, 70);
            if (run.length === 3 && n.includes(run)) p = Math.max(p, 26);
          }
          if (p) add(team, 'digits', p * w * trust);
        }
      }
    }
    // The name: the best line, or two lines together (a name often wraps).
    const lines = raw.split(/\n+/).map((l) => plainName(l).replace(/\b\d+\b/g, ' ').replace(/ +/g, ' ').trim()).filter((l) => l.replace(/ /g, '').length >= 3);
    const tries = new Set([...lines, ...lines.slice(1).map((l, i) => `${lines[i]} ${l}`), ...lines.flatMap((l) => l.split(' ').filter((w) => w.length >= 5))]);
    for (const team of teams) {
      const own = mainWords(words(plainName(team.name))).join('');
      if (own.length < 3) continue;
      let best = 0;
      for (const t of tries) {
        const mine = mainWords(words(t)).join('');
        if (mine.length < 3) continue;
        const s = nameScore(t, team.name);
        // A piece of a name counts for how much of it there is.
        const share = Math.min(1, mine.length / own.length);
        if (s >= 560) best = Math.max(best, ((s - 400) / 560) * 74 * (0.45 + 0.55 * share));
      }
      if (best >= 14) add(team, 'name', best * trust);
    }
  }
  return [...total]
    .map(([team, t]) => {
      const big = Math.max(t.digits, t.name);
      const small = Math.min(t.digits, t.name);
      // Number and name agreeing is as good as it gets. Being read more than
      // once helps a little.
      return { team, score: Math.min(100, Math.round(big + small * 0.55 + Math.min(6, t.seen))) };
    })
    .filter((r) => r.score >= 22)
    .sort((a, b) => b.score - a.score || Number(a.team.number) - Number(b.team.number))
    .slice(0, limit);
}

// The team number a sign says when that team isn't on the list, or 0. Only a
// plain one: four or five digits on their own, surely read, and not a year or
// one slip from a team that is on the list (that one was offered already).
export function numberOnSign(reads, teams) {
  const points = new Map();
  for (const { text, sure = 0.5 } of reads) {
    if (sure < 0.6) continue;
    const seen = new Set();
    for (const line of String(text || '').normalize('NFKC').split(/\n+/)) for (const m of line.matchAll(/(?<![\p{L}\d.,:/-])\d{4,5}(?![\p{L}\d.,:/-])/gu)) seen.add(Number(m[0]));
    for (const n of seen) points.set(n, (points.get(n) || 0) + sure);
  }
  const year = (n) => n >= 2000 && n <= 2099;
  const [best, second] = [...points].filter(([n]) => n >= 1000 && !year(n) && !teams.some((t) => slips(String(n), String(t.number), 1) <= 1)).sort((a, b) => b[1] - a[1]);
  // Read once it has to be very clear; two different ones have to differ a lot.
  return best && best[1] >= 0.75 && best[1] - (second?.[1] || 0) >= 0.5 ? best[0] : 0;
}
