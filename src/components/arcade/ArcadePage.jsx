import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WhenHeard, WhenSure } from '../Waiting.jsx';
import { Avatar, DisplayName, usePeople } from '../common.jsx';
import { Icon } from '../shell/icons.jsx';
import { useControls } from '../../controls.js';
import { useMarket } from '../../market.js';
import { renameMessage } from '../../people.js';
import { relTime } from '../../util.js';
import { CoinNum } from '../CoinNum.jsx';
import { openGame } from '../games/launch.js';
import { PetGamesHost } from '../petgames/PetGamesCard.jsx';
import { CatchArt, DefenseArt, DrumsArt, HopArt, JamArt, PadsArt, PuttArt, RallyArt, RunArt, StackArt } from '../petgames/GameArt.jsx';
import { TourneyForm } from '../chat/Tourney.jsx';
import { EmpireBoardEditor } from '../chat/EmpireBoard.jsx';
import { QUICK_REACTIONS } from '../chat/Message.jsx';
import {
  GAME_BY_ID,
  GAMES,
  isCatCup,
  liveNow,
  PET_GAMES,
  PET_SHARE,
  petBests,
  recentOf,
  rememberSheet,
  resultOf,
  sheetFor,
  SHELVES,
  splitWaiting,
  tourneysOf,
  waitingOn,
  withLast,
} from '../../../functions/shared/arcadeHome.js';
import { ECONOMY as ACTS } from '../../../functions/shared/casino.js';
import { LABEL as GAME_LABEL } from '../../../functions/shared/arcade.js';
import { isBot } from '../../../functions/shared/empire.js';
import { BEAT_NAMES } from '../../../functions/shared/beatGames.js';
import { coinsText } from '../../../functions/shared/coinText.js';
import { weeklyPlaces } from '../../../functions/shared/coins.js';
import { boardPlaces } from '../../coinStats.js';
import { GameArt, ArcadeMark } from './art.jsx';
import StartSheet from './StartSheet.jsx';
import ShareSheet from './ShareSheet.jsx';
import ArcadeGame from './ArcadeGame.jsx';
import { ArcadeMode } from './arcadeMode.js';
import { freshMsg, useNotedCards } from '../chat/liveGames.js';
import { reveals, useRevealTick } from '../chat/useReveals.js';
import { BegSheet, CoinTiles, DailySheet, RobSheet, WorkSheet } from './CoinActs.jsx';
import './play.css';
import './arcade.css';
import { PageTitle } from '../shell/ConnectionPill.jsx';


const first = (n) => (n === 'Trotbot' ? 'Trotbot' : String(n || '').split(' ')[0]);
const PET_ART = { hop: HopArt, rally: RallyArt, jam: JamArt, stack: StackArt, catch: CatchArt, putt: PuttArt, defense: DefenseArt, run: RunArt, pads: PadsArt, drums: DrumsArt };
const PET_NAMES = { hop: 'Pet Hop', rally: 'Pet Rally', jam: 'Pet Jam', stack: 'Pet Stack', catch: 'Pet Catch', putt: 'Pet Putt', defense: 'Pet Defense', ...BEAT_NAMES };
const WHY = {
  invite: 'wants to play',
  place: 'Place your ships',
  pick: 'Pick your move',
  play: 'Your turn to play',
  turn: 'Your move',
};
// How many waiting games show before "Show all".
const WAITING_SHOWN = 5;
const gameName = (id) => GAME_BY_ID[id]?.name || GAME_LABEL[id] || id;
const leftText = (until) => {
  const ms = until - Date.now();
  if (!(ms > 0)) return '';
  const min = Math.ceil(ms / 60000);
  return min < 60 ? `${min} min left` : `${Math.round(min / 60)} h left`;
};
const betOf = (c) => Number(c?.game?.bet ?? c?.bet) || 0;
// The other player on a card (for "who" in a row).
const otherOf = (m, me) => {
  const g = m.cmd?.game || {};
  const all = [g.a, g.b, ...(g.crew || []), ...(g.seats || []).map((x) => x?.name)].filter(Boolean);
  return all.find((n) => n !== me && !isBot(n)) || all.find((n) => n !== me) || m.by || '';
};

function Section({ title, note, children, className = '', tour, action }) {
  return (
    <section className={`arc-sec ${className}`} data-tour={tour} aria-label={title}>
      <div className="arc-sec-head">
        <h2>{title}</h2>
        {note && <span className="arc-sec-note">{note}</span>}
        <span className="grow" />
        {action}
      </div>
      {children}
    </section>
  );
}

// A row's reactions: the ones there (tap to add or take back yours), and a few quick ones.
function Reactions({ m, me, uid, onReact }) {
  const [open, setOpen] = useState(false);
  const list = Object.entries(m.reactions || {}).filter(([, who]) => who && Object.keys(who).length);
  return (
    <span className="arc-reacts">
      {list.map(([e, who]) => {
        const mine = !!who[uid];
        return (
          <button type="button" key={e} className={`arc-react${mine ? ' on' : ''}`} aria-pressed={mine} onClick={() => onReact(m, e, !mine)} aria-label={`${e} ${Object.keys(who).length}`}>
            {e} <span className="mono">{Object.keys(who).length}</span>
          </button>
        );
      })}
      {open ? (
        QUICK_REACTIONS.slice(0, 5).map((e) => (
          <button
            type="button"
            key={e}
            className="arc-react quick"
            onClick={() => {
              onReact(m, e, !m.reactions?.[e]?.[uid]);
              setOpen(false);
            }}
            aria-label={`React ${e}`}
          >
            {e}
          </button>
        ))
      ) : (
        <button type="button" className="arc-react add" onClick={() => setOpen(true)} aria-label="React">
          <Icon name="smilePlus" size={16} />
        </button>
      )}
    </span>
  );
}

// What the last start sheet was set to (shared/arcadeHome.js rememberSheet),
// on this device, for each person who uses it.
const lastKey = (me) => `ftc-arcade-last:${me}`;
const readLast = (me) => {
  try {
    return JSON.parse(localStorage.getItem(lastKey(me)) || 'null') || {};
  } catch {
    return {};
  }
};
const saveLast = (me, last) => {
  try {
    localStorage.setItem(lastKey(me), JSON.stringify(last));
  } catch {
    /* storage unavailable: sheets just start fresh */
  }
};

// The Arcade (4.0): its own place for games and coins instead of the #arcade
// channel. Everything here is the same games and the same server calls as
// before (shared/arcadeHome.js has the lists and checks); only the way in and
// the look are new. The Lounge (#arcade's talk) is a tab on a phone and a
// side panel on wider screens (Workspace renders it and passes it in).
export default function ArcadePage({
  actor,
  api,
  roster,
  isManager,
  wide,
  msgs: chatMsgs,
  live: liveMsgs,
  lounge,
  loungeUnread = 0,
  onLoungeShown,
  ask,
  balance,
  limit,
  gameLeft,
  gameCap,
  myBank,
  banks,
  onShift,
  coinsOn,
  jackpot,
  week,
  board,
  places,
  onCoins,
  onPerson,
  onToast,
  onOpenConv,
  onShifts,
}) {
  const me = actor.name;
  const controls = useControls();
  const market = useMarket();
  const rename = usePeople()?.rename;
  const [tab, setTab] = useState('home');
  const [sheet, setSheet] = useState(null);
  const [gameId, setGameId] = useState(null);
  const [share, setShare] = useState(null);
  const [act, setAct] = useState(null); // a coin action's sheet: { game, watchId }
  const actOpen = useRef(false);
  actOpen.current = !!act;
  const [petOpen, setPetOpen] = useState(null);
  const [tourneyForm, setTourneyForm] = useState(false);
  const [empireEdit, setEmpireEdit] = useState(false);
  const [pending, setPending] = useState(null); // { id, at }: a coin command's card, for its toast
  const homeRef = useRef(null);
  const loungeShown = wide || tab === 'lounge';
  useEffect(() => {
    onLoungeShown?.(loungeShown);
    return () => onLoungeShown?.(false);
  }, [loungeShown, onLoungeShown]);

  // #arcade's newest page plus every game still going, newest last, with
  // everyone's current names. A move's answer can be ahead of both (the game
  // on screen shows it at once), so every list here and the game's end panel
  // read the newest copy too: a finished game used to have no end screen, and
  // stay in the waiting list, until the chat's copy caught up.
  const noted = useNotedCards();
  const msgs = useMemo(() => {
    const by = new Map();
    for (const m of [...(liveMsgs || []), ...(chatMsgs || [])]) by.set(m.id, freshMsg(m));
    const out = [...by.values()].sort((a, b) => (a.at || 0) - (b.at || 0));
    return rename ? out.map((m) => renameMessage(m, rename)) : out;
  }, [chatMsgs, liveMsgs, rename, noted]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map(msgs.map((m) => [m.id, m])), [msgs]);
  // Teammates' games, and your own against Trotbot (the Continue row).
  const { team: waiting, solo } = useMemo(() => splitWaiting(waitingOn(msgs, me), me), [msgs, me]);
  const [allWaiting, setAllWaiting] = useState(false);
  const liveList = useMemo(() => liveNow(msgs, me), [msgs, me]);
  const tourneys = useMemo(() => tourneysOf(msgs).slice(0, 4), [msgs]);
  // A result still being played out (src/reveals.js) isn't in Recent yet, nor its big win post.
  const shownNow = useRevealTick();
  const recent = useMemo(() => {
    const out = new Set(msgs.filter((m) => reveals.waits(m)).map((m) => m.id));
    return recentOf(out.size ? msgs.filter((m) => !out.has(String(m.id).replace(/^bigwin-/, ''))) : msgs, me, 15);
  }, [msgs, me, shownNow]); // eslint-disable-line react-hooks/exhaustive-deps
  // A game opened full screen that isn't in the lists yet (a share's Join).
  const [extra, setExtra] = useState(null);
  useEffect(() => {
    if (!gameId || byId.has(gameId)) return undefined;
    return api.subscribeMessage('arcade', gameId, (x) => x && setExtra(x));
  }, [api, gameId, byId]);
  const extraNow = extra && extra.id === gameId ? freshMsg(extra) : null;
  const shownGame = gameId ? byId.get(gameId) || (extraNow && rename ? renameMessage(extraNow, rename) : extraNow) : null;

  // My pets (a pet battle's "Your pet") and my pet game bests (to share).
  const myPets = useMemo(() => (market?.petsOf ? market.petsOf(me).map((e) => ({ born: e.pet.born, name: e.pet.name })) : []), [market, me]);
  const [petDoc, setPetDoc] = useState(null);
  useEffect(() => market?.watchGames?.((docs) => setPetDoc(docs.find((d) => d.person === me) || null)), [market, me]);
  const bests = useMemo(() => petBests(petDoc).filter((b) => b.mode === 'normal' || b.mode === 'infinite'), [petDoc]);

  // Asked from outside: a typed command's sheet, a notification, a share's button.
  const seen = useRef(0);
  const wantNotify = useRef(false);
  useEffect(() => {
    if (!ask || ask.n === seen.current) return;
    seen.current = ask.n;
    if (ask.tab) setTab(ask.tab === 'lounge' && wide ? 'home' : ask.tab);
    if (ask.sheet) setSheet(typeof ask.sheet === 'string' ? sheetFor(ask.sheet, '', roster) : ask.sheet);
    if (ask.game || ask.tourney) setGameId(ask.game || ask.tourney);
    if (ask.pet) setPetOpen({ game: ask.pet, from: 'arcade' });
    if (ask.week) onCoins('week');
    if (ask.tourneys) setTimeout(() => homeRef.current?.querySelector('[data-tour="tournaments"]')?.scrollIntoView({ block: 'start' }), 50);
    // A coin command typed anywhere: its sheet shows the result (the toast
    // without a card id, or with coins off).
    if (ask.ran && ask.id && coinsOn && ACTS.includes(ask.ran)) setAct({ game: ask.ran, watchId: ask.id, n: ask.n });
    else if (ask.ran) setPending({ id: ask.id || '', at: Date.now(), game: ask.ran });
    wantNotify.current = !!ask.notify;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);
  // From a notification: the newest game a teammate has waiting on you opens, once the
  // lists are in. Nothing waiting: the Lounge if it has something new.
  useEffect(() => {
    if (!wantNotify.current) return;
    if (waiting.length) {
      wantNotify.current = false;
      setGameId(waiting[0].m.id);
    } else if (msgs.length) {
      wantNotify.current = false;
      if (loungeUnread > 0 && !wide) setTab('lounge');
    }
  }, [waiting, msgs.length, loungeUnread, wide]);
  // A coin command's toast, once its card is here.
  useEffect(() => {
    if (!pending) return undefined;
    const m = pending.id ? byId.get(pending.id) : null;
    if (m) {
      const r = resultOf(m, me);
      onToast(r ? `You ${r.line}` : 'Done.');
      setPending(null);
      return undefined;
    }
    const t = setTimeout(() => {
      onToast('Done. It’s in Recent.');
      setPending(null);
    }, 6000);
    return () => clearTimeout(t);
  }, [pending, byId, me, onToast]);

  // The coin actions' sheets (CoinActs.jsx) send the same command the
  // buttons did and show the answer themselves. Closed before it came: the
  // answer is a toast, as before.
  const runAct = async (game, args = []) => {
    const r = await api.play({ action: 'run', game, args, conv: 'arcade' });
    if (!actOpen.current) {
      if (r?.note) onToast([r.note.title, r.note.body].filter(Boolean).join(' '));
      else setPending({ id: r?.id || '', at: Date.now(), game });
    }
    return r;
  };
  const watchCard = useCallback((id, cb) => api.subscribeMessage('arcade', id, cb), [api]);
  const cardOf = (id) => byId.get(id) || null;
  // A tile's sheet opens on who you last played with, and Trotbot's level.
  const openSheet = (game) => setSheet(withLast(sheetFor(game, '', roster), readLast(me), roster));
  const openAct = (game) => setAct({ game, watchId: '', n: Date.now() });
  const leaveAct = (id) => setPending({ id, at: Date.now() });
  const startGame = async (s, args, launch) => {
    if (launch) {
      saveLast(me, rememberSheet(readLast(me), s));
      setSheet(null);
      openGame(launch);
      return { opened: true };
    }
    const r = await api.play({ action: 'run', game: s.game, args, conv: 'arcade' });
    // Tickets bought: the sheet says so (its note is news, about the chat's card).
    if (r?.ok && (s.game === 'lottery' || s.game === 'jackpot')) return { bought: r.ticket || {} };
    if (r?.note) return r;
    saveLast(me, rememberSheet(readLast(me), s));
    setSheet(null);
    if (r?.id) setGameId(r.id);
    else onToast('Done.');
    return r;
  };
  const doShare = async ({ conv, note }) => {
    const r = await api.arcadeShare({ ...share.req, conv, note });
    if (r?.note) return r;
    const place = places.find((p) => p.key === conv);
    setShare(null);
    onToast(r?.already ? `Already shared to ${place?.label || 'there'}.` : `Shared to ${place?.label || 'the Lounge'}.`, {
      label: 'See it',
      run: () => {
        if (conv !== 'arcade') return onOpenConv(conv);
        setGameId(null);
        if (!wide) setTab('lounge');
      },
    });
    return r;
  };
  const askShare = useCallback((what) => setShare({ req: { kind: what.kind, id: what.id, game: what.game, mode: what.mode }, title: what.title, line: what.line }), []);
  const react = (m, emoji, on) => api.react('arcade', m.id, emoji, on);
  const shelfOn = (shelf) => (shelf === 'casino' ? coinsOn : true);
  const gameOn = (x) => (!x.feature || controls.isOn(x.feature)) && (x.bet !== 'required' && x.bet !== 'tickets' ? true : coinsOn) && (x.id !== 'jackpot' || !!jackpot);
  const cup = tourneys.find(isCatCup);
  // Your place this week, if you have one (somebody who's down doesn't).
  const myWeek = week?.rows ? weeklyPlaces(week.rows)[week.rows.findIndex((r) => r.name === me)] : null;

  const header = (
    <header className="arc-head">
      <div className="arc-brand">
        <ArcadeMark size={30} />
        <PageTitle>Arcade</PageTitle>
      </div>
      {coinsOn && (
        <div className="arc-stats">
          <div className="arc-stat">
            <span className="arc-stat-label">Your coins</span>
            <b className="arc-coin-text">
              <WhenHeard of={['?Shifts', '?Coins', '?MyCoins', '?Bank']} wait="–">
                <CoinNum n={balance} max={12} />
              </WhenHeard>
            </b>
          </div>
          <div className="arc-stat">
            <span className="arc-stat-label">Game coins left today</span>
            <b>
              <WhenHeard of="?Bank" wait="–">{gameLeft}</WhenHeard> <span className="arc-stat-of">of {gameCap}</span>
            </b>
          </div>
        </div>
      )}
      {coinsOn && <CoinTiles myBank={myBank} onShift={onShift} onOpen={(game) => openAct(game)} />}
    </header>
  );

  // Only when something is: an empty card pushed the games further down.
  const waitingSec = waiting.length > 0 && (
    <Section
      title="Waiting on you"
      note={String(waiting.length)}
      className="arc-waiting"
      action={
        waiting.length > WAITING_SHOWN && (
          <button type="button" className="btn arc-btn small" aria-expanded={allWaiting} onClick={() => setAllWaiting(!allWaiting)}>
            {allWaiting ? 'Show less' : `Show all ${waiting.length}`}
          </button>
        )
      }
    >
      <ul className="arc-rows">
        {(allWaiting ? waiting : waiting.slice(0, WAITING_SHOWN)).map(({ m, why, until }) => {
          const who = why === 'invite' ? m.cmd.game?.a || m.by : otherOf(m, me);
          const bet = betOf(m.cmd);
          return (
            <li key={m.id} className={`arc-row why-${why}`}>
              <span className="arc-row-art">
                <GameArt id={m.cmd.name} size={34} />
              </span>
              <span className="arc-row-text">
                <b>
                  {why === 'invite' ? `${first(who)} ${WHY.invite}` : WHY[why]} · {gameName(m.cmd.name)}
                </b>
                <span className="arc-row-meta">
                  {why !== 'invite' && who ? `with ${first(who)} · ` : ''}
                  {bet ? `Bet ${coinsText(bet)}` : 'No bet'}
                  {until ? ` · ${leftText(until)}` : ''}
                </span>
              </span>
              <button type="button" className="btn primary arc-row-go" onClick={() => setGameId(m.id)}>
                Play
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );

  // Your own unfinished games: one row, one button a game (its newest).
  const continueSec = solo.length > 0 && (
    <Section title="Continue" className="arc-continue">
      <ul className="arc-go-on">
        {solo.map(({ game, m, n }) => (
          <li key={game}>
            <button type="button" className="btn arc-btn arc-go-on-btn" onClick={() => setGameId(m.id)} aria-label={`Continue ${gameName(game)}${n > 1 ? `, the newest of ${n}` : ''}`}>
              <GameArt id={game} size={26} />
              {gameName(game)}
              {n > 1 && <span className="arc-go-on-n mono">{n}</span>}
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );

  const liveSec = liveList.length > 0 && (
    <Section title="Live now" className="arc-live">
      <ul className="arc-rows">
        {liveList.slice(0, 6).map(({ m, kind }) => {
          const g = m.cmd.game || {};
          const starter = g.a || (g.crew || [])[0] || m.by;
          return (
            <li key={m.id} className="arc-row">
              <span className="arc-row-art">
                <GameArt id={m.cmd.name} size={34} />
              </span>
              <span className="arc-row-text">
                <b>{gameName(m.cmd.name)}</b>
                <span className="arc-row-meta">
                  {kind === 'mine' ? 'Yours, waiting on the others' : `Started by ${first(starter)}`}
                  {betOf(m.cmd) ? ` · Bet ${coinsText(betOf(m.cmd))}` : ''}
                </span>
              </span>
              <button type="button" className={`btn arc-row-go${kind === 'join' ? ' primary' : ''}`} onClick={() => setGameId(m.id)}>
                {kind === 'join' ? 'Join' : kind === 'mine' ? 'Open' : 'Watch'}
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );

  const cards = (
    <div className="arc-cards">
      {/* Two columns side by side, each as tall as its own cards (in rows, the
          short casino board was stretched to a big empty box beside the jackpot). */}
      <div className="arc-col">
        {jackpot && (
          <div className="arc-card arc-card-jackpot">
            {/* The booth (JackpotStrip in the Arcade's look) has the card's one title. */}
            <ArcadeMode.Provider value={true}>{jackpot}</ArcadeMode.Provider>
          </div>
        )}
        {coinsOn && week && (
          <div className="arc-card arc-card-week">
            <h3 className="arc-card-title">This week’s casino board</h3>
            {week.strip}
            {myWeek && (
              <button type="button" className="btn arc-btn small" onClick={() => askShare({ kind: 'week', title: 'your place', line: `You’re #${myWeek} this week.` })}>
                <Icon name="share" size={16} /> Share my place
              </button>
            )}
          </div>
        )}
      </div>
      <div className="arc-col">
        {coinsOn && board && (
          <div className="arc-card arc-card-board">
            <div className="arc-card-head">
              <h3 className="arc-card-title">Coin leaderboard</h3>
              <button type="button" className="btn arc-btn small" onClick={() => onCoins('board')}>
                See all
              </button>
            </div>
            {board.rows ? (
              <ol className="arc-board">
                {board.rows.slice(0, 5).map((r, i) => (
                  <li key={r.name} className={r.name === me ? 'me' : ''}>
                    <span className="arc-board-n mono">{boardPlaces(board.rows)[i]}</span>
                    <Avatar name={r.name} size={24} />
                    <DisplayName name={r.name} className="grow arc-board-name" />
                    <CoinNum n={r.coins} max={8} className="arc-coin-text mono" />
                  </li>
                ))}
              </ol>
            ) : (
              <button type="button" className="btn arc-btn" onClick={board.load}>
                Show the top 5
              </button>
            )}
          </div>
        )}
        <div className="arc-card arc-card-tourney" data-tour="tournaments">
          <div className="arc-card-head">
            <h3 className="arc-card-title">Tournaments</h3>
            {isManager && (
              <button type="button" className="btn arc-btn small" onClick={() => setTourneyForm(!tourneyForm)} aria-expanded={tourneyForm}>
                {tourneyForm ? 'Close' : 'Start one'}
              </button>
            )}
          </div>
          {tourneys.length ? (
            <ul className="arc-rows tight">
              {tourneys.map((m) => {
                const t = m.cmd.game || {};
                const cupNow = isCatCup(m);
                return (
                  <li key={m.id} className="arc-row" data-tour={cupNow ? 'cat-cup' : undefined}>
                    <span className="arc-row-art">
                      <GameArt id={cupNow ? 'cup' : 'chess'} size={30} />
                    </span>
                    <span className="arc-row-text">
                      <b>{cupNow ? 'Cat Cup' : t.name || 'Tournament'}</b>
                      <span className="arc-row-meta">
                        {t.status === 'signup' ? 'Sign-up is open' : t.status === 'done' ? `${first(t.winner)} won` : 'The bracket is on'}
                        {t.game && !cupNow ? ` · ${gameName(t.game)}` : ''}
                      </span>
                    </span>
                    <button type="button" className={`btn arc-row-go${t.status === 'signup' ? ' primary' : ''}`} onClick={() => setGameId(m.id)}>
                      {t.status === 'signup' ? 'Sign up' : 'Bracket'}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="arc-quiet"><WhenSure of={['?Channel', '?LiveGames']}>No tournaments right now. {isManager ? 'Start one for the team.' : 'Team management starts them.'}</WhenSure></p>
          )}
          {tourneyForm && isManager && (
            <div className="arc-tourney-form">
              <TourneyForm
                coinsOn={coinsOn}
                create={async (t) => {
                  const r = await api.play({ action: 'tourney', op: 'create', t, conv: 'arcade' });
                  if (!r?.note) setTourneyForm(false);
                  return r;
                }}
              />
              <button type="button" className="btn arc-btn small" onClick={() => setEmpireEdit(true)}>
                Edit the Parts Empire board
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const shelves = SHELVES.filter(([id]) => shelfOn(id)).map(([id, title]) => {
    const list = GAMES.filter((x) => x.shelf === id && gameOn(x));
    if (id === 'pets') {
      const battle = GAME_BY_ID.battle && gameOn(GAME_BY_ID.battle);
      return (
        <Section key={id} title={title} className={`arc-shelf shelf-${id}`} tour="arcade-pets">
          <div className="arc-tiles">
            {battle && (
              <button type="button" className="arc-tile shelf-pets" onClick={() => openSheet('battle')}>
                <span className="arc-tile-art">
                  <GameArt id="battle" />
                </span>
                <b>Pet battle</b>
                <span className="arc-tile-line">{GAME_BY_ID.battle.line}</span>
              </button>
            )}
            {controls.isOn('petBattles') && (
              <button type="button" className="arc-tile shelf-pets" disabled={!cup} onClick={() => cup && setGameId(cup.id)}>
                <span className="arc-tile-art">
                  <GameArt id="cup" />
                </span>
                <b>Cat Cup</b>
                <span className="arc-tile-line">{cup ? (cup.cmd.game?.status === 'signup' ? 'Sign-up is open.' : 'See the bracket.') : <WhenSure of={['?Channel', '?LiveGames']}>No Cat Cup right now.</WhenSure>}</span>
              </button>
            )}
            {myPets.length > 0 &&
              PET_GAMES.map((g) => {
                // Each pet game's own picture; the games themselves keep their own look.
                const Art = PET_ART[g];
                return (
                  <button type="button" key={g} className="arc-tile shelf-pets small arc-petgame" onClick={() => setPetOpen({ game: g, from: 'arcade' })}>
                    <span className="arc-tile-art">{Art ? <Art size={56} /> : <GameArt id="pets" size={36} />}</span>
                    <b>{PET_NAMES[g] || g}</b>
                    <span className="arc-petgame-go" aria-hidden="true">
                      <Icon name="play" size={14} /> Play
                    </span>
                  </button>
                );
              })}
          </div>
          {myPets.length > 0 ? (
            <div className="arc-pet-foot">
              <button type="button" className="btn arc-btn small" onClick={() => setPetOpen({})}>
                Pet game boards
              </button>
              <span className="arc-quiet">Pet games give your pet XP, never coins.</span>
            </div>
          ) : (
            <p className="arc-quiet"><WhenSure of="?Pets">Adopt a pet in the Market to play the pet games.</WhenSure></p>
          )}
          {bests.length > 0 && (
            <ul className="arc-rows tight arc-bests" aria-label="Your pet game bests">
              {bests.slice(0, 6).map((b) => (
                <li key={`${b.game}-${b.mode}`} className="arc-row">
                  <span className="arc-row-text">
                    <b>
                      {PET_SHARE[b.game]}
                      {b.mode !== 'normal' ? ` (${b.mode})` : ''}
                    </b>
                    <span className="arc-row-meta">Your best: {b.text}</span>
                  </span>
                  <button type="button" className="btn arc-row-go" onClick={() => askShare({ kind: 'pet', game: b.game, mode: b.mode, title: 'your best', line: `${PET_SHARE[b.game]}: ${b.text}` })}>
                    <Icon name="share" size={16} /> Share
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      );
    }
    if (!list.length) return null;
    return (
      <Section key={id} title={title} className={`arc-shelf shelf-${id}`} tour={id === 'board' ? 'board-games' : `arcade-${id}`}>
        <div className="arc-tiles">
          {list.map(({ id: game, name, line }) => (
            <button type="button" key={game} className={`arc-tile shelf-${id}`} onClick={() => openSheet(game)} data-tour={`game-${game}`}>
              <span className="arc-tile-art">
                <GameArt id={game} />
              </span>
              <b>{name}</b>
              <span className="arc-tile-line">{line}</span>
            </button>
          ))}
        </div>
      </Section>
    );
  });

  const recentSec = (
    <Section title="Recent" className="arc-recent">
      {recent.length ? (
        <ul className="arc-rows">
          {recent.map(({ m, kind, r }) => {
            const c = m.cmd || {};
            const who = kind === 'result' ? r.who : m.by;
            const line = kind === 'share' ? c.line : kind === 'result' ? `${first(r.who)} ${r.line}` : m.text || c.line || '';
            return (
              <li key={m.id} className={`arc-row arc-recent-row kind-${kind}${r?.win ? ' won' : ''}`}>
                <span className="arc-row-art">{kind === 'result' ? <GameArt id={r.game} size={30} /> : <Avatar name={who === 'Trotbot' ? 'Trotbot' : who} size={30} />}</span>
                <span className="arc-row-text">
                  <button type="button" className="arc-recent-open" onClick={() => (kind === 'result' ? setGameId(m.id) : kind === 'share' && c.ref && byId.has(c.ref) ? setGameId(c.ref) : null)}>
                    <b>{line}</b>
                  </button>
                  {c.note && <span className="arc-row-note">“{c.note}”</span>}
                  <span className="arc-row-meta">
                    {kind === 'share' ? `Shared by ${first(m.by)} · ` : ''}
                    {relTime(m.at)}
                  </span>
                  <Reactions m={m} me={me} uid={actor.uid} onReact={react} />
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="arc-quiet"><WhenSure of={['?Channel', '?LiveGames']}>Nothing yet. Play something!</WhenSure></p>
      )}
    </Section>
  );

  const home = (
    <div className="arc-home" ref={homeRef}>
      {header}
      {waitingSec}
      {continueSec}
      {liveSec}
      {cards}
      <div className="arc-shelves">{shelves}</div>
      {recentSec}
    </div>
  );

  return (
    <main className={`content arc arc-page${wide ? ' wide' : ''}`} data-tour="arcade-home">
      {!wide && (
        <div className="arc-tabs">
          {/* The shared tab style (shell.css), in the arcade's colors. */}
          <div className="seg arc-seg" role="tablist" aria-label="Arcade">
            <button type="button" role="tab" aria-selected={tab === 'home'} className={`arc-tab${tab === 'home' ? ' on' : ''}`} onClick={() => setTab('home')}>
              Games
              {waiting.length > 0 && <span className="arc-tab-count">{waiting.length}</span>}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'lounge'} className={`arc-tab${tab === 'lounge' ? ' on' : ''}`} onClick={() => setTab('lounge')} data-tour="arcade-lounge">
              Lounge
              {loungeUnread > 0 && <span className="arc-tab-count">{loungeUnread > 99 ? '99+' : loungeUnread}</span>}
            </button>
          </div>
        </div>
      )}
      {(wide || tab === 'home') && home}
      {loungeShown && (
        <aside className="arc-lounge" aria-label="Lounge" data-tour={wide ? 'arcade-lounge' : undefined}>
          {lounge}
        </aside>
      )}
      {sheet && (
        <StartSheet
          key={`${sheet.game}-${sheet.person}-${sheet.bet}`}
          init={sheet}
          me={me}
          roster={roster}
          balance={balance}
          limit={limit}
          coinsOn={coinsOn}
          pets={myPets}
          onStart={startGame}
          onClose={() => setSheet(null)}
        />
      )}
      {gameId && (
        <ArcadeGame
          m={shownGame}
          me={me}
          roster={roster}
          api={api}
          manager={isManager}
          onPerson={onPerson}
          onBack={() => setGameId(null)}
          onShare={askShare}
          onRematch={(s) => {
            setGameId(null);
            setSheet(s);
          }}
        />
      )}
      {share && <ShareSheet what={share} places={places} onShare={doShare} onClose={() => setShare(null)} />}
      {act &&
        (() => {
          const Sheet = { daily: DailySheet, work: WorkSheet, beg: BegSheet, rob: RobSheet }[act.game];
          return Sheet ? (
            <Sheet
              key={`${act.game}-${act.n}`}
              roster={roster}
              me={me}
              myBank={myBank}
              onShift={onShift}
              run={runAct}
              cardOf={cardOf}
              watch={watchCard}
              watchId={act.watchId}
              onLeave={leaveAct}
              onShifts={() => {
                setAct(null);
                onShifts?.();
              }}
              onClose={() => setAct(null)}
            />
          ) : null;
        })()}
      <PetGamesHost actor={actor} open={petOpen} onClose={() => setPetOpen(null)} />
      {empireEdit && <EmpireBoardEditor api={api} onClose={() => setEmpireEdit(false)} />}
    </main>
  );
}
