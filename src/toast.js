// A message about a page goes when you leave it ("Switched to Winter" was still
// up on Notifications). What you'd be sorry to miss stays its whole time: an
// Undo, or that something wasn't saved. toast.stays says it outright (the
// app's own errors; a look you can change back in the menu any time).
const PROBLEM = /(didn|couldn|can|don)[’']t |went wrong|try again/i;
export const toastStays = (t) => t.stays ?? (t.action?.label === 'Undo' || !!t.gone || PROBLEM.test(t.text || ''));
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
