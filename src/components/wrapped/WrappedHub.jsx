// Season Wrapped in the app (4.0): whether it's open (settings/wrapped, the
// server's), your numbers (read through the wrapped function, once per app
// load), the story itself (loaded only when you watch it), and the card at
// the top of Today until you've watched it once.
//   const wrapped = useWrapped({ store, actor, four, places, onToast })
//   wrapped.on       open for everyone (and this person has 4.0)
//   wrapped.show()   play your story (the Today card, More, the sidebar, a chat card)
//   wrapped.open()   the same from a notification link: on a cold start it waits
//                    for settings/wrapped (and 4.0) to load before it decides
//   wrapped.card     the Today card, or null
//   wrapped.node     the story while it plays (render it once, anywhere)
//   wrapped.state    settings/wrapped, for team management's section
//   wrapped.play(d)  play a story from preview numbers ({ me, team, win, name })
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { lazyPage } from '../lazyPage.jsx';
import { onWrappedGo } from './wrappedNav.js';
import './wrappedBits.css';
import { problem } from '../../toast.js';

const WrappedStory = lazyPage(() => import('./WrappedStory.jsx'), { over: true });
// Watched on this device (per person: a shared iPad, or demo mode's two people).
const SEEN = (sid, who) => `wrapped-watched-${sid}-${String(who).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
const seenHere = (sid, who) => {
  try {
    return localStorage.getItem(SEEN(sid, who)) === '1';
  } catch {
    return false;
  }
};
const markSeen = (sid, who) => {
  try {
    localStorage.setItem(SEEN(sid, who), '1');
  } catch {
    /* private window: the server remembers */
  }
};
// How long a notification link waits for Wrapped's state on a cold start.
const WAIT_MS = 8000;
const noteText = (r) => (r?.note ? [r.note.title, r.note.body].filter(Boolean).join(' ') : '');

export function useWrapped({ store, actor, four, places = [], onToast }) {
  const [state, setState] = useState({});
  const [mine, setMine] = useState(null); // { sid, me, team, win, watched }
  const [story, setStory] = useState(null); // { data, name, preview }
  const [watched, setWatched] = useState(false);
  // Whether settings/wrapped has arrived since this subscription started.
  const [loaded, setLoaded] = useState(false);
  const can = four && !!store.subscribeWrapped;
  useEffect(() => {
    setLoaded(false);
    if (!can) {
      setState({});
      return undefined;
    }
    return store.subscribeWrapped((s) => {
      setState(s);
      setLoaded(true);
    });
  }, [store, can]);
  const on = can && state.open === true && !!state.sid;
  const sid = on ? state.sid : '';

  // Your numbers: fetched once it's open (the Today card needs to know if
  // you've watched it), again if it's opened for a new season or someone
  // else is signed in.
  const asked = useRef('');
  const ask = `${sid}|${actor.name}`;
  const load = useCallback(async () => {
    const r = await store.wrapped({ action: 'mine' }, actor);
    if (!r?.ok) throw new Error(noteText(r) || 'Not yet.');
    const d = { sid: r.win.sid, who: actor.name, me: r.me, team: r.team, win: r.win, watched: !!r.watched };
    setMine(d);
    if (d.watched) setWatched(true);
    return d;
  }, [store, actor]);
  useEffect(() => {
    if (!sid) return;
    setWatched(seenHere(sid, actor.name));
    if (asked.current === ask) return;
    asked.current = ask;
    if (!seenHere(sid, actor.name)) load().catch(() => {});
  }, [sid, ask, load, actor.name]);

  const show = useCallback(async () => {
    if (!on) return onToast?.('Season Wrapped isn’t open right now.');
    try {
      const d = mine?.sid === sid && mine.who === actor.name ? mine : await load();
      setStory({ data: d, name: actor.name, preview: false });
    } catch (e) {
      onToast?.(problem(e, 'Couldn’t load your Wrapped. Try again in a moment.'));
    }
  }, [on, mine, sid, load, actor.name, onToast]);
  // A chat card's "Watch yours".
  const showRef = useRef(show);
  showRef.current = show;
  useEffect(() => onWrappedGo(() => showRef.current()), []);
  // A tapped notification on a cold start: the link arrives before
  // settings/wrapped (and whether 4.0 is on) has loaded, so wait for it, up to
  // WAIT_MS, and only then say it isn't open.
  const ready = on || (can && loaded);
  const [waitUntil, setWaitUntil] = useState(0);
  const open = useCallback(() => {
    if (ready) return show();
    setWaitUntil(Date.now() + WAIT_MS);
  }, [ready, show]);
  useEffect(() => {
    if (!waitUntil) return undefined;
    if (ready) {
      setWaitUntil(0);
      show();
      return undefined;
    }
    const t = setTimeout(() => {
      setWaitUntil(0);
      onToast?.('Season Wrapped isn’t open right now.');
    }, Math.max(0, waitUntil - Date.now()));
    return () => clearTimeout(t);
  }, [waitUntil, ready, show, onToast]);

  const onSeen = useCallback(() => {
    if (!sid) return;
    markSeen(sid, actor.name);
    setWatched(true);
    store.wrapped({ action: 'watched' }, actor).catch(() => {});
  }, [store, actor, sid]);
  const onShare = useCallback((conv) => store.wrapped({ action: 'share', conv }, actor), [store, actor]);
  const play = useCallback((d) => setStory({ data: { me: d.me, team: d.team, win: d.win }, name: d.name, preview: true }), []);

  const node = story ? (
    <Suspense fallback={null}>
      <WrappedStory
        data={story.data}
        name={story.name}
        preview={story.preview}
        places={story.preview ? [] : places}
        onShare={story.preview ? null : onShare}
        onSeen={story.preview ? undefined : onSeen}
        onClose={() => setStory(null)}
      />
    </Suspense>
  ) : null;
  const card = on && !watched ? <WrappedTodayCard sid={sid} onOpen={show} /> : null;
  return { on, show, open, card, node, state, play };
}

// The card at the top of Today, until you've watched it once.
export function WrappedTodayCard({ sid, onOpen }) {
  return (
    <section className="wr-today" aria-label="Season Wrapped">
      <span className="wr-today-gift" aria-hidden="true">
        🎁
      </span>
      <span className="wr-today-text">
        <b>Your {sid} season, wrapped</b>
        <small>Your hours, your crew, your best match and more. Slide by slide.</small>
      </span>
      <button type="button" className="wr-today-go" onClick={onOpen}>
        Watch
      </button>
    </section>
  );
}
