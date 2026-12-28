// The market and pets in the app: what the Market page, Today, profiles and
// chat read (perks, purchases, pets, tournaments, chat extras running now),
// and one way to call the server (functions/market.js; demo mode runs the
// same checks in demoStore.js). Nothing here decides what anything costs or
// pays: the server does.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { teamDay } from '../functions/shared/coins.js';
import { activeExtras, listedTournaments } from '../functions/shared/market.js';
import { eventGearItem, giftOpen, mergePetDocs, petState, petsIn, petsInOrder } from '../functions/shared/pets.js';
import { earnedIds, shownEvents, unseenIds } from '../functions/shared/events.js';
import { celebrate } from './motion.js';
import { showXp } from './petXp.js';
import { noteFor } from './connection.js';
import { usePetPhotos } from './petPhotos.js';
import { usePetDeath } from './petDeath.js';
import { recordFor } from '../functions/shared/battles.js';

export const MarketContext = createContext(null);
export const useMarket = () => useContext(MarketContext);

const readNum = (key) => {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
};
const saveNum = (key, n) => {
  try {
    localStorage.setItem(key, String(n));
  } catch {
    /* storage unavailable */
  }
};

// shifts: under current names. balanceOf(name): coins from the app's wallet
// (only demo mode uses it; the server reads balances itself).
// inactive: the Set of inactive names (a sleeping pet can't die);
// coinsOffForTeam: Jackson coins are off for the team: nobody can buy pet items, so every pet sleeps.
export function useMarketData(store, { actor, rename, renames, shifts, balanceOf, coinsOn, photosOn = true, inactive = null, coinsOffForTeam = false, onToast, onBalance }) {
  const [perks, setPerks] = useState([]);
  const [rawPurchases, setPurchases] = useState([]);
  const [rawPets, setPets] = useState([]);
  const [rawTournaments, setTournaments] = useState([]);
  const [rawGifts, setGifts] = useState([]);
  const [rawEvents, setEvents] = useState([]);
  const [rawUnlocks, setUnlocks] = useState([]);
  useEffect(() => store.subscribePerks?.(setPerks), [store]);
  useEffect(() => store.subscribePurchases?.(setPurchases), [store]);
  useEffect(() => store.subscribePets?.(setPets), [store]);
  useEffect(() => store.subscribeTournaments?.(setTournaments), [store]);
  useEffect(() => store.subscribePetGifts?.(actor.name, setGifts), [store, actor.name]);
  useEffect(() => store.subscribePetEvents?.(setEvents), [store]);
  useEffect(() => store.subscribePetUnlocks?.(setUnlocks), [store]);
  // Pet battle records (petBattles: one small doc per person, written by the server).
  const [battleDocs, setBattleDocs] = useState([]);
  useEffect(() => store.subscribePetBattles?.(setBattleDocs), [store]);
  // A minute clock: needs run down and chat extras run out while you watch.
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    const t = setInterval(() => setMinute(Math.floor(Date.now() / 60000)), 60000);
    return () => clearInterval(t);
  }, []);
  const now = minute * 60000;

  // Everything under people's current names (docs keep the name they were made with).
  const purchases = useMemo(() => rawPurchases.map((p) => ({ ...p, person: rename(p.person || '') })), [rawPurchases, rename]);
  // One doc per person; pets kept under two of their names (the server joins
  // them, functions/petsUnite.js) show together until it has.
  const pets = useMemo(() => {
    const by = new Map();
    for (const p of rawPets) {
      const n = rename(p.person || '');
      if (!n) continue;
      const list = by.get(n) || [];
      // Their current name's doc first, the same one the server keeps.
      if (p.person === n) list.unshift(p);
      else list.push(p);
      by.set(n, list);
    }
    return new Map([...by].map(([n, list]) => [n, { ...(list.length > 1 || !petsInOrder(list[0]) ? mergePetDocs(n, list) : list[0]), person: n }]));
  }, [rawPets, rename]);
  const tournaments = useMemo(
    () =>
      // Deleted ones (3.2.7) stay on the server for the record, off every list.
      listedTournaments(rawTournaments)
        .map((t) => ({
          ...t,
          players: Object.fromEntries(Object.entries(t.players || {}).map(([n, p]) => [rename(n), p])),
          winners: (t.winners || []).map(rename),
        }))
        .sort((a, b) => (a.status === b.status ? a.endsAt - b.endsAt : a.status === 'open' ? -1 : 1)),
    [rawTournaments, rename],
  );
  const extras = useMemo(() => activeExtras(purchases, now, (n) => n), [purchases, now]);
  const petOf = useCallback(
    (name) => {
      const pet = pets.get(name);
      return pet ? { pet, st: petState(pet, { shifts, now }) } : null;
    },
    [pets, shifts, now],
  );

  // All of a person's pets (the first, then a baby or a gift), each with its
  // own level; `born` tells them apart (the server's `pet` and `buy` take it).
  const petsOf = useCallback(
    (name) => {
      const doc = pets.get(name);
      return doc ? petsIn(doc).map((pet) => ({ pet, st: petState(pet, { shifts, now }) })) : [];
    },
    [pets, shifts, now],
  );
  // Offers to give a pet away that are still open (they last a week).
  const gifts = useMemo(() => {
    const open = rawGifts.filter((g) => giftOpen(g, now)).map((g) => ({ ...g, from: rename(g.from), to: rename(g.to) }));
    return { incoming: open.filter((g) => g.to === actor.name), outgoing: open.filter((g) => g.from === actor.name) };
  }, [rawGifts, now, rename, actor.name]);

  const toast = useRef(onToast);
  toast.current = onToast;
  // Team events (shared/events.js): the ones to show now, and the event gear
  // you have earned (under your current name; a rename keeps it).
  const events = useMemo(() => shownEvents(rawEvents, now), [rawEvents, now]);
  const unlocks = useMemo(() => {
    const mine = rawUnlocks.filter((u) => rename(u.person || '') === actor.name);
    const doc = { gear: Object.assign({}, ...mine.map((u) => u.gear || {})), seen: Object.assign({}, ...mine.map((u) => u.seen || {})) };
    return { earned: earnedIds(doc), unseen: unseenIds(doc), doc };
  }, [rawUnlocks, rename, actor.name]);

  // The server does the sums (hours come from the shift records, never from
  // here): ask it to refresh on opening, now and then, when the app comes
  // back to the front and when one of your shifts ends.
  const lastAsk = useRef(0);
  const ask = useCallback(
    (force = false) => {
      if (actor.preview || !store.petEvent) return;
      const t = Date.now();
      if (!force && t - lastAsk.current < 30000) return;
      lastAsk.current = t;
      Promise.resolve(store.petEvent({ action: 'refresh' }, actor)).catch(() => {});
    },
    [store, actor],
  );
  useEffect(() => {
    ask(true);
    const every = setInterval(() => ask(), 5 * 60000);
    const back = () => document.visibilityState === 'visible' && ask();
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(every);
      document.removeEventListener('visibilitychange', back);
    };
  }, [ask]);
  const myShifts = shifts.filter((x) => x.person === actor.name && x.end).length;
  useEffect(() => {
    if (myShifts) ask();
  }, [myShifts, ask]);

  // You earned event gear since this device last told you: one celebration,
  // once per reward (the server remembers which ones you have seen).
  const told = useRef(new Set());
  const unseenKey = unlocks.unseen.join();
  useEffect(() => {
    const fresh = unlocks.unseen.filter((id) => !told.current.has(id));
    if (!fresh.length || actor.preview) return;
    fresh.forEach((id) => told.current.add(id));
    const names = fresh.map((id) => eventGearItem(id)?.name).filter(Boolean);
    celebrate();
    toast.current?.(`You earned the ${names.join(' and the ')} in ${eventGearItem(fresh[0])?.earn || 'a team event'}. Dress a pet in it: Market, Pets, Style.`);
    for (const id of fresh) Promise.resolve(store.petEvent?.({ action: 'seen', gear: id }, actor)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unseenKey]);

  // One of your pets grew a level since this device last saw it: a celebration.
  const minePets = petsOf(actor.name);
  const levelKey = minePets.map((e) => `${e.pet.adoptedAt}:${e.st.level}`).join();
  useEffect(() => {
    if (!levelKey || actor.preview) return;
    const grew = [];
    for (const { pet, st } of minePets) {
      const key = `pet-level-${pet.adoptedAt}`;
      const seen = readNum(key);
      if (seen && st.level > seen) grew.push(`${pet.name} grew to level ${st.level}!`);
      if (st.level !== seen) saveNum(key, st.level);
    }
    if (grew.length) {
      // At the top of the screen (above a game or the food shop). A short wait
      // so the "+N XP" that caused it (it comes with the server's answer,
      // which can land after the new level) shows first.
      setTimeout(() => {
        celebrate();
        showXp(`🎉 ${grew.join(' ')}`);
      }, 700);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelKey]);

  const balanceRef = useRef(balanceOf);
  balanceRef.current = balanceOf;
  // The server's balance after a buy, for the app to check its own against.
  const onBalanceRef = useRef(onBalance);
  onBalanceRef.current = onBalance;
  // A buy's key: the same when the same buy is sent again (a double tap, or a
  // retry after it didn't go through), so the server charges it once.
  const buyKey = useRef({ sig: '', key: '' });
  const run = useCallback(
    async (fn, data0) => {
      let data = data0;
      if (fn === 'buy' && data0?.item && !data0.action) {
        const sig = JSON.stringify(data0);
        if (buyKey.current.sig !== sig) buyKey.current = { sig, key: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}` };
        data = { ...data0, key: buyKey.current.key };
      }
      try {
        const r = await store.market(fn, data, actor, { balanceOf: (n) => balanceRef.current(n), coinsOff: !coinsOn });
        if (data !== data0 && r?.ok) buyKey.current = { sig: '', key: '' };
        onBalanceRef.current?.(r?.balance);
        return r;
      } catch (e) {
        // failed: no answer came back (offline, a dropped call), so it can be tried again.
        return { note: noteFor(e, 'That didn’t go through'), failed: true };
      }
    },
    [store, actor, coinsOn],
  );

  // Team events: ask the server (it answers { ok } or { note }).
  const petEvent = useCallback(
    async (req) => {
      try {
        return await store.petEvent(req, actor);
      } catch (e) {
        return { note: noteFor(e, 'That didn’t go through') };
      }
    },
    [store, actor],
  );

  // Photos of real pets beside their drawn ones (petPhotos.js).
  const photos = usePetPhotos(store, { actor, rename, renames, on: photosOn, run });

  // Pets that died, respects, and asking to turn pet death off (petDeath.js).
  const death = usePetDeath(store, { actor, rename, renames, run, inactive, coinsOffForTeam, now });

  // The pet games' team boards (functions/petgames.js): read only while the
  // games are open, so the listener isn't on all the time.
  const watchGames = useCallback((cb) => store.subscribePetGames?.(cb) || (() => {}), [store]);

  // A day you walked around Pet City, for the owner's Usage page: once a day
  // from each device (cityVisits, the way labTouches notes the tasks you open).
  const visited = useRef('');
  const visitCity = useCallback(() => {
    const day = teamDay(Date.now());
    if (actor.preview || visited.current === `${day} ${actor.name}`) return;
    visited.current = `${day} ${actor.name}`;
    store.addCityVisit?.(day, actor.name);
  }, [store, actor]);

  // A pet's battle record ({ w, l, d } or null), by its owner and when it came to them.
  const battleRecord = useCallback((owner, born) => recordFor(battleDocs, owner, born, rename), [battleDocs, rename]);

  // Perks: team management writes them directly (the rules check who).
  const savePerk = useCallback((id, data) => store.savePerk(id, data, actor), [store, actor]);
  const deletePerk = useCallback((id) => store.deletePerk(id), [store]);

  return useMemo(
    () => ({ perks, purchases, pets, tournaments, extras, petOf, petsOf, gifts, run, now, coinsOn, savePerk, deletePerk, events, allEvents: rawEvents, unlocks, askEvents: ask, petEvent, photos, death, watchGames, visitCity, battleDocs, battleRecord, me: actor.name, rename }),
    [perks, purchases, pets, tournaments, extras, petOf, petsOf, gifts, run, now, coinsOn, savePerk, deletePerk, events, rawEvents, unlocks, ask, petEvent, photos, death, watchGames, visitCity, battleDocs, battleRecord, actor.name, rename],
  );
}
