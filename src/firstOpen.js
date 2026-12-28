// The 4.0 first-open flow: the pop-ups you get the first time you open the
// app with 4.0, as one flow in order with "Step 2 of 5" on each card, instead
// of separate pop-ups one after another. No React here, so the test
// (scripts/test-first-open.mjs) runs it in node.
//
//   1. hello   Welcome (a brand new account) or "4.0 is here" (upgrading)
//   2. look    Pick your look (in season; the person’s own record, myLook.js)
//   3. notify  Turn on notifications, only if this device can and they're off
//   4. locate  The lab location check, only if it's on and the phone hasn't
//              been asked yet
//   5. tour    The tour offer, then the tour
//
// Steps that don't apply are skipped and not counted. The pop-up queue
// (gateQueue.js) still shows one thing at a time: a check-in, a poll or a lab
// log comes where it always does. Each step shows once per person per device
// (the record, under this person's key 'first-open-v4'); "Not now" counts as
// done, and the regular buttons (Me → Notifications, Check in at the lab)
// stay. Nothing here asks the phone for anything: a card's button does, when
// it's tapped.

export const FLOW = ['hello', 'look', 'notify', 'locate', 'tour'];
export const FLOW_KEY = 'first-open-v4';

// The record: { hello, look, notify, locate, tour, done } (times), or {}.
export const cleanRecord = (r) => (r && typeof r === 'object' && !Array.isArray(r) ? r : {});

// This device's record with the steps answered on any device (seen.js). `done`
// stays the device's own: finished elsewhere, this phone's own questions are
// all that's left.
export function withAccount(rec, flow) {
  const r = { ...cleanRecord(rec) };
  for (const id of ['hello', 'look', 'tour']) {
    const t = cleanRecord(flow)[id];
    if (t && !(r[id] <= t)) r[id] = t;
  }
  return r;
}

// Is this person in the flow now? 4.0 on, not Asher's preview of someone, the
// account's copy in (held: not yet, or offline; they may have seen it all on
// another device), not finished here, and brand new, upgrading, or already
// partway in.
export function inFlow({ four, preview = false, held = false, rec, newHere, upgrading }) {
  const r = cleanRecord(rec);
  return !!four && !preview && !held && !r.done && (!!newHere || !!upgrading || !!r.hello);
}

// What each step wants now. push: the device's notifications ('off' means it
// can and they aren't on; 'demo' in demo mode, where the card shows but
// nothing is asked). locOn: the lab location check is on for this person.
// locPerm: 'prompt' (never asked), 'granted', 'denied', or undefined (not
// known yet). offer: the tour has stops for this person.
export function flowDue({ flow, rec, newHere, upgrading, lookDue, push, locOn, locPerm, offer }) {
  const r = cleanRecord(rec);
  if (!flow) return { hello: false, look: false, notify: false, locate: false, tour: false };
  return {
    hello: !!newHere || (!!upgrading && !r.hello),
    look: !!lookDue,
    notify: !r.notify && (push === 'off' || push === 'demo'),
    locate: !r.locate && !!locOn && locPerm === 'prompt',
    tour: !r.tour && !!offer,
  };
}

// The first card waits until it's known whether location will be asked, so
// the count is right from step 1.
export const flowReady = ({ flow, settingsIn, locOn, locPerm }) => !flow || (!!settingsIn && (!locOn || locPerm !== undefined));

// The steps counted: the ones already shown this time and the ones still due, in order.
export function flowPlan(due, shown = new Set()) {
  return FLOW.filter((id) => shown.has(id) || due[id]);
}

// "Step 2 of 5" for a step, or null when it isn't in the plan.
export function stepOf(plan, id) {
  const i = plan.indexOf(id);
  return i < 0 ? null : { n: i + 1, of: plan.length, text: `Step ${i + 1} of ${plan.length}` };
}

// A step answered: it and every step before it (skipped ones too, so a card
// that didn't apply then never turns up later by itself). The tour ends it.
export function markDone(rec, id, now = Date.now()) {
  const r = { ...cleanRecord(rec) };
  const upto = FLOW.indexOf(id);
  for (const s of FLOW.slice(0, upto + 1)) if (!r[s]) r[s] = now;
  if (id === 'tour') r.done = now;
  return r;
}

// Started (step 1 answered) and nothing left to show: the flow is over.
export function flowOver({ flow, rec, due }) {
  const r = cleanRecord(rec);
  return !!flow && !!r.hello && !FLOW.some((id) => due[id]);
}

// "Not now" to the location question, here or on its own card (LabCheck.jsx),
// means not again for that shift: the one that's on, or the next one when
// none is. That's how long "Not now" on the card always lasted while the app
// stayed open; it's kept on the device (under this person's key), so opening
// the app again doesn't ask again. "Check in at the lab" still asks.
export const LOC_LATER_KEY = 'location-later';
export const locLater = (shiftId) => shiftId || 'next';
// Is this shift the quiet one? saved: what to keep from now on.
export function locQuiet(saved, shiftId) {
  if (!saved || !shiftId || (saved !== 'next' && saved !== shiftId)) return { quiet: false, saved: saved || null };
  return { quiet: true, saved: shiftId };
}
