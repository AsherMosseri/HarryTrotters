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
