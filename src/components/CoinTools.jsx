import { useEffect, useRef, useState } from 'react';
import { ceilingNote, overCeiling, perHourOf } from '../coins.js';
import { useControls } from '../controls.js';
import { useConnection } from '../connection.js';
import { coinPatch, setIn } from '../adminPages.js';
import { relTime } from '../util.js';
import { Avatar, PlainName } from './common.jsx';
import { Fold } from './Ads.jsx';
import { CoinNum, useCoinFormat } from './CoinNum.jsx';
import { Coins } from './Coins.jsx';
import { Quiet } from './Waiting.jsx';

// The Coins tab of the owner's Controls: giving coins, what coins are worth,
// and everyone's balance. (It was a tab on the Ads page, behind that page's
// Save, though most of it has nothing to do with ads.)
//
// draft/setDraft: what's been typed and not saved yet. Workspace keeps it, so
// another tab, or Controls closed and opened again, doesn't lose it.
// known: everyone's coins are here (they only load once something needs them).
export default function CoinTools({ cfg, draft, setDraft, onSave, roster, balances, known, ledger, onGrant, onUndo, onOpen }) {
  // Everyone's coins start loading once this tab is open.
  useEffect(() => onOpen(), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <GiveCoins roster={roster} balances={balances} known={known} ledger={ledger} onGrant={onGrant} onUndo={onUndo} />
      <CoinSettings cfg={cfg} draft={draft} setDraft={setDraft} onSave={onSave} />
      <section className="cmd-admin-group">
        <Fold title="Everyone’s balance">
          {known ? (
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
          ) : (
            <Quiet lines={4} />
          )}
        </Fold>
      </section>
    </>
  );
}

function GiveCoins({ roster, balances, known, ledger, onGrant, onUndo }) {
  const f = useCoinFormat();
  // Each person's ceiling follows their coin rules (a googol before 4.0).
  const { rulesFor } = useControls();
  const [who, setWho] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  // Nobody goes over their ceiling (1,000,000, or a googol before 4.0): a
  // grant, or undoing a take-away, that would put them over isn't written.
  // '' when it's fine.
  const overNote = (to, amount) => {
    if (!overCeiling(balances[to] ?? 0, amount, rulesFor(to))) return '';
    const c = ceilingNote(to, undefined, rulesFor(to));
    return `${c.error} ${c.body}`;
  };
  const grants = ledger.filter((x) => x.type === 'grant').sort((a, b) => b.at - a.at);
  const n = Math.trunc(Number(amount));
  return (
    <section className="cmd-admin-group ct-give">
      <h4>Give or take coins</h4>
      <p className="muted small">Happens right away.</p>
      <select className="input" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who">
        <option value="">Who…</option>
        {roster.map((x) => (
          <option key={x} value={x}>
            {x}
            {known ? ` (${f.n(balances[x] ?? 0)})` : ''}
          </option>
        ))}
      </select>
      <input
        className="input"
        type="number"
        value={amount}
        placeholder="Coins (50, or -20 to take)"
        onChange={(e) => setAmount(e.target.value)}
        aria-label="Coins"
      />
      <input className="input" maxLength={140} value={note} placeholder="Why (they’ll see this)" onChange={(e) => setNote(e.target.value)} aria-label="Why" />
      <button
        className="btn primary"
        // Not before their balance is known: it's what the ceiling is checked against.
        disabled={!known || !who || !n || !(Math.abs(n) <= rulesFor(who).max)}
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
      {!known && <p className="muted small">Getting everyone’s coins first…</p>}
      {msg && <p className="muted small">{msg}</p>}
      {known && grants.length > 0 && (
        <Fold title="Given and taken" note={String(grants.length)}>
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
        </Fold>
      )}
    </section>
  );
}

// A number box. What's typed shows as typed while you're in it (clearing it to
// type a new one used to jump to 0 or 1); the setting gets the number it means.
function NumField({ label, hint, value, onChange }) {
  const [text, setText] = useState(null);
  return (
    <div className="ads-row">
      <div className="ads-row-text">
        <b>{label}</b>
        {hint && <span className="muted small">{hint}</span>}
      </div>
      <input
        className="input coins-num"
        type="number"
        inputMode="numeric"
        min={0}
        value={text ?? value}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value);
        }}
        onBlur={() => setText(null)}
        aria-label={label}
      />
    </div>
  );
}

function CoinSettings({ cfg: saved, draft, setDraft, onSave }) {
  const f = useCoinFormat();
  const { v4: four } = useControls();
  const offline = useConnection() === 'offline';
  const [state, setState] = useState('');
  const patch = coinPatch(saved, draft);
  const changed = Object.keys(patch).length > 0;
  // The Save bar comes up over the bottom of the list with the first key typed:
  // the box you're in moves clear of it (it doesn't move if it's already clear).
  const box = useRef(null);
  useEffect(() => {
    const at = document.activeElement;
    if (changed && box.current?.contains(at)) at.scrollIntoView({ block: 'nearest' });
  }, [changed]);
  // What's saved with what's typed over it.
  const cfg = { ...saved, ...draft };
  for (const k of ['prices', 'bets', 'weekly', 'jackpot']) cfg[k] = { ...saved[k], ...draft[k] };
  const num = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const put = (path, value) => {
    setDraft((d) => setIn(d, path, value));
    setState('');
  };
  const field = (label, path, clean, hint) => (
    <NumField key={label} label={label} hint={hint} value={path.reduce((o, k) => o[k], cfg)} onChange={(v) => put(path, clean(num(v)))} />
  );
  const any = (v) => v;
  // At least 1 (the ledger won't take a free purchase).
  const atLeast1 = (v) => Math.max(1, v);
  const upTo = (max) => (v) => Math.min(max, Math.max(1, v));
  const save = async () => {
    setState('saving');
    const was = draft;
    const ok = await onSave(patch);
    if (ok) setDraft((d) => (d === was ? {} : d));
    setState(ok ? 'saved' : '');
  };
  return (
    <section className="cmd-admin-group ct-settings" ref={box}>
      <h4>Coin settings</h4>
      <Fold title="Earning">
        {field('Coins per task', ['perTask'], any, 'Tasks assigned to them, created by someone else.')}
        {field('Coins per 15 minutes at the lab', ['perQuarter'], any, `Paid for each full 15 minutes of a day’s lab time: ${f.n(perHourOf(cfg))} an hour.`)}
        {field('Most hours counted a day', ['dayCap'], atLeast1)}
        {field('Most tasks paid a day', ['tasksPerDay'], any, 'Tasks finished after that, the same day, show in history at 0.')}
      </Fold>
      <Fold title="Prices to stop ads">
        {field('No ads for 1 hour', ['prices', 'hour'], atLeast1)}
        {field('No ads for the rest of today', ['prices', 'today'], atLeast1)}
        {field('No ads for a week', ['prices', 'week'], atLeast1)}
        {field('Skip a full-screen ad', ['prices', 'skip'], atLeast1)}
      </Fold>
      <Fold title="Bet limits">
        {field('Most of your coins on one bet (%)', ['bets', 'pct'], upTo(100), 'Every game with a bet: casino, arcade, chess, battles, heist and lottery.')}
        {field('Smallest limit', ['bets', 'min'], atLeast1, 'Someone with few coins can still bet this much.')}
        {field('Biggest bet', ['bets', 'max'], atLeast1, 'Nobody bets more than this at once.')}
      </Fold>
      <Fold title="Weekly casino prize">
        <label className="ct-prize">
          <b>Prize for the week’s winner</b>
          <span className="muted small">Shown on the board and in Monday’s #arcade post. Leave empty for no prize.</span>
          <input className="input" maxLength={120} value={cfg.weekly.prize} placeholder="Pick the lab music for a week" onChange={(e) => put(['weekly', 'prize'], e.target.value)} />
        </label>
        {field('Coin prize', ['weekly', 'coins'], (v) => Math.min(1000, v), 'Paid once to the winner on Monday (up to 1,000). 0 for none.')}
      </Fold>
      {four && (
        <Fold title="Daily jackpot">
          {field('Ticket price', ['jackpot', 'price'], upTo(100), 'Coins for one ticket (1 to 100). Every ticket goes into the pot drawn at 6 PM.')}
          {field('Tickets a person can buy a day', ['jackpot', 'perDay'], upTo(100), '1 to 100.')}
        </Fold>
      )}
      {(changed || state) && (
        <div className={`ct-save${changed ? ' changed' : ''}`} role="status">
          <span className="grow small">
            {state === 'saving' ? (offline ? 'Offline. It sends by itself once you’re back online.' : 'Saving…') : changed ? 'Not saved yet' : 'Saved'}
          </span>
          {changed && state !== 'saving' && (
            <>
              <button className="btn" onClick={() => setDraft({})}>
                Undo
              </button>
              <button className="btn primary" onClick={save}>
                Save
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
