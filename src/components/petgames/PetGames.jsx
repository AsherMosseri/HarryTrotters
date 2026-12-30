import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RALLY_COUNT, RALLY_LEVELS } from '../../../functions/shared/petRally.js';
import { DIFFS, SCORE_GAMES, bestsAt, boardOf, defenseByMode, defenseOpen, mergeBests, puttByMode, puttOpen, rallyByMode, rallyOpen, rallyTime } from '../../../functions/shared/petgames.js';
import { DEF_COUNT, DEF_MAPS } from '../../../functions/shared/petDefense.js';
import { PUTT_COUNT, PUTT_HOLES } from '../../../functions/shared/petPutt.js';
import { modeName } from '../../../functions/shared/petModes.js';
import { readLocal, recordLocal } from '../../petgames/bests.js';
import { readMode, saveMode } from '../../petgames/modes.js';
import ModePicker, { ModeChip } from './ModePicker.jsx';
import { useMarket } from '../../market.js';
import { newRunId, showXpFrom } from '../../petXp.js';
import { GAME_XP_DAY } from '../../../functions/shared/petxp.js';
import { useEscape } from '../../util.js';
import { CloseIcon, PlainName } from '../common.jsx';
import { PetWithGear } from '../PetGear.jsx';
import { PhotoPet, photoPetOf } from '../PetPhoto.jsx';
import { FatBox, useFatLevel } from '../city/fat.jsx';
import { Icon } from '../shell/icons.jsx';
import HopGame from './HopGame.jsx';
import RallyGame from './RallyGame.jsx';
import JamGame from './JamGame.jsx';
import JamMenu from './JamMenu.jsx';
import BeatGame from './BeatGame.jsx';
import BeatMenu from './BeatMenu.jsx';
import { BEAT_GAMES, BEAT_LEVELS, BEAT_NAMES } from '../../../functions/shared/beatGames.js';
import StackGame from './StackGame.jsx';
import CatchGame from './CatchGame.jsx';
import PuttGame, { scoreName } from './PuttGame.jsx';
import DefenseGame from './DefenseGame.jsx';
import { BattleArt, CatchArt, DefenseArt, DrumsArt, HopArt, JamArt, PadsArt, PuttArt, RallyArt, RunArt, StackArt } from './GameArt.jsx';
import { JAM_LEVELS, jamLevel } from '../../../functions/shared/petjam.js';
import { readSettings, saveSettings } from '../../petgames/jamSettings.js';
import { forgetCurrent } from '../../petgames/ownSong/load.js';
import { useControls } from '../../controls.js';
import { afterGame } from '../../petgames/leave.js';
import { BattleBoard, BattleMoves, BattleRecord } from '../PetBattle.jsx';

// The pet games screen (3.2): pick Pet Hop, Pet Rally or Pet Jam (3.4), play
// with your own pet, and see your bests and the team's. Loaded only when it opens.
// 3.5: pick a difficulty (Easy to Impossible) or Infinite for each game
// (ModePicker, remembered on this device; Pet Jam's is on its song list);
// each has its own bests and board.
// 3.6: Pet Stack, Pet Catch and Pet Putt; the games are a grid of cards
// with pictures now (seven of them, with Battles), so they fit a phone.
// 3.8: Beat Run, Beat Pads and Pit Drums play Pet Jam's songs; the four
// rhythm games are grouped on the picker (ten cards, with Battles).
// 3.11: Pet Defense: guard the lab on four maps (they open in order, like
// Putt's holes), with stars for the lives kept and a board for each map.
//
// Bests are kept on this device and sent to the server (the pet callable's
// gameScore, functions/petgames.js) for the team boards. The boards are just
// for fun: no coins.
// 3.12: every finished game is sent as it ends, with a run id, and the
// server pays the pet you played with a little XP for it (more on harder
// difficulties and for a new best, up to a daily cap; shared/petxp.js).
// The "+N XP" shows at the top (src/petXp.js).

export const GAME_INFO = {
  hop: { name: 'Pet Hop', line: 'Tap to hop through the gaps in the field towers.' },
  rally: { name: 'Pet Rally', line: `Drive over hills, bridges and jumps. ${RALLY_COUNT} levels.` },
  jam: { name: 'Pet Jam', line: 'A rhythm sing-off with your pet.' },
  stack: { name: 'Pet Stack', line: 'Tap to drop each robot part on the tower. What hangs over the edge falls off; a perfect drop keeps it whole.' },
  catch: { name: 'Pet Catch', line: 'Run your pet under the falling parts to catch them in its bin. Golden gears are worth the most.' },
  putt: { name: 'Pet Putt', line: `Mini golf around the lab and the field. ${PUTT_COUNT} holes, each with a par.` },
  run: { name: BEAT_NAMES.run, line: 'Run, jump and duck to Pet Jam’s songs.' },
  pads: { name: BEAT_NAMES.pads, line: 'Tap the targets to Pet Jam’s songs.' },
  drums: { name: BEAT_NAMES.drums, line: 'Play the drums to Pet Jam’s songs.' },
  defense: { name: 'Pet Defense', line: `Junk and bugs are heading for the lab. Build robot-part towers with scrap, and your pet guards too. ${DEF_COUNT} maps.` },
};
const TABS = ['hop', 'rally', 'jam', 'stack', 'catch', 'putt', 'defense', ...BEAT_GAMES];
// The picker's groups: the rhythm games, then the rest.
const RHYTHM = ['jam', ...BEAT_GAMES];
// The picture and short name on each card of the game picker.
const CARDS = {
  hop: [HopArt, 'Hop'],
  rally: [RallyArt, 'Rally'],
  jam: [JamArt, 'Jam'],
  stack: [StackArt, 'Stack'],
  catch: [CatchArt, 'Catch'],
  putt: [PuttArt, 'Putt'],
  defense: [DefenseArt, 'Defense'],
  run: [RunArt, 'Run'],
  pads: [PadsArt, 'Pads'],
  drums: [DrumsArt, 'Drums'],
  battles: [BattleArt, 'Battles'],
};
// What a best means in each game, for the boards.
const UNIT = { stack: (n) => `${n} high`, catch: (n) => n.toLocaleString(), putt: (n) => `${n} sunk`, defense: (n) => `${n} ${n === 1 ? 'wave' : 'waves'}` };
const STARS = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

export default function PetGames({ actor, start = {}, onClose }) {
  const market = useMarket();
  const me = actor.name;
  const list = market.petsOf(me);
  const [born, setBorn] = useState(start.born ?? list[0]?.pet.adoptedAt);
  const entry = list.find((e) => e.pet.adoptedAt === born) || list[0];
  // Your real pet's photo plays instead of the drawing when you chose that (first pet only).
  const photo = entry ? photoPetOf(market, me, entry.pet, entry === list[0]) : null;
  const fat = useFatLevel(entry?.pet.adoptedAt, true);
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
  // 3.6's games, the same way.
  const [newModes, setNewModes] = useState(() => ({ stack: readMode('stack'), catch: readMode('catch'), putt: readMode('putt'), defense: readMode('defense') }));
  // 3.11: which Pet Defense map's board shows (the last one played).
  const [defBoard, setDefBoard] = useState(1);
  const setNewMode = (g, m) => setNewModes((o) => ({ ...o, [g]: saveMode(g, m) }));
  // From the Arcade, Hop opens on its own page like the other games: Back goes
  // to the Arcade, so this is where its difficulty is picked.
  const [playing, setPlaying] = useState(start.game === 'hop' && start.from !== 'arcade' ? { game: 'hop', mode: hopMode, n: 1 } : null);
  // The menu comes back where it was scrolled to, not at its top.
  const menu = useRef(null);
  const menuTop = useRef(0);
  useLayoutEffect(() => {
    if (!playing && menu.current) menu.current.scrollTop = menuTop.current;
  }, [playing]);
  // Leaving a game: back to its list, or to the Arcade it was tapped in.
  const quit = () => (afterGame(start, playing) === 'close' ? onClose() : setPlaying(null));
  useEscape(() => (playing ? quit() : onClose()));

  // Everyone's bests (only while this is open).
  const [docs, setDocs] = useState(null);
  useEffect(() => market.watchGames(setDocs), [market.watchGames]);
  const [local, setLocal] = useState(() => readLocal(me));
  const mineOnServer = useMemo(() => (docs || []).find((d) => market.rename(d.person || '') === me) || null, [docs, market, me]);
  const bests = useMemo(() => mergeBests(local, mineOnServer), [local, mineOnServer]);
  const rallyAt = bestsAt(bests, 'rally', rallyMode === 'infinite' ? 'normal' : rallyMode);
  const byMode = rallyByMode(bests);
  const puttMode = newModes.putt;
  const puttAt = bestsAt(bests, 'putt', puttMode === 'infinite' ? 'normal' : puttMode);
  const puttBy = puttByMode(bests);
  const defMode = newModes.defense;
  const defAt = bestsAt(bests, 'defense', defMode === 'infinite' ? 'normal' : defMode);
  const defBy = defenseByMode(bests);

  // Send a best the server doesn't have yet (also catches up after playing
  // offline). Quietly: the board is for fun, and the game itself never waits.
  // A send that got no answer (offline, a dropped call) is let go of so it's
  // tried again; a finished game that didn't go keeps its run id in `retry`,
  // so its XP still comes when it does (the server pays a run once).
  const sending = useRef(new Set());
  const retry = useRef(new Map());
  const [online, setOnline] = useState(0);
  useEffect(() => {
    const back = () => setOnline((n) => n + 1);
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
  const sendBest = useCallback(
    async (game, level, value, mode = 'normal', extra = {}) => {
      if (actor.preview) return;
      const id = `${game}:${mode}:${level}:${value}`;
      if (sending.current.has(id)) return;
      sending.current.add(id);
      // Normal goes as before 3.5 (no mode).
      const r = await market.run('pet', { action: 'gameScore', game, level, value, ...(mode === 'normal' ? {} : { mode }), ...extra });
      if (r?.failed) sending.current.delete(id);
      return r;
    },
    [actor.preview, market],
  );
  // A song of your own is kept in memory only while Pet games is open.
  useEffect(() => forgetCurrent, []);
  useEffect(() => {
    if (!docs) return;
    const theirs = mergeBests(mineOnServer);
    const mine = mergeBests(local);
    // One send that goes wrong never stops the rest.
    const send = async (...a) => {
      try {
        await sendBest(...a);
      } catch {
        /* tried again next time */
      }
    };
    (async () => {
      // Finished games that didn't go through, with their run ids (for the XP).
      for (const [id, { payload, lead }] of [...retry.current]) {
        if (sending.current.has(id)) continue;
        sending.current.add(id);
        try {
          const r = await market.run('pet', payload);
          if (r?.failed) sending.current.delete(id);
          else {
            retry.current.delete(id);
            showXpFrom(r, lead);
          }
        } catch {
          sending.current.delete(id);
        }
      }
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
      // 3.6: Pet Stack and Pet Catch (with the run's time), Pet Putt (hardest first, like Rally).
      for (const g of SCORE_GAMES)
        for (const m of DIFFS) {
          const a = bestsAt(mine, g, m);
          if (a && a.best > (bestsAt(theirs, g, m)?.best || 0)) await send(g, 0, a.best, m, { ms: a.ms });
        }
      for (const m of [...DIFFS].reverse()) {
        const a = bestsAt(mine, 'putt', m);
        const b = bestsAt(theirs, 'putt', m);
        for (let h = 1; h <= PUTT_COUNT; h++) {
          const k = String(h);
          if (a[k] && (!b[k] || a[k] < b[k])) await send('putt', h, a[k], m);
        }
      }
      // 3.11: Pet Defense, hardest first too (a map won there opens it on the easier ones).
      for (const m of [...DIFFS].reverse()) {
        const a = bestsAt(mine, 'defense', m);
        const b = bestsAt(theirs, 'defense', m);
        for (let lv = 1; lv <= DEF_COUNT; lv++) {
          const k = String(lv);
          if (a[k]?.ms && (!b[k] || a[k].score > b[k].score || a[k].stars > b[k].stars)) await send('defense', lv, a[k].score, m, { stars: a[k].stars, ms: a[k].ms });
        }
      }
      for (const g of ['hop', 'rally', 'jam', 'stack', 'catch', 'putt', 'defense']) {
        const a = mine.inf[g];
        if (a && a.best > (theirs.inf[g]?.best || 0)) await send(g, 0, a.best, 'infinite', g === 'hop' || g === 'stack' || g === 'defense' ? { ms: a.ms } : { ms: a.ms, seed: a.seed });
      }
      for (const lv of JAM_LEVELS) {
        const k = String(lv);
        if (mine.jam[k] && !(theirs.jam[k] >= mine.jam[k])) await send('jam', lv, mine.jam[k]);
      }
      // 3.8: the beat games, a best for each song and difficulty.
      for (const g of BEAT_GAMES)
        for (const lv of BEAT_LEVELS) {
          const k = String(lv);
          if (mine[g][k] && !(theirs[g][k] >= mine[g][k])) await send(g, lv, mine[g][k]);
        }
    })();
  }, [docs, local, mineOnServer, sendBest, market, online]);

  const record = (game, level, value, mode, extra) => setLocal(recordLocal(me, game, level, value, mode, extra));
  // A finished game: kept on this device, and sent at once with its run id
  // for the board and the XP (the catch-up above then skips it).
  const finish = (game, level, value, mode = 'normal', extra = {}) => {
    record(game, level, value, mode, extra);
    if (actor.preview) return;
    const id = `${game}:${mode}:${level}:${value}`;
    sending.current.add(id);
    // The XP goes to the pet you're playing with.
    const lead = entry?.pet.name;
    const payload = { action: 'gameScore', game, level, value, ...(mode === 'normal' ? {} : { mode }), ...extra, run: newRunId(), ...(entry && { born: entry.pet.adoptedAt }) };
    const failed = () => {
      // Not sent: the catch-up tries it again (same run id, so the XP comes once).
      sending.current.delete(id);
      retry.current.set(id, { payload, lead });
      setOnline((n) => n + 1);
    };
    market
      .run('pet', payload)
      .then((r) => (r?.failed ? failed() : showXpFrom(r, lead)))
      .catch(failed);
  };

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
    return (
      <div className="panel-backdrop center pg-backdrop playing">
        <div className="dialog pg-dialog playing" role="dialog" aria-label={GAME_INFO[playing.game].name}>
          {BEAT_GAMES.includes(playing.game) ? (
            <BeatGame
              key={playing.n}
              game={playing.game}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              songId={playing.songId}
              own={playing.own}
              mode={playing.mode}
              audio={playing.audio}
              settings={jamSettings}
              setSettings={setJamSettings}
              best={playing.own ? playing.own.best : bests[playing.game][String(jamLevel(playing.songId, playing.mode))]}
              onQuit={quit}
              onEnd={(r) => {
                if (r.score <= 0) return;
                if (playing.own) playing.own.onBest?.(r.score);
                else finish(playing.game, jamLevel(playing.songId, playing.mode), r.score);
              }}
            />
          ) : playing.game === 'stack' ? (
            <StackGame
              key={playing.n}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              mode={playing.mode}
              settings={jamSettings}
              setSettings={setJamSettings}
              best={(playing.mode === 'infinite' ? bests.inf.stack : bestsAt(bests, 'stack', playing.mode))?.best || 0}
              onQuit={quit}
              onEnd={(score, r) => score > 0 && finish('stack', 0, score, playing.mode, { ms: r.ms })}
            />
          ) : playing.game === 'catch' ? (
            <CatchGame
              key={playing.n}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              mode={playing.mode}
              settings={jamSettings}
              setSettings={setJamSettings}
              best={(playing.mode === 'infinite' ? bests.inf.catch : bestsAt(bests, 'catch', playing.mode))?.best || 0}
              onQuit={quit}
              onEnd={(score, r) => score > 0 && finish('catch', 0, score, playing.mode, playing.mode === 'infinite' ? { ms: r.ms, seed: r.seed } : { ms: r.ms })}
            />
          ) : playing.game === 'putt' ? (
            <PuttGame
              key={`${playing.mode}:${playing.level}:${playing.n || 0}`}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              mode={playing.mode}
              level={playing.level}
              settings={jamSettings}
              setSettings={setJamSettings}
              best={playing.mode === 'infinite' ? bests.inf.putt?.best : bestsAt(bests, 'putt', playing.mode)[String(playing.level)]}
              onQuit={quit}
              onLevel={(lv) => setPlaying({ game: 'putt', level: lv, mode: playing.mode })}
              onEnd={(r) => {
                if (r.infinite) r.holes > 0 && finish('putt', 0, r.holes, 'infinite', { ms: r.ms, seed: r.seed });
                else finish('putt', r.hole, r.strokes, r.mode);
              }}
            />
          ) : playing.game === 'defense' ? (
            <DefenseGame
              key={`${playing.mode}:${playing.level}:${playing.n || 0}`}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              mode={playing.mode}
              level={playing.level}
              settings={jamSettings}
              setSettings={setJamSettings}
              best={playing.mode === 'infinite' ? bests.inf.defense?.best : bestsAt(bests, 'defense', playing.mode)[String(playing.level)]}
              onQuit={quit}
              onLevel={(lv) => {
                setDefBoard(lv);
                setPlaying({ game: 'defense', level: lv, mode: playing.mode, n: Date.now() });
              }}
              onEnd={(r) => {
                if (r.infinite) r.waves > 0 && finish('defense', 0, r.waves, 'infinite', { ms: r.ms });
                else finish('defense', r.map, r.value, r.mode, { stars: r.stars, ms: r.ms });
              }}
            />
          ) : playing.game === 'jam' ? (
            <JamGame
              key={playing.n}
              pet={pet}
              photo={photo}
              stage={st.stage}
              chubby={st.chubby}
              rival={playing.rival}
              songId={playing.songId}
              own={playing.own}
              mode={playing.mode}
              audio={playing.audio}
              settings={jamSettings}
              setSettings={setJamSettings}
              best={playing.own ? playing.own.best : playing.mode === 'infinite' ? bests.inf.jam?.best : bests.jam[String(jamLevel(playing.songId, playing.mode))]}
              onQuit={quit}
              onEnd={(r) => {
                // A song of your own: its best stays on this device (never the board).
                if (playing.own) r.score > 0 && playing.own.onBest?.(r.score);
                else if (playing.mode === 'infinite') r.score > 0 && r.ms >= 1000 && finish('jam', 0, r.score, 'infinite', { ms: r.ms, seed: r.seed });
                else if (r.score > 0) finish('jam', jamLevel(playing.songId, playing.mode), r.score);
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
              onEnd={(score, r) => score > 0 && finish('hop', 0, score, playing.mode, playing.mode === 'infinite' ? { ms: r.ms } : {})}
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
                if (r.mode === 'infinite') r.meters > 0 && r.ms >= 1000 && finish('rally', 0, r.meters, 'infinite', { ms: r.ms, seed: r.seed });
                else if (r.status === 'won') finish('rally', r.level, r.ms, r.mode);
              }}
            />
          )}
        </div>
      </div>
    );
  }

  const isNew = SCORE_GAMES.includes(tab) || tab === 'putt' || tab === 'defense';
  const boardMode = tab === 'hop' ? hopMode : isNew ? newModes[tab] : rallyMode;
  const rhythm = RHYTHM.includes(tab);
  const board = docs && !rhythm && tab !== 'battles' ? boardOf(docs, tab, { rename: market.rename, mode: boardMode, level: tab === 'defense' ? defBoard : 0 }) : null;
  const hopBest = hopMode === 'infinite' ? bests.inf.hop?.best : bestsAt(bests, 'hop', hopMode);
  const games = [...TABS, ...(battlesOn ? ['battles'] : [])];
  // The value on a board row.
  const rowVal = (r) => {
    if (boardMode === 'infinite') return tab === 'rally' ? `${r.best} m` : UNIT[tab] ? UNIT[tab](r.best) : r.best;
    if (tab === 'hop') return r.best;
    if (tab === 'rally') return `${r.cleared}/${RALLY_COUNT} · ${rallyTime(r.total)}`;
    if (tab === 'putt') return `${r.cleared}/${PUTT_COUNT} · ${r.total} ${r.total === 1 ? 'stroke' : 'strokes'}`;
    if (tab === 'defense') return `${STARS(r.stars)} ${r.best.toLocaleString()}`;
    return UNIT[tab](r.best);
  };
  const play = (game, extra = {}) => setPlaying({ game, mode: newModes[game], n: Date.now(), ...extra });
  return (
    <div className="panel-backdrop center pg-backdrop" onClick={onClose}>
      <div ref={menu} className="dialog pg-dialog" role="dialog" aria-label="Pet games" onClick={(e) => e.stopPropagation()} onScroll={(e) => (menuTop.current = e.currentTarget.scrollTop)}>
        <div className="panel-head">
          <h2>Pet games</h2>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <div className="pg-who">
          {/* Extra round on this device (Pet City's extra helpings), as far as the box allows. */}
          <FatBox level={fat} size={64} max={1.5}>
            {photo ? (
              <PhotoPet photo={photo} size={64} fit title={pet.name} fallback={<PetWithGear species={pet.species} gear={pet.gear} stage={st.stage} mood="happy" size={64} />} />
            ) : (
              <PetWithGear species={pet.species} gear={pet.gear} stage={st.stage} mood="happy" size={64} />
            )}
          </FatBox>
          <div className="pg-who-text">
            <b>Playing with {pet.name}</b>
            <span className="muted small">
              Just for fun: no coins. Each finished game gives {pet.name} a little XP (up to {GAME_XP_DAY} a day), more on harder levels and for a new best.
            </span>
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
        <div className="pg-game-groups" role="tablist" aria-label="Games">
          {[
            ['Rhythm', RHYTHM],
            ['More games', games.filter((g) => !RHYTHM.includes(g))],
          ].map(([title, list]) => (
            <div key={title} className="pg-game-group" style={{ '--n': list.length }}>
              <span className="fun-cap pg-game-group-name">{title}</span>
              <div className="pg-games">
                {list.map((g) => {
                  const [Art, short] = CARDS[g];
                  return (
                    <button key={g} role="tab" aria-selected={tab === g} aria-label={g === 'battles' ? 'Pet battles' : GAME_INFO[g].name} className={`pg-game${tab === g ? ' on' : ''}`} onClick={() => setTab(g)}>
                      <span className="pg-game-art">
                        <Art size={52} />
                      </span>
                      <span className="pg-game-name">{short}</span>
                    </button>
                  );
                })}
              </div>
            </div>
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
        ) : BEAT_GAMES.includes(tab) ? (
          <BeatMenu
            key={tab}
            game={tab}
            me={me}
            market={market}
            bests={bests}
            docs={docs}
            settings={jamSettings}
            setSettings={setJamSettings}
            onPlay={(p) => setPlaying({ game: tab, n: Date.now(), ...p })}
          />
        ) : tab === 'battles' && battlesOn ? (
          <section className="pg-sec">
            <p className="muted small">
              Battle a teammate’s pet: tap their pet in Pet City or on their profile, or type /battle @name in #arcade. Each round you both pick a move. A battle never changes your pet.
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
                <b className="mono">{hopBest || <span className="pg-none">Not played yet</span>}</b>
              </span>
              <button className="btn primary pg-go" onClick={() => setPlaying({ game: 'hop', mode: hopMode, n: Date.now() })}>
                <Icon name="play" size={18} /> Play
              </button>
            </div>
          </section>
        ) : SCORE_GAMES.includes(tab) ? (
          <section className="pg-sec">
            <p className="muted small">{GAME_INFO[tab].line}</p>
            <ModePicker game={tab} mode={newModes[tab]} onChange={(m) => setNewMode(tab, m)} />
            <div className="pg-best-row">
              <span className="pg-best">
                <span className="fun-cap">Your best · {modeName(newModes[tab])}</span>
                <b className="mono">
                  {(() => {
                    const b = newModes[tab] === 'infinite' ? bests.inf[tab] : bestsAt(bests, tab, newModes[tab]);
                    return b ? UNIT[tab](b.best) : <span className="pg-none">Not played yet</span>;
                  })()}
                </b>
              </span>
              <button className="btn primary pg-go" onClick={() => play(tab)}>
                <Icon name="play" size={18} /> Play
              </button>
            </div>
          </section>
        ) : tab === 'putt' ? (
          <section className="pg-sec">
            <p className="muted small">{GAME_INFO.putt.line} Pull back to aim, let go to putt.</p>
            <ModePicker game="putt" mode={puttMode} onChange={(m) => setNewMode('putt', m)} />
            {puttMode === 'infinite' ? (
              <div className="pg-best-row">
                <span className="pg-best">
                  <span className="fun-cap">Your most holes</span>
                  <b className="mono">{bests.inf.putt ? bests.inf.putt.best : <span className="pg-none">Not played yet</span>}</b>
                </span>
                <button className="btn primary pg-go" onClick={() => play('putt', { level: 0 })}>
                  <Icon name="play" size={18} /> Play
                </button>
              </div>
            ) : (
              <ol className="pr-levels pu-holes">
                {PUTT_HOLES.map((h) => {
                  const open = puttOpen(puttBy, h.id, puttMode);
                  const b = puttAt[String(h.id)];
                  return (
                    <li key={h.id}>
                      <button className={`pr-level-tile${b ? ' done' : ''}${b && b < h.par ? ' under' : ''}`} disabled={!open} onClick={() => play('putt', { level: h.id })}>
                        <span className="pr-level-n mono">{h.id}</span>
                        <span className="pr-level-name">{h.name}</span>
                        <span className="pr-level-t mono">
                          {open ? (
                            b ? (
                              <span title={scoreName(b, h.par)}>
                                {b} · par {h.par}
                              </span>
                            ) : (
                              `Par ${h.par}`
                            )
                          ) : (
                            <Icon name="lock" size={13} />
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        ) : tab === 'defense' ? (
          <section className="pg-sec">
            <p className="muted small">{GAME_INFO.defense.line} Scrap comes from the game: no coins.</p>
            <ModePicker game="defense" mode={defMode} onChange={(m) => setNewMode('defense', m)} />
            {defMode === 'infinite' ? (
              <div className="pg-best-row">
                <span className="pg-best">
                  <span className="fun-cap">Your most waves</span>
                  <b className="mono">{bests.inf.defense ? bests.inf.defense.best : <span className="pg-none">Not played yet</span>}</b>
                </span>
                <button className="btn primary pg-go" onClick={() => play('defense', { level: 0 })}>
                  <Icon name="play" size={18} /> Play
                </button>
              </div>
            ) : (
              <ol className="pr-levels pd-maps">
                {DEF_MAPS.map((m) => {
                  const open = defenseOpen(defBy, m.id, defMode);
                  const b = defAt[String(m.id)];
                  return (
                    <li key={m.id}>
                      <button
                        className={`pr-level-tile${b ? ' done' : ''}`}
                        disabled={!open}
                        title={m.line}
                        onClick={() => {
                          setDefBoard(m.id);
                          play('defense', { level: m.id });
                        }}
                      >
                        <span className="pr-level-n mono">{m.id}</span>
                        <span className="pr-level-name">{m.name}</span>
                        <span className="pr-level-t mono">
                          {open ? b ? <span className="pd-tile-stars" aria-label={`${b.stars} of 3 stars, best ${b.score}`}>{STARS(b.stars)}</span> : 'Play' : <Icon name="lock" size={13} />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        ) : (
          <section className="pg-sec">
            <p className="muted small">{GAME_INFO.rally.line} Reach the flag, and don’t let {pet.name} bounce out.</p>
            <ModePicker game="rally" mode={rallyMode} onChange={setRallyMode} />
            {rallyMode === 'infinite' ? (
              <div className="pg-best-row">
                <span className="pg-best">
                  <span className="fun-cap">Your farthest</span>
                  <b className="mono">{bests.inf.rally ? `${bests.inf.rally.best} m` : <span className="pg-none">Not played yet</span>}</b>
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
        {!rhythm && (
          <section className="pg-sec">
            <div className="pg-board-head">
              <h3 className="fun-cap pg-board-mode">
                {tab === 'battles' ? 'Battles board' : 'Team board, for fun'} {tab !== 'battles' && <ModeChip mode={boardMode} />}
              </h3>
              {tab === 'rally' && <span className="muted tiny">{rallyMode === 'infinite' ? 'Farthest run' : 'Levels cleared, then total time'}</span>}
              {tab === 'putt' && <span className="muted tiny">{puttMode === 'infinite' ? 'Most holes sunk in a run' : 'Holes sunk, then fewest strokes'}</span>}
              {tab === 'stack' && <span className="muted tiny">Highest tower</span>}
              {tab === 'defense' && <span className="muted tiny">{defMode === 'infinite' ? 'Most waves cleared in a run' : `Highest score on ${DEF_MAPS[defBoard - 1]?.name || 'the map'}`}</span>}
              {tab === 'catch' && <span className="muted tiny">{newModes.catch === 'infinite' ? 'Most points in a run' : 'Most points'}</span>}
              {tab === 'battles' && <span className="muted tiny">Wins–losses–draws</span>}
            </div>
            {tab === 'defense' && defMode !== 'infinite' && (
              <div className="segmented pg-tabs pd-board-maps" role="radiogroup" aria-label="Board for map">
                {DEF_MAPS.map((m) => (
                  <button key={m.id} role="radio" aria-checked={defBoard === m.id} aria-label={m.name} title={m.name} className={`plain-seg${defBoard === m.id ? ' on' : ''}`} onClick={() => setDefBoard(m.id)}>
                    Map {m.id}
                  </button>
                ))}
              </div>
            )}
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
                      <span className="pg-board-name">
                        <PlainName name={r.name} />
                      </span>
                      <span className="pg-board-val mono">{rowVal(r)}</span>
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
