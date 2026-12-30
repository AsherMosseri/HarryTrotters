import { useEffect, useMemo, useRef, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { useControls } from '../controls.js';
import * as L from '../../functions/shared/loans.js';
import { REQUESTS_TO } from '../config.js';
import { relTime } from '../util.js';
import { Avatar } from './common.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { Switch } from './Ads.jsx';
import { Icon } from './shell/icons.jsx';
import { onLoanForm, peekLoanForm, takeLoanForm } from '../loanCommand.js';
import { coinStyled, withExact } from '../coinFormat.js';
import { interestWords } from '../coinStats.js';
import { amountTip, joinAmount, readAmount } from '../../functions/shared/amount.js';
import ServerButton from './ServerButton.jsx';

// Typed like chat amounts: 500, 2.5k, 1,000,000, 7Sx or 2.5e40. NaN if it isn't one.
const toCoins = (v) => {
  const w = joinAmount(v).replace(/\s+/g, '');
  return (w && readAmount(w)?.amount) ?? NaN;
};
// What to say under a box that can't be read yet ('' when it reads fine).
const amountHint = (v) => {
  const w = joinAmount(v).replace(/\s+/g, '');
  if (!w) return '';
  return readAmount(w) ? amountTip(w) : 'Try 500, 2.5k, 7Sx or 2.5e40.';
};

// Loans (3.1), a tab in the coins screen. Ask the bank (Asher answers; the
// coins are made up, not his) or a teammate (their own coins) for coins, with
// interest, and pay them back. Everything that moves coins happens on the
// server (functions/loans.js); this only asks and shows. The math is the
// server's own (functions/shared/loans.js).

const first = (n) => (n || '').split(' ')[0];
const DATE = (ms) => new Date(ms).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const errText = (r) => (r?.note ? [r.note.title, r.note.body].filter(Boolean).join(' ') : 'That didn’t go through.');

// Loans for one person: their own (either side) and, for the owner, every bank loan.
// call(fn, req): the store's loan function. balance: their coins now.
export function useLoans({ store, actor, call, balance, walletOf }) {
  const [list, setList] = useState([]);
  const [raw, setRaw] = useState({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => (store.subscribeLoans ? store.subscribeLoans(actor, setList) : undefined), [store, actor.name, actor.admin]);
  useEffect(() => (store.subscribeLoanSettings ? store.subscribeLoanSettings(setRaw) : undefined), [store]);
  // Due dates count down; demo mode also runs the server's scheduled step
  // here, a moment after opening so the coins have loaded first.
  const wallet = useRef(walletOf);
  wallet.current = walletOf;
  useEffect(() => {
    const run = () => {
      setNow(Date.now());
      store.loanTick?.({ balanceOf: (n) => wallet.current(n).balance });
    };
    const soon = setTimeout(run, 1200);
    const t = setInterval(run, 30000);
    return () => {
      clearTimeout(soon);
      clearInterval(t);
    };
  }, [store]);
  const owner = !!actor.admin && actor.name === REQUESTS_TO;
  const cfg = useMemo(() => L.loanSettings(raw), [raw]);
  return useMemo(() => {
    const opts = { owner: owner ? actor.name : REQUESTS_TO };
    const roleOf = (l) => L.roleOf(l, actor.name, opts);
    const { borrowing, lending } = L.loansOf(list, actor.name, opts);
    const lock = L.lockOf(
      borrowing.filter((l) => L.LIVE.includes(l.status)),
      balance,
      now,
    );
    const myTurn = list.filter(
      (l) => l.status === 'pending' && roleOf(l) && l.waitingOn === (roleOf(l) === 'borrower' ? 'borrower' : 'lender'),
    );
    const bankWaiting = owner ? list.filter((l) => l.bank && l.status === 'pending' && l.waitingOn === 'lender').length : 0;
    // Loans still going on either side (with loans off, the tab stays for these).
    const live = [...borrowing, ...lending].filter((l) => L.LIVE.includes(l.status)).length;
    // Anyone's coins (the app has everyone's), for a lender looking at an overdue loan.
    const balanceOf = (n) => walletOf(n).balance;
    return { list, cfg, owner, borrowing, lending, lock, myTurn, bankWaiting, live, now, call, roleOf, balance, balanceOf };
  }, [list, cfg, owner, actor.name, balance, now, call, walletOf]);
}

// Lines for Today: a lock, requests waiting on you, a loan due soon.
export function loanLines(loans, open) {
  if (!loans) return [];
  const out = [];
  if (loans.lock) out.push({ tone: 'bad', text: loans.lock.title, go: () => open() });
  if (loans.bankWaiting)
    out.push({
      tone: 'warn',
      text: loans.bankWaiting === 1 ? 'A bank loan request is waiting' : `${loans.bankWaiting} bank loan requests are waiting`,
      go: () => open(null, true),
    });
  for (const l of loans.myTurn.filter((x) => !(x.bank && loans.owner)).slice(0, 2)) {
    const asLender = loans.roleOf(l) === 'lender';
    out.push({
      tone: 'warn',
      text: asLender ? `${first(l.borrower)} asked you for a loan` : `${l.bank ? 'The bank' : first(l.lender)} countered your loan`,
      go: () => open(l.id),
    });
  }
  // A length change someone asked of you (3.2).
  for (const l of loans.list.filter((x) => x.status === 'active' && x.change && loans.roleOf(x) && x.change.by !== (loans.roleOf(x) === 'borrower' ? 'borrower' : 'lender')).slice(0, 2))
    out.push({
      tone: 'warn',
      text: `${l.change.by === 'borrower' ? first(l.borrower) : l.bank ? 'The bank' : first(l.lender)} asked for a new due date: ${L.dueText(l.change.dueAt)}`,
      go: () => open(l.id),
    });
  const soon = loans.borrowing.find((l) => l.status === 'active' && l.dueAt > loans.now && l.dueAt - loans.now <= L.LIMITS.remind);
  if (soon && !loans.lock)
    out.push({
      tone: 'warn',
      text: `Your loan is due ${new Date(soon.dueAt).toLocaleDateString('en-US', { weekday: 'long' })}: ${coinStyled(L.leftOf(soon, loans.now))} left`,
      go: () => open(soon.id),
    });
  return out;
}

// /loan (src/loanCommand.js): what it asked to fill in, taken once: the form
// to open ({ mode, who, amount, rate, style, term, note }) or { pay }.
export function useLoanPrefill() {
  const [prefill, setPrefill] = useState(peekLoanForm);
  useEffect(() => {
    takeLoanForm();
    return onLoanForm((p) => (takeLoanForm(), setPrefill(p)));
  }, []);
  return prefill;
}

// part: 'mine' or 'bank' shows only that half (4.0: the bank's requests are the
// owner's own page, not on top of their own loans); '' is both on one page.
export function LoansPanel({ loans, actor, roster, focus, onToast, part = '' }) {
  const { cfg, owner, borrowing, lending, lock, now } = loans;
  const [ask, setAsk] = useState(null); // 'bank' | 'person' | null
  // Filled in by /loan until the form closes; the person still taps Send request.
  const prefill = useLoanPrefill();
  const [fill, setFill] = useState(null);
  useEffect(() => {
    if (prefill?.mode && !lock && (cfg.on || owner) && !(owner && prefill.mode === 'bank')) {
      setFill(prefill);
      setAsk(prefill.mode);
    }
    if (prefill?.pay && !prefill.focus) document.getElementById('loans-mine')?.scrollIntoView?.({ block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);
  const setMode = (m) => {
    setAsk(m);
    if (!m) setFill(null);
  };
  const [showPast, setShowPast] = useState(false);
  const [bankTab, setBankTab] = useState('waiting');
  const open = (l) => L.OPEN.includes(l.status);
  const bankLoans = owner ? lending.filter((l) => l.bank) : [];
  const gave = lending.filter((l) => !l.bank);
  const mine = borrowing.filter(open);
  const past = [...borrowing, ...gave].filter((l) => !open(l));
  // A notification opened this: scroll its loan into view.
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`loan-${focus}`);
    el?.scrollIntoView?.({ block: 'center' });
  }, [focus]);
  const card = (l) => <LoanCard key={l.id} loan={l} loans={loans} focus={focus === l.id} onToast={onToast} />;
  // Waiting on the bank: new requests, and running loans whose borrower asked for a new due date (3.2).
  const bankWaits = (l) => l.status === 'pending' || (l.status === 'active' && l.change?.by === 'borrower');
  const bankShown =
    bankTab === 'waiting'
      ? bankLoans.filter(bankWaits)
      : bankTab === 'running'
        ? bankLoans.filter((l) => L.LIVE.includes(l.status))
        : bankLoans.filter((l) => !open(l));
  return (
    <div className="loans">
      {lock && part !== 'bank' && (
        <div className="loan-lock" role="status">
          <Icon name="lock" size={20} />
          <div className="grow">
            <b>{lock.title}</b>
            <span className="small">{lock.body}</span>
          </div>
        </div>
      )}

      {owner && part !== 'mine' && (
        <section className="loan-sec">
          {!part && (
            <h3 className="loan-head">
              <Icon name="bank" size={16} /> Bank loans
            </h3>
          )}
          <div className="segmented loan-tabs" role="tablist" aria-label="Bank loans">
            {[
              ['waiting', `Waiting (${bankLoans.filter(bankWaits).length})`],
              ['running', `Running (${bankLoans.filter((l) => L.LIVE.includes(l.status)).length})`],
              ['done', 'Closed'],
            ].map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={bankTab === id}
                className={`plain-seg${bankTab === id ? ' on' : ''}`}
                onClick={() => setBankTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {bankShown.length ? (
            bankShown.map(card)
          ) : (
            <p className="muted small"><WhenSure of="?Loans">{bankTab === 'waiting'
                ? 'No requests waiting. They show up here and on Today.'
                : bankTab === 'running'
                  ? 'No bank loans running.'
                  : 'Nothing closed yet.'}</WhenSure></p>
          )}
          <p className="muted tiny">
            The bank’s coins are made up when a loan starts and are gone when it’s paid back. They never come out of or go into your own
            coins.
          </p>
        </section>
      )}

      {part !== 'bank' && <>
      <section className="loan-sec">
        <h3 className="loan-head">Borrow</h3>
        {!cfg.on && !owner ? (
          <p className="muted small">Loans are off right now. Loans already going are paused (no interest or late fees) and can still be paid back.</p>
        ) : ask ? (
          <AskForm
            key={fill?.n || 0}
            prefill={fill}
            loans={loans}
            actor={actor}
            roster={roster}
            mode={ask}
            setMode={setMode}
            onDone={(text) => (setMode(null), onToast?.(text))}
          />
        ) : (
          <div className="loan-ask-btns">
            {!owner && (
              <ServerButton className="btn" onClick={() => setAsk('bank')} disabled={!!lock}>
                <Icon name="bank" size={18} /> Ask the bank
              </ServerButton>
            )}
            <ServerButton className="btn" onClick={() => setAsk('person')} disabled={!!lock}>
              <Icon name="person" size={18} /> Ask a teammate
            </ServerButton>
          </div>
        )}
      </section>

      <section className="loan-sec" id="loans-mine">
        <h3 className="loan-head">My loans</h3>
        {mine.length ? mine.map(card) : <p className="muted small"><WhenSure of="?Loans">Nothing borrowed right now.</WhenSure></p>}
      </section>

      {gave.some(open) && (
        <section className="loan-sec">
          <h3 className="loan-head">Loans I gave</h3>
          {gave.filter(open).map(card)}
        </section>
      )}

      {past.length > 0 && (
        <section className="loan-sec">
          <button className="link-btn loan-past" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
            <Icon name={showPast ? 'chevronUp' : 'chevronDown'} size={16} /> Past loans ({past.length})
          </button>
          {showPast && past.map(card)}
        </section>
      )}
      </>}
    </div>
  );
}

// Amount, interest and length, shared by asking and countering.
// borrower: whose ceiling caps the amount (their coin rules, controls.js).
function TermsFields({ value, onChange, bank, cfg, idPrefix, borrower }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const std = L.standardOf(bank, cfg);
  const { rulesFor, v4: four } = useControls();
  const max = rulesFor(borrower).max;
  const terms = bank ? cfg.terms : L.TERMS;
  return (
    <div className="loan-fields">
      <label className="field-label" htmlFor={`${idPrefix}-amount`}>
        Coins
      </label>
      <input
        id={`${idPrefix}-amount`}
        className="input loan-amount mono"
        type="text"
        inputMode="text"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={60}
        value={value.amount}
        placeholder={`Up to ${coinStyled(max)}`}
        onChange={(e) => set({ amount: e.target.value })}
      />
      <span className="field-label">Interest</span>
      <div className="loan-interest">
        <div className="segmented" role="radiogroup" aria-label="Interest">
          {[
            // 4.0: the usual one by what it costs ("Standard" and "Once" read the same).
            ['standard', four ? interestWords(std.rate, std.style) : 'Standard'],
            ['flat', four ? 'Other, one time' : 'Once'],
            ['weekly', four ? 'Other, a week' : 'Per week'],
          ].map(([id, label]) => (
            <button
              key={id}
              role="radio"
              aria-checked={value.style === id}
              className={`plain-seg${value.style === id ? ' on' : ''}`}
              onClick={() => set({ style: id })}
            >
              {label}
            </button>
          ))}
        </div>
        {value.style === 'standard' ? (
          four ? null : <span className="muted small">
            {std.rate}% {std.style === 'weekly' ? 'a week' : 'once'}
          </span>
        ) : (
          <span className="loan-rate">
            <input
              className="input mono"
              type="number"
              inputMode="numeric"
              min={0}
              max={L.RATE_MAX}
              value={value.rate}
              onChange={(e) => set({ rate: e.target.value })}
              aria-label="Interest percent"
            />
            <span className="muted small">% {value.style === 'weekly' ? 'a week' : four ? 'one time' : 'once'}</span>
          </span>
        )}
      </div>
      <span className="field-label">Pay back in</span>
      <div className="segmented loan-terms" role="radiogroup" aria-label="Pay back in">
        {terms.map((t) => (
          <button
            key={t}
            role="radio"
            aria-checked={Number(value.term) === t}
            className={`plain-seg${Number(value.term) === t ? ' on' : ''}`}
            onClick={() => set({ term: t })}
          >
            {t} week{t > 1 ? 's' : ''}
          </button>
        ))}
      </div>
    </div>
  );
}

// What these terms come to: "You’d pay back 110 by Wed, Nov 18."
function Preview({ value, bank, cfg, you = true, borrower }) {
  const rules = useControls().rulesFor(borrower);
  const hint = amountHint(value.amount);
  if (hint) return <p className="muted small loan-preview">{hint}</p>;
  const r = L.cleanTerms({ ...value, amount: toCoins(value.amount) }, { bank, cfg, rules });
  if (r.error) return <p className="muted small loan-preview">{value.amount ? r.error : 'Pick how many coins.'}</p>;
  const t = r.terms;
  const due = Date.now() + t.term * L.WEEK;
  const total = L.fullOwed(t);
  const oneWeek = L.owedOf({ terms: t, startAt: 0, dueAt: t.term * L.WEEK }, 1);
  return (
    <p className="small loan-preview">
      {you ? 'You’d pay back ' : 'They’d pay back '}
      <b className="mono">{coinStyled(total)}</b> by <span className="mono">{DATE(due)}</span>
      {t.style === 'weekly' && t.term > 1 && t.rate > 0 ? (
        <span className="muted">
          {' '}
          if it runs the whole time; <span className="mono">{coinStyled(oneWeek)}</span> if paid back in the first week.
        </span>
      ) : (
        '.'
      )}
      <span className="muted"> Whatever is left is taken on the due date, even if that puts {you ? 'you' : 'them'} below zero.</span>
    </p>
  );
}

function AskForm({ loans, actor, roster, mode, setMode, onDone, prefill }) {
  const { cfg, owner, call } = loans;
  // From /loan: what it read; anything it didn't stays as the default.
  const p = prefill || {};
  const [who, setWho] = useState(p.who || '');
  const [value, setValue] = useState(() => ({
    amount: p.amount ?? '',
    style: p.style || (p.rate !== undefined ? L.standardOf(mode === 'bank', cfg).style : 'standard'),
    rate: p.rate ?? 10,
    term: p.term && (mode === 'bank' ? cfg.terms : L.TERMS).includes(p.term) ? p.term : cfg.terms.includes(2) ? 2 : cfg.terms[0],
  }));
  const [text, setText] = useState(p.note || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bank = mode === 'bank';
  const others = roster.filter((x) => x !== actor.name);
  // Lengths the bank allows can be fewer than a teammate's.
  useEffect(() => {
    const allowed = bank ? cfg.terms : L.TERMS;
    if (!allowed.includes(Number(value.term))) setValue((v) => ({ ...v, term: allowed[0] }));
  }, [bank, cfg.terms, value.term]);
  const send = async () => {
    setBusy(true);
    setError('');
    const r = await call('loanRequest', {
      lender: bank ? 'bank' : who,
      ...value,
      amount: toCoins(value.amount),
      rate: Number(value.rate),
      term: Number(value.term),
      note: text.trim(),
    });
    setBusy(false);
    if (r?.ok) onDone(bank ? `Asked the bank. ${first(REQUESTS_TO)} will answer.` : `Asked ${first(who)}.`);
    else setError(errText(r));
  };
  return (
    <div className="loan-ask">
      {!owner && (
        <div className="segmented loan-tabs" role="tablist" aria-label="Who from">
          {[
            ['bank', 'The bank'],
            ['person', 'A teammate'],
          ].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={mode === id}
              className={`plain-seg${mode === id ? ' on' : ''}`}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {bank ? (
        <p className="muted small">
          {first(REQUESTS_TO)} answers for the bank: yes, no, or a different offer. Any amount, {cfg.bankOpen} bank loan
          {cfg.bankOpen === 1 ? '' : 's'} at a time.
        </p>
      ) : (
        <>
          <label className="field-label" htmlFor="loan-who">
            From
          </label>
          <select id="loan-who" className="input" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Pick a teammate…</option>
            {others.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </>
      )}
      <TermsFields value={value} onChange={setValue} bank={bank} cfg={cfg} idPrefix="ask" borrower={actor.name} />
      <Preview value={value} bank={bank} cfg={cfg} borrower={actor.name} />
      <label className="field-label" htmlFor="loan-note">
        What’s it for? <span className="muted">(optional)</span>
      </label>
      <input
        id="loan-note"
        className="input"
        maxLength={L.LIMITS.note}
        value={text}
        placeholder="New wheels for my bike"
        onChange={(e) => setText(e.target.value)}
      />
      {error && <div className="casino-error">{error}</div>}
      <div className="row gap loan-actions">
        <span className="spacer" />
        <button className="btn" onClick={() => setMode(null)}>
          Cancel
        </button>
        <ServerButton className="btn primary" disabled={busy || (!bank && !who) || !(toCoins(value.amount) > 0)} onClick={send}>
          Send request
        </ServerButton>
      </div>
    </div>
  );
}

function statusOf(loan, role, now) {
  if (loan.status === 'pending') {
    const mine = loan.waitingOn === (role === 'borrower' ? 'borrower' : 'lender');
    return {
      cls: mine ? 'turn' : 'wait',
      text: mine
        ? 'Your turn'
        : `Waiting for ${loan.waitingOn === 'lender' ? (loan.bank ? 'the bank' : first(loan.lender)) : first(loan.borrower)}`,
    };
  }
  if (loan.status === 'active') {
    const days = Math.ceil((loan.dueAt - now) / L.DAY);
    if (days <= 0) return { cls: 'late', text: 'Due now' };
    return { cls: days <= 2 ? 'soon' : 'on', text: days === 1 ? 'Due tomorrow' : `Due in ${days} days` };
  }
  return (
    {
      overdue: { cls: 'late', text: 'Overdue' },
      repaid: { cls: 'done', text: 'Paid off' },
      denied: { cls: 'closed', text: 'Declined' },
      declined: { cls: 'closed', text: 'Counter declined' },
      cancelled: { cls: 'closed', text: 'Canceled' },
      expired: { cls: 'closed', text: 'No answer' },
      forgiven: { cls: 'done', text: 'Forgiven' },
    }[loan.status] || { cls: 'closed', text: loan.status }
  );
}

function LoanCard({ loan, loans, focus, onToast }) {
  const { call, now, cfg, balance } = loans;
  const role = loans.roleOf(loan);
  const asBorrower = role === 'borrower';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [countering, setCountering] = useState(false);
  const [value, setValue] = useState(() => ({ ...loan.terms, style: loan.terms.standard ? 'standard' : loan.terms.style }));
  const [text, setText] = useState('');
  const [thread, setThread] = useState(false);
  const [weeks, setWeeks] = useState(1);
  const [shorten, setShorten] = useState(false);
  const left = L.leftOf(loan, now);
  const [pay, setPay] = useState('');
  const owed = loan.status === 'active' ? L.owedOf(loan, now) : 0;
  const st = statusOf(loan, role, now);
  const myTurn = st.cls === 'turn';
  const live = L.LIVE.includes(loan.status);
  const who = asBorrower ? (loan.bank ? 'the bank' : loan.lender) : loan.borrower;
  const title = asBorrower
    ? `From ${loan.bank ? 'the bank' : first(loan.lender)}`
    : loan.bank
      ? `${loan.borrower}`
      : `To ${first(loan.borrower)}`;
  const run = async (fn, req, done) => {
    setBusy(true);
    setError('');
    const r = await call(fn, { id: loan.id, ...req });
    setBusy(false);
    if (r?.ok) {
      setCountering(false);
      setText('');
      setPay('');
      if (done) onToast?.(typeof done === 'function' ? done(r) : done);
    } else setError(errText(r));
  };
  const accept = async () => {
    // A teammate lending hands over their own coins: say so first.
    if (!asBorrower && !loan.bank) {
      const ok = await confirmDialog({
        title: `Lend ${coinStyled(loan.terms.amount)} coins to ${first(loan.borrower)}?`,
        body: withExact(`They come out of your coins now and come back with interest: ${coinStyled(L.fullOwed(loan.terms))} by the due date.`, loan.terms.amount),
        okLabel: 'Lend',
      });
      if (!ok) return;
    }
    run(
      'loanRespond',
      { action: 'accept' },
      asBorrower ? 'Loan started. The coins are yours.' : `Loan started: ${coinStyled(loan.terms.amount)} coins to ${first(loan.borrower)}.`,
    );
  };
  const forgive = async () => {
    const ok = await confirmDialog({
      title: `Forgive ${first(loan.borrower)}’s loan?`,
      body:
        loan.status === 'overdue'
          ? `What the due date took past zero goes back to them${loan.bank ? '' : ' from your coins'}, and they’re unlocked. It can’t be undone.`
          : `They won’t owe the ${coinStyled(left)} left. It can’t be undone.`,
      okLabel: 'Forgive',
      danger: true,
    });
    if (ok) run('loanManage', { action: 'forgive' }, 'Forgiven.');
  };
  const n = Number.isFinite(toCoins(pay)) ? toCoins(pay) : 0;
  // What the last ask or counter said, shown while it waits for an answer.
  const lastNote = [...(loan.history || [])].reverse().find((h) => h.act === 'ask' || h.act === 'counter');
  return (
    <article id={`loan-${loan.id}`} className={`loan-card ${st.cls}${focus ? ' focus' : ''}`}>
      <header className="loan-card-head">
        {asBorrower && loan.bank ? (
          <span className="loan-bank-ic" aria-hidden="true">
            <Icon name="bank" size={18} />
          </span>
        ) : (
          <Avatar name={who} size={30} />
        )}
        <span className="grow loan-title">
          <b>{title}</b>
          <span className="muted tiny">{L.termsText(loan.terms)}</span>
        </span>
        <span className={`loan-status ${st.cls}`}>{st.text}</span>
      </header>

      {loan.status === 'active' && loan.pausedAt && (
        <p className="loan-paused small" role="status">
          Paused while loans are off: no interest or late fees, and the due date moves on by the time it’s paused. You can still pay it back.
        </p>
      )}
      {live && (
        <div className="loan-facts">
          <div>
            <span className="loan-k">{loan.status === 'overdue' ? 'Below zero' : 'Left to pay'}</span>
            <b className="mono loan-big">
              {loan.status === 'overdue'
                ? !asBorrower && loans.everyone === false
                  ? '…'
                  : coinStyled(Math.max(0, -(asBorrower ? balance : loans.balanceOf(loan.borrower))))
                : coinStyled(left)}
            </b>
          </div>
          <div>
            <span className="loan-k">{loan.status === 'overdue' ? 'Was due' : 'Due'}</span>
            <b className="mono">{DATE(loan.dueAt)}</b>
          </div>
          <div>
            <span className="loan-k">Paid</span>
            <b className="mono">
              {coinStyled(loan.paid || 0)}
              {owed ? ` of ${coinStyled(owed)}` : ''}
            </b>
          </div>
          {loan.status === 'active' && (
            <div className="loan-bar" aria-hidden="true">
              <span style={{ width: `${Math.min(100, Math.round(((loan.paid || 0) / Math.max(1, owed)) * 100))}%` }} />
            </div>
          )}
        </div>
      )}
      {loan.status === 'overdue' && (
        <p className="small loan-overdue-text">
          {asBorrower
            ? 'The due date took what was left. Coins you earn go toward getting back to 0, and then you’re unlocked.'
            : `The due date took what was left and ${first(loan.borrower)} went below zero. They’re locked until they’re back to 0.`}
        </p>
      )}

      {loan.status === 'pending' && lastNote?.note && <blockquote className="loan-note">“{lastNote.note}”</blockquote>}
      {/* Pending: the side whose turn it is answers. */}
      {loan.status === 'pending' && myTurn && !countering && (
        <>
          <input
            className="input"
            maxLength={L.LIMITS.note}
            value={text}
            placeholder="A note (optional)"
            aria-label="Note"
            onChange={(e) => setText(e.target.value)}
          />
          <div className="row gap wrap loan-buttons">
            <button className="btn primary" disabled={busy} onClick={accept}>
              {asBorrower ? 'Take it' : loan.bank ? 'Approve' : 'Lend'}
            </button>
            <button className="btn" disabled={busy} onClick={() => setCountering(true)}>
              Counter
            </button>
            <button className="btn" disabled={busy} onClick={() => run('loanRespond', { action: 'deny', note: text.trim() }, 'Declined.')}>
              Decline
            </button>
          </div>
        </>
      )}
      {countering && (
        <div className="loan-counter">
          <TermsFields value={value} onChange={setValue} bank={loan.bank} cfg={cfg} idPrefix={`c-${loan.id}`} borrower={loan.borrower} />
          <Preview value={value} bank={loan.bank} cfg={cfg} you={asBorrower} borrower={loan.borrower} />
          <input
            className="input"
            maxLength={L.LIMITS.note}
            value={text}
            placeholder="Why (optional)"
            aria-label="Note"
            onChange={(e) => setText(e.target.value)}
          />
          <div className="row gap loan-buttons">
            <span className="spacer" />
            <button className="btn" onClick={() => setCountering(false)}>
              Back
            </button>
            <button
              className="btn primary"
              disabled={busy}
              onClick={() =>
                run(
                  'loanRespond',
                  {
                    action: 'counter',
                    terms: { ...value, amount: toCoins(value.amount), rate: Number(value.rate), term: Number(value.term) },
                    note: text.trim(),
                  },
                  'Counter sent.',
                )
              }
            >
              Send counter
            </button>
          </div>
        </div>
      )}
      {loan.status === 'pending' && asBorrower && !myTurn && (
        <div className="row gap loan-buttons">
          <span className="muted small grow">
            {loan.bank ? `${first(REQUESTS_TO)} will answer for the bank.` : `${first(loan.lender)} will answer.`}
          </span>
          <button className="btn" disabled={busy} onClick={() => run('loanRespond', { action: 'cancel' }, 'Request canceled.')}>
            Cancel request
          </button>
        </div>
      )}

      {/* Paying back. */}
      {loan.status === 'active' && asBorrower && left > 0 && (
        <div className="loan-repay">
          <input
            className="input mono"
            type="text"
            inputMode="text"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={60}
            value={pay}
            placeholder={`1 to ${coinStyled(left)}`}
            aria-label="Coins to pay back"
            onChange={(e) => setPay(e.target.value)}
          />
          <button
            className="btn"
            disabled={busy || n < 1 || n > left || n > balance}
            onClick={() => run('loanRepay', { amount: n }, (r) => (r.left ? `Paid ${coinStyled(r.paid)}. ${coinStyled(r.left)} left.` : 'Paid off.'))}
          >
            Pay
          </button>
          <ServerButton className="btn primary" disabled={busy || left > balance} onClick={() => run('loanRepay', { amount: left }, 'Paid off.')}>
            Pay all <span className="mono">{coinStyled(left)}</span>
          </ServerButton>
          {amountHint(pay) && <span className="muted tiny loan-have">{amountHint(pay)}</span>}
          {(n > balance || left > balance) && <span className="muted tiny loan-have">You have {coinStyled(Math.max(0, balance))}.</span>}
        </div>
      )}

      {/* A new length (3.2): either side asks, the other side answers. */}
      {loan.status === 'active' && (
        <ChangeLength loan={loan} side={asBorrower ? 'borrower' : 'lender'} busy={busy} run={run} now={now} open={shorten} setOpen={setShorten} />
      )}

      {/* The lender (the owner for the bank): more time, or forgive. */}
      {live && !asBorrower && (
        <div className="row gap wrap loan-buttons">
          <div className="segmented loan-weeks" role="radiogroup" aria-label="Extend by">
            {L.TERMS.map((w) => (
              <button
                key={w}
                role="radio"
                aria-checked={weeks === w}
                className={`plain-seg${weeks === w ? ' on' : ''}`}
                onClick={() => setWeeks(w)}
              >
                +{w}w
              </button>
            ))}
          </div>
          <button
            className="btn"
            disabled={busy}
            onClick={() => run('loanManage', { action: 'extend', weeks }, `${weeks} more week${weeks > 1 ? 's' : ''}.`)}
          >
            Extend
          </button>
          {/* Less time needs the borrower's OK (3.2): an ask, answered on their card. */}
          {loan.status === 'active' && !loan.change && !shorten && (
            <button className="btn" disabled={busy} onClick={() => setShorten(true)}>
              Shorten…
            </button>
          )}
          <button className="btn danger-text" disabled={busy} onClick={forgive}>
            Forgive
          </button>
        </div>
      )}
      {error && <div className="casino-error">{error}</div>}

      <button className="link-btn small loan-thread-btn" aria-expanded={thread} onClick={() => setThread(!thread)}>
        <Icon name={thread ? 'chevronUp' : 'chevronDown'} size={14} /> History ({(loan.history || []).length})
      </button>
      {thread && (
        <ol className="loan-thread">
          {(loan.history || []).map((h, i) => (
            <li key={`${h.at}-${i}`} className={h.by}>
              <span className="grow">
                {L.lineText(h, loan)}
                {h.note && <span className="loan-quote">“{h.note}”</span>}
              </span>
              <span className="muted tiny mono">{relTime(h.at)}</span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

// A different due date for a running loan (shared/loans.js changeCheck):
// more or fewer weeks, or a date. It only changes when the other side
// accepts; the one who asked can take it back.
const dayStart = (ms) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const dateValue = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function ChangeLength({ loan, side, busy, run, now, open: lenderOpen, setOpen: setLenderOpen }) {
  const [borrowerOpen, setBorrowerOpen] = useState(false);
  // The borrower opens it here; the lender from Shorten… beside Extend.
  const lender = side === 'lender';
  const open = lender ? lenderOpen : borrowerOpen;
  const setOpen = lender ? setLenderOpen : setBorrowerOpen;
  const [due, setDue] = useState(loan.dueAt);
  useEffect(() => {
    if (open) setDue(loan.dueAt);
  }, [open, loan.dueAt]);
  const [text, setText] = useState('');
  const waiting = loan.change;
  const other = side === 'borrower' ? (loan.bank ? 'the bank' : first(loan.lender)) : first(loan.borrower);
  const weeks = L.weeksTo(loan, due);
  // Weeks from the start (the loan's whole length), as quick picks.
  const pickWeeks = (w) => setDue((loan.startAt ?? now) + w * L.WEEK);
  // A date keeps the due date's time of day.
  const pickDate = (v) => {
    if (!v) return;
    const [y, m, d] = v.split('-').map(Number);
    const days = Math.round((new Date(y, m - 1, d).getTime() - dayStart(loan.dueAt)) / L.DAY);
    setDue(loan.dueAt + days * L.DAY);
  };
  const check = L.changeTarget(loan, { dueAt: due }, now);
  if (waiting) {
    const mine = waiting.by === side;
    return (
      <div className="loan-change">
        <p className="small">
          <b>{mine ? 'You asked' : `${side === 'borrower' ? (loan.bank ? 'The bank' : first(loan.lender)) : first(loan.borrower)} asked`}</b> to move the due date to{' '}
          <b>{L.dueText(waiting.dueAt)}</b> (now {L.dueText(loan.dueAt)}).
          {mine ? ` Waiting for ${other}.` : ''}
        </p>
        {waiting.note && <blockquote className="loan-note">“{waiting.note}”</blockquote>}
        <div className="row gap wrap loan-buttons">
          {mine ? (
            <button className="btn" disabled={busy} onClick={() => run('loanManage', { action: 'change', step: 'cancel' }, 'Took it back.')}>
              Take it back
            </button>
          ) : (
            <>
              <button className="btn primary" disabled={busy} onClick={() => run('loanManage', { action: 'change', step: 'accept' }, `Now due ${L.dueText(waiting.dueAt)}.`)}>
                Accept new date
              </button>
              <button className="btn" disabled={busy} onClick={() => run('loanManage', { action: 'change', step: 'decline' }, 'Declined. The due date stays.')}>
                Decline
              </button>
            </>
          )}
        </div>
      </div>
    );
  }
  if (!open)
    return lender ? null : (
      <button className="link-btn small loan-change-btn" onClick={() => (setDue(loan.dueAt), setOpen(true))}>
        <Icon name="clock" size={14} /> Ask for more time or a different due date
      </button>
    );
  // The lender's quick picks are shorter than now (Extend gives more).
  const picks = [1, 2, 3, 4, 6, 8].filter((w) => !lender || (loan.startAt ?? now) + w * L.WEEK < loan.dueAt);
  const later = lender && due > loan.dueAt;
  return (
    <div className="loan-change">
      <div className="row gap wrap">
        <div className="segmented loan-weeks" role="radiogroup" aria-label="Loan length">
          {picks.map((w) => (
            <button key={w} role="radio" aria-checked={weeks === w && check.dueAt === due} className={`plain-seg${weeks === w ? ' on' : ''}`} onClick={() => pickWeeks(w)}>
              {w}w
            </button>
          ))}
        </div>
        <input className="input loan-date" type="date" aria-label="New due date" value={dateValue(due)} onChange={(e) => pickDate(e.target.value)} />
      </div>
      <p className={`small${check.error && due !== loan.dueAt ? ' casino-error' : ' muted'}`}>
        {due === loan.dueAt
          ? lender
            ? 'Pick an earlier due date. More time is Extend.'
            : 'Pick a new length or date.'
          : later
            ? 'That’s more time: use Extend.'
            : check.error || `Due ${L.dueText(due)} (${weeks} week${weeks > 1 ? 's' : ''} in all). ${other[0].toUpperCase()}${other.slice(1)} has to agree.`}
      </p>
      <input className="input" maxLength={L.LIMITS.note} value={text} placeholder="Why (optional)" aria-label="Note" onChange={(e) => setText(e.target.value)} />
      <div className="row gap loan-buttons">
        <span className="spacer" />
        <button className="btn" onClick={() => setOpen(false)}>
          Back
        </button>
        <button
          className="btn primary"
          disabled={busy || !!check.error || later}
          onClick={async () => {
            await run('loanManage', { action: 'change', step: 'ask', dueAt: due, note: text.trim() }, `Asked ${other}.`);
            setOpen(false);
          }}
        >
          Ask
        </button>
      </div>
    </div>
  );
}

// Asher's bank settings (Controls, Loans). Saved by the loanManage function.
export function LoanSettings({ cfg, call }) {
  const [draft, setDraft] = useState(cfg);
  const [state, setState] = useState('');
  useEffect(() => setDraft(cfg), [cfg]);
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setState('');
  };
  const save = async (next = draft) => {
    setState('saving');
    const r = await call('loanManage', {
      action: 'settings',
      settings: {
        ...next,
        bankMax: Number(next.bankMax),
        bankOpen: Number(next.bankOpen),
        peerOpen: Number(next.peerOpen),
        bankRate: Number(next.bankRate),
      },
    });
    setState(r?.ok ? 'saved' : errText(r));
  };
  const num = (label, key, hint, max) => (
    <div className="cmd-admin-row loan-set-row">
      <span className="grow loan-set-text">
        <b className="ctl-title">{label}</b>
        {hint && <span className="muted small">{hint}</span>}
      </span>
      <input
        className="input mono coins-num"
        type="number"
        min={0}
        max={max}
        value={draft[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        aria-label={label}
      />
    </div>
  );
  return (
    <section className="cmd-admin-group loan-settings">
      <div className={`cmd-admin-row${draft.on ? '' : ' off'}`}>
        <b className="ctl-title">Loans</b>
        <span className="muted small grow">
          Asking the bank or a teammate. Off hides the Loans tab and stops new loans. Loans already going pause (no interest or late fees) and can still be paid back.
        </span>
        <Switch
          checked={draft.on}
          onChange={(v) => {
            const next = { ...draft, on: v };
            setDraft(next);
            save(next);
          }}
          label="Loans on"
        />
      </div>
      {num('Bank loans at a time', 'bankOpen', 'Per person, waiting ones included. 0 stops the bank.', 5)}
      {num('Loans from teammates at a time', 'peerOpen', 'Per person, as the borrower.', 5)}
      <div className="cmd-admin-row loan-set-row">
        <span className="grow loan-set-text">
          <b className="ctl-title">Bank’s standard rate</b>
          <span className="muted small">What “Standard” means when someone asks the bank.</span>
        </span>
        <div className="segmented" role="radiogroup" aria-label="Standard rate style">
          {[
            ['flat', 'Once'],
            ['weekly', 'Per week'],
          ].map(([id, label]) => (
            <button
              key={id}
              role="radio"
              aria-checked={draft.bankStyle === id}
              className={`plain-seg${draft.bankStyle === id ? ' on' : ''}`}
              onClick={() => set({ bankStyle: id })}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="loan-rate">
          <input
            className="input mono coins-num"
            type="number"
            min={0}
            max={L.RATE_MAX}
            value={draft.bankRate}
            onChange={(e) => set({ bankRate: e.target.value })}
            aria-label="Standard rate percent"
          />
          <span className="muted small">%</span>
        </span>
      </div>
      <div className="cmd-admin-row loan-set-row">
        <span className="grow loan-set-text">
          <b className="ctl-title">Bank loan lengths</b>
          <span className="muted small">Teammates can always pick 1, 2 or 4 weeks.</span>
        </span>
        <div className="segmented" role="group" aria-label="Bank loan lengths">
          {L.TERMS.map((t) => {
            const on = draft.terms.includes(t);
            return (
              <button
                key={t}
                aria-pressed={on}
                className={`plain-seg${on ? ' on' : ''}`}
                onClick={() => set({ terms: on ? draft.terms.filter((x) => x !== t) : [...draft.terms, t].sort((a, b) => a - b) })}
              >
                {t} week{t > 1 ? 's' : ''}
              </button>
            );
          })}
        </div>
      </div>
      <div className="row gap loan-actions">
        <span className={`small grow ${state && state !== 'saved' && state !== 'saving' ? 'danger' : 'muted'}`}>
          {state === 'saved' ? 'Saved.' : state === 'saving' ? 'Saving…' : state}
        </span>
        <button className="btn primary" disabled={state === 'saving'} onClick={() => save()}>
          Save
        </button>
      </div>
    </section>
  );
}
