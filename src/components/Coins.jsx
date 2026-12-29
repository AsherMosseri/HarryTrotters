import './you.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { ceilingNote, earnBalance, leaderboard, overCeiling, overMax, perHourOf, scaledPay, teamDay, teamMidnight, wallet as walletOf } from '../coins.js';
import { useControls } from '../controls.js';
import { mondayOf } from '../milestones.js';
import { relTime, useEscape } from '../util.js';
import { Avatar, CloseIcon, Overlay, PlainName } from './common.jsx';
import { Icon } from './shell/icons.jsx';
import { CompareWithServer, EveryoneCoins, ReverseButton, ReversedTag, StaleBanner, useReverse } from './CoinsEveryone.jsx';
import { MyReports } from './Disputes.jsx';
import { LoansPanel } from './Loans.jsx';
import { CoinNum, useCoinFormat } from './CoinNum.jsx';
import { coinStyled } from '../coinFormat.js';
import { boardPlaces } from '../coinStats.js';
import { BuddyLocksAdmin, CoinStats } from './CoinStats.jsx';
import { SeasonHall, WeeklyBoard, lastSeason } from './CoinSeason.jsx';
import { Coin } from './Coin.jsx';

// A Jackson coin: a little gold coin with a J (Coin.jsx).
export { Coin };
// The number follows Appearance → Coin numbers (coinFormat.js); `exact`
// always writes it in full with commas (what was just sent or paid). A number
// longer than max characters (16 by default: a huge balance with commas runs
// off a row) is written short, with the exact one on hover.
export const Coins = ({ n, size, exact = false, max = 16 }) => (
  <span className="jcoins">
    <Coin size={size} />
    {exact ? coinStyled(n) : <CoinNum n={n} max={max} />}
  </span>
);

// 4.0: the tabs stay under the title while the page scrolls.
const TabBar = ({ four, children }) => (four ? <div className="coins4-tabbar">{children}</div> : children);

const WHO = (n) => n.split(' ')[0];
// The exact day and time of a history line (casino lines come in quick runs).
const whenAt = (at) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function CoinsDialog({ actor, wallet, roster, ranked = roster, data, cfg, seasons = [], onGift, onMarket, onClose, isManager = false, onCheck, stale, onRefresh, disputes = [], initialTab = 'wallet', onAdjust, onFix, loans = null, loanFocus = null, onToast, everyone = true, buddy = null, goals = null }) {
  useEscape(onClose);
  const f = useCoinFormat();
  // The viewer's coin rules (controls.js): before 4.0, pay grows with your
  // balance and the ceiling is a googol.
  const { rules, rulesFor, v4: four } = useControls();
  // What one task and one lab hour pay you now. With 4.0 it's the same for
  // everyone; before it, the bigger of the normal pay and a share of your
  // lowest balance in the last day.
  const pay = useMemo(() => {
    if (!rules.scale) return { task: cfg.perTask, hour: perHourOf(cfg) };
    const low = earnBalance(wallet.history, Date.now());
    return { task: scaledPay('task', cfg.perTask, low, rules), hour: scaledPay('hours', perHourOf(cfg), low, rules) };
  }, [wallet, cfg, rules]);
  // 'week': the leaderboard's This week (from #arcade's board strip).
  const [tab, setTab] = useState(initialTab === 'week' ? 'board' : initialTab);
  // Loans switched off (no tab): back to the wallet.
  useEffect(() => {
    if ((tab === 'loans' && !loans) || (tab === 'bank' && !loans?.owner)) setTab('wallet');
  }, [tab, loans]);
  // A loan from a notification: the bank's side of one is on the bank's page (4.0).
  useEffect(() => {
    if (!four || tab !== 'loans' || !loanFocus || !loans?.owner) return;
    if (loans.list.some((l) => l.id === loanFocus && l.bank && loans.roleOf(l) === 'lender')) setTab('bank');
  }, [four, tab, loanFocus, loans]);
  // The owner can reverse a line of their own history (CoinsEveryone.jsx useReverse).
  const rev = useReverse(actor.name, wallet.history, onAdjust, onFix);
  // Opened again from a notification while it's already open.
  useEffect(() => {
    setTab(initialTab === 'week' ? 'board' : initialTab);
    if (initialTab === 'week') setKind('week');
  }, [initialTab]);
  const [range, setRange] = useState('week');
  // Two boards: what everyone has now (matches balances and /leaderboard),
  // and what they earned by working (tasks, lab hours, grants). ranked: the
  // roster without inactive members (functions/shared/activity.js).
  const [kind, setKind] = useState(initialTab === 'week' ? 'week' : 'coins');
  // No weekly board without 4.0.
  useEffect(() => {
    if (kind === 'week' && !rules.v4) setKind('coins');
  }, [kind, rules.v4]);
  // The last finished season's hall of fame (CoinSeason.jsx), when there's been a reset.
  const hall = useMemo(() => lastSeason(seasons), [seasons]);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(null);
  const [sending, setSending] = useState(false);
  const giftKey = useRef({ sig: '', key: '' });
  const [sendError, setSendError] = useState('');
  // The team's Monday (New York), the same week everywhere.
  const monday = teamMidnight(mondayOf(teamDay(Date.now())));
  const board = useMemo(
    () =>
      kind === 'coins'
        ? ranked
            .map((name) => ({ name, coins: walletOf(name, data).balance }))
            .sort((a, b) => b.coins - a.coins)
        : leaderboard(ranked, data, range === 'week' ? monday : 0),
    [kind, ranked, data, range, monday],
  );
  const places = useMemo(() => boardPlaces(board, { earned: kind === 'earned' }), [board, kind]);
  // 4.0: team management's own screens (the You menu's Admin rows), and
  // sending, are pages of this pop-up with their own title, not tabs.
  const page = !four ? '' : tab === 'bank' && loans?.owner ? 'Bank loans' : tab === 'everyone' && isManager && onCheck ? 'Everyone’s coins' : tab === 'send' ? 'Send coins' : tab === 'reports' ? 'Your reports' : '';
  // The gold card scrolls away with the page; the title bar has the balance then.
  const cardRef = useRef(null);
  const [slim, setSlim] = useState(false);
  const cardOn = four && !page;
  useEffect(() => {
    const el = cardRef.current;
    if (!cardOn || !el || typeof IntersectionObserver !== 'function') {
      setSlim(false);
      return undefined;
    }
    const io = new IntersectionObserver(([e]) => setSlim(!e.isIntersecting), { root: el.closest('.dialog'), rootMargin: '-64px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [cardOn]);
  // Another page of the pop-up starts at its top.
  useEffect(() => {
    if (four) cardRef.current?.closest('.dialog')?.scrollTo?.({ top: 0 });
  }, [four, page]);
  const n = Math.floor(Number(amount));
  // The most a gift can be: what the person it goes to can hold (their rules).
  const toRules = to ? rulesFor(to) : rules;
  const canSend = to && n > 0 && n <= wallet.balance && n <= toRules.max && !sending;
  const others = roster.filter((x) => x !== actor.name);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className={`dialog coins-dialog${four ? ' coins4' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Jackson coins">
          <div className="panel-head">
            {(page === 'Send coins' || page === 'Your reports') && (
              <button className="icon-btn coins4-back" onClick={() => setTab(tab === 'reports' ? 'stats' : 'wallet')} aria-label="Back to Jackson coins">
                <Icon name="chevron" size={18} />
              </button>
            )}
            <h2>
              {page || (
                <>
                  <Coin size={22} /> Jackson coins
                </>
              )}
            </h2>
            <span className="spacer" />
            {slim && !page && (
              <span className="coins4-slim" aria-hidden="true">
                <Coins n={wallet.balance} size={18} max={9} />
              </span>
            )}
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {!page && <div className="coins-balance" ref={cardRef}>
            <span className="muted small">Your balance</span>
            <b>
              {/* Up to 13 characters (9,999,999,999,999): a bigger balance is written short. */}
              <Coins n={wallet.balance} size={30} max={13} />
            </b>
            <span className="muted small">
              {f.n(pay.task)} for each task you finish (up to {cfg.tasksPerDay} a day) · {f.n(pay.hour)} an hour at the lab, paid per 15 minutes
            </span>
            {four ? (
              <span className="coins4-acts">
                <button className="btn primary" onClick={() => setTab('send')}>
                  Send coins
                </button>
                {onMarket && (
                  <button className="btn coins-market" onClick={onMarket}>
                    <Icon name="market" size={16} /> Market
                  </button>
                )}
              </span>
            ) : onMarket && (
              <button className="btn small coins-market" onClick={onMarket}>
                <Icon name="market" size={16} /> Market
              </button>
            )}
          </div>}
          {!page && <TabBar four={four}><div className="segmented coins-tabs chip-scroll" role="tablist">
            {[
              ['wallet', 'History'],
              // 4.0: the goals have their own tab; sending is a button on the card.
              ...(four && goals ? [['goals', 'Goals']] : []),
              // The numbers (and graphs) from your history, and the gambling buddy (CoinStats.jsx).
              [
                'stats',
                <>
                  Stats{buddy?.waiting?.length > 0 && <span className="tab-dot" aria-label="(needs you)" />}
                </>,
              ],
              ...(four ? [] : [['send', 'Send']]),
              // Borrowing and lending (Loans.jsx), while coins are on.
              ...(loans
                ? [
                    [
                      'loans',
                      <>
                        Loans{(loans.myTurn.some((l) => !(four && loans.owner && l.bank)) || loans.lock) && <span className="tab-dot" aria-label="(needs you)" />}
                      </>,
                    ],
                  ]
                : []),
              ['board', 'Leaderboard'],
              // Team management sees everyone's coins.
              ...(isManager && onCheck && !four ? [['everyone', 'Everyone']] : []),
              // Casino results you reported, and what team management decided.
              // (4.0: a row in Stats opens them.)
              ...(disputes.length && !four ? [['reports', 'Reports']] : []),
            ].map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={`plain-seg${tab === id ? ' on' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div></TabBar>}
          <StaleBanner stale={stale} onRefresh={onRefresh} />
          {/* Locked by a gambling buddy: said on every tab, plainly. */}
          {buddy?.mine?.state === 'on' && tab !== 'stats' && (
            <button className="cs-lock-banner" onClick={() => setTab('stats')}>
              <Icon name="lock" size={15} />
              <span className="grow">Gambling is locked by your buddy, {buddy.mine.buddy.split(' ')[0]}.</span>
              <span className="muted small">Stats</span>
            </button>
          )}
          <div className="coins-body">
            {/* everyone: everyone's coins have loaded (only yours load until this screen opens). */}
            {tab === 'everyone' &&
              isManager &&
              onCheck &&
              (everyone ? <EveryoneCoins roster={roster} data={data} cfg={cfg} onCheck={onCheck} onAdjust={onAdjust} onFix={onFix} /> : <p className="empty">Loading everyone’s coins…</p>)}
            {tab === 'stats' && <CoinStats wallet={wallet} buddy={buddy} roster={roster} me={actor.name} reports={four ? disputes.length : 0} onReports={() => setTab('reports')} />}
            {tab === 'everyone' && isManager && onCheck && buddy?.isOwner && <BuddyLocksAdmin locks={buddy.all} call={buddy.call} />}
            {tab === (four ? 'goals' : 'wallet') && goals}
            {tab === 'wallet' &&
              (wallet.history.length ? (
                <ul className="coins-history">
                  {wallet.history.map((x, i) => (
                    <li
                      key={`${x.kind}-${x.at}-${i}`}
                      className={`${x.held ? 'held' : ''}${rev.isReversed(x) ? ' is-reversed' : ''}`}
                    >
                      <span className="coins-icon" aria-hidden="true">
                        {x.icon}
                      </span>
                      <span className="grow">
                        <span className="coins-label">
                          {f.label(x.label)} <ReversedTag rev={rev} x={x} />
                        </span>
                        <span className="muted tiny">
                          {/* 4.0: once it's days ago, the date is said once. */}
                          {(!four || Date.now() - x.at < 86400000) && <>{relTime(x.at)} · </>}
                          <span className="mono">{whenAt(x.at)}</span>
                          {x.capped ? ` · counted ${cfg.dayCap} h max a day` : ''}
                          {x.note ? ` · ${x.note}` : ''}
                        </span>
                      </span>
                      <CoinNum as="b" signed max={16} n={x.amount} className={x.amount < 0 ? 'coins-minus' : x.amount > 0 ? 'coins-plus' : 'muted'} />
                      {onAdjust && (
                        <span className="cv-rev-slot">
                          <ReverseButton rev={rev} x={x} />
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted"><WhenSure of={['?MyCoins', '?Coins']}>Nothing yet. Finish a task someone gave you, or clock in at the lab.</WhenSure></p>
              ))}
            {/* 4.0: a developer's check, only under Everyone's coins. */}
            {tab === 'wallet' && onCheck && !four && <CompareWithServer name={actor.name} mine={wallet} onCheck={onCheck} />}

            {tab === 'send' &&
              (sent ? (
                <div className="coins-sent">
                  <div className="ad-pop coins-sent-ic" aria-hidden="true">
                    ✓
                  </div>
                  <h3>
                    Sent <Coins n={sent.amount} exact /> to {WHO(sent.to)}
                  </h3>
                  <button
                    className="btn"
                    onClick={() => {
                      setSent(null);
                      setAmount('');
                      setNote('');
                    }}
                  >
                    Send more
                  </button>
                </div>
              ) : (
                <div className="fields coins-send">
                  <label className="field-label">To</label>
                  <select className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Send to">
                    <option value="">Pick a teammate…</option>
                    {others.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                  <label className="field-label">Coins</label>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={wallet.balance}
                    value={amount}
                    placeholder={`Up to ${f.n(wallet.balance)}`}
                    onChange={(e) => setAmount(e.target.value)}
                    aria-label="How many coins"
                  />
                  <label className="field-label">Note</label>
                  <input
                    className="input"
                    maxLength={140}
                    value={note}
                    placeholder="Thanks for the help!"
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <span />
                  <div className="row gap">
                    {n > wallet.balance ? (
                      <span className="danger small">You only have {f.exact(wallet.balance)}.</span>
                    ) : n > toRules.max ? (
                      <span className="danger small">{overMax(toRules)}</span>
                    ) : (
                      sendError && <span className="danger small">{sendError}</span>
                    )}
                    <span className="spacer" />
                    <button
                      className="btn primary"
                      disabled={!canSend}
                      onClick={async () => {
                        setSending(true);
                        setSendError('');
                        // The same key when the same gift is sent again (a retry after
                        // it didn't go through), so the server sends it once.
                        const sig = `${to}|${n}|${note.trim()}`;
                        if (giftKey.current.sig !== sig) giftKey.current = { sig, key: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}` };
                        const r = await onGift({ to, amount: n, note: note.trim(), key: giftKey.current.key });
                        setSending(false);
                        if (r?.ok) giftKey.current = { sig: '', key: '' };
                        if (r?.ok) setSent({ to, amount: n });
                        else setSendError(r?.note ? [r.note.title, r.note.body].filter(Boolean).join(' ') : 'That didn’t go through.');
                      }}
                    >
                      Send
                    </button>
                  </div>
                </div>
              ))}

            {tab === 'reports' && <MyReports list={disputes} />}
            {tab === 'loans' && loans && <LoansPanel loans={loans} actor={actor} roster={roster} focus={loanFocus} onToast={onToast} part={four ? 'mine' : ''} />}
            {page === 'Bank loans' && <LoansPanel loans={loans} actor={actor} roster={roster} focus={loanFocus} onToast={onToast} part="bank" />}

            {tab === 'board' && (
              <>
                <div className="segmented coins-range">
                  {[
                    ['coins', 'Most coins'],
                    ['earned', 'Earned by working'],
                    // The weekly casino board came with 4.0.
                    ...(rules.v4 ? [['week', 'Casino this week']] : []),
                    ...(hall ? [['hall', `Season ${hall.n}`]] : []),
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      className={`plain-seg${kind === id ? ' on' : ''}`}
                      aria-pressed={kind === id}
                      onClick={() => setKind(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {kind === 'earned' && (
                  <div className="segmented coins-range">
                    {[
                      ['week', 'This week'],
                      ['season', 'This season'],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        className={`plain-seg${range === id ? ' on' : ''}`}
                        aria-pressed={range === id}
                        onClick={() => setRange(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {kind === 'week' && rules.v4 ? (
                  <WeeklyBoard bank={data.bank} cfg={cfg} me={actor.name} />
                ) : kind === 'hall' && hall ? (
                  <SeasonHall season={hall} me={actor.name} />
                ) : everyone ? (
                  <ol className="coins-board">
                    {board.map((r, i) => (
                      <li key={r.name} className={r.name === actor.name ? 'me' : ''}>
                        <span className={`coins-rank${places[i] && i < 3 ? ` top top-${i + 1}` : ''}`}>{places[i]}</span>
                        <Avatar name={r.name} size={28} />
                        <span className="grow">
                          <PlainName name={r.name} />
                        </span>
                        <Coins n={r.coins} />
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="empty">Loading everyone’s coins…</p>
                )}
                <p className="muted tiny">
                  {kind === 'coins'
                    ? `Everyone’s balance right now: everything earned, won, given, and spent${cfg.season ? ` since Season ${cfg.season.n} started` : ''}.`
                    : kind === 'earned'
                      ? 'Only coins earned by working: finished tasks, hours at the lab, and bonuses from team management. Casino, /daily, gifts, and spending don’t count.'
                      : kind === 'week'
                        ? 'Casino and arcade wins minus losses since Monday. It starts again every Monday.'
                        : 'Saved when the season ended. It never changes.'}
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}

// Asher's coin controls (a tab on the Ads page).
export function CoinsAdmin({ cfg, setCfg, roster, balances, onGrant, ledger, onUndo }) {
  const f = useCoinFormat();
  // Each person's ceiling follows their coin rules (a googol before 4.0).
  const { rulesFor, v4: four } = useControls();
  const [who, setWho] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const num = (v) => Math.max(0, Math.floor(Number(v) || 0));
  // Nobody goes over their ceiling (1,000,000, or a googol before 4.0): a
  // grant, or undoing a take-away, that would put them over isn't written.
  // '' when it's fine.
  const overNote = (to, amount) => {
    if (!overCeiling(balances[to] ?? 0, amount, rulesFor(to))) return '';
    const c = ceilingNote(to, undefined, rulesFor(to));
    return `${c.error} ${c.body}`;
  };
  // At least 1 (the ledger won't take a free purchase).
  const setPrice = (k, v) => setCfg({ ...cfg, prices: { ...cfg.prices, [k]: Math.max(1, num(v)) } });
  const grants = ledger.filter((x) => x.type === 'grant').sort((a, b) => b.at - a.at);
  const n = Math.trunc(Number(amount));
  const field = (label, value, onChange, hint) => (
    <div className="ads-row">
      <div className="ads-row-text">
        <b>{label}</b>
        {hint && <span className="muted small">{hint}</span>}
      </div>
      <input
        className="input coins-num"
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      />
    </div>
  );
  return (
    <>
      <h4>Earning</h4>
      {field('Coins per task', cfg.perTask, (v) => setCfg({ ...cfg, perTask: num(v) }), 'Tasks assigned to them, created by someone else.')}
      {field(
        'Coins per 15 minutes at the lab',
        cfg.perQuarter,
        (v) => setCfg({ ...cfg, perQuarter: num(v) }),
        `Paid for each full 15 minutes of a day’s lab time: ${f.n(perHourOf(cfg))} an hour.`,
      )}
      {field('Most hours counted a day', cfg.dayCap, (v) => setCfg({ ...cfg, dayCap: Math.max(1, num(v)) }))}
      {field(
        'Most tasks paid a day',
        cfg.tasksPerDay,
        (v) => setCfg({ ...cfg, tasksPerDay: num(v) }),
        'Tasks finished after that, the same day, show in history at 0.',
      )}
      <h4>Prices</h4>
      {field('Remove ads for 1 hour', cfg.prices.hour, (v) => setPrice('hour', v))}
      {field('Remove ads for the rest of today', cfg.prices.today, (v) => setPrice('today', v))}
      {field('Remove ads for a week', cfg.prices.week, (v) => setPrice('week', v))}
      {field('Skip a full-screen ad', cfg.prices.skip, (v) => setPrice('skip', v))}
      <h4>Bet limits</h4>
      {field(
        'Most of your coins on one bet (%)',
        cfg.bets.pct,
        (v) => setCfg({ ...cfg, bets: { ...cfg.bets, pct: Math.min(100, Math.max(1, num(v))) } }),
        'Every game with a bet: casino, arcade, chess, battles, heist and lottery.',
      )}
      {field('Smallest limit', cfg.bets.min, (v) => setCfg({ ...cfg, bets: { ...cfg.bets, min: Math.max(1, num(v)) } }), 'Someone with few coins can still bet this much.')}
      {field('Biggest bet', cfg.bets.max, (v) => setCfg({ ...cfg, bets: { ...cfg.bets, max: Math.max(1, num(v)) } }), 'Nobody bets more than this at once.')}
      <h4>Weekly casino board</h4>
      <div className="ads-row">
        <div className="ads-row-text">
          <b>Prize for the week’s winner</b>
          <span className="muted small">Shown on the board and in Monday’s #arcade post. Leave empty for no prize.</span>
        </div>
        <input
          className="input grow"
          maxLength={120}
          value={cfg.weekly.prize}
          placeholder="Pick the lab music for a week"
          onChange={(e) => setCfg({ ...cfg, weekly: { ...cfg.weekly, prize: e.target.value } })}
          aria-label="Prize for the week’s winner"
        />
      </div>
      {field(
        'Coin prize',
        cfg.weekly.coins,
        (v) => setCfg({ ...cfg, weekly: { ...cfg.weekly, coins: Math.min(1000, num(v)) } }),
        'Paid once to the winner on Monday (up to 1,000). 0 for none.',
      )}
      {four && (
        <>
          <h4>Daily jackpot</h4>
          {field(
            'Ticket price',
            cfg.jackpot.price,
            (v) => setCfg({ ...cfg, jackpot: { ...cfg.jackpot, price: Math.min(100, Math.max(1, num(v))) } }),
            'Coins for one ticket (1 to 100). Every ticket goes into the pot drawn at 6 PM.',
          )}
          {field(
            'Tickets a person can buy a day',
            cfg.jackpot.perDay,
            (v) => setCfg({ ...cfg, jackpot: { ...cfg.jackpot, perDay: Math.min(100, Math.max(1, num(v))) } }),
            '1 to 100.',
          )}
        </>
      )}
      <p className="muted small">Earning, prices, limits and the prize save with Save. Giving coins happens right away.</p>
      <h4>Give or take coins</h4>
      <div className="row gap wrap coins-grant">
        <select className="input" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who">
          <option value="">Who…</option>
          {roster.map((x) => (
            <option key={x} value={x}>
              {x} ({f.n(balances[x] ?? 0)})
            </option>
          ))}
        </select>
        <input
          className="input coins-num"
          type="number"
          value={amount}
          placeholder="+50 or -20"
          onChange={(e) => setAmount(e.target.value)}
          aria-label="Coins"
        />
        <input
          className="input grow"
          maxLength={140}
          value={note}
          placeholder="Why (they’ll see this)"
          onChange={(e) => setNote(e.target.value)}
          aria-label="Why"
        />
        <button
          className="btn primary"
          disabled={!who || !n || !(Math.abs(n) <= rulesFor(who).max)}
          onClick={() => {
            const over = overNote(who, n);
            setMsg(over);
            if (over) return;
            onGrant({ to: who, amount: n, note: note.trim() });
            setAmount('');
            setNote('');
          }}
        >
          {n < 0 ? 'Take' : 'Give'}
        </button>
      </div>
      {msg && <p className="muted small">{msg}</p>}
      {grants.length > 0 && (
        <ul className="coins-history">
          {grants.slice(0, 20).map((g) => (
            <li key={g.id}>
              <span className={`coins-icon${g.amount >= 0 ? '' : ' minus'}`}>{g.amount >= 0 ? '+' : '−'}</span>
              <span className="grow">
                <span className="coins-label">
                  {g.to}
                  {g.note ? `: ${g.note}` : ''}
                </span>
                <span className="muted tiny">{relTime(g.at)}</span>
              </span>
              <CoinNum as="b" signed max={16} n={g.amount} className={g.amount < 0 ? 'coins-minus' : 'coins-plus'} />
              <button
                className="link-btn small"
                onClick={() => {
                  const over = overNote(g.to, -g.amount);
                  setMsg(over);
                  if (!over) onUndo(g);
                }}
              >
                Undo
              </button>
            </li>
          ))}
        </ul>
      )}
      <h4>Balances</h4>
      <ul className="coins-board">
        {[...roster]
          .sort((a, b) => (balances[b] ?? 0) - (balances[a] ?? 0))
          .map((x) => (
            <li key={x}>
              <Avatar name={x} size={24} />
              <span className="grow">
                <PlainName name={x} />
              </span>
              <Coins n={balances[x] ?? 0} />
            </li>
          ))}
      </ul>
    </>
  );
}
