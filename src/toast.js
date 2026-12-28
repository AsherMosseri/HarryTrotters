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
