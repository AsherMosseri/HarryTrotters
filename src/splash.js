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

// The app itself: ready once it has something real to show, so nobody watches
// Today fill in from nothing. ready: the first page can be drawn. nice: so can
// what's around it (photos, the pet), worth a blink but no more. If the first
// data isn't on this device it can take a while; the app opens without it.
const LONGEST = 1500;
const NICE = 350;
export function useSplashReady(ready, nice) {
  useEffect(() => {
    const timer = setTimeout(splashDone, LONGEST);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!ready) return undefined;
    if (nice) return void splashDone();
    const timer = setTimeout(splashDone, NICE);
    return () => clearTimeout(timer);
  }, [ready, nice]);
}
