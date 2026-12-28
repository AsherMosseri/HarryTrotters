import { useCallback, useEffect, useRef } from 'react';

// One pop-up at a time. Each pop-up that asks for something when the app opens
// says whether it wants to show (its own conditions, unchanged); only the first
// one in this list that wants to is shown, and the rest wait their turn.
//
// Adding a pop-up is one line here, then showing it when `gate` is its id.
// (Signing in comes before all of this: the app isn't open yet.)
export const GATES = [
  'reset', // Asher asked to reset your password
  'opened', // something you opened yourself (a lab log, the catch-up list) stays on top
  'welcome', // Welcome (new people only; in 4.0, step 1 of the first-open flow)
  'hello', // 4.0 is here (step 1 for someone upgrading; src/firstOpen.js has the flow)
  'look', // Pick your look (4.0: the first open with it, then once each winter)
  'notify', // first-open flow: turn on notifications (only if this device can and they're off)
  'locate', // first-open flow: the lab location check (only if it's on and the phone wasn't asked)
  'checkin', // lab check-in
  'poll', // a poll everyone has to answer
  'lablog', // a missed lab log, or the catch-up list
  'location', // "Allow your location", only when your shift needs it
  'season', // a new coin season
  'whatsnew', // What's new, or the tour offer (the first-open flow's last step)
];

// wants: { [id]: boolean }. gate: the id to show now (or null). gated(): true
// once any of them (other than something you opened) has shown this session;
// ads never pop up by themselves in a session like that.
export function firstGate(wants) {
  return GATES.find((id) => wants[id]) || null;
}

export function useGateQueue(wants) {
  const gate = firstGate(wants);
  const shown = useRef(false);
  useEffect(() => {
    if (gate && gate !== 'opened') shown.current = true;
  }, [gate]);
  const gateNow = useRef(gate);
  gateNow.current = gate;
  const gated = useCallback(() => shown.current || (gateNow.current !== null && gateNow.current !== 'opened'), []);
  return { gate, gated };
}
