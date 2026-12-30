import { useMemo, useState } from 'react';
import { DIFFS, SONGS, chartOf, clockText, jamGrade, jamLevel, songSeconds, starsOf } from '../../../functions/shared/petjam.js';
import { INFINITE, MODES } from '../../../functions/shared/petModes.js';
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
import { TrotbotArt } from './JamGame.jsx';
import OwnSongs from './OwnSongs.jsx';

// Pet Jam's song list (3.4), on the Pet games screen: pick a song, a
// difficulty and who to sing against, then Play. Below it, the team board
// for that song and difficulty. 3.5: the shared picker (six difficulties
// and Infinite, remembered on this device like the other games); Infinite
// is one endless song, so it has no song list, and its board shows how long
// each run lasted.

const LAST_KEY = 'pet-jam-last-v1';
function readLast() {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) || 'null') || {};
  } catch {
    return {};
  }
}
function saveLast(v) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}

export const STAGE_LOOK = {
  bench: ['#f6d9a8', '#c99a62', 'wrench'],
  pit: ['#2a4f9a', '#14284b', 'battery'],
  field: ['#3a4566', '#0f1424', 'trophy'],
  night: ['#2b3a66', '#0b1020', 'bulb'],
  server: ['#103a4c', '#070b14', 'chip'],
  // 3.8
  glitch: ['#3a0f2c', '#05070d', 'code'],
  strobe: ['#2a2638', '#0a0912', 'robot'],
  arcade: ['#3a2770', '#120a28', 'game'],
  drive: ['#ff6f61', '#3b1559', 'car'],
};

export function Stars({ n, of = 5 }) {
  return (
    <span className="pj-stars" aria-label={`${n} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < n ? 'on' : ''}>
          ★
        </i>
      ))}
    </span>
  );
}

export default function JamMenu({ me, market, bests, docs, settings, setSettings, onPlay }) {
  const v4 = useV4();
  const last = useMemo(readLast, []);
  const [songId, setSongId] = useState(SONGS.some((s) => s.id === last.song) ? last.song : SONGS[0].id);
  // The difficulty: as last picked (before 3.5 it was kept with the song).
  const [mode, setModeState] = useState(() => {
    const m = readMode('jam', MODES);
    return m === 'normal' && DIFFS.includes(last.diff) ? last.diff : m;
  });
  const inf = mode === INFINITE;
  const diff = inf ? 'normal' : mode;
  const [rivalName, setRivalName] = useState(typeof last.rival === 'string' ? last.rival : 'trotbot');
  const [panel, setPanel] = useState(false);
  const song = SONGS.find((s) => s.id === songId);

  // Teammates with a pet to sing against.
  const rivals = useMemo(() => {
    const out = [];
    for (const name of market.pets?.keys?.() || []) {
      if (name === me) continue;
      const e = market.petOf(name);
      if (e) out.push({ name, ...e, photo: photoPetOf(market, name, e.pet) });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 30);
  }, [market, me]);
  const chosen = song.boss && !inf ? null : rivals.find((r) => r.name === rivalName) || null;
  const rival = chosen ? { kind: 'pet', name: chosen.name, pet: chosen.pet, st: chosen.st, photo: chosen.photo } : { kind: 'bot' };

  const level = jamLevel(songId, diff);
  const board = docs ? boardOf(docs, 'jam', inf ? { rename: market.rename, mode: INFINITE } : { rename: market.rename, level }) : null;
  const pick = (patch) => {
    const next = { song: songId, diff, rival: rivalName, ...patch };
    saveLast(next);
    if (patch.song != null) setSongId(patch.song);
    if (patch.rival != null) setRivalName(patch.rival);
  };
  const setMode = (m) => {
    setModeState(saveMode('jam', m));
    if (m !== INFINITE) pick({ diff: m });
  };
  const infBest = bests.inf?.jam;

  const play = (own = null) => {
    // Sound has to start from a tap, so the band is set up right here.
    let audio = null;
    if (audioSupported()) {
      try {
        audio = new JamAudio({ music: settings.musicVolume, hits: settings.hitSound ? settings.hitVolume : 0, light: settings.performance });
        audio.unlock();
      } catch {
        audio = null;
      }
    }
    onPlay({ songId: own ? null : songId, mode, rival, audio, ...(own ? { own } : {}) });
  };

  return (
    <>
      <section className="pg-sec">
        <p className="muted small">
          A sing-off: your rival sings, then it’s your turn. Hit your notes as they reach the targets, on the beat. Keys, touch, or a keyboard on an iPad.
        </p>
        <ModePicker game="jam" mode={mode} onChange={setMode} />
        {inf ? (
          <div className="pj-inf">
            <span className="pj-song-art pj-inf-art" aria-hidden="true">
              <Icon name="infinity" size={22} />
            </span>
            <span className="pj-song-text">
              <b>The endless song</b>
              <span className="muted tiny">Every style, a new song every time. It starts easy and keeps getting faster and busier.</span>
              <span className="muted tiny mono">{infBest ? `Your best ${infBest.best.toLocaleString()} · lasted ${clockText(infBest.ms / 1000)}` : 'Not played yet'}</span>
            </span>
          </div>
        ) : (
          <ol className="pj-songs" role="radiogroup" aria-label="Songs">
            {SONGS.map((s) => {
              const lv = jamLevel(s.id, diff);
              const best = bests.jam?.[String(lv)];
              const [c1, c2, icon] = STAGE_LOOK[s.stage];
              return (
                <li key={s.id}>
                  <button role="radio" aria-checked={s.id === songId} className={`pj-song-tile${s.id === songId ? ' on' : ''}`} onClick={() => pick({ song: s.id })}>
                    <span className="pj-song-art" style={{ background: `linear-gradient(160deg, ${c1}, ${c2})` }} aria-hidden="true">
                      <Icon name={icon} size={20} />
                    </span>
                    <span className="pj-song-text">
                      <span className="pj-song-name">
                        <b>{s.name}</b>
                        <span className={`pj-mood-chip ${s.mood.toLowerCase()}`}>{s.mood}</span>
                      </span>
                      <span className="muted tiny">
                        {s.place} · {s.bpm} BPM · {clockText(songSeconds(s))}
                      </span>
                      <Stars n={starsOf(chartOf(s.id, diff))} />
                    </span>
                    <span className={`pj-best-grade${best ? '' : ' none'}`} title={best ? `Best ${best.toLocaleString()}` : 'Not played yet'}>
                      {best ? jamGrade(lv, best) : 'New'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {!inf && <p className="muted small pj-blurb">{song.blurb}</p>}
        {!inf && <OwnSongs game="jam" mode={diff} settings={settings} onPlay={(p) => play(p.own)} />}
        <div className="pj-vs">
          <span className="fun-cap">Sing against</span>
          {song.boss && !inf ? (
            <p className="muted small pj-boss">
              <span className="pj-rival-pic">
                <TrotbotArt size={28} />
              </span>
              Overclock is Trotbot’s own song. Only Trotbot sings it.
            </p>
          ) : (
            <div className="pj-rivals" role="radiogroup" aria-label="Sing against">
              <button role="radio" aria-checked={!chosen} className={`pj-rival${!chosen ? ' on' : ''}`} onClick={() => pick({ rival: 'trotbot' })}>
                <span className="pj-rival-pic">
                  <TrotbotArt size={28} />
                </span>
                Trotbot
              </button>
              {rivals.map((r) => {
                const drawn = <PetWithGear species={r.pet.species} gear={r.pet.gear} stage={r.st.stage} mood="happy" size={28} still />;
                return (
                  <button
                    key={r.name}
                    role="radio"
                    aria-checked={chosen?.name === r.name}
                    className={`pj-rival${chosen?.name === r.name ? ' on' : ''}`}
                    onClick={() => pick({ rival: r.name })}
                  >
                    <span className="pj-rival-pic">{r.photo ? <PhotoPet photo={r.photo} size={28} fit fallback={drawn} /> : drawn}</span>
                    {r.pet.name}
                    <span className="muted tiny">{r.name.split(' ')[0]}’s</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {settings.practice && (
          <p className="pj-practice small">
            <Icon name="learn" size={16} />{' '}
            {inf
              ? 'Practice mode is on, but Infinite always plays at full speed (and counts for the board).'
              : `Practice mode is on (${Math.round(settings.practiceRate * 100)}% speed). Practice runs aren’t on the board.`}
          </p>
        )}
        {/* 4.0: Play stays in reach under the long song list. */}
        <div className={`pg-best-row${v4 ? ' pg-play-bar' : ''}`}>
          <button className="btn pj-settings-btn" onClick={() => setPanel(true)}>
            <Icon name="sliders" size={18} /> Settings
          </button>
          <button className="btn primary pg-go" onClick={() => play()}>
            <Icon name="play" size={18} /> Play
          </button>
        </div>
      </section>
      <section className="pg-sec">
        <div className="pg-board-head">
          <h3 className="fun-cap pg-board-mode">
            Team board, for fun <ModeChip mode={mode} />
          </h3>
          <span className="muted tiny">{inf ? 'Highest score, and how long it lasted' : song.name}</span>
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
                  {inf ? <span className="pj-board-grade mono">{clockText(r.ms / 1000)}</span> : <span className="pj-board-grade">{jamGrade(level, r.best)}</span>}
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
