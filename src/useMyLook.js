import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CUSTOM_DEFAULT } from './components/ThemeStudio.jsx';
import { LOOK_KEY, idsOf, interrupted, othersHere, settle, startRecord, undone } from './myLook.js';
import { readPickerRecord } from './winter.js';
import { useLocalStorage } from './util.js';

// The look on this device, and whose pick it is (myLook.js has the rules and
// what's kept). Everything that changes the look goes through here: the
// setters are for this person's own changes, and each is noted as theirs; what
// the app does by itself (taking the account's look, putting things back)
// goes through show(), which isn't a pick.
const readJson = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
};

// myKey: Workspace's (personalKeys.js). used: this person has used the app on
// this device. welcomed: somebody has. previews: Asher's own devices.
export function useMyLook({ myKey, person, rename, renames, preview = false, used, welcomed, previews = false }) {
  const key = useMemo(() => myKey(LOOK_KEY), [myKey]);
  // Closed in the middle of Pick your look: back as it was, before anything
  // is drawn. The picker opens again with the look they came in with.
  useMemo(() => {
    if (preview) return;
    const back = interrupted(readJson(key), { palette: readJson('palette') || '', season: readJson('season-look'), theme: readJson('theme') || 'system', custom: readJson('custom-theme') });
    if (!back) return;
    if (back.look) {
      write('palette', back.look.palette);
      write('season-look', back.look.season);
      write('theme', back.look.theme);
    }
    write(key, back.rec);
  }, [key, preview]);
  const [theme, setTheme] = useLocalStorage('theme', 'system');
  const [palette, setPalette] = useLocalStorage('palette', '');
  const [season, setSeason] = useLocalStorage('season-look', null);
  const [savedCustom, setCustom] = useLocalStorage('custom-theme', CUSTOM_DEFAULT);
  const custom = savedCustom || CUSTOM_DEFAULT; // a saved null crashed the app
  const [rec, setRec] = useLocalStorage(key, null);
  const look = useMemo(() => ({ palette, season, theme, custom }), [palette, season, theme, custom]);

  const ids = useMemo(() => idsOf(person, renames, rename), [person, renames, rename]);
  // As it was when the app opened: from here on this person's keys fill up.
  const usedAtStart = useRef(used);
  const blank = useRef(!welcomed && !used);
  const alone = useMemo(() => {
    try {
      return !othersHere(localStorage, ids, { previews });
    } catch {
      return false;
    }
  }, [ids, previews]);

  const last = useRef(look);
  const show = useCallback(
    (next) => {
      last.current = next;
      setPalette(next.palette);
      setSeason(next.season);
      setTheme(next.theme);
      setCustom(next.custom);
    },
    [setPalette, setSeason, setTheme, setCustom],
  );
  // Undo: these parts of the look as they were, and whose pick that is. from:
  // what the account and this device knew before the change.
  const undo = useCallback(
    (parts, from, best) => {
      const next = { ...last.current, ...parts };
      show(next);
      setRec((r) => undone(r, from, { look: next, best }));
    },
    [show, setRec],
  );
  return { theme, setTheme, palette, setPalette, season, setSeason, custom, setCustom, look, rec, setRec, show, undo, last, ids, alone, usedAtStart, blank, preview };
}

// Once what the account knows is in (useSeen.js): who is 'new', 'known' or
// 'wait', best is the look they last picked anywhere. True while the look on
// this device is still being put right, so Pick your look waits for it.
export function useLookSync(my, { who, best, four, themesOn }) {
  const { look, rec, setRec, show, last, ids, alone, usedAtStart, blank, preview } = my;
  const start = (from) => startOf({ alone, ids, used: usedAtStart.current, blank: blank.current, look: from });
  const next = preview ? null : settle(rec, { was: last.current, look, alone, best, known: who === 'known', four, themesOn, start });
  useEffect(() => {
    if (preview) return;
    last.current = look;
    if (!next) return;
    if (next.look) show(next.look);
    setRec(next.rec);
  });
  return !!next?.look;
}
// The record to start with: one kept under the name they had before, or a new one.
function startOf({ alone, ids, used, blank, look }) {
  const old = ids.slice(1).map((id) => readJson(`${LOOK_KEY}:${id}`)).find((r) => r && typeof r === 'object');
  if (old) return old;
  const before = ids.slice(1).some((id) => readJson(`seen-version:${id}`));
  return startRecord({ alone, used: used || before, blank: blank && !before, look, answered: readPickerRecord() });
}
