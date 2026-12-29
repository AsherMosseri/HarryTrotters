import { Suspense, useState } from 'react';
import { lazyPage } from '../lazyPage.jsx';
import { RALLY_COUNT } from '../../../functions/shared/petRally.js';
import { puttCleared, rallyCleared } from '../../../functions/shared/petgames.js';
import { DEF_COUNT } from '../../../functions/shared/petDefense.js';
import { SONGS } from '../../../functions/shared/petjam.js';
import { PUTT_COUNT } from '../../../functions/shared/petPutt.js';
import { BattleArt, CatchArt, DefenseArt, HopArt, JamArt, PuttArt, RallyArt, StackArt } from './GameArt.jsx';
import { readLocal } from '../../petgames/bests.js';
import { Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { useControls } from '../../controls.js';
import './petgames.css';

// The way into the pet games (3.2), on the Pets shelf under the park: Pet Hop,
// Pet Rally, Pet Jam (3.4), and Pet Stack, Pet Catch and Pet Putt (3.6), with
// your bests on this device (Normal's), and Pet Defense (3.11). The games themselves (PetGames.jsx)
// load only when one opens.
const PetGames = lazyPage(() => import('./PetGames.jsx'), { over: true });

// open: { game, born } or null; setOpen to change it (the shelf's "Play"
// buttons on each pet share it).
export function PetGamesHost({ actor, open, onClose }) {
  if (!open) return null;
  return (
    <Overlay>
      <Suspense fallback={<div className="panel-backdrop center" />}>
        <PetGames actor={actor} start={open} onClose={onClose} />
      </Suspense>
    </Overlay>
  );
}

export function PetGamesSection({ actor, petName, onOpen }) {
  // Read again each time the shelf shows (a game just ended, say).
  const b = readLocal(actor.name);
  const cleared = rallyCleared(b.rally);
  const jamCount = new Set(Object.keys(b.jam || {}).map((k) => Math.floor(Number(k) / 10))).size;
  const battlesOn = useControls().isOn('petBattles');
  const stackBest = b.stack?.normal?.best;
  const catchBest = b.catch?.normal?.best;
  const holes = puttCleared(b.putt?.normal);
  const saved = Object.keys(b.defense?.normal || {}).length;
  return (
    <section className="mk-sec" id="pet-games">
      <div className="sec-head">
        <h2>Pet games</h2>
        <button className="text-btn" onClick={() => onOpen({})}>
          Team boards
        </button>
      </div>
      <div className="pg-tiles">
        <button className="pg-tile hop" onClick={() => onOpen({ game: 'hop' })}>
          <span className="pg-tile-art" aria-hidden="true">
            <HopArt />
          </span>
          <span className="pg-tile-text">
            <b>Pet Hop</b>
            <span className="muted small">Tap to hop {petName} through the field towers.</span>
            <span className="pg-tile-best mono">{b.hop ? `Best ${b.hop}` : 'New'}</span>
          </span>
          <Icon name="play" size={18} />
        </button>
        <button className="pg-tile rally" onClick={() => onOpen({ game: 'rally' })}>
          <span className="pg-tile-art" aria-hidden="true">
            <RallyArt />
          </span>
          <span className="pg-tile-text">
            <b>Pet Rally</b>
            <span className="muted small">Drive {petName} to the flag, and don’t let it bounce out.</span>
            <span className="pg-tile-best mono">{cleared ? `${cleared}/${RALLY_COUNT} levels` : `${RALLY_COUNT} levels`}</span>
          </span>
          <Icon name="play" size={18} />
        </button>
        <button className="pg-tile jam" onClick={() => onOpen({ game: 'jam' })}>
          <span className="pg-tile-art" aria-hidden="true">
            <JamArt />
          </span>
          <span className="pg-tile-text">
            <b>Pet Jam</b>
            <span className="muted small">A rhythm sing-off: {petName} vs a teammate’s pet or Trotbot.</span>
            <span className="pg-tile-best mono">{jamCount ? `${jamCount} ${jamCount === 1 ? 'song' : 'songs'} played` : `${SONGS.length} songs`}</span>
          </span>
          <Icon name="play" size={18} />
        </button>
        <button className="pg-tile stack" onClick={() => onOpen({ game: 'stack' })}>
          <span className="pg-tile-art" aria-hidden="true">
            <StackArt />
          </span>
          <span className="pg-tile-text">
            <b>Pet Stack</b>
            <span className="muted small">Drop robot parts on a tower and ride {petName} up to space.</span>
            <span className="pg-tile-best mono">{stackBest ? `Best ${stackBest}` : 'New'}</span>
          </span>
          <Icon name="play" size={18} />
        </button>
        <button className="pg-tile catch" onClick={() => onOpen({ game: 'catch' })}>
          <span className="pg-tile-art" aria-hidden="true">
            <CatchArt />
          </span>
          <span className="pg-tile-text">
            <b>Pet Catch</b>
            <span className="muted small">Catch falling parts in {petName}’s bin. Dodge the sparks.</span>
            <span className="pg-tile-best mono">{catchBest ? `Best ${catchBest.toLocaleString()}` : 'New'}</span>
          </span>
          <Icon name="play" size={18} />
        </button>
        <button className="pg-tile putt" onClick={() => onOpen({ game: 'putt' })}>
          <span className="pg-tile-art" aria-hidden="true">
            <PuttArt />
          </span>
          <span className="pg-tile-text">
            <b>Pet Putt</b>
            <span className="muted small">Mini golf with {petName}, around the lab and the field.</span>
            <span className="pg-tile-best mono">{holes ? `${holes}/${PUTT_COUNT} holes` : `${PUTT_COUNT} holes`}</span>
          </span>
          <Icon name="play" size={18} />
        </button>
        <button className="pg-tile defense" onClick={() => onOpen({ game: 'defense' })}>
          <span className="pg-tile-art" aria-hidden="true">
            <DefenseArt />
          </span>
          <span className="pg-tile-text">
            <b>Pet Defense</b>
            <span className="muted small">Build robot-part towers and guard the lab from junk with {petName}.</span>
            <span className="pg-tile-best mono">{saved ? `${saved}/${DEF_COUNT} maps` : `${DEF_COUNT} maps`}</span>
          </span>
          <Icon name="play" size={18} />
        </button>
        {battlesOn && (
          <button className="pg-tile battles" onClick={() => onOpen({ game: 'battles' })}>
            <span className="pg-tile-art" aria-hidden="true">
              <BattleArt />
            </span>
            <span className="pg-tile-text">
              <b>Pet battles</b>
              <span className="muted small">Your moves, the board, and how to battle a teammate’s pet.</span>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        )}
      </div>
      <p className="muted small">Easy to Nightmare, and Infinite. Just for fun: no coins (a pet battle can have a bet), and your pet still grows with your lab time.</p>
    </section>
  );
}

