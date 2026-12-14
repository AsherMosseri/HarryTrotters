// The lab location check on the app's side (functions/shared/labspot.js has
// the rules, functions/autoshift.js the server). The app reads the phone's
// location once and sends lat, lng and the accuracy to the server, which
// keeps only the result and the distance. It flags, never blocks: a shift
// runs and pays the same whatever it finds.
import { useEffect, useRef, useState } from 'react';
import { CHECKS_PER_SHIFT, distanceText, parseCoords, RADIUS_DEFAULT, RADIUS_MAX, RADIUS_MIN } from '../../functions/shared/labspot.js';
import { CloseIcon, Overlay } from './common.jsx';
import { Icon } from './shell/icons.jsx';

// One reading: { lat, lng, acc } or { denied: true } (location blocked), or
// {} when the phone couldn't tell (timed out, no signal).
export function readLocation() {
  return new Promise((resolve) => {
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
    if (!geo) return resolve({});
    geo.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      (e) => resolve(e?.code === 1 ? { denied: true } : {}),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  });
}

// Whether this app may already read the location without the phone asking.
// 'granted', 'denied' or 'prompt' (or 'prompt' when the browser can't say).
export async function locationPermission() {
  try {
    const p = await navigator.permissions?.query?.({ name: 'geolocation' });
    if (p?.state) return p.state;
  } catch {
    // Not supported here: treat it as not asked yet.
  }
  return 'prompt';
}

// The card's words, also used by the 4.0 first-open flow (FirstOpen.jsx).
export const LOC_WORDS = {
  title: 'Are you at the lab?',
  body: 'Your shift checks you’re at the lab so it can count your hours.',
  note: 'Your phone will ask to share your location. The app keeps only whether you were at the lab and how far away.',
  check: 'Check my location',
  later: 'Not now',
};

// Before the phone's own location prompt ever shows: what it's for, and a
// button that asks. Shown from the app's pop-up queue (gateQueue.js), never
// by itself before the phone has been asked once.
export function LocationAsk({ onCheck, onLater }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onLater();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onLater]);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onLater}>
        <div className="dialog profile-card loc-ask" role="dialog" aria-modal="true" aria-labelledby="loc-ask-title" onClick={(e) => e.stopPropagation()}>
          <span className="loc-ask-icon" aria-hidden="true">
            <Icon name="pin" size={26} />
          </span>
          <h2 id="loc-ask-title">{LOC_WORDS.title}</h2>
          <p>{LOC_WORDS.body}</p>
          <p className="muted small">{LOC_WORDS.note}</p>
          <button className="btn primary big-btn" onClick={onCheck}>
            {LOC_WORDS.check}
          </button>
          <button className="link-btn" onClick={onLater}>
            {LOC_WORDS.later}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

const FAIL_TEXT = {
  away: 'Couldn’t tell you’re at the lab. Your phone says you’re not there yet.',
  unsure: 'Couldn’t tell you’re at the lab. Your phone wasn’t sure where it is.',
  denied: 'Couldn’t tell you’re at the lab. Location is off for this app.',
};

// "Check in at the lab" / "Checking…" / "Checked in at the lab ✓" /
// "Couldn't tell you're at the lab" with Try again. check: your shiftLocs
// doc (undefined while loading, null when not checked).
export function LabCheckLine({ check, checking, onCheck, compact = false }) {
  if (check === undefined) return null;
  if (checking)
    return (
      <div className="labcheck-line busy" role="status" aria-live="polite">
        Checking where you are…
      </div>
    );
  if (check?.result === 'here')
    return (
      <div className="labcheck-line ok" role="status" aria-live="polite">
        Checked in at the lab ✓
      </div>
    );
  if (check?.result)
    return (
      <div className="labcheck-line bad" role="status" aria-live="polite">
        <span>{compact ? 'Couldn’t tell you’re at the lab' : FAIL_TEXT[check.result] || 'Couldn’t tell you’re at the lab.'}</span>
        {(check.tries || 0) < CHECKS_PER_SHIFT && (
          <button className="btn small-btn" onClick={onCheck}>
            Try again
          </button>
        )}
      </div>
    );
  return (
    <div className="labcheck-line ask">
      <span>Are you at the lab?</span>
      <button className="btn small-btn primary" onClick={onCheck}>
        Check in at the lab
      </button>
    </div>
  );
}

// Team management: the lab's spot, the radius, the test, and the switch.
// locCheck: settings/team.locCheck ({ on, set, radius }); call(req) runs the
// labLocation callable and resolves its answer.
export function LabSpotDialog({ locCheck, call, onClose }) {
  const loc = locCheck || {};
  const [radius, setRadius] = useState(String(loc.radius || RADIUS_DEFAULT));
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null); // { tone, text }
  const mounted = useRef(true);
  useEffect(() => () => (mounted.current = false), []);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  useEffect(() => setRadius(String(loc.radius || RADIUS_DEFAULT)), [loc.radius]);
  const run = async (label, fn) => {
    setBusy(label);
    setMsg(null);
    try {
      const m = await fn();
      if (mounted.current && m) setMsg(m);
    } catch (e) {
      if (mounted.current) setMsg({ tone: 'bad', text: e?.message || 'That didn’t work. Try again.' });
    }
    if (mounted.current) setBusy('');
  };
  const noted = (r) => (r?.ok === false ? { tone: 'bad', text: r.note?.title || 'That didn’t work.' } : null);
  // Where you are now against the saved spot.
  const test = async (prefix = '') => {
    const p = await readLocation();
    if (p.denied) return { tone: 'bad', text: `${prefix}Location is off for this app. Turn it on in your phone’s settings to test.` };
    if (p.lat == null) return { tone: 'bad', text: `${prefix}Your phone couldn’t tell where it is. Try again near a window.` };
    const r = await call({ action: 'test', ...p });
    if (r?.ok === false) return noted(r);
    const verdict = r.result === 'here' ? 'That counts as at the lab.' : r.result === 'away' ? 'That counts as not at the lab.' : 'That’s too rough to tell.';
    return { tone: r.result === 'here' ? 'ok' : 'warn', text: `${prefix}${distanceText(r.dist, r.acc)}. ${verdict}` };
  };
  const parsed = parseCoords(typed);
  const radiusN = Number(radius);
  const radiusOk = Number.isFinite(radiusN) && radiusN >= RADIUS_MIN && radiusN <= RADIUS_MAX;
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog shift-dialog labspot-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Lab location">
          <div className="panel-head">
            <h2>Lab location</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted small">
            When a shift starts, the app asks the phone where it is, once, and flags shifts that weren’t at the lab. It never stops a shift or
            changes coins. Only the distance is kept, never where someone is. The lab’s spot is kept on the server only.
          </p>
          <div className="labspot-status">
            {loc.set ? <b>Lab spot saved</b> : <b>No lab spot yet</b>}
            <span className="muted small"> · radius {loc.radius || RADIUS_DEFAULT} m</span>
          </div>
          <div className="labspot-row">
            <button
              className="btn primary"
              disabled={!!busy}
              onClick={() =>
                run('here', async () => {
                  const p = await readLocation();
                  if (p.denied) return { tone: 'bad', text: 'Location is off for this app. Turn it on in your phone’s settings first.' };
                  if (p.lat == null) return { tone: 'bad', text: 'Your phone couldn’t tell where it is. Try again near a window.' };
                  const r = await call({ action: 'set', ...p, radius: radiusOk ? radiusN : undefined });
                  if (r?.ok === false) return noted(r);
                  const rough = Number.isFinite(p.acc) && p.acc > 30;
                  return {
                    tone: rough ? 'warn' : 'ok',
                    text: `Saved the lab’s location here${Number.isFinite(p.acc) ? ` (your phone said ±${Math.round(p.acc)} m)` : ''}.${rough ? ' That’s rough: try again in the middle of the lab, or type the spot below.' : ''}`,
                  };
                })
              }
            >
              {busy === 'here' ? 'Saving…' : 'Set the lab’s location here'}
            </button>
          </div>
          <label className="field-label" htmlFor="labspot-typed">
            Or type it
          </label>
          <div className="labspot-row">
            <input
              id="labspot-typed"
              className="input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="lat, lng (from Apple or Google Maps)"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
            />
            <button
              className="btn"
              disabled={!!busy || !parsed}
              onClick={() =>
                run('typed', async () => {
                  const r = await call({ action: 'set', lat: parsed.lat, lng: parsed.lng, radius: radiusOk ? radiusN : undefined });
                  if (r?.ok === false) return noted(r);
                  setTyped('');
                  return test('Saved. ');
                })
              }
            >
              {busy === 'typed' ? 'Saving…' : 'Save'}
            </button>
          </div>
          <p className={`small ${typed && !parsed ? 'danger' : 'muted'}`}>
            {typed && !parsed ? 'Use “12.3, -45.6” or “12.3° N, 45.6° W”.' : 'Like “12.3, -45.6” or “12.3° N, 45.6° W”.'}
          </p>
          <label className="field-label" htmlFor="labspot-radius">
            Radius
          </label>
          <div className="labspot-row">
            <input
              id="labspot-radius"
              className="input labspot-radius"
              type="number"
              inputMode="numeric"
              min={RADIUS_MIN}
              max={RADIUS_MAX}
              value={radius}
              onChange={(e) => setRadius(e.target.value)}
            />
            <span className="muted">m</span>
            <button
              className="btn"
              disabled={!!busy || !loc.set || !radiusOk || radiusN === loc.radius}
              onClick={() => run('radius', async () => noted(await call({ action: 'radius', radius: radiusN })) || { tone: 'ok', text: `Radius saved: ${Math.round(radiusN)} m.` })}
            >
              Save radius
            </button>
          </div>
          <p className="muted small">
            {RADIUS_MIN}–{RADIUS_MAX} m. {RADIUS_DEFAULT} m is a good start. Buildings next to the lab will count as at the lab too; a phone’s
            location is only good to about 10–50 m. Test it inside the lab and from the buildings nearby before you rely on it.
          </p>
          <div className="labspot-row">
            <button className="btn" disabled={!!busy || !loc.set} onClick={() => run('test', () => test())}>
              {busy === 'test' ? 'Checking…' : 'Test my location'}
            </button>
          </div>
          {msg && (
            <p className={`labspot-msg ${msg.tone}`} role="status" aria-live="polite">
              {msg.text}
            </p>
          )}
          <label className="labspot-switch">
            <input
              type="checkbox"
              checked={!!loc.on}
              disabled={!!busy || !loc.set}
              onChange={(e) => {
                const on = e.target.checked;
                run('on', async () => noted(await call({ action: 'on', on })) || { tone: 'ok', text: on ? 'Location checks are on.' : 'Location checks are off.' });
              }}
            />
            <span>
              <b>Check location for shifts</b>
              <span className="muted small block">{!loc.set ? 'Save the lab’s location first.' : loc.on ? 'On: a shift asks to check in when it starts.' : 'Off: nothing asks for location.'}</span>
            </span>
          </label>
        </div>
      </div>
    </Overlay>
  );
}
