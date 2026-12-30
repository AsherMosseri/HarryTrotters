// A message about a page goes when you leave it ("Switched to Winter" was still
// up on Notifications). What you'd be sorry to miss stays its whole time: an
// Undo, or that something didn't work (problem, below). toast.stays says so,
// never the words: a refusal can say anything ("You have a loan that's
// overdue"), and so can a task's own name.
export const toastStays = (t) => t.stays ?? (t.action?.label === 'Undo' || !!t.gone);
// What the server's answer says, or an error: { note: { title, body } }, or
// { message }.
export const said = (r) => [r?.note?.title, r?.note?.body].filter(Boolean).join(' ') || r?.message || (typeof r?.error === 'string' ? r.error : '');
// The toast for something that didn't work. what: an answer, an error, or the
// words themselves.
export const problem = (what, words = 'That didn’t go through.') => ({ text: (typeof what === 'string' ? what : said(what)) || words, stays: true });
// onToast(words or a whole toast, button)
export const toToast = (what, action) => ({ ...(typeof what === 'string' ? { text: what } : what), ...(action && { action }) });
// What to do with it when the page changes. A page that opens right as the
// message comes up came from the same tap ("Added to Parts", then Parts), so
// the message is about the new one: 'adopt'.
export const SETTLE_MS = 700;
export function afterMove({ toast, from, to, age }) {
  if (from === to || toastStays(toast)) return 'keep';
  return age < SETTLE_MS ? 'adopt' : 'close';
}

// How far up a message at the bottom has to go so it isn't over a button of
// the pop-up that's open (New message's Open chat, a sheet's Save): above
// whatever button it would cover, or 0. at: where it sits on its own.
export function clearOf(at, buttons, gap = 8) {
  let lift = 0;
  // Two rows of buttons at the most: past that it's a page of them, and
  // chasing them all would put the message at the top.
  for (let i = 0; i < 2; i++) {
    const hit = buttons.filter((b) => b.left < at.right && b.right > at.left && b.top < at.bottom - lift && b.bottom > at.top - lift);
    if (!hit.length) return lift;
    lift = at.bottom - Math.min(...hit.map((b) => b.top)) + gap;
  }
  return lift;
}
