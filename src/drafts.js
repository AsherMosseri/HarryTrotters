// Unsent messages, one per channel or DM, on this device. They live here (and
// in localStorage) rather than in the box itself, so they survive switching
// channels, leaving Chat for another page and coming back, and closing the
// app. The sidebar uses useDraftKeys to show a pencil on each one.
// Each person's drafts are their own (personalKeys.js): Workspace calls
// draftsFor with whoever is signed in.
import { useMemo, useSyncExternalStore } from 'react';
import { personalKey } from './personalKeys.js';

const BASE = 'chat-drafts';
let KEY = BASE;
let cache = null;
const subs = new Set();
const emit = () => subs.forEach((f) => f());

// Switch to this person's drafts (safe to call on every render).
export function draftsFor(person, { move = true } = {}) {
  const key = personalKey(BASE, person, { move });
  if (key === KEY) return;
  KEY = key;
  cache = null;
  // Not during a render: anything already showing drafts updates right after.
  Promise.resolve().then(emit);
}

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    cache = {};
  }
  return cache;
}

export const getDraft = (conv) => load()[conv] || '';

export function setDraft(conv, text) {
  const all = load();
  const had = conv in all;
  if (String(text || '').trim()) all[conv] = text;
  else delete all[conv];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: it still lives for this session */
  }
  if (had !== conv in all) emit();
}

// A message that was refused after the box cleared (Workspace's optimistic
// send): its text comes back as the draft, unless something new was typed
// there since. An open Composer for that conversation shows it at once.
const restores = new Set();
export function restoreDraft(conv, text) {
  const want = String(text || '').trim();
  const now = getDraft(conv).trim();
  // (The box may not have saved its clearing yet: the same text still counts as empty.)
  if (!want || (now && now !== want)) return false;
  setDraft(conv, text);
  restores.forEach((f) => f(conv, text));
  return true;
}
export function onDraftRestored(f) {
  restores.add(f);
  return () => restores.delete(f);
}

// A change made in another tab or window of the app.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    cache = null;
    emit();
  });

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
const snapshot = () => Object.keys(load()).sort().join('\n');

// Which conversations have an unsent draft.
export function useDraftKeys() {
  const s = useSyncExternalStore(subscribe, snapshot, () => '');
  return useMemo(() => new Set(s ? s.split('\n') : []), [s]);
}
