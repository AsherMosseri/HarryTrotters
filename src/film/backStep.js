// The phone's own back (a swipe on an iPhone, the back button on Android)
// closes the film instead of leaving the page behind it. The app has no pages
// in the browser's history, so an open film adds one step to it, and takes it
// out again when it's closed some other way (like Pet City's doors, cityNav.js).
export function backStep(history) {
  let onBack = null;
  let going = false; // our own step back is on its way
  const mine = () => history.state?.film === true;
  const add = () => mine() || history.pushState({ ...history.state, film: true }, '');
  return {
    open(fn) {
      onBack = fn;
      add();
    },
    close() {
      if (!onBack) return;
      onBack = null;
      if (!mine() || going) return;
      going = true;
      history.back();
    },
    // The browser went back: true when that step was the film's, and nobody
    // else's business.
    popped() {
      if (going) {
        going = false;
        if (onBack) add(); // opened again before our step back landed
        return true;
      }
      if (!onBack || mine()) return false;
      const fn = onBack;
      onBack = null;
      fn();
      return true;
    },
  };
}
