import { useState } from 'react';
import { PET_ITEMS } from '../../functions/shared/market.js';
import { FULL, STUFFED, overfeeds } from '../../functions/shared/pets.js';
import { useV4 } from '../controls.js';
import { confirmDialog } from './Dialogs.jsx';
import { fatScale, fills } from '../petFat.js';
import { useMarket } from '../market.js';
import { Coins } from './Coins.jsx';
import { coinStyled } from '../coinFormat.js';
import { Meter } from './Pet.jsx';
import { PetWithGear } from './PetGear.jsx';
import { PhotoPet, photoPetOf } from './PetPhoto.jsx';
import ServerButton from './ServerButton.jsx';
import { FatBox, FatNote, FatView, feedFat, slimFat, useFatLevel } from './city/fat.jsx';
import { Icon } from './shell/icons.jsx';
import { showXpFrom } from '../petXp.js';
import { feedXp } from '../../functions/shared/petxp.js';
import { teamDay } from '../../functions/shared/coins.js';
import { personId } from '../data/diff.js';

// The day (teamDay) a buy came back with "all the XP it can get from this
// today": the cards stop promising "+N XP" until tomorrow. Kept on this
// device, per person (someone else signing in here has their own XP; the
// day's XP count itself lives on the server).
const xpFullKey = (name) => `pet-feed-xp-full:${personId(name || '')}`;
const readXpFull = (name) => {
  try {
    return localStorage.getItem(xpFullKey(name)) || '';
  } catch {
    return '';
  }
};

// Pet items: food and fun for your pets, bought with coins on the server
// (functions/market.js, the 'buy' call; the rules are in shared/pets.js).
// The same list is on the Pets shelf and in Pet City's food shop. Since 3.10
// it also has the extra helping: free, on this device only, it makes a full
// pet rounder on your screen (src/petFat.js) and never touches the server.
// 3.12: each item also gives the pet some XP (up to a daily cap; the server
// decides, shared/petxp.js), shown as "+N XP" after buying.

// A pet drawn the way it is everywhere (the photo when it stands in for the
// drawing), at any size: for the big view.
export function drawOwnPet(market, entry, lead) {
  const { pet, st } = entry;
  return (size) => {
    const drawn = <PetWithGear species={pet.species} mood={st.mood} stage={st.stage} size={size} gear={pet.gear} chubby={st.chubby} />;
    const asPet = photoPetOf(market, market?.me, pet, lead);
    return asPet ? <PhotoPet photo={asPet} size={size} fallback={drawn} /> : drawn;
  };
}

// list: your pets ({ pet, st }, lead first). buy(item, extra, done) and busy
// come from the market page (or the food shop's own copy of it).
export function PetItems({ list, balance, buy, busy, onToast, preview = false, bars = false }) {
  const market = useMarket();
  const four = useV4();
  const [careFor, setCareFor] = useState(null);
  const [big, setBig] = useState(false);
  // Read on every draw, for whoever is signed in, against today's date: a
  // new day (or another person) gets the "+N XP" back at its next draw.
  const [, setXpNoted] = useState('');
  const xpDone = readXpFull(market?.me) === teamDay(Date.now());
  // After a buy: remember when today's feeding XP is used up.
  const noteXp = (r) => {
    if (!r?.xpCapped) return;
    const d = teamDay(Date.now());
    try {
      localStorage.setItem(xpFullKey(market?.me), d);
    } catch {}
    setXpNoted(d);
  };
  const target = list.find((e) => e.pet.adoptedAt === careFor) || list[0];
  const level = useFatLevel(target?.pet.adoptedAt, true);
  if (!target) return null;
  const { pet, st } = target;
  const lead = target === list[0];
  const draw = drawOwnPet(market, target, lead);
  const full = st.food >= FULL;
  // One more helping, on this device only. The big view opens the first
  // time the pet gets bigger than the screen.
  const extra = () => {
    const was = fatScale(level);
    const now = fatScale(feedFat(pet.adoptedAt));
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (fills(now, 140, vw, vh) && !fills(was, 140, vw, vh)) setBig(true);
    else onToast?.(`${pet.name} ate the extra helping. Only you can see the difference.`);
  };
  // The extra helping: in the food shop it comes first (it's the fun part there).
  const extraBox = (
    <div className="fat-extra">
      <div className="fat-extra-text">
        <b>Extra helping</b>
        <span className="muted small">
          {full
            ? `Free, and only on your screen: ${pet.name} gets rounder each time, as big as you like. Nobody else sees it, and it doesn’t change food, fun or coins.`
            : `When ${pet.name} is full, you can give extra helpings here. They’re free and only change how ${pet.name} looks on your screen.`}
        </span>
      </div>
      <button className="btn small" disabled={!full} onClick={extra}>
        <Icon name="food" size={16} /> Give one
      </button>
    </div>
  );
  const fatNote = <FatNote name={pet.name} level={level} onSee={() => setBig(true)} onSlim={() => slimFat(pet.adoptedAt)} />;
  return (
    <>
      {list.length > 1 && (
        <div className="segmented pf-for" role="radiogroup" aria-label="Buy for">
          {list.map((e) => (
            <button
              key={e.pet.adoptedAt}
              role="radio"
              aria-checked={target.pet.adoptedAt === e.pet.adoptedAt}
              className={`plain-seg${target.pet.adoptedAt === e.pet.adoptedAt ? ' on' : ''}`}
              onClick={() => setCareFor(e.pet.adoptedAt)}
            >
              For {e.pet.name}
            </button>
          ))}
        </div>
      )}
      {/* 4.0, on the Pets shelf: the pet and its bars right over its food, so you see what a snack did. */}
      {bars && (
        <div className="pi-now">
          <span className="pi-now-pet">
            <FatBox level={level} size={64} max={1.15}>
              {draw(64)}
            </FatBox>
          </span>
          <div className="pi-now-bars">
            <b>{pet.name}</b>
            <Meter label="Food" value={st.food} />
            <Meter label="Fun" value={st.fun} />
          </div>
        </div>
      )}
      {preview && (
        <div className="fs-preview">
          <span className="fs-preview-pet">
            <FatBox level={level} size={96} max={1.3}>
              {draw(96)}
            </FatBox>
          </span>
          <span className="fs-preview-text">
            <b>{pet.name}</b>
            <span className="muted small">
              Food <span className="mono">{Math.round(st.food)}</span> · Fun <span className="mono">{Math.round(st.fun)}</span>
            </span>
          </span>
        </div>
      )}
      {preview && extraBox}
      {preview && fatNote}
      <ul className={`mk-grid${bars ? ' pi-grid' : ''}`}>
        {PET_ITEMS.map((it, i) => {
          // 3.13: always buyable. Food for a full pet goes past 100 (shared/pets.js
          // careAfter) and makes it rounder on this device too, like an extra helping.
          const overfed = overfeeds(it, st.food, st.fun);
          // Before 4.0 (the 3.12 rule): a full pet is full, and food on a
          // full pet only goes through Feed anyway (the server says the same).
          const isFull = !four && overfed;
          // A toy or park trip when fun is already full: it would change
          // nothing, so it isn't sold (the server refuses it too, before any
          // coins move: shared/pets.js funFull).
          const funMaxed = four && !(it.food > 0) && it.fun > 0 && st.fun >= FULL;
          const item = `pet:${it.id}`;
          return (
            <li key={it.id} className="mk-card" data-tour={i === 0 && !preview ? 'pet-food' : undefined}>
              <div className="mk-card-top">
                <b>{it.name}</b>
                <span className="mk-price">
                  <Coins n={it.price} size={15} />
                </span>
              </div>
              <p className="muted small">
                {it.desc} {[it.food && `+${it.food} food`, it.fun && `+${it.fun} fun`, !xpDone && feedXp(it.id) && `+${feedXp(it.id)} XP`].filter(Boolean).join(', ')}
              </p>
              <ServerButton
                className="btn small mk-buy"
                disabled={!market.coinsOn || isFull || funMaxed || it.price > balance || !!busy}
                onClick={() =>
                  buy(item, { born: pet.adoptedAt }, (r) => {
                    if (four && overfed && it.food > 0) {
                      // Fed when already full: one more round level on this device too.
                      feedFat(pet.adoptedAt);
                      onToast?.(`${pet.name} ate it all. Look at that belly!`);
                    } else onToast?.(`${pet.name} loved the ${it.name.toLowerCase()}.`);
                    showXpFrom(r, pet.name);
                    noteXp(r);
                  })
                }
              >
                {isFull ? `${pet.name} is full` : funMaxed ? 'Fun is full' : it.price > balance ? 'Not enough coins' : busy === item ? 'Buying…' : 'Buy'}
              </ServerButton>
              {four && overfed && it.food > 0 && <p className="muted tiny mk-overfeed">Already full: {pet.name} gets rounder for a few days.</p>}
              {funMaxed && <p className="muted tiny mk-overfeed">{pet.name}’s fun is already full. Save your coins for when it’s bored.</p>}
              {/* Before 4.0: food on a full pet makes it chubby for a few days, if you say so. */}
              {isFull && it.food > 0 && st.food < STUFFED - 5 && (
                <ServerButton
                  className="link-btn small"
                  disabled={!market.coinsOn || it.price > balance || !!busy}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: `Feed ${pet.name} anyway?`,
                      body: `${pet.name} is already full. It’ll eat it and get chubby for a few days, until it runs back down. It still costs ${coinStyled(it.price)} coins.`,
                      okLabel: 'Feed anyway',
                    });
                    if (ok)
                      buy(item, { born: pet.adoptedAt, extra: true }, (r) => {
                        // Fed when already full: one more round level on this device too.
                        feedFat(pet.adoptedAt);
                        onToast?.(`${pet.name} ate it all. Look at that belly!`);
                        showXpFrom(r, pet.name);
                        noteXp(r);
                      });
                  }}
                >
                  Feed anyway
                </ServerButton>
              )}
            </li>
          );
        })}
      </ul>
      {!preview && extraBox}
      {!preview && fatNote}
      {big && <FatView name={pet.name} born={pet.adoptedAt} draw={draw} onClose={() => setBig(false)} />}
    </>
  );
}
