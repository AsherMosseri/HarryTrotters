// Back inside the Scout page. The app has no pages in the browser's history,
// so an iPhone's swipe back (or Android's back button) would leave the app
// from a team's page. Every screen and sheet opened inside Scout is one step
// here: the browser's history always has as many steps on it as there are
// things open, back closes the top one, and a Back button on the screen takes
// its step out again. Leaving Scout takes them all out. (cityNav.js and
// film/backStep.js do the same for theirs; each keeps its own mark in the
// history's state and leaves the others' alone.)
import { useEffect, useRef } from 'react';

export function backSteps({ history, listen, later = (f, ms) => setTimeout(f, ms) }) {
  const open = []; // { back } bottom to top
  let waiting = false; // a check is on its way
  let going = false; // our own step back is on its way
  let late = null; // …and hasn't come for a while: never a second one meanwhile
  const depth = () => Number(history.state?.scout) || 0;
  const check = () => {
    waiting = false;
    if (going) return;
    const have = depth();
    for (let i = have; i < open.length; i++) history.pushState({ ...history.state, scout: i + 1 }, '');
    if (have > open.length && !late) {
      going = true;
      history.go(open.length - have);
      // (If nothing comes of it, because the step was already gone, carry on.
      // Never by going back again: a slow phone may only be late, and two steps
      // back would leave the app. Where we are is marked as the right place.)
      later(() => {
        if (!going) return;
        going = false;
        const mine = (late = {});
        later(() => {
          if (late !== mine) return;
          late = null;
          soon();
        }, 3000);
        if (depth() > open.length) history.replaceState({ ...history.state, scout: open.length }, '');
        soon();
      }, 600);
    }
  };
  // Once everything that opens or closes together has: a sheet that closes as
  // the next screen opens is one step, not two.
  const soon = () => {
    if (waiting) return;
    waiting = true;
    later(check, 0);
  };
  listen(() => {
    late = null;
    if (going) {
      going = false;
      return soon();
    }
    const have = depth();
    if (have >= open.length) return have > open.length ? soon() : undefined;
    // The phone's own back: the top thing closes (more, if it went further).
    for (const x of open.slice(have).reverse()) x.back();
    // Something that stayed open anyway gets its step back.
    later(soon, 50);
  });
  return {
    add(x) {
      open.push(x);
      soon();
      return () => {
        const i = open.indexOf(x);
        if (i >= 0) open.splice(i, 1);
        soon();
      };
    },
    size: () => open.length,
  };
}

const steps = typeof window === 'undefined' ? null : backSteps({ history: window.history, listen: (f) => window.addEventListener('popstate', f) });

// While this is on the screen (and `on`), going back calls onBack.
export function useBack(onBack, on = true) {
  const now = useRef(onBack);
  now.current = onBack;
  useEffect(() => (on && steps ? steps.add({ back: () => now.current() }) : undefined), [on]);
}
