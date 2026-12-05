import { Suspense, lazy, useState } from 'react';
import { RALLY_COUNT } from '../../../functions/shared/petRally.js';
import { rallyCleared } from '../../../functions/shared/petgames.js';
import { SONGS } from '../../../functions/shared/petjam.js';
import { readLocal } from '../../petgames/bests.js';
import { Overlay } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { useControls } from '../../controls.js';
import './petgames.css';

// The way into the pet games (3.2), on the Pets shelf under the park: Pet Hop,
// Pet Rally and Pet Jam (3.4), with your bests on this device (Normal's). The games themselves
// (PetGames.jsx) load only when one opens.
const PetGames = lazy(() => import('./PetGames.jsx'));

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
      <p className="muted small">Easy to Impossible, and Infinite. Just for fun: no coins (a pet battle can have a bet), and your pet still grows with your lab time.</p>
    </section>
  );
}

// Small pictures for the tiles.
// Two singers and four lanes of paw notes, in team colors.
function JamArt() {
  return (
    <svg viewBox="0 0 64 48" width="64" height="48">
      <rect width="64" height="48" rx="8" fill="#1d2440" />
      <rect x="22" y="0" width="20" height="48" fill="rgba(255,255,255,0.08)" />
      <circle cx="25.5" cy="9" r="3.2" fill="none" stroke="#ffe7a8" strokeWidth="1.2" />
      <circle cx="30.5" cy="9" r="3.2" fill="none" stroke="#ffc7a8" strokeWidth="1.2" />
      <circle cx="35.5" cy="9" r="3.2" fill="none" stroke="#b9dcff" strokeWidth="1.2" />
      <circle cx="40.5" cy="9" r="3.2" fill="none" stroke="#b6f2e1" strokeWidth="1.2" />
      <circle cx="25.5" cy="22" r="3" fill="#ffc23d" />
      <circle cx="35.5" cy="30" r="3" fill="#4aa3ff" />
      <circle cx="30.5" cy="40" r="3" fill="#ff7d3a" />
      <circle cx="40.5" cy="17" r="3" fill="#2fd3a7" />
      <circle cx="11" cy="34" r="7" fill="#b9c2ce" stroke="#5b6475" strokeWidth="1.2" />
      <circle cx="13" cy="32" r="1.2" fill="#2a2730" />
      <circle cx="53" cy="34" r="7" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.2" />
      <circle cx="51" cy="32" r="1.2" fill="#2a2730" />
      <path d="M50 12 v8 a2.2 2.2 0 1 1 -1.4 -2 v-5.4 l5 -1 v6.6 a2.2 2.2 0 1 1 -1.4 -2 v-4.6 z" fill="#f2b82e" />
    </svg>
  );
}
function HopArt() {
  return (
    <svg viewBox="0 0 64 48" width="64" height="48">
      <rect width="64" height="48" rx="8" fill="#bfe6ff" />
      <rect x="34" y="0" width="10" height="14" fill="#b9c2ce" />
      <rect x="33.6" y="12" width="10.8" height="3" fill="#ff8a1f" />
      <rect x="34" y="31" width="10" height="11" fill="#b9c2ce" />
      <rect x="33.6" y="31" width="10.8" height="3" fill="#ff8a1f" />
      <rect y="42" width="64" height="6" fill="#9aa4b1" />
      <circle cx="18" cy="22" r="7" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.2" />
      <circle cx="20.5" cy="20.5" r="1.3" fill="#2a2730" />
      <path d="M10 27 q-4 3 -2 6" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}
// Two pets facing off on a little field: red alliance and blue.
function BattleArt() {
  return (
    <svg viewBox="0 0 64 48" width="64" height="48">
      <rect width="64" height="48" rx="8" fill="#d9dde4" />
      <path d="M0 0 H8 V48 H0 Z" fill="#e0475b" opacity="0.85" />
      <path d="M56 0 H64 V48 H56 Z" fill="#3b82f6" opacity="0.85" />
      <path d="M32 6 V42" stroke="#fff" strokeWidth="1.4" strokeDasharray="3 3" />
      <circle cx="20" cy="27" r="8" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.2" />
      <circle cx="23" cy="25" r="1.3" fill="#2a2730" />
      <circle cx="44" cy="27" r="8" fill="#b9c2ce" stroke="#5b6475" strokeWidth="1.2" />
      <circle cx="41" cy="25" r="1.3" fill="#2a2730" />
      <path d="M29 14 l3 4 l3 -4" stroke="#f59e0b" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function RallyArt() {
  return (
    <svg viewBox="0 0 64 48" width="64" height="48">
      <rect width="64" height="48" rx="8" fill="#bfe6ff" />
      <path d="M0 36 Q16 26 32 34 T64 30 V48 H0 Z" fill="#c7905c" />
      <path d="M0 36 Q16 26 32 34 T64 30" stroke="#57b65a" strokeWidth="2.4" fill="none" />
      <g transform="rotate(-8 30 26)">
        <circle cx="26" cy="22" r="5" fill="#f6a85c" stroke="#a85a26" strokeWidth="1" />
        <path d="M17 26 H42 Q45 27 44 31 H16 Q15 27 17 26 Z" fill="#e0475b" stroke="#9b2335" strokeWidth="1" />
        <circle cx="21" cy="32" r="3.6" fill="#2b2b33" />
        <circle cx="38" cy="32" r="3.6" fill="#2b2b33" />
      </g>
      <path d="M54 12 V30" stroke="#4a5363" strokeWidth="1.4" />
      <path d="M54 12 h7 v5 h-7 z" fill="#fff" stroke="#222" strokeWidth="0.8" />
      <path d="M54 12 h3.5 v2.5 h-3.5 z M57.5 14.5 h3.5 v2.5 h-3.5 z" fill="#222" />
    </svg>
  );
}
