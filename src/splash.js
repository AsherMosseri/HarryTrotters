import { useEffect, useLayoutEffect } from 'react';

// The loading screen (index.html has it whole: markup, styles and what moves
// it). It sits over the app, outside of React's part of the page, until the app
// has something to show. Once it's gone it's gone for this visit: Gate.jsx
// LoadingScreen then shows a small card instead.
const splash = () => (typeof window === 'undefined' ? null : window.splash);
export const splashUp = () => !!splash()?.up;
export const splashStep = (n) => splash()?.step(n);
export const splashFail = (title, text, button) => splash()?.fail(title, text, button);
export const splashDone = () => splash()?.done();

// A screen that's ready as soon as it's drawn (Sign in, the update screen…).
export function useSplashDone() {
  useLayoutEffect(splashDone, []);
}

// The app itself: gone the moment the first page has something real to show.
// (It once waited up to 350 ms more for the photos and the pet: on a good
// connection that made opening slower than having no loading screen. Until
// they're in, a quiet stand-in holds their place.) If the first data isn't on
// this device it can take a while; the app opens without it.
const LONGEST = 1500;
export function useSplashReady(ready) {
  useEffect(() => {
    const timer = setTimeout(splashDone, LONGEST);
    return () => clearTimeout(timer);
  }, []);
  useLayoutEffect(() => {
    if (ready) splashDone();
  }, [ready]);
}

// 4.0 has a loading screen of its own for the season (loading/seasons.mjs).
// index.html draws it before it can ask who this is, so the app leaves a note on
// the device: this person has 4.0, and their colors (on <html>, set by
// ThemeStudio applyThemeVars). Without 4.0, or signed out: no note, and the
// plain loading screen.
const noteKey = (demo) => (demo ? 'demo-loading-4' : 'loading-4');
export function noteLoading(demo, style = document.documentElement.style) {
  const v = (name) => style.getPropertyValue(name).trim() || undefined;
  try {
    localStorage.setItem(noteKey(demo), JSON.stringify({ al: v('--accent-light') || v('--accent-base'), ad: v('--accent-dark'), p1: v('--p1'), p2: v('--p2') }));
  } catch {
    /* private mode: the plain one */
  }
}
export function forgetLoading(demo) {
  try {
    localStorage.removeItem(noteKey(demo));
  } catch {
    /* private mode */
  }
}
