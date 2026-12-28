import { useEffect, useRef } from 'react';
import { Overlay } from '../components/common.jsx';
import { FlowStep } from '../components/FirstOpen.jsx';
import { pictureTiles, shortVersion, welcomeTiles } from './steps.js';
import { TourPreview, hasPreview } from './TourPreviews.jsx';
import './tour.css';

// After updating to a version with a tour: a small sheet instead of the text
// "What's new" card, pictures first. Up to four stops get a small picture of
// the real thing (TourPreviews.jsx; the ones marked `pic` first); tapping a
// picture starts the tour right at that stop. With fewer pictures than that,
// a tile per stop (its icon and short name) instead. Start tour runs it from
// the start; Later and the list both count as seen (the tour stays in the
// version log and Help). On phones it's a sheet from the bottom, as tall as
// what's in it; on iPad a card in the middle.
// fresh: someone new, who has no "changes" to hear about.
// onStart(at): at is the step to start on (0: the beginning).
export default function TourWelcome({ version, stops, steps = [], onStart, onLater, onList, flow = null, title = '', fresh = false }) {
  const start = useRef(null);
  useEffect(() => start.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onLater();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onLater]);
  const v = shortVersion(version.version);
  // In 4.0's first-open flow: "Step 5 of 5" and its own title.
  const heading = title || `${v} is here`;
  const pics = pictureTiles(steps, hasPreview);
  const tiles = pics.tiles.length ? [] : welcomeTiles(steps);
  return (
    <Overlay>
      <div className="panel-backdrop tour-welcome-backdrop" onClick={onLater}>
        <div
          className={`tour-welcome${pics.tiles.length ? ' with-pics' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tw-title"
          aria-describedby="tw-text"
          onClick={(e) => e.stopPropagation()}
        >
          {pics.tiles.length > 0 ? (
            <div className="tw-hero tw-hero-pics">
              <div className="tw-head">
                <span className="whats-new-badge">v{v}</span>
                <h2 id="tw-title">{heading}</h2>
              </div>
              <FlowStep step={flow} />
              <ul className="tw-pics" aria-label="What’s new">
                {pics.tiles.map((t, i) => (
                  <li key={t.key} style={{ '--i': i }}>
                    <button type="button" className="tw-tile tw-pic-tile" onClick={() => onStart(t.index)} aria-label={`${t.label}: show me`}>
                      <TourPreview id={t.key} />
                      <span className="tw-label">{t.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            tiles.length > 0 && (
              <div className="tw-hero">
                <ul className="tw-tiles" aria-label="What’s new">
                  {tiles.map((t, i) => (
                    <li key={t.key} style={{ '--i': i }}>
                      <button type="button" className={`tw-tile${t.more ? ' more' : ''}`} onClick={() => onStart(t.index)} aria-label={t.more ? `${t.icon} more: start the tour` : `${t.label}: show me`}>
                        <span className="tw-icon" aria-hidden="true">
                          {t.icon}
                        </span>
                        <span className="tw-label">{t.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          )}
          <div className="tw-body">
            {!pics.tiles.length && (
              <>
                <FlowStep step={flow} />
                <span className="whats-new-badge">v{v}</span>
                <h2 id="tw-title">{heading}</h2>
              </>
            )}
            <p id="tw-text">
              {pics.tiles.length
                ? `${fresh ? 'The main pages' : 'The biggest changes'}, right where they are. Other pages have one small tip the first time you open them.`
                : `A quick look at what’s new, right where it is. ${stops} ${stops === 1 ? 'stop' : 'stops'}, about a minute.`}
            </p>
            <button type="button" className="btn primary tour-start" ref={start} onClick={() => onStart(0)}>
              {pics.tiles.length && stops > 1 ? `Show me (${stops} quick stops)` : 'Start tour'}
            </button>
            <div className="tw-more">
              <button type="button" className="link-btn small" onClick={onList}>
                Read the list instead
              </button>
              <span className="spacer" />
              <button type="button" className="btn tour-later" onClick={onLater}>
                Later
              </button>
            </div>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
