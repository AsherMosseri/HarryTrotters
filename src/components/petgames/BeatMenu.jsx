import { useMemo, useState } from 'react';
import { DIFFS, SONGS, clockText, gradeOf, songSeconds } from '../../../functions/shared/petjam.js';
import { BEAT_NAMES, beatChartOf, beatLevel, beatStars } from '../../../functions/shared/beatGames.js';
import { boardOf } from '../../../functions/shared/petgames.js';
import { readMode, saveMode } from '../../petgames/modes.js';
import ModePicker, { ModeChip } from './ModePicker.jsx';
import { JamAudio, audioSupported } from '../../petgames/jamAudio.js';
import { PetWithGear } from '../PetGear.jsx';
import { PhotoPet, photoPetOf } from '../PetPhoto.jsx';
import { useV4 } from '../../controls.js';
import { Icon } from '../shell/icons.jsx';
import { PlainName } from '../common.jsx';
import JamSettings from './JamSettings.jsx';
import { STAGE_LOOK, Stars } from './JamMenu.jsx';
import OwnSongs from './OwnSongs.jsx';

// The song list for Beat Run, Beat Pads and Pit Drums (3.8), on the Pet
// games screen: Pet Jam's songs, the six difficulties (no Infinite), the
// stars and your best grade for each song at that difficulty, Pet Jam's
// settings (keys, timing, practice), and the team board for the song.
// Under the list, a song of your own from this device (OwnSongs.jsx).

export const BEAT_LINES = {
  run: 'Your pet runs to the music. Jump over what’s on the ground on each sung note, hold to glide over a gap, and duck under a drone on the snare.',
  pads: 'Targets pop up with the singing. Tap each one as its ring closes, and follow the slides.',
  drums: 'Play the band’s drums: the low drum and the high drum, both at once for a big hit, and mash for a drumroll.',
};

const LAST_KEY = 'pet-beat-last-v1';
function readLast(game) {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) || 'null')?.[game] || {};
  } catch {
    return {};
  }
}
function saveLast(game, v) {
  try {
    const all = JSON.parse(localStorage.getItem(LAST_KEY) || 'null') || {};
    localStorage.setItem(LAST_KEY, JSON.stringify({ ...all, [game]: v }));
  } catch {
    /* storage unavailable */
  }
}

export function newAudio(settings) {
  // Sound has to start from a tap, so the band is set up right here.
  if (!audioSupported()) return null;
  try {
    const a = new JamAudio({ music: settings.musicVolume, hits: settings.hitSound ? settings.hitVolume : 0, light: settings.performance });
    a.unlock();
    return a;
  } catch {
    return null;
  }
}

export default function BeatMenu({ game, me, market, bests, docs, settings, setSettings, onPlay }) {
  const v4 = useV4();
  const last = useMemo(() => readLast(game), [game]);
  const [songId, setSongId] = useState(SONGS.some((s) => s.id === last.song) ? last.song : SONGS[0].id);
  const [mode, setModeState] = useState(() => readMode(game, DIFFS));
  const [panel, setPanel] = useState(false);
  const song = SONGS.find((s) => s.id === songId);
  const level = beatLevel(songId, mode);
  const board = docs ? boardOf(docs, game, { rename: market.rename, level }) : null;
  const mine = bests[game] || {};
  const pick = (id) => {
    setSongId(id);
    saveLast(game, { song: id });
  };
  const setMode = (m) => setModeState(saveMode(game, m));
  const max = beatChartOf(game, songId, mode).max;
  return (
    <>
      <section className="pg-sec">
        <p className="muted small">{BEAT_LINES[game]}</p>
        <ModePicker game={game} mode={mode} onChange={setMode} modes={DIFFS} />
        <ol className="pj-songs" role="radiogroup" aria-label="Songs">
          {SONGS.map((s) => {
            const lv = beatLevel(s.id, mode);
            const chart = beatChartOf(game, s.id, mode);
            const best = mine[String(lv)];
            const [c1, c2, icon] = STAGE_LOOK[s.stage];
            return (
              <li key={s.id}>
                <button role="radio" aria-checked={s.id === songId} className={`pj-song-tile${s.id === songId ? ' on' : ''}`} onClick={() => pick(s.id)}>
                  <span className="pj-song-art" style={{ background: `linear-gradient(160deg, ${c1}, ${c2})` }} aria-hidden="true">
                    <Icon name={icon} size={20} />
                  </span>
                  <span className="pj-song-text">
                    <span className="pj-song-name">
                      <b>{s.name}</b>
                      <span className={`pj-mood-chip ${s.mood.toLowerCase()}`}>{s.mood}</span>
                    </span>
                    <span className="muted tiny">
                      {s.bpm} BPM · {clockText(songSeconds(s))}
                    </span>
                    <Stars n={beatStars(chart)} />
                  </span>
                  <span className={`pj-best-grade${best ? '' : ' none'}`} title={best ? `Best ${best.toLocaleString()}` : 'Not played yet'}>
                    {best ? gradeOf(best, chart.max) : 'New'}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <OwnSongs game={game} mode={mode} settings={settings} onPlay={(p) => onPlay({ ...p, songId: null, mode, audio: newAudio(settings) })} />
        {settings.practice && (
          <p className="pj-practice small">
            <Icon name="learn" size={16} /> Practice mode is on ({Math.round(settings.practiceRate * 100)}% speed), and you can’t run out of steam. Practice runs aren’t on the board.
          </p>
        )}
        <div className="pg-best-row">
          <span className="pg-best">
            <span className="fun-cap">Your best · {song.name}</span>
            <b className="mono">{mine[String(level)] ? `${mine[String(level)].toLocaleString()} · ${gradeOf(mine[String(level)], max)}` : <span className="pg-none">Not played yet</span>}</b>
          </span>
        </div>
        {/* 4.0: Play stays in reach under the long song list. */}
        <div className={`pg-best-row${v4 ? ' pg-play-bar' : ''}`}>
          <button className="btn pj-settings-btn" onClick={() => setPanel(true)}>
            <Icon name="sliders" size={18} /> Settings
          </button>
          <button className="btn primary pg-go" onClick={() => onPlay({ songId, mode, audio: newAudio(settings) })}>
            <Icon name="play" size={18} /> Play
          </button>
        </div>
      </section>
      <section className="pg-sec">
        <div className="pg-board-head">
          <h3 className="fun-cap pg-board-mode">
            Team board, for fun <ModeChip mode={mode} />
          </h3>
          <span className="muted tiny">
            {BEAT_NAMES[game]} · {song.name}
          </span>
        </div>
        {!board ? (
          <p className="muted small">Loading…</p>
        ) : !board.length ? (
          <p className="muted small">Nobody on this board yet. Be the first!</p>
        ) : (
          <ol className="pg-board">
            {board.map((r, i) => {
              const theirs = market.petOf(r.name);
              return (
                <li key={r.name} className={r.name === me ? 'me' : ''}>
                  <span className="pg-rank mono">{i + 1}</span>
                  <span className="pg-board-pet">
                    {theirs &&
                      (() => {
                        const drawn = <PetWithGear species={theirs.pet.species} gear={theirs.pet.gear} stage={theirs.st.stage} mood="happy" size={26} still />;
                        const shot = photoPetOf(market, r.name, theirs.pet);
                        return shot ? <PhotoPet photo={shot} size={26} fit fallback={drawn} /> : drawn;
                      })()}
                  </span>
                  <span className="pg-board-name">
                    <PlainName name={r.name} />
                  </span>
                  <span className="pj-board-grade">{gradeOf(r.best, max)}</span>
                  <span className="pg-board-val mono">{r.best.toLocaleString()}</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
      {panel && (
        <div className="pj-sheet-wrap menu" onClick={() => setPanel(false)}>
          <JamSettings settings={settings} setSettings={setSettings} onClose={() => setPanel(false)} />
        </div>
      )}
    </>
  );
}
