import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GIPHY_API_KEY } from '../config.js';
import { BackButton, PageRow, SearchBox, usePages } from '../help/pages.jsx';
import { enoughTyped, searchTopics } from '../help/search.js';
import '../help/help.css';
import '../controlsPage/controls.css';
import { FRONT, SUBPAGES, controlsPages, flip, offWords, searchList, stateOf, unflip } from '../controlsPage/pages.js';
import { Item } from '../controlsPage/Switches.jsx';
import { FilmSection, FourSection, LaunchCard, launchCard } from '../controlsPage/Launch.jsx';
import Accounts from '../controlsPage/Accounts.jsx';
import GifLookup from '../controlsPage/GifLookup.jsx';
import MoveToArcade from '../controlsPage/MoveToArcade.jsx';
import { SHOW_FOR, filmOf } from '../film/rules.js';
import { undoable } from '../undo.js';
import { useEscape } from '../util.js';
import { Icon } from './shell/icons.jsx';
import { Avatar, CloseIcon, Overlay } from './common.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { WhenSure } from './Waiting.jsx';

// Asher's Controls (controls.js): turn tabs, channels, and features off for
// everyone but him, preview what they see, launch 4.0, and get to Shutdown,
// Commands and Ads. Built like Help: a search box over a short list, and each
// part is its own page with Back. What's on each page: controlsPage/pages.js.
export default function ControlsPage({
  doc = {},
  // settings/controls has come in. Until then nothing can be switched: a list
  // saved now would leave out what's already off.
  ready = true,
  views,
  channels,
  people,
  shutdown,
  commandsOff,
  adsPaused = false,
  // Shutdown, Commands or Ads is open on top.
  covered,
  onSave,
  onPreview,
  onShutdown,
  onCommands,
  onAds,
  account,
  me,
  // { on, set(on) → { ok } or { error } }, and the bank's settings (Loans.jsx).
  loans = null,
  loanSettings = null,
  // Giving coins and what they're worth (CoinTools.jsx), and the coin season:
  // the owner's reset (CoinSeason.jsx CoinSeasonAdmin).
  coinTools = null,
  seasonTools = null,
  // settings/coinSeason, for the launch's new-season box.
  season = null,
  // 4.0 (settings/controls v4Live): launch(withReset) → { ok } or { error }.
  // Owner only, and never in Help or the update log.
  launch4 = null,
  // The launch film (src/film/useFilm.jsx box). Owner only, and never in Help
  // or the update log either.
  film = null,
  // 3.2, once: move past coin and game cards into #arcade (functions/moveArcade.js).
  moveToArcade = null,
  watchMoveToArcade = null,
  onClose,
}) {
  const nav = usePages();
  const { page, open, back, scroll } = nav;
  const [q, setQ] = useState('');
  // Kept here, not on the page: going back mid-launch mustn't lose "Launching…"
  // or what went wrong.
  const [four, setFour] = useState({ asking: false, reset: null, busy: false, msg: '', failed: false });
  const [filmNow, setFilmNow] = useState({ asking: false, busy: '', msg: '', at: 0 });
  // 4.0 turned back off, here or on another device: what the launch said is old.
  const liveNow = doc.v4Live === true;
  const wasLive = useRef(liveNow);
  useEffect(() => {
    if (wasLive.current && !liveNow) setFour((s) => (s.busy ? s : { asking: false, reset: null, busy: false, msg: '', failed: false }));
    wasLive.current = liveNow;
  }, [liveNow]);
  // A double tap on a row: the page opens under the finger, and the second tap
  // mustn't switch something off for everyone.
  const openedAt = useRef(0);
  useLayoutEffect(() => {
    openedAt.current = page ? performance.now() : 0;
  }, [page]);
  const tooSoon = (e) => {
    if (!page || !e.detail || performance.now() - openedAt.current > 350) return; // detail 0: from the keyboard
    e.preventDefault();
    e.stopPropagation();
  };
  // Escape closes what's on top first, then goes back one page, then closes this.
  useEscape(() => (page ? back() : onClose()), !covered);
  // Back from Shutdown, Commands or Ads: on the row that opened it.
  const opener = useRef('');
  useEffect(() => {
    if (covered || !opener.current) return;
    scroll.current?.querySelector(`[data-page="${opener.current}"]`)?.focus({ preventScroll: true });
    opener.current = '';
  }, [covered, scroll]);

  // ---------- on and off ----------
  // The newest lists: a second quick tap builds on the first, not on what was
  // on the screen before it.
  const latest = useRef(doc);
  const { off: offList, tabsOff, channelsOff } = doc;
  useLayoutEffect(() => {
    latest.current = doc;
  }, [offList?.join(), tabsOff?.join(), channelsOff?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (patch) => {
    latest.current = { ...latest.current, ...patch };
    return onSave(patch);
  };
  const butYou = doc.applyToMe ? '' : ' but you';
  // Each switch changes the whole team at once, so it offers Undo (puts
  // those back). More than one at a time off is asked about first, and so is a
  // group with some on and some off, since either way changes all of it.
  const turn = async (item, on) => {
    const { all, off, state } = stateOf(latest.current, item);
    const many = all.length > 1;
    if (many && state === 'mixed') {
      const names = off.length > 4 ? '' : ` Off now: ${off.map((s) => s.title).join(', ')}.`;
      const say = await confirmDialog({
        title: `${item.title}: ${off.length} of ${all.length} off`,
        body: `This changes all ${all.length} for everyone${butYou}.${names}`,
        okLabel: 'Turn all on',
        altLabel: 'Turn all off',
      });
      if (!say) return;
      on = say !== 'alt';
    } else if (many && !on && !(await askOff(item.title, all.length))) return;
    apply(item, on, many ? `${item.title}: all` : item.title);
  };
  const askOff = (title, n) =>
    confirmDialog({
      title: `Turn off all of ${title}?`,
      body: `All ${n} go away for everyone${butYou} right away. Nothing is deleted, and you can turn them back on here.`,
      okLabel: 'Turn all off',
      danger: true,
    });
  const apply = (item, on, what) => {
    const before = latest.current;
    save(flip(before, item, on).patch);
    undoable({ text: `${what} ${on ? 'on' : 'off'} for everyone`, undo: () => save(unflip(before, latest.current, item)) });
  };
  // Loans are the bank's (the server saves them), so it can say no.
  const [loanNow, setLoanNow] = useState({ want: null, busy: false, err: '' });
  const loansOn = loanNow.want ?? loans?.on;
  useEffect(() => {
    if (loanNow.want === loans?.on && !loanNow.busy) setLoanNow((s) => ({ ...s, want: null }));
  }, [loans?.on, loanNow]);
  const turnLoans = async (on) => {
    setLoanNow({ want: on, busy: true, err: '' });
    const r = await Promise.resolve(loans.set(on)).catch((e) => ({ error: e?.message || 'That didn’t go through.' }));
    setLoanNow(r?.ok ? { want: on, busy: false, err: '' } : { want: null, busy: false, err: r?.error || 'That didn’t go through.' });
  };
  const go = { flip: turn, save, loans: turnLoans };

  // ---------- the pages ----------
  const live = liveNow;
  const played = filmOf(doc);
  const hero = launch4 ? launchCard({ live, liveAt: doc.v4LiveAt, filmAt: film ? played?.at : 1 }) : '';
  const pages = useMemo(() => controlsPages({ views, channels }), [views, channels]);
  const has = (id) =>
    ({ launch: !!launch4, loans: !!loanSettings, loansOn: !!loans, cointools: !!coinTools, season: !!seasonTools, gifs: !!GIPHY_API_KEY, move: !!moveToArcade })[id] !== false;
  const labelOf = (id) => (id === 'launch' && live ? '4.0 and its film' : SUBPAGES[id]?.label || pages.find((p) => p.id === id)?.label);
  const iconOf = (id) => SUBPAGES[id]?.icon || pages.find((p) => p.id === id)?.icon;
  // The few words on the right of a row. Anything off is easy to spot.
  const noteOf = (id) => {
    const p = pages.find((x) => x.id === id);
    if (id === 'shutdown') return shutdown?.on ? <span className="ctl-off bad">On</span> : 'Off';
    if (id === 'commands') return commandsOff ? <span className="ctl-off">{commandsOff} off</span> : 'All on';
    if (id === 'season') return `Season ${season?.n >= 2 ? season.n : 1}`;
    if (id === 'launch') return live ? (played && Date.now() - played.at < SHOW_FOR ? 'Film is on' : 'On for everyone') : 'Only on for you';
    if (id === 'more') return doc.applyToMe ? 'Applies to you too' : commandsOff ? <span className="ctl-off">Commands: {commandsOff} off</span> : null;
    if (id === 'accounts' || id === 'people' || !p) return null;
    const off = [...stateOf(doc, p).off];
    if (id === 'coins' && loans && !loansOn) off.push({ title: 'Loans' });
    if (id === 'lab' && doc.labLog === 'off') off.push({ title: 'Lab log' });
    if (id === 'ads' && !off.length) return adsPaused ? <span className="ctl-off">Paused</span> : 'On';
    if (off.length) return <span className="ctl-off">{id === 'ads' ? 'Off' : offWords(off)}</span>;
    return id === 'lab' && doc.labLog === 'optional' ? 'Lab log optional' : 'All on';
  };
  const TOOLS = { shutdown: onShutdown, commands: onCommands, adsettings: onAds };
  const goTo = (id) => {
    if (!TOOLS[id]) return open(id);
    opener.current = id;
    TOOLS[id]();
  };
  const row = (id, where) => (
    <button key={id} type="button" className="help-row" data-page={id} onClick={() => goTo(id)}>
      <PageRow
        icon={iconOf(id)}
        title={
          where ? (
            <>
              {labelOf(id)} <span className="ctl-hint">In {where}</span>
            </>
          ) : (
            labelOf(id)
          )
        }
        note={<WhenSure of="?Controls">{noteOf(id)}</WhenSure>}
      />
    </button>
  );
  const items = (list) => list.map((i) => <Item key={i.id} item={i} doc={doc} go={go} ready={ready} loans={loans && { on: loansOn, busy: loanNow.busy, err: loanNow.err }} />);

  // ---------- search ----------
  const all = useMemo(() => searchList(pages, { has }), [pages, !!launch4, !!loans, !!loanSettings, !!coinTools, !!seasonTools, !!moveToArcade]); // eslint-disable-line react-hooks/exhaustive-deps
  const found = useMemo(() => searchTopics(all, q), [all, q]);
  const typed = found.length || enoughTyped(q) ? q.trim() : '';
  useLayoutEffect(() => {
    if (typed && scroll.current) scroll.current.scrollTop = 0;
  }, [typed, scroll]);

  const here = page && (pages.find((p) => p.id === page) || { id: page, items: [] });
  const under = nav.path.at(-2);
  const links = (here?.links || []).filter(has);
  const switches = here && stateOf(doc, here);

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog help help4 controls-page" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Controls">
          <div className="panel-head">
            {here && <BackButton pages={nav} to={under ? labelOf(under) : 'Controls'} />}
            <h2>{here ? labelOf(page) : 'Controls'}</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <p className="sr-only" role="status">
            {typed && !here ? `${found.length} found` : ''}
          </p>
          <div className="help-scroll" ref={scroll}>
            {!here ? (
              <>
                {hero && !typed && (
                  <WhenSure of="?Controls" lines={2}>
                    <LaunchCard show={hero} state={four} film={filmNow} onOpen={() => open('launch')} />
                  </WhenSure>
                )}
                <SearchBox key="search" value={q} onChange={setQ} placeholder="Find a switch, like “GIFs”" label="Search Controls" />
                {typed ? (
                  found.length ? (
                    <div className="ctl-card ctl-found">
                      {found.map((r) =>
                        r.page ? row(r.page, labelOf(SUBPAGES[r.page]?.in)) : <Item key={r.id} item={r.item} where={r.where} doc={doc} go={go} ready={ready} loans={loans && { on: loansOn, busy: loanNow.busy, err: loanNow.err }} />,
                      )}
                    </div>
                  ) : (
                    <div className="help-none">
                      <b>Nothing called “{typed}”</b>
                      <button className="btn" onClick={() => setQ('')}>
                        See everything
                      </button>
                    </div>
                  )
                ) : (
                  FRONT.map(([title, ids]) => (
                    <section key={title} className="ctl-group-of" aria-label={title}>
                      <h3>{title}</h3>
                      <div className="ctl-card">{ids.filter((id) => has(id) && !(id === 'launch' && hero)).map((id) => row(id))}</div>
                    </section>
                  ))
                )}
              </>
            ) : (
              <div className="help-page ctl-page" key={page} onClickCapture={tooSoon}>
                {here.items.length > 0 && <div className="ctl-card">{items(here.items)}</div>}
                {links.length > 0 && <div className="ctl-card">{links.map((id) => row(id))}</div>}
                {page === 'launch' && (
                  <WhenSure of="?Controls" lines={4}>
                    {launch4 && <FourSection live={live} launch={launch4} onSave={onSave} season={season} state={four} setState={setFour} />}
                    {film && <FilmSection film={played} live={live} box={film} state={filmNow} setState={setFilmNow} />}
                  </WhenSure>
                )}
                {page === 'people' && <SeeAs people={people} onPreview={onPreview} />}
                {page === 'accounts' && <Accounts people={people} account={account} me={me} />}
                {page === 'loans' && <div className="ctl-embed">{loanSettings}</div>}
                {page === 'cointools' && <div className="ctl-embed">{coinTools}</div>}
                {page === 'season' && <div className="ctl-embed">{seasonTools}</div>}
                {page === 'gifs' && <GifLookup />}
                {page === 'move' && <MoveToArcade run={moveToArcade} watch={watchMoveToArcade} channels={channels} />}
                {switches.all.length > 1 && (
                  <div className="ctl-foot">
                    <p>Off means hidden for everyone{butYou}. Nothing is deleted.</p>
                    {here.all && (
                      <div className="row gap wrap">
                        {switches.off.length > 0 && (
                          <button className="btn" disabled={!ready} onClick={() => apply(here, true, `${here.label}: all`)}>
                            Turn all on
                          </button>
                        )}
                        {switches.state !== 'off' && (
                          <button className="btn" disabled={!ready} onClick={async () => (await askOff(here.label, switches.all.length)) && apply(here, false, `${here.label}: all`)}>
                            Turn all off…
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </Overlay>
  );
}

// The app as someone else sees it. The bar at the top of it has Exit.
function SeeAs({ people, onPreview }) {
  return (
    <>
      <p className="ctl-lead">Tap a name to see the app the way they do. Exit, at the top, brings you back.</p>
      <div className="ctl-people">
        <button type="button" className="ctl-person" onClick={() => onPreview({ as: null })}>
          <span className="help-ic" aria-hidden="true">
            <Icon name="team" size={18} />
          </span>
          Any teammate
        </button>
        {people.map((p) => (
          <button key={p} type="button" className="ctl-person" onClick={() => onPreview({ as: p })}>
            <Avatar name={p} size={32} />
            <span className="grow">{p}</span>
          </button>
        ))}
      </div>
    </>
  );
}
