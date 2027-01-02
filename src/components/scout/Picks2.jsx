// The pick list (4.0): who we'd want with us at alliance selection, in order,
// with one plain line on why. Team management drags it into place; everyone
// reads it. Tap a team for more. "At the table" is the same list for the
// moment the captains pick: one huge name, and what's left. Saved as always
// (scoutPicks: order, dont, taken), so the list before 4.0 (Picks.jsx) and
// this one are the same list. The words and the order: pickText.js.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { WhenSure } from '../Waiting.jsx';
import { animOn } from '../../motion.js';
import { isTouch, useMedia } from '../../util.js';
import { undoable } from '../../undo.js';
import { TEAM_NUMBER } from '../../../functions/shared/matches.js';
import { RATINGS, pickBasis, suggestOrder } from '../../../functions/shared/scout.js';
import { STAR_NAMES } from './starMath.js';
import { StarView } from './RatingStar.jsx';
import { settle } from './secondTap.js';
import { Flow, Head, PopUp } from './pieces.jsx';
import { TeamSearch } from './TeamSearch.jsx';
import { countedOrder, moveOpen, officially, one, putOpen, tableOrder, whyText } from './pickText.js';

const score = (v) => (v == null ? '' : one(v));
const toggled = (list, n) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n]);

// The box that scrolls around the list (the page scrolls inside the app).
function scroller(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}

export function PicksPage({ rows, picks, isManager, entries, api, onOpenTeam, onBack }) {
  const byNum = useMemo(() => new Map(rows.map((r) => [r.number, r])), [rows]);
  // What you just dropped shows at once, until the saved list catches up.
  const [mine, setMine] = useState(null);
  useEffect(() => setMine(null), [picks.order]);
  useEffect(() => {
    if (!mine) return undefined;
    const t = setTimeout(() => setMine(null), 4000);
    return () => clearTimeout(t);
  }, [mine]);
  const order = useMemo(() => (mine || picks.order || []).filter((n) => byNum.has(n)), [mine, picks.order, byNum]);
  const dont = useMemo(() => picks.dont || [], [picks.dont]);
  const taken = useMemo(() => picks.taken || [], [picks.taken]);
  const marks = useMemo(() => ({ dont, taken }), [dont, taken]);
  const { open, gone } = useMemo(() => tableOrder(order, marks), [order, marks]);
  const off = rows.filter((r) => !order.includes(r.number) && r.number !== TEAM_NUMBER);
  const [table, setTable] = useState(false);
  const [pop, setPop] = useState(''); // 'suggest' or 'add'
  const [picked, setPicked] = useState(0); // the team whose sheet is open
  const now = useRef(order);
  now.current = order;

  // Every change offers Undo.
  const commit = (next, text) => {
    const before = now.current;
    setMine(next);
    api.saveScoutPicks({ order: next });
    undoable({
      text,
      undo: () => {
        setMine(before);
        api.saveScoutPicks({ order: before });
      },
    });
  };
  const move = (n, by) => {
    const next = moveOpen(now.current, n, by, marks);
    if (next !== now.current) commit(next, `${n} is number ${tableOrder(next, marks).open.indexOf(n) + 1} now.`);
  };
  const mark = (kind, n) => {
    const was = picks[kind] || [];
    const on = !was.includes(n);
    api.saveScoutPicks({ [kind]: toggled(was, n) });
    undoable({
      text: kind === 'taken' ? (on ? `Another alliance picked ${n}.` : `${n} is back in the list.`) : on ? `Won’t pick ${n}.` : `We can pick ${n} again.`,
      undo: () => api.saveScoutPicks({ [kind]: was }),
    });
  };

  const sheet = picked ? byNum.get(picked) : null;
  const place = open.indexOf(picked);
  return (
    <section className="sq-page sq-picks">
      <Head title="Pick list" sub={order.length ? `${open.length} ${open.length === 1 ? 'team' : 'teams'} to pick from` : ''} onBack={onBack} back="Back to Scout" />
      <div className="sq-two">
        <button type="button" className="btn primary" onClick={() => setTable(true)} disabled={!order.length}>
          <Icon name="eye" size={18} /> At the table
        </button>
        {isManager && (
          <button type="button" className="btn" onClick={() => setPop('suggest')} disabled={!rows.length}>
            <Icon name="order" size={18} /> Suggest order
          </button>
        )}
      </div>
      <p className="sq-hint">{isManager ? (order.length ? 'In your order. Drag to change it, tap a team for more.' : '') : 'Team management keeps this list. Tap a team to see more.'}</p>
      {order.length === 0 ? (
        <p className="sq-none">
          <WhenSure of="?ScoutPicks">{isManager ? 'The list is empty. Tap Suggest order to start one, or add teams one at a time.' : 'Team management hasn’t made the list yet.'}</WhenSure>
        </p>
      ) : (
        <Order open={open} byNum={byNum} isManager={isManager} onTap={setPicked} onMove={move} onOrder={(next, n) => commit(putOpen(now.current, next, marks), `${n} is number ${next.indexOf(n) + 1} now.`)} />
      )}
      {gone.length > 0 && (
        <>
          <div className="sq-list-h">
            <h3>Gone</h3>
          </div>
          <ul className="sq-order gone">
            {gone.map((n) => (
              <li key={n}>
                <button type="button" className="sq-pick-b" onClick={() => setPicked(n)}>
                  <span className="sq-pick-t">
                    <b>{n}</b> <span className="sq-pick-name">{byNum.get(n)?.name}</span>
                    <span className="sq-why">{taken.includes(n) ? 'Another alliance picked them' : 'We won’t pick them'}</span>
                  </span>
                  <Icon name="chevron" size={18} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {off.length > 0 && (
        <>
          <div className="sq-list-h">
            <h3>Off the list</h3>
            <span>{off.length}</span>
          </div>
          {isManager ? (
            <div className="sq-offs">
              <button type="button" className="sq-chip main" onClick={() => setPop('add')}>
                <Icon name="plus" size={18} /> Add a team
              </button>
              {off.slice(0, 11).map((r) => (
                <button key={r.number} type="button" className="sq-chip" onClick={() => commit([...now.current, r.number], `${r.number} is at the end of the list.`)} aria-label={`Add ${r.number} ${r.name || ''}`} title={r.name || undefined}>
                  <Icon name="plus" size={16} /> {r.number}
                </button>
              ))}
            </div>
          ) : (
            <p className="sq-hint">{off.map((r) => r.number).join(', ')}</p>
          )}
        </>
      )}
      {pop === 'suggest' && (
        <Suggest
          marks={marks}
          rows={rows}
          entries={entries}
          onClose={() => setPop('')}
          onPick={(next, text) => {
            setPop('');
            commit(next, text);
          }}
        />
      )}
      {pop === 'add' && (
        <PopUp title="Add a team" onClose={() => setPop('')} className="sq-add">
          <TeamSearch
            teams={off}
            label="Add a team, by number or name"
            autoFocus={!isTouch}
            limit={8}
            more={(t) => ({ sub: whyText(t) })}
            onPick={(n) => {
              setPop('');
              commit([...now.current, n], `${n} is at the end of the list.`);
            }}
          >
            <p className="sq-hint">They go at the end. Drag them up from there.</p>
          </TeamSearch>
        </PopUp>
      )}
      {sheet && (
        <PopUp title={`${picked} ${sheet.name || ''}`.trim()} onClose={() => setPicked(0)} className="sq-pickpop">
          <p className="sq-why">{whyText(sheet)}</p>
          {sheet.est != null && (
            <p className="sq-hint">
              About {Math.round(sheet.est)} points a match, from {sheet.sum.n} {sheet.sum.n === 1 ? 'match' : 'matches'}
              {sheet.rank?.rank ? `. ${officially(sheet.rank)}` : ''}.
            </p>
          )}
          {sheet.score != null && <PickRatings row={sheet} />}
          <div className="sq-pop-btns">
            {isManager && (
              <>
                <button type="button" className="btn primary wide" onClick={() => (mark('taken', picked), setPicked(0))}>
                  {taken.includes(picked) ? 'Not picked after all' : 'Another alliance picked them'}
                </button>
                {place >= 0 && (
                  <>
                    <button type="button" className="btn" disabled={place === 0} onClick={() => move(picked, -1)}>
                      <Icon name="chevronUp" size={18} /> Move up
                    </button>
                    <button type="button" className="btn" disabled={place === open.length - 1} onClick={() => move(picked, 1)}>
                      <Icon name="chevronDown" size={18} /> Move down
                    </button>
                  </>
                )}
                <button type="button" className="btn" onClick={() => (mark('dont', picked), setPicked(0))}>
                  {dont.includes(picked) ? 'Can pick again' : 'Don’t pick'}
                </button>
                <button type="button" className="btn" onClick={() => (setPicked(0), commit(now.current.filter((x) => x !== picked), `${picked} is off the list.`))}>
                  Take off the list
                </button>
              </>
            )}
            <button type="button" className="btn wide" onClick={() => (setPicked(0), onOpenTeam(picked))}>
              Open their page
            </button>
          </div>
        </PopUp>
      )}
      {table && <AtTheTable rows={byNum} order={order} marks={marks} isManager={isManager} onMark={mark} onClose={() => setTable(false)} />}
    </section>
  );
}

const PickRatings = ({ row }) => (
  <div className="sq-pick-rates">
    <StarView value={row.sum.ratings} label={`${row.number}, our ratings`} />
    <dl>
      {RATINGS.map(([id]) => (
        <div key={id}>
          <dt>{STAR_NAMES[id]}</dt>
          <dd>{row.sum.ratings[id] == null ? 'Not rated' : `${one(row.sum.ratings[id])} of 5`}</dd>
        </div>
      ))}
    </dl>
  </div>
);

/* ---------- the list you drag ---------- */
function Order({ open, byNum, isManager, onTap, onMove, onOrder }) {
  const list = useRef(null);
  const items = useRef(new Map());
  const [dragging, setDragging] = useState(0);
  const cur = useRef(open);
  cur.current = open;
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);
  // Every row stays where it is in the page while you drag; the others slide
  // aside with a transform, and the order is saved when you let go (so nothing
  // is moved under your finger).
  const startDrag = (e, from) => {
    if (e.button > 0 || stop.current) return;
    const ul = list.current;
    const els = cur.current.map((n) => items.current.get(n));
    if (!ul || els.some((el) => !el)) return;
    e.preventDefault();
    const id = e.pointerId;
    const scr = scroller(ul);
    const at = els.map((el) => ({ el, top: el.offsetTop, h: el.offsetHeight }));
    const me = at[from];
    const gap = at[1] ? at[1].top - at[0].top - at[0].h : 0;
    const startY = e.clientY;
    const startScroll = scr.scrollTop;
    const total = ul.offsetHeight;
    let y = startY;
    let to = from;
    let raf = 0;
    ul.classList.toggle('moving', animOn('move'));
    setDragging(cur.current[from]);
    const apply = () => {
      const dy = Math.max(-me.top, Math.min(total - me.top - me.h, y - startY + (scr.scrollTop - startScroll)));
      const center = me.top + me.h / 2 + dy;
      to = at.filter((r, i) => i !== from && r.top + r.h / 2 < center).length;
      at.forEach((r, i) => {
        if (i === from) r.el.style.transform = `translateY(${dy}px)`;
        else if (from < to && i > from && i <= to) r.el.style.transform = `translateY(${-(me.h + gap)}px)`;
        else if (from > to && i >= to && i < from) r.el.style.transform = `translateY(${me.h + gap}px)`;
        else r.el.style.transform = '';
      });
    };
    // Near the top or bottom edge, the page scrolls on its own.
    const edge = () => {
      const box = scr === document.scrollingElement ? { top: 0, bottom: innerHeight } : scr.getBoundingClientRect();
      if (y < box.top + 80) scr.scrollTop -= 11;
      else if (y > box.bottom - 80) scr.scrollTop += 11;
      apply();
      raf = requestAnimationFrame(edge);
    };
    const onMovePtr = (ev) => ev.pointerId === id && (y = ev.clientY);
    const finish = (save) => {
      stop.current = null;
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMovePtr);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      at.forEach((r) => (r.el.style.transform = ''));
      ul.classList.remove('moving');
      setDragging(0);
      if (!save || to === from) return;
      const next = cur.current.slice();
      const [n] = next.splice(from, 1);
      next.splice(to, 0, n);
      onOrder(next, n);
    };
    const onUp = (ev) => ev.pointerId === id && (apply(), finish(true));
    const onCancel = (ev) => ev.pointerId === id && finish(false);
    stop.current = () => finish(false);
    window.addEventListener('pointermove', onMovePtr);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    raf = requestAnimationFrame(edge);
  };
  return (
    <ol className="sq-order" ref={list}>
      {open.map((n, i) => {
        const t = byNum.get(n);
        return (
          <li key={n} ref={(el) => void (el ? items.current.set(n, el) : items.current.delete(n))} className={dragging === n ? 'drag' : ''} data-pick={n}>
            {isManager && (
              <button
                type="button"
                className="sq-grip"
                onPointerDown={(e) => startDrag(e, i)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                  e.preventDefault();
                  onMove(n, e.key === 'ArrowUp' ? -1 : 1);
                }}
                aria-label={`Move ${n}. Drag, or use the up and down arrows.`}
              >
                <Icon name="grip" size={22} />
              </button>
            )}
            <button type="button" className="sq-pick-b" onClick={() => onTap(n)}>
              <span className="sq-place">{i + 1}</span>
              <span className="sq-pick-t">
                <b>{n}</b> <span className="sq-pick-name">{t?.name}</span>
                <span className="sq-why">{whyText(t)}</span>
              </span>
              {t?.score != null && (
                <span className="sq-pick-s">
                  <b>{score(t.score)}</b>
                  <small>of 5</small>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- Suggest order ---------- */
function Suggest({ rows, entries, marks, onClose, onPick }) {
  const ranks = useMemo(() => new Map(rows.filter((r) => r.rank?.rank).map((r) => [r.number, r.rank])), [rows]);
  const nums = useMemo(() => rows.map((r) => r.number), [rows]);
  const basis = pickBasis(nums, entries, { ranks });
  const seen = rows.filter((r) => r.info?.stats?.n && r.number !== TEAM_NUMBER).length;
  const first = (l) => tableOrder(l, marks).open.slice(0, 3).join(', ');
  const byRatings = useMemo(() => suggestOrder(nums, entries, undefined, { ranks }), [nums, entries, ranks]);
  const byCounts = useMemo(() => countedOrder(rows), [rows]);
  const how = basis === 'scores' ? 'By our 1 to 5 ratings' : basis === 'ranking' ? 'By the official ranking' : 'By team number';
  return (
    <PopUp title="Suggest order" onClose={onClose} className="sq-suggest">
      <p className="sq-hint">This sorts the whole list again. Teams marked picked or don’t pick stay marked, and you can undo it.</p>
      <button type="button" className="sq-choice" onClick={() => onPick(byRatings, basis === 'scores' ? 'Sorted by our ratings.' : `Sorted ${how.slice(0, 1).toLowerCase()}${how.slice(1)}.`)}>
        <b>{how}</b>
        <span>{basis === 'scores' ? 'The stars. TeleOp counts the most, then auto and reliability.' : basis === 'ranking' ? 'Nobody has rated a team yet.' : 'Nobody has rated a team yet, and there’s no ranking.'}</span>
        <small>Starts with {first(byRatings)}</small>
      </button>
      <button type="button" className="sq-choice" disabled={!seen} onClick={() => onPick(byCounts, 'Sorted by what the scouts counted.')}>
        <b>By what the scouts counted</b>
        <span>{seen ? 'Points and Pollen a match, more for teams a scout wants, less for breaking down.' : 'Nobody has counted a match yet.'}</span>
        {seen > 0 && <small>Starts with {first(byCounts)}</small>}
      </button>
    </PopUp>
  );
}

/* ---------- at the table ---------- */
function AtTheTable({ rows, order, marks, isManager, onMark, onClose }) {
  const [all, setAll] = useState(false);
  const wide = useMedia('(min-width: 900px)');
  const { open, gone } = tableOrder(order, marks);
  const next = rows.get(open[0]);
  const meta = (t) => [t?.rank?.rank ? `Officially #${t.rank.rank}` : '', t?.est != null ? `about ${Math.round(t.est)} points a match` : ''].filter(Boolean).join(', ');
  const small = (t) => [t?.rank?.rank ? `#${t.rank.rank}` : '', t?.score != null ? `rated ${one(t.score)}` : '', t?.est != null ? `${Math.round(t.est)} points` : ''].filter(Boolean).join(', ');
  const shown = [...open.slice(1), ...(all ? gone : [])];
  // The teams just moved up: a second tap would mark the next one too.
  const left = open.join();
  const was = useRef('');
  useLayoutEffect(() => {
    if (was.current === left) return;
    settle(600, was.current ? '.sq-nextup-btn, .sq-trow-b' : '');
    was.current = left;
  }, [left]);
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
  return (
    <Flow
      label="Pick list at the table"
      className={`sq-table${wide ? ' wide' : ''}`}
      onClose={onClose}
      head={<Head title="At the table" sub={`${open.length} left${isManager ? '. Tap Picked when one goes.' : ''}`} onBack={onClose} back="Back to the pick list" />}
    >
      <div className="sq-table-in">
        {next ? (
          <div className="sq-nextup">
            <span className="sq-nextup-l">Pick next</span>
            <b>{next.number}</b>
            <span className="sq-nextup-name">{next.name}</span>
            <span className="sq-nextup-meta">{cap(meta(next))}</span>
            <span className="sq-nextup-why">{whyText(next)}</span>
            {isManager && (
              <button type="button" className="sq-nextup-btn" onClick={() => onMark('taken', next.number)}>
                Picked
              </button>
            )}
          </div>
        ) : (
          <p className="sq-none">Nobody is left on the list.</p>
        )}
        <div className="sq-table-rest">
          {gone.length > 0 && (
            <label className="sq-keepit">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
              <span>Show teams that are gone</span>
            </label>
          )}
          <ol className="sq-trows">
            {shown.map((n) => {
              const t = rows.get(n);
              const took = marks.taken.includes(n);
              const no = !took && marks.dont.includes(n);
              return (
                <li key={n} className={took || no ? 'gone' : ''}>
                  <span className="sq-trow-t">
                    <b>{n}</b>
                    <span>{t?.name}</span>
                    <small>{no ? 'We won’t pick them' : took ? 'Another alliance picked them' : small(t)}</small>
                  </span>
                  {isManager && (
                    <button type="button" className="sq-trow-b" onClick={() => onMark(no ? 'dont' : 'taken', n)}>
                      {no ? 'Can pick' : took ? 'Not picked' : 'Picked'}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </Flow>
  );
}
