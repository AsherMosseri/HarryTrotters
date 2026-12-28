import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CUSTOM_DEFAULT } from './components/ThemeStudio.jsx';
import { LOOK_KEY, changed, idsOf, interrupted, laterNow, lookText, missed, othersHere, restored, startRecord, trying } from './myLook.js';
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
  return { theme, setTheme, palette, setPalette, season, setSeason, custom, setCustom, look, rec, setRec, show, last, ids, alone, usedAtStart, blank, preview };
}

// Once what the account knows is in (useSeen.js): who is 'new', 'known' or
// 'wait', best is the look they last picked anywhere. True while the look on
// this device is still being put right, so Pick your look waits for it.
export function useLookSync(my, { who, best, four, themesOn }) {
  const { look, rec, setRec, show, last, ids, alone, usedAtStart, blank, preview } = my;
  const start = !rec && !preview ? startOf({ alone, ids, used: usedAtStart.current, blank: blank.current, look }) : null;
  const take = preview ? null : (who === 'known' && restored(rec || start, { alone, best, look })) || laterNow(rec, { four, themesOn, look });
  const busy = !!rec?.before;
  useEffect(() => {
    if (preview) return;
    if (start) setRec(start);
    else if (busy) {
      last.current = look;
      setRec((r) => trying(r, look));
    } else if (last.current !== look && lookText(last.current) !== lookText(look)) {
      const was = last.current;
      last.current = look;
      setRec((r) => changed(r, { was, now: look, alone, best }));
    } else if (missed(rec, { look, alone })) setRec((r) => (missed(r, { look, alone }) ? changed(r, { now: look, alone, best }) : r));
    else if (take) {
      if (take.look) show(take.look);
      setRec(take.rec);
    }
  });
  return !!take;
}
// The record to start with: one kept under the name they had before, or a new one.
function startOf({ alone, ids, used, blank, look }) {
  const old = ids.slice(1).map((id) => readJson(`${LOOK_KEY}:${id}`)).find((r) => r && typeof r === 'object');
  if (old) return old;
  const before = ids.slice(1).some((id) => readJson(`seen-version:${id}`));
  return startRecord({ alone, used: used || before, blank: blank && !before, look, answered: readPickerRecord() });
}
