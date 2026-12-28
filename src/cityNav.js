import { createContext } from 'react';

// Pet City's doors that lead to another page (the Arcade, its chat, Shifts),
// and the way back: a Back button on that page, and the phone's own back (a
// swipe on an iPhone, the back button on Android). Workspace provides this;
// null (no app around it) and the city only opens its own pop-ups.
//   { arcade, chat, lab, adopt }  what there is a page for
//   go(where, { full, game })     through a door: 'arcade', 'chat', 'lab', 'adopt'
//   reopen                        the page whose full-screen city to open again
//   reopened()                    …and it's open
export const CityNavContext = createContext(null);

// The page (Workspace's view) a door leads to.
export const tripTo = (where, { arcade = false } = {}) => ({ arcade: 'arcade', chat: arcade ? 'arcade' : 'chat', lab: 'shifts' })[where] || 'market';

// A trip: { view, full, top, to } = the page the city was on, whether it was
// full screen, how far down the page was, and the page the door led to. The
// app has no pages in the browser's history, so a trip adds one step to it
// for the phone's back to go over, and takes it out again when it's done.
export function cityTrips(history) {
  let trip = null;
  let going = false; // our own step back is on its way
  const mine = () => history.state?.petCity === true;
  const add = () => mine() || history.pushState({ ...history.state, petCity: true }, '');
  const drop = () => {
    const t = trip;
    trip = null;
    if (mine() && !going) {
      going = true;
      history.back();
    }
    return t;
  };
  return {
    current: () => trip,
    leave(t) {
      trip = t;
      add();
    },
    // The page on screen now: anywhere else than where the door led ends the
    // trip (true when it did).
    seen: (view) => !!trip && view !== trip.to && !!drop(),
    // The Back button: the way back.
    back: drop,
    // The browser went back: the way back, when that was the phone's own back
    // on a trip.
    popped() {
      if (going) {
        going = false;
        // A door was taken again before our step back landed.
        if (trip) add();
        return null;
      }
      if (!trip || mine()) return null;
      const t = trip;
      trip = null;
      return t;
    },
  };
}
