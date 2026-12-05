import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RALLY_COUNT, RALLY_LEVELS } from '../../../functions/shared/petRally.js';
import { DIFFS, bestsAt, boardOf, mergeBests, rallyByMode, rallyOpen, rallyTime } from '../../../functions/shared/petgames.js';
import { modeName } from '../../../functions/shared/petModes.js';
import { readLocal, recordLocal } from '../../petgames/bests.js';
import { readMode, saveMode } from '../../petgames/modes.js';
import ModePicker, { ModeChip } from './ModePicker.jsx';
import { useMarket } from '../../market.js';
import { useEscape } from '../../util.js';
import { CloseIcon } from '../common.jsx';
import { PetWithGear } from '../PetGear.jsx';
import { PhotoPet, photoPetOf } from '../PetPhoto.jsx';
import { Icon } from '../shell/icons.jsx';
import HopGame from './HopGame.jsx';
import RallyGame from './RallyGame.jsx';
import JamGame from './JamGame.jsx';
import JamMenu from './JamMenu.jsx';
import { JAM_LEVELS, jamLevel } from '../../../functions/shared/petjam.js';
import { readSettings, saveSettings } from '../../petgames/jamSettings.js';
import { useControls } from '../../controls.js';
import { BattleBoard, BattleMoves, BattleRecord } from '../PetBattle.jsx';

// The pet games screen (3.2): pick Pet Hop, Pet Rally or Pet Jam (3.4), play
// with your own pet, and see your bests and the team's. Loaded only when it opens.
// 3.5: pick a difficulty (Easy to Impossible) or Infinite for each game
// (ModePicker, remembered on this device; Pet Jam's is on its song list);
// each has its own bests and board.
//
// Bests are kept on this device and sent to the server (the pet callable's
// gameScore, functions/petgames.js) for the team boards. The boards are just
// for fun: no coins, and a pet still grows only with lab time.

export const GAME_INFO = {
  hop: { name: 'Pet Hop', line: 'Tap to hop through the gaps in the field towers.' },
  rally: { name: 'Pet Rally', line: `Drive over hills, bridges and jumps. ${RALLY_COUNT} levels.` },
  jam: { name: 'Pet Jam', line: 'A rhythm sing-off with your pet.' },
};
const TABS = ['hop', 'rally', 'jam'];

export default function PetGames({ actor, start = {}, onClose }) {
  const market = useMarket();
  const me = actor.name;
  const list = market.petsOf(me);
  const [born, setBorn] = useState(start.born ?? list[0]?.pet.adoptedAt);
  const entry = list.find((e) => e.pet.adoptedAt === born) || list[0];
  // Your real pet's photo plays instead of the drawing when you chose that (first pet only).
  const photo = entry ? photoPetOf(market, me, entry.pet, entry === list[0]) : null;
  const [tab, setTab] = useState(TABS.includes(start.game) || start.game === 'battles' ? start.game : 'hop');
  // Pet Jam's settings live on this device (keys, notes, sound…).
  const [jamSettings, setJamSettingsState] = useState(readSettings);
  const setJamSettings = useCallback((v) => setJamSettingsState(saveSettings(v)), []);
  // Pet battles (3.3) have their own board here, unless they're switched off.
  const battlesOn = useControls().isOn('petBattles');
  // The difficulty for each game (3.5), as last picked on this device.
  const [hopMode, setHopModeState] = useState(() => readMode('hop'));
  const [rallyMode, setRallyModeState] = useState(() => readMode('rally'));
  const setHopMode = (m) => setHopModeState(saveMode('hop', m));
  const setRallyMode = (m) => setRallyModeState(saveMode('rally', m));
  const [playing, setPlaying] = useState(start.game === 'hop' ? { game: 'hop', mode: hopMode, n: 1 } : null);
  useEscape(() => (playing ? setPlaying(null) : onClose()));

  // Everyone's bests (only while this is open).
  const [docs, setDocs] = useState(null);
  useEffect(() => market.watchGames(setDocs), [market.watchGames]);
  const [local, setLocal] = useState(() => readLocal(me));
  const mineOnServer = useMemo(() => (docs || []).find((d) => market.rename(d.person || '') === me) || null, [docs, market, me]);
  const bests = useMemo(() => mergeBests(local, mineOnServer), [local, mineOnServer]);
  const rallyAt = bestsAt(bests, 'rally', rallyMode === 'infinite' ? 'normal' : rallyMode);
  const byMode = rallyByMode(bests);

  // Send a best the server doesn't have yet (also catches up after playing
  // offline). Quietly: the board is for fun, and the game itself never waits.
  const sending = useRef(new Set());
  const send = useCallback(
    async (game, level, value, mode = 'normal', extra = {}) => {
      if (actor.preview) return;
      const id = `${game}:${mode}:${level}:${value}`;
      if (sending.current.has(id)) return;
      sending.current.add(id);
      // Normal goes as before 3.5 (no mode).
      await market.run('pet', { action: 'gameScore', game, level, value, ...(mode === 'normal' ? {} : { mode }), ...extra });
    },
    [actor.preview, market],
  );
  useEffect(() => {
    if (!docs) return;
    const theirs = mergeBests(mineOnServer);
    const mine = mergeBests(local);
    (async () => {
      for (const m of DIFFS) {
        const a = bestsAt(mine, 'hop', m);
        if (a > bestsAt(theirs, 'hop', m)) await send('hop', 0, a, m);
      }
      // Hardest first: a level there opens the same level on the easier ones.
      for (const m of [...DIFFS].reverse()) {
        const a = bestsAt(mine, 'rally', m);
        const b = bestsAt(theirs, 'rally', m);
        for (let lv = 1; lv <= RALLY_COUNT; lv++) {
          const k = String(lv);
          if (a[k] && (!b[k] || a[k] < b[k])) await send('rally', lv, a[k], m);
        }
      }
      for (const g of ['hop', 'rally', 'jam']) {
        const a = mine.inf[g];
        if (a && a.best > (theirs.inf[g]?.best || 0)) await send(g, 0, a.best, 'infinite', g === 'hop' ? { ms: a.ms } : { ms: a.ms, seed: a.seed });
      }
      for (const lv of JAM_LEVELS) {
        const k = String(lv);
        if (mine.jam[k] && !(theirs.jam[k] >= mine.jam[k])) await send('jam', lv, mine.jam[k]);
      }
    })();
  }, [docs, local, mineOnServer, send]);

  const record = (game, level, value, mode, extra) => setLocal(recordLocal(me, game, level, value, mode, extra));

  if (!entry) {
    return (
      <div className="panel-backdrop center">
        <div className="dialog pg-dialog" role="dialog" aria-label="Pet games">
          <div className="panel-head">
            <h2>Pet games</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="muted">Adopt a pet first, then come play.</p>
        </div>
      </div>
    );
  }
  const { pet, st } = entry;

  if (playing) {
    const quit = () => setPlaying(null);
    return (
      <div className="panel-backdrop center pg-backdrop playing">
        <div className="dialog pg-dialog playing" role="dialog" aria-label={GAME_INFO[playing.game].name}>
          {playing.game === 'jam' ? (
            <JamGame
              key={playing.n}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              rival={playing.rival}
              songId={playing.songId}
              mode={playing.mode}
              audio={playing.audio}
              settings={jamSettings}
              setSettings={setJamSettings}
              best={playing.mode === 'infinite' ? bests.inf.jam?.best : bests.jam[String(jamLevel(playing.songId, playing.mode))]}
              onQuit={quit}
              onEnd={(r) => {
                if (playing.mode === 'infinite') r.score > 0 && r.ms >= 1000 && record('jam', 0, r.score, 'infinite', { ms: r.ms, seed: r.seed });
                else if (r.score > 0) record('jam', jamLevel(playing.songId, playing.mode), r.score);
              }}
            />
          ) : playing.game === 'hop' ? (
            <HopGame
              key={playing.n}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              mode={playing.mode}
              best={playing.mode === 'infinite' ? bests.inf.hop?.best : bestsAt(bests, 'hop', playing.mode)}
              onQuit={quit}
              onEnd={(score, r) => score > 0 && record('hop', 0, score, playing.mode, playing.mode === 'infinite' ? { ms: r.ms } : {})}
            />
          ) : (
            <RallyGame
              key={`${playing.mode}:${playing.level}`}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              mode={playing.mode}
              level={playing.level}
              best={playing.mode === 'infinite' ? bests.inf.rally?.best : bestsAt(bests, 'rally', playing.mode)[String(playing.level)]}
              onQuit={quit}
              onLevel={(lv) => setPlaying({ game: 'rally', level: lv, mode: playing.mode })}
              onEnd={(r) => {
                if (r.mode === 'infinite') r.meters > 0 && r.ms >= 1000 && record('rally', 0, r.meters, 'infinite', { ms: r.ms, seed: r.seed });
                else if (r.status === 'won') record('rally', r.level, r.ms, r.mode);
              }}
            />
          )}
        </div>
      </div>
    );
  }

  const boardMode = tab === 'hop' ? hopMode : rallyMode;
  const board = docs && (tab === 'hop' || tab === 'rally') ? boardOf(docs, tab, { rename: market.rename, mode: boardMode }) : null;
  const hopBest = hopMode === 'infinite' ? bests.inf.hop?.best : bestsAt(bests, 'hop', hopMode);
  return (
    <div className="panel-backdrop center pg-backdrop" onClick={onClose}>
      <div className="dialog pg-dialog" role="dialog" aria-label="Pet games" onClick={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <h2>Pet games</h2>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <div className="pg-who">
          {photo ? (
            <PhotoPet photo={photo} size={64} fit title={pet.name} fallback={<PetWithGear species={pet.species} gear={pet.gear} stage={st.stage} mood="happy" size={64} />} />
          ) : (
            <PetWithGear species={pet.species} gear={pet.gear} stage={st.stage} mood="happy" size={64} />
          )}
          <div className="pg-who-text">
            <b>Playing with {pet.name}</b>
            <span className="muted small">Just for fun: no coins, and {pet.name} still grows with your lab time.</span>
          </div>
          {list.length > 1 && (
            <div className="segmented pg-pets" role="radiogroup" aria-label="Play with">
              {list.map((e) => (
                <button key={e.pet.adoptedAt} role="radio" aria-checked={e === entry} className={`plain-seg${e === entry ? ' on' : ''}`} onClick={() => setBorn(e.pet.adoptedAt)}>
                  {e.pet.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="segmented pg-tabs" role="tablist">
          {[...TABS, ...(battlesOn ? ['battles'] : [])].map((g) => (
            <button key={g} role="tab" aria-selected={tab === g} className={`plain-seg${tab === g ? ' on' : ''}`} onClick={() => setTab(g)}>
              <Icon name={g === 'hop' ? 'sparkle' : g === 'rally' ? 'car' : g === 'jam' ? 'mic' : 'bolt'} size={16} /> {g === 'battles' ? 'Battles' : GAME_INFO[g].name}
            </button>
          ))}
        </div>
        {tab === 'jam' ? (
          <JamMenu
            me={me}
            market={market}
            bests={bests}
            docs={docs}
            settings={jamSettings}
            setSettings={setJamSettings}
            onPlay={(p) => setPlaying({ game: 'jam', n: Date.now(), ...p })}
          />
        ) : tab === 'battles' && battlesOn ? (
          <section className="pg-sec">
            <p className="muted small">
              Battle a teammate’s pet: tap their pet in the pet park or on their profile, or type /battle @name in #arcade. Each round you both pick a move. A battle never changes your pet.
            </p>
            <BattleMoves species={pet.species} level={st.level} />
            <BattleRecord owner={me} born={pet.adoptedAt} />
          </section>
        ) : tab === 'hop' ? (
          <section className="pg-sec">
            <p className="muted small">{GAME_INFO.hop.line} Each gap is a point.</p>
            <ModePicker game="hop" mode={hopMode} onChange={setHopMode} />
            <div className="pg-best-row">
              <span className="pg-best">
                <span className="fun-cap">Your best · {modeName(hopMode)}</span>
                <b className="mono">{hopBest || '–'}</b>
              </span>
              <button className="btn primary pg-go" onClick={() => setPlaying({ game: 'hop', mode: hopMode, n: Date.now() })}>
                <Icon name="play" size={18} /> Play
              </button>
            </div>
          </section>
        ) : (
          <section className="pg-sec">
            <p className="muted small">{GAME_INFO.rally.line} Reach the flag, and don’t let {pet.name} bounce out.</p>
            <ModePicker game="rally" mode={rallyMode} onChange={setRallyMode} />
            {rallyMode === 'infinite' ? (
              <div className="pg-best-row">
                <span className="pg-best">
                  <span className="fun-cap">Your farthest</span>
                  <b className="mono">{bests.inf.rally ? `${bests.inf.rally.best} m` : '–'}</b>
                </span>
                <button className="btn primary pg-go" onClick={() => setPlaying({ game: 'rally', mode: 'infinite', level: 0 })}>
                  <Icon name="play" size={18} /> Drive
                </button>
              </div>
            ) : (
              <ol className="pr-levels">
                {RALLY_LEVELS.map((lv) => {
                  const open = rallyOpen(byMode, lv.id, rallyMode);
                  const t = rallyAt[String(lv.id)];
                  return (
                    <li key={lv.id}>
                      <button className={`pr-level-tile${t ? ' done' : ''}`} disabled={!open} onClick={() => setPlaying({ game: 'rally', level: lv.id, mode: rallyMode })}>
                        <span className="pr-level-n mono">{lv.id}</span>
                        <span className="pr-level-name">{lv.name}</span>
                        <span className="pr-level-t mono">{open ? (t ? rallyTime(t) : 'Play') : <Icon name="lock" size={13} />}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        )}
        {tab !== 'jam' && (
          <section className="pg-sec">
            <div className="pg-board-head">
              <h3 className="fun-cap pg-board-mode">
                {tab === 'battles' ? 'Battles board' : 'Team board, for fun'} {tab !== 'battles' && <ModeChip mode={boardMode} />}
              </h3>
              {tab === 'rally' && <span className="muted tiny">{rallyMode === 'infinite' ? 'Farthest run' : 'Levels cleared, then total time'}</span>}
              {tab === 'battles' && <span className="muted tiny">Wins–losses–draws</span>}
            </div>
            {tab === 'battles' ? (
              <BattleBoard me={me} />
            ) : !board ? (
              <p className="muted small">Loading…</p>
            ) : !board.length ? (
              <p className="muted small">Nobody on the board yet. Be the first!</p>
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
                      <span className="pg-board-name">{r.name}</span>
                      <span className="pg-board-val mono">{tab === 'hop' ? r.best : rallyMode === 'infinite' ? `${r.best} m` : `${r.cleared}/${RALLY_COUNT} · ${rallyTime(r.total)}`}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
