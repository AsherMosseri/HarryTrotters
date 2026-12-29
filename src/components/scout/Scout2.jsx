// Scout 2.0 (4.0): the Scout page for people with 4.0 (everyone else keeps
// Scout.jsx as it was). Teams with an estimate of their points and who still
// needs a pit scout or photo; a match scouted phase by phase (MatchScout);
// pit scouting with photos (PitScout); each team's page with one summary
// card, its autos laid over each other, and Compare (TeamPage.jsx); the pick
// list. Entries a partner site sent (scoutImports, functions/scoutFeed.js)
// show next to ours, marked with its name; Ours / Partner / All picks which
// count. A match scouted here is an ordinary scoutEntries doc (so the old
// screens still show its ratings, tags and note) with its details under the
// same id in scoutData. Nothing here pays coins.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { WhenSure } from '../Waiting.jsx';
import { Icon } from '../shell/icons.jsx';
import { useLocalStorage } from '../../util.js';
import { sameName } from '../../../functions/shared/team.js';
import { TEAM_NUMBER, sortMatches } from '../../../functions/shared/matches.js';
import { REQUESTS_TO } from '../../config.js';
import { balanced, rankText, summarize } from '../../../functions/shared/scout.js';
import { matchStats, scoutedIn, stillNeeded, tagsFromMatch } from '../../../functions/shared/scout2.js';
import { PickList } from './Picks.jsx';
import { AddTeam, PullBar, ScoreBadge, useScout } from './parts.jsx';
import { MatchScout } from './MatchScout.jsx';
import { PitScout } from './PitScout.jsx';
import { PartnerApps } from './PartnerApps.jsx';
import { SharedLine, useSharing } from './SharedLine.jsx';
import { Compare, TeamPage } from './TeamPage.jsx';
import './scout2.css';
import { PageTitle } from '../shell/ConnectionPill.jsx';

const TABS = [
  ['teams', 'Teams', 'team'],
  ['match', 'Scout a match', 'scout'],
  ['pit', 'Pit', 'wrench'],
  ['picks', 'Picks', 'order'],
];
export const SOURCES = [
  ['ours', 'Ours'],
  ['partner', 'Partner'],
  ['all', 'All'],
];
const DERIVED_TAGS = ['autoScores', 'brokeDown', 'penalties'];

// Both alliances of one of our matches, for before the full schedule is pulled.
function lineOf(m) {
  const us = [TEAM_NUMBER, ...(m.partners || [])];
  const them = m.opponents || [];
  const [red, blue] = m.alliance === 'blue' ? [them, us] : [us, them];
  return { label: m.label, number: m.number, time: m.time, red, blue, score: m.ours ? m.ours : null };
}

export default function Scout2({ actor, settings, matches, api, rename, onMakeTask = null, ask = null }) {
  const isManager = !!actor.admin;
  const isOwner = !!actor.admin && actor.name === REQUESTS_TO;
  const event = settings.compEvent?.code || '';
  const { teams: allTeams, entries: allEntries, picks } = useScout(api);
  const [allData, setData] = useState([]);
  const [allImports, setImports] = useState([]);
  const [eventDoc, setEventDoc] = useState(null);
  useEffect(() => api.subscribeScoutData?.(setData), [api]);
  useEffect(() => api.subscribeScoutImports?.(setImports), [api]);
  useEffect(() => api.subscribeEventMatches?.(event, setEventDoc), [api, event]);
  const [tab, setTab] = useLocalStorage('scout2-tab', 'teams');
  const [src, setSrc] = useLocalStorage('scout-src', 'all');
  const [detail, setDetail] = useState(0);
  const [compare, setCompare] = useState(null);
  const [prefill, setPrefill] = useState(null); // { team, n }
  const [pitFor, setPitFor] = useState(null); // { team, n }
  const [partners, setPartners] = useState(false);
  const [adding, setAdding] = useState(false);
  const sharing = useSharing(api);
  // The tour, or the pit screen's Scout button, asks for a tab.
  useEffect(() => {
    if (!ask?.tab || !TABS.some(([id]) => id === ask.tab)) return;
    setTab(ask.tab);
    setDetail(0);
    setCompare(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.n]);

  const up = (x) => String(x || '').toUpperCase();
  const inEvent = (x) => !event || !x.event || up(x.event) === up(event);
  const srcOk = (x) => src === 'all' || x.src === src;

  // Everything, in one shape per kind.
  const data = useMemo(() => {
    const details = new Map(allData.filter((x) => x.kind === 'match').map((x) => [x.id, x]));
    const entries = allEntries.filter(inEvent);
    const imports = allImports.filter(inEvent);
    const ours = entries.map((e) => {
      const det = details.get(e.id) || null;
      const { alliance, path, ...d } = det?.d || {};
      return { id: e.id, src: 'ours', team: Number(e.team), match: e.match || '', alliance: alliance || '', d, path: path ? { ...path } : null, ratings: e.ratings || {}, tags: e.tags || [], note: e.note || '', by: e.createdBy || '', at: e.createdAt || 0, entry: e, detail: det };
    });
    const partner = imports
      .filter((i) => (i.kind || 'match') === 'match')
      .map((i) => ({ id: i.id, src: 'partner', partner: i.partner, team: Number(i.team), match: i.match || '', alliance: i.alliance || '', d: i.d || {}, path: i.path || null, ratings: i.ratings || {}, tags: [], note: i.note || '', by: i.scouter || '', scouterTeam: i.scouterTeam, at: i.at || 0, approved: i.approved, nums: i.nums, extra: i.extra }));
    const pitsAll = allData.filter((x) => x.kind === 'pit').map((p) => ({ ...p, src: 'ours', team: Number(p.team) }));
    const partnerPits = imports.filter((i) => i.kind === 'pit').map((i) => ({ id: i.id, src: 'partner', partner: i.partner, team: Number(i.team), event: i.event, d: { ...(i.pit || {}), ...(i.photos ? { photos: i.photos.map((url) => ({ url })) } : {}) }, by: i.scouter || '', at: i.at || 0, approved: i.approved, extra: i.extra }));
    const extras = imports
      .filter((i) => ['rating', 'note', 'photo', 'video', 'auto'].includes(i.kind))
      .map((i) => ({ ...i, src: 'partner', team: Number(i.team), by: i.scouter || '' }));
    return { looks: [...ours, ...partner], pitsAll, pits: [...pitsAll.filter(inEvent), ...partnerPits], extras };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allData, allEntries, allImports, event]);

  // Per team: its looks, averages, autos, pit scouts, photos, videos, notes.
  const teamInfo = useMemo(() => {
    const counted = (x) => x.approved !== false;
    const map = new Map();
    const get = (n) => {
      if (!map.has(n)) map.set(n, { looks: [], ratingOnly: [], paths: [], pits: [], photos: [], videos: [], notes: [], autos: [] });
      return map.get(n);
    };
    for (const l of data.looks) if (srcOk(l)) get(l.team).looks.push(l);
    for (const p of data.pits) if (srcOk(p)) get(p.team).pits.push(p);
    for (const x of data.extras) {
      if (!srcOk(x)) continue;
      const t = get(x.team);
      if (x.kind === 'rating') t.ratingOnly.push(x);
      if (x.kind === 'note') t.notes.push(x);
      if (x.kind === 'video') t.videos.push(x);
      if (x.kind === 'photo') for (const url of x.photos || []) t.photos.push({ url, at: x.at, by: x.by, partner: x.partner, approved: x.approved });
      if (x.kind === 'auto' && x.path) t.autos.push(x);
    }
    for (const [, t] of map) {
      t.looks.sort((a, b) => (b.at || 0) - (a.at || 0));
      t.pits.sort((a, b) => (b.at || 0) - (a.at || 0));
      for (const p of t.pits) for (const ph of p.d?.photos || []) t.photos.push({ ...ph, at: ph.at || p.at, by: ph.by || p.by, partner: p.partner, approved: p.approved });
      t.photos = t.photos.filter(counted).sort((a, b) => (b.at || 0) - (a.at || 0));
      const used = t.looks.filter(counted);
      t.sum = summarize([...used, ...t.ratingOnly.filter(counted)].map((x) => ({ ratings: x.ratings || {}, tags: x.tags || [] })));
      // The matches that count (a partner's entry turned down doesn't), the
      // same number the team page shows ("From N scouted matches").
      t.sum.n = scoutedIn(t.looks);
      t.stats = matchStats(used);
      t.paths = [
        ...used.filter((l) => l.path?.pts?.length).map((l) => ({ id: l.id, src: l.src, path: l.path, match: l.match })),
        ...t.autos.filter(counted).map((a) => ({ id: a.id, src: 'partner', path: a.path, name: a.name })),
      ];
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, src]);
  // "N matches scouted" in the header: the selected source's, counted ones only.
  const scouted = useMemo(() => scoutedIn(data.looks, src), [data, src]);
  const empty = { looks: [], paths: [], pits: [], photos: [], videos: [], notes: [], autos: [], ratingOnly: [], sum: summarize([]), stats: matchStats([]) };
  const infoOf = (n) => teamInfo.get(n) || empty;

  const rows = useMemo(() => {
    const listed = allTeams.filter((t) => !event || !t.event || t.event === event);
    const nums = new Set(listed.map((t) => t.number));
    // A team only a partner (or a pit scout) has seen still gets a row.
    const extra = [...teamInfo.keys()].filter((n) => !nums.has(n) && n > 0).map((n) => ({ number: n, name: '', id: String(n), virtual: true }));
    return [...listed, ...extra]
      .sort((a, b) => a.number - b.number)
      .map((t) => {
        const info = teamInfo.get(t.number) || empty;
        return { ...t, sum: info.sum, score: balanced(info.sum), est: info.stats.est.total, info };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allTeams, teamInfo, event]);
  const needed = useMemo(
    () => stillNeeded(rows.filter((r) => !r.virtual && r.number !== TEAM_NUMBER).map((r) => r.number), data.pits, data.extras.filter((x) => x.kind === 'photo')),
    [rows, data],
  );
  // For the pick list's Suggest order: our ratings and the partner's.
  const pickEntries = useMemo(() => {
    const out = [];
    for (const [n, t] of teamInfo) for (const x of [...t.looks, ...t.ratingOnly]) if (x.approved !== false) out.push({ team: n, ratings: x.ratings || {}, tags: x.tags || [] });
    return out;
  }, [teamInfo]);
  const schedule = useMemo(() => {
    if (eventDoc?.matches?.length) return sortMatches(eventDoc.matches.filter((m) => m.label));
    return sortMatches(matches.filter((m) => m.label && (!m.event || !event || up(m.event) === up(event))).map(lineOf));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventDoc, matches, event]);

  const mineOf = (e) => e.createdByUid === actor.uid || sameName(rename(e.createdBy || ''), actor.name);
  const canEdit = (look) => look.src === 'ours' && (isManager || mineOf(look.entry));
  const addTeamIfNew = (n) => {
    if (!allTeams.some((t) => t.number === n)) api.saveScoutTeam({ number: n, name: '', event, source: 'typed' });
  };
  const saveMatch = ({ entry, detail: d }) => {
    addTeamIfNew(entry.team);
    api.createScoutMatch({ ...entry, event }, d);
  };
  const updateMatch = (look, { entry, detail: d }) => {
    const tags = [...new Set([...(look.tags || []).filter((t) => !DERIVED_TAGS.includes(t)), ...tagsFromMatch(d)])];
    api.updateScoutMatch(look.id, { match: entry.match, ratings: entry.ratings, tags, note: entry.note }, d, look.detail);
  };
  const go = (t) => {
    setTab(t);
    setDetail(0);
    setCompare(null);
  };
  const shown = TABS.some(([id]) => id === tab) ? tab : 'teams';
  const open = detail ? rows.find((t) => t.number === detail) || { number: detail, name: '', sum: summarize([]), info: empty } : null;
  const sourceBar = (
    <div className="segmented s2-src" role="radiogroup" aria-label="Whose scouting counts" data-tour="scout-source">
      {SOURCES.map(([id, label]) => (
        <button key={id} role="radio" aria-checked={src === id} className={`plain-seg${src === id ? ' on' : ''}`} onClick={() => setSrc(id)}>
          {label}
        </button>
      ))}
    </div>
  );

  // The team list's search and its "more" chips live here, so they're still
  // there when you come back from a team.
  const [listQ, setListQ] = useState('');
  const [allNeeded, setAllNeeded] = useState(false);
  // The team list (not a team, Compare or another tab) has the event line and Partner apps.
  const list = shown === 'teams' && !open && !compare;
  // A team, Compare or another tab starts at the top of the page. Back from
  // a team you opened in the list: the list is where you left it.
  const firstView = useRef(true);
  const listAt = useRef(null);
  const openTeam = (n) => {
    listAt.current = scrollerOf(document.querySelector('main.s2'))?.scrollTop ?? null;
    setDetail(n);
  };
  useLayoutEffect(() => {
    if (firstView.current) return void (firstView.current = false);
    const at = listAt.current;
    if (list && at != null) {
      listAt.current = null;
      const el = scrollerOf(document.querySelector('main.s2'));
      if (el) el.scrollTop = at;
      return;
    }
    if (list || shown !== 'teams' || compare) listAt.current = null;
    document.querySelector('main.s2')?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }, [shown, detail, !!compare]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <main className="content scout s2">
      <header className="sc-head s2-head">
        <div>
          <PageTitle className="sc-title">Scout</PageTitle>
          {list && (
            <p className="muted small">
              {event ? (
                <>
                  {settings.compEvent?.name || event} · <span className="mono">{rows.length}</span> teams · <span className="mono">{scouted}</span> {scouted === 1 ? 'match' : 'matches'} scouted
                </>
              ) : (
                'Scout matches and pits, see every team, and make the pick list.'
              )}
            </p>
          )}
        </div>
        {isOwner && list && (
          <button className="btn s2-partner-btn" onClick={() => setPartners(true)} data-tour="scout-partners">
            <Icon name="link" size={16} /> Partner apps
          </button>
        )}
      </header>
      <div className="segmented sc-tabs" role="tablist" aria-label="Scout">
        {TABS.map(([id, label, icon]) => (
          <button key={id} role="tab" aria-selected={shown === id} className={`plain-seg${shown === id ? ' on' : ''}`} onClick={() => go(id)} data-tour={`scout-tab-${id}`}>
            <Icon name={icon} size={16} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {shown === 'teams' &&
        (compare ? (
          <Compare rows={rows} picked={compare} onPick={setCompare} onClose={() => setCompare(null)} onOpenTeam={(n) => (setCompare(null), setDetail(n))} sourceBar={sourceBar} />
        ) : open ? (
          <TeamPage
            team={open}
            info={open.info || infoOf(open.number)}
            actor={actor}
            isManager={isManager}
            canEdit={canEdit}
            api={api}
            event={event}
            picks={picks}
            sourceBar={sourceBar}
            src={src}
            onMakeTask={onMakeTask}
            onBack={() => setDetail(0)}
            onScout={() => (setPrefill({ team: open.number, n: Date.now() }), go('match'))}
            onPit={() => (setPitFor({ team: open.number, n: Date.now() }), go('pit'))}
            onCompare={() => setCompare([open.number])}
            onUpdateMatch={updateMatch}
            schedule={schedule}
            rows={rows}
            pitsAll={data.pitsAll}
          />
        ) : (
          <TeamsList
            rows={rows}
            needed={needed}
            settings={settings}
            isManager={isManager}
            event={event}
            api={api}
            sourceBar={sourceBar}
            q={listQ}
            setQ={setListQ}
            allNeeded={allNeeded}
            setAllNeeded={setAllNeeded}
            onOpen={openTeam}
            onAdd={() => setAdding(true)}
            onCompare={() => setCompare([])}
            onPit={(n) => (setPitFor({ team: n, n: Date.now() }), go('pit'))}
          />
        ))}
      {shown === 'match' && (
        <section className="sc-sec">
          <SharedLine names={sharing.match} />
          <MatchScout key={prefill?.n || 0} teams={rows} schedule={schedule} initial={prefill?.team ? { team: prefill.team, alliance: allianceIn(schedule, prefill.team) } : {}} onSave={saveMatch} />
        </section>
      )}
      {shown === 'pit' && (
        <section className="sc-sec">
          <SharedLine names={sharing.pit} />
          <PitScout key={pitFor?.n || 0} teams={rows} pits={data.pitsAll} event={event} needed={needed.filter((t) => !t.pit)} prefillTeam={pitFor?.team || 0} api={api} />
        </section>
      )}
      {shown === 'picks' && (
        <PickList rows={rows.filter((r) => !r.virtual)} picks={picks} isManager={isManager} entries={pickEntries} api={api} onOpenTeam={(n) => (go('teams'), setDetail(n))} />
      )}
      {adding && <AddTeam teams={allTeams} event={event} api={api} onClose={() => setAdding(false)} />}
      {partners && <PartnerApps api={api} onClose={() => (setPartners(false), sharing.refresh())} />}
    </main>
  );
}

// The box that scrolls the page around el (the app's main area, or the page).
function scrollerOf(el) {
  for (let x = el?.parentElement; x && x !== document.body; x = x.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight) return x;
  }
  return document.scrollingElement;
}

// A team's alliance in the next match it's in (for "Scout this team").
function allianceIn(schedule, n) {
  const m = schedule.find((x) => !x.score && ((x.red || []).includes(n) || (x.blue || []).includes(n)));
  return m ? ((m.red || []).includes(n) ? 'red' : 'blue') : '';
}

const SORTS = [
  ['number', 'Number'],
  ['points', 'Points'],
  ['rank', 'Rank'],
  ['score', 'Rating'],
];

function TeamsList({ rows, needed, settings, isManager, event, api, sourceBar, q, setQ, allNeeded, setAllNeeded, onOpen, onAdd, onCompare, onPit }) {
  const [sort, setSort] = useLocalStorage('scout2-sort', 'number');
  const neededFor = new Map(needed.map((t) => [t.number, t]));
  const shown = useMemo(() => {
    const text = q.trim().toLowerCase().replace(/^#/, '');
    const list = rows.filter((t) => !text || String(t.number).startsWith(text) || (t.name || '').toLowerCase().includes(text));
    const by = {
      number: (a, b) => a.number - b.number,
      points: (a, b) => (b.est ?? -1) - (a.est ?? -1) || a.number - b.number,
      rank: (a, b) => (a.rank?.rank || 999) - (b.rank?.rank || 999) || a.number - b.number,
      score: (a, b) => (b.score ?? -1) - (a.score ?? -1) || a.number - b.number,
    }[sort] || ((a, b) => a.number - b.number);
    return [...list].sort(by);
  }, [rows, q, sort]);
  return (
    <section className="sc-sec">
      {sourceBar}
      {needed.length > 0 && (
        <div className="s2-needed" data-tour="scout-needs">
          <div className="s2-needed-head">
            <b>Still need scouting here</b>
            <span className="muted small">
              <span className="mono">{needed.length}</span> {needed.length === 1 ? 'team' : 'teams'} without a pit scout or a photo
            </span>
          </div>
          <div className="sc-chips">
            {(allNeeded ? needed : needed.slice(0, 10)).map((t) => (
              <button key={t.number} type="button" className="sc-chip s2-need-chip" onClick={() => onPit(t.number)} title={!t.pit ? 'Needs a pit scout' : 'Needs a photo'}>
                <b className="mono">{t.number}</b>
                <span className="muted small">{!t.pit && !t.photo ? 'pit, photo' : !t.pit ? 'pit' : 'photo'}</span>
              </button>
            ))}
            {needed.length > 10 && (
              <button type="button" className="text-btn" onClick={() => setAllNeeded(!allNeeded)}>
                {allNeeded ? 'Fewer' : `${needed.length - 10} more`}
              </button>
            )}
          </div>
        </div>
      )}
      <div className="sc-bar">
        <label className="sc-search">
          <Icon name="search" size={16} />
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number or name" inputMode="search" aria-label="Find a team" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        </label>
        <div className="segmented sc-sorts kb-fold" role="radiogroup" aria-label="Sort by">
          {SORTS.map(([id, label]) => (
            <button key={id} role="radio" aria-checked={sort === id} className={`plain-seg${sort === id ? ' on' : ''}`} onClick={() => setSort(id)}>
              {label}
            </button>
          ))}
        </div>
        <button className="btn kb-fold" onClick={onCompare} data-tour="scout-compare">
          <Icon name="swap" size={16} /> Compare
        </button>
        <button className="btn kb-fold" onClick={onAdd}>
          <Icon name="plus" size={16} /> Add team
        </button>
      </div>
      <PullBar settings={settings} isManager={isManager} event={event} api={api} hasTeams={rows.length > 0} />
      {rows.length === 0 ? (
        <p className="sc-empty"><WhenSure of="?ScoutTeams" lines={2}>{isManager ? 'No teams yet. Pull them from FTC Events above, or add them by hand.' : 'No teams yet. Team management pulls them from FTC Events; you can also add one by hand.'}</WhenSure></p>
      ) : shown.length === 0 ? (
        <p className="sc-empty">No team matches “{q}”.</p>
      ) : (
        <ul className="sc-teams">
          {shown.map((t) => {
            const need = neededFor.get(t.number);
            return (
              <li key={t.number}>
                <button className={`sc-team${t.number === TEAM_NUMBER ? ' us' : ''}`} onClick={() => onOpen(t.number)}>
                  <span className="sc-num mono">{t.number}</span>
                  <span className="sc-team-main">
                    <b>{t.name || 'No name yet'}</b>
                    <span className="muted small">
                      {t.rank?.rank ? <span className="mono">{rankText(t.rank)}</span> : t.city || 'Not ranked yet'}
                    </span>
                    {need && <span className="s2-need-tag">{!need.pit ? 'Needs pit scout' : 'Needs photo'}</span>}
                  </span>
                  <span className="sc-team-side">
                    {t.est != null ? (
                      <span className="s2-est-badge" title="About this many points a match, from scouted matches">
                        <b className="mono">{Math.round(t.est)}</b>
                        <span className="muted tiny">pts</span>
                      </span>
                    ) : (
                      <ScoreBadge value={t.score} />
                    )}
                    <span className="muted tiny">
                      <span className="mono">{t.sum.n}</span> {t.sum.n === 1 ? 'match' : 'matches'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

