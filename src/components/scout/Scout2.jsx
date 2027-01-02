// Scout (4.0): the Scout page for people with 4.0 (everyone else keeps
// Scout.jsx as it was). It opens on the next match: tap the robot you want to
// watch and count (Home.jsx, Count.jsx). Under it: pit scouting (Pit.jsx), the
// pick list (Picks2.jsx), all teams, Compare and each team's page
// (TeamPage.jsx), and for the owner the partner apps. Every screen is one step
// deeper, and back (the button, or the phone's own) comes out one at a time.
//
// Entries a partner site sent (scoutImports, functions/scoutFeed.js) show next
// to ours, marked with its name; Ours / Partner / All picks which count. A
// match scouted here is an ordinary scoutEntries doc (so the old screens still
// show its ratings, tags and note) with its details under the same id in
// scoutData. Nothing here pays coins.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { WhenSure } from '../Waiting.jsx';
import { Icon } from '../shell/icons.jsx';
import { firstName, useLocalStorage } from '../../util.js';
import { confirmDialog } from '../Dialogs.jsx';
import { undoable } from '../../undo.js';
import { sameName } from '../../../functions/shared/team.js';
import { TEAM_NUMBER, sortMatches, withDelay } from '../../../functions/shared/matches.js';
import { REQUESTS_TO } from '../../config.js';
import { balanced, rankText, summarize } from '../../../functions/shared/scout.js';
import { teamDay } from '../../../functions/shared/coins.js';
import { searchTeams } from '../../../functions/shared/teamSearch.js';
import { isClaim, matchStats, scoutedIn, stillNeeded, watching } from '../../../functions/shared/scout2.js';
import { AddTeam, PullBar, ScoreBadge, useScout } from './parts.jsx';
import { PartnerApps } from './PartnerApps.jsx';
import { SharedLine, useSharing } from './SharedLine.jsx';
import { Compare, TeamPage } from './TeamPage.jsx';
import { Home, isOver, labelAfter, nextScheduled } from './Home.jsx';
import { CountFlow } from './Count.jsx';
import { PitFlow, PitPage, pitStates } from './Pit.jsx';
import { PicksPage } from './Picks2.jsx';
import { Head, list, useNow } from './pieces.jsx';
import { useBack } from './backSteps.js';
import { isStuck, pitForm, startPhotos, useScoutPhotos } from './photoQueue.js';
import { settle } from './secondTap.js';
import { asideMatches, countingNow, dropAside, dropMatch, keepMatch, loadMatch, loadPits, returnMatch, setAside, useDrafts } from './scoutDrafts.js';
import { emptyMatch, fromSaved, matchStarted, sameMatch, tagsAfter, toSave } from './matchModel.js';
import { tableOrder } from './pickText.js';
import './scout2.css';
import './scout4.css';
import { PageTitle } from '../shell/ConnectionPill.jsx';

export const SOURCES = [
  ['ours', 'Ours'],
  ['partner', 'Partner'],
  ['all', 'All'],
];

// Both alliances of one of our matches, for before the full schedule is pulled.
function lineOf(m) {
  const us = [TEAM_NUMBER, ...(m.partners || [])];
  const them = m.opponents || [];
  const [red, blue] = m.alliance === 'blue' ? [them, us] : [us, them];
  return { label: m.label, number: m.number, time: m.time, red, blue, score: m.ours ? m.ours : null, ...(m.done ? { done: true } : {}) };
}

// The screens under the front page, as others ask for them ('scout:pit').
let lastAsk = 0;
const SCREENS = { pit: 'pit', picks: 'picks', teams: 'teams' };

export default function Scout2({ actor, settings, matches, api, rename, onMakeTask = null, ask = null }) {
  const isManager = !!actor.admin;
  const isOwner = !!actor.admin && actor.name === REQUESTS_TO;
  const me = actor.name;
  // Whose half-done scouting this is. Nobody's while the owner looks at the app
  // as somebody else: nothing is saved there, so nothing kept may go.
  const keeper = actor.preview ? '' : me;
  const drafts = useDrafts();
  const event = settings.compEvent?.code || '';
  const { teams: allTeams, entries: allEntries, picks } = useScout(api);
  const [allData, setData] = useState([]);
  const [allImports, setImports] = useState([]);
  const [eventDoc, setEventDoc] = useState(null);
  useEffect(() => api.subscribeScoutData?.(setData), [api]);
  useEffect(() => api.subscribeScoutImports?.(setImports), [api]);
  useEffect(() => api.subscribeEventMatches?.(event, setEventDoc), [api, event]);
  const [src, setSrc] = useLocalStorage('scout-src', 'all');
  const sharing = useSharing(api);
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
      // (A pit scout added to by somebody else has the first one's photos too.)
      t.photos = t.photos
        .filter(counted)
        .sort((a, b) => (b.at || 0) - (a.at || 0))
        .filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i);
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
  // "N matches scouted": the selected source's, counted ones only.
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
  // With the field running behind, the times as they are now, like everywhere
  // else (our own matches come in already moved).
  const day = teamDay(useNow(60000));
  const schedule = useMemo(() => {
    if (eventDoc?.matches?.length) return sortMatches(withDelay(eventDoc.matches.filter((m) => m.label), settings, day));
    return sortMatches(matches.filter((m) => m.label && (!m.event || !event || up(m.event) === up(event))).map(lineOf));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventDoc, matches, event, settings.compDelay, day]);

  const mineOf = (e) => e.createdByUid === actor.uid || sameName(rename(e.createdBy || ''), actor.name);
  const canEdit = (look) => look.src === 'ours' && (isManager || mineOf(look.entry));
  const addTeamIfNew = (n) => {
    if (!allTeams.some((t) => t.number === n)) api.saveScoutTeam({ number: n, name: '', event, source: 'typed' });
  };
  const saveMatch = ({ entry, detail: d }) => {
    addTeamIfNew(entry.team);
    return api.createScoutMatch({ ...entry, event }, d);
  };
  const updateMatch = (look, { entry, detail: d }) =>
    api.updateScoutMatch(look.id, { team: look.team, event: look.entry.event || '', match: entry.match, ratings: entry.ratings, tags: tagsAfter(look.tags, d), note: entry.note }, d, look.detail);

  /* ---------- where you are ---------- */
  // The front page, then whatever was opened from it, top last:
  // { at: 'pit' | 'picks' | 'teams' | 'team' | 'compare', n, teams, top }.
  const [stack, setStack] = useState([]);
  const here = stack[stack.length - 1] || { at: 'home' };
  const page = useRef(null);
  const homeTop = useRef(0);
  const back2 = useRef(null); // where the page was, for the screen you come back to
  const topOf = () => scrollerOf(page.current)?.scrollTop || 0;
  const openScreen = (next) => {
    const top = topOf();
    if (!stack.length) homeTop.current = top;
    setStack((s) => [...s.map((x, i) => (i === s.length - 1 ? { ...x, top, edit: null } : x)), next]);
  };
  const goBack = () => {
    back2.current = stack.length > 1 ? stack[stack.length - 2].top || 0 : homeTop.current;
    setStack((s) => s.slice(0, -1));
  };
  const goHome = () => setStack([]);
  const openTeam = (n) => openScreen({ at: 'team', n });
  const setCompared = (teams) => setStack((s) => s.map((x, i) => (i === s.length - 1 ? { ...x, teams } : x)));
  // A screen you open starts at its top; one you come back to is where you left it.
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) return void (first.current = false);
    const at = back2.current;
    back2.current = null;
    if (at != null) {
      const el = scrollerOf(page.current);
      if (el) el.scrollTop = at;
      return;
    }
    page.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }, [here.at, here.n, stack.length]);

  /* ---------- a match ---------- */
  // m: the one being counted (or null). It's kept on this device on every
  // tap; kept: the one that was, to go on with.
  const [m, setM] = useState(null);
  const [practice, setPractice] = useState(false);
  const [kept, setKept] = useState(() => loadMatch(keeper, { event }));
  const [match, setMatch] = useState(''); // '': the next one
  const [said, setSaid] = useState('');
  const counting = !!m && !practice;
  useEffect(() => {
    countingNow(counting);
    return () => countingNow(false);
  }, [counting]);
  useEffect(() => {
    if (!counting) setKept(loadMatch(keeper, { event }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keeper, event, drafts]);
  // The ones that came back while another was open (scoutDrafts.js).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // (Not a change that did get there after all: sent later, by itself.)
  const aside = useMemo(() => {
    const there = (x) => data.looks.some((l) => l.src === 'ours' && l.id === x.look && sameMatch(fromSaved(l), x));
    return asideMatches(keeper).filter((x) => (!event || !x.event || x.event === event) && !(x.why === 'edit' && there(x)));
  }, [keeper, event, drafts, data.looks]);
  useEffect(() => {
    if (m && !practice) keepMatch(keeper, m);
  }, [m, practice, keeper]);
  const apiNow = useRef(api);
  apiNow.current = api;
  const claimed = m && !practice ? `${m.team}|${m.match}` : '';
  useEffect(() => {
    if (!claimed) return undefined;
    const [team, label] = claimed.split('|');
    // Said again now and then: a note this old is ignored, and the robot may
    // have been picked long before its match.
    const tell = () => apiNow.current.saveScoutClaim?.({ team: Number(team), event, match: label });
    tell();
    const t = setInterval(tell, 5 * 60000);
    return () => {
      clearInterval(t);
      apiNow.current.clearScoutClaim?.();
    };
  }, [claimed, event]);
  const nameOf = (n) => firstName(rename(n || '') || 'Somebody');
  const teamName = (n) => rows.find((r) => r.number === n)?.name || '';
  const watch = async (team, label = '', alliance = '') => {
    if (kept && kept.team === team && (kept.match === label || !label)) return resume();
    if (kept && !(await confirmDialog({ title: `Throw away ${kept.team}${kept.match ? ` in ${kept.match}` : ''}?`, body: 'You started counting them and didn’t save it. Only one match can be open at a time.', okLabel: 'Throw it away', danger: true }))) return;
    dropMatch(keeper);
    setKept(null);
    setSaid('');
    setPractice(false);
    setM(emptyMatch({ team, match: label, alliance: alliance || allianceIn(schedule, team, label), event, name: teamName(team) }));
  };
  const tryIt = () => {
    setPractice(true);
    setM(emptyMatch({ team: 0, alliance: 'red' }));
  };
  const resume = () => {
    setPractice(false);
    setM({ ...kept, name: teamName(kept.team) || kept.name });
  };
  const leaveMatch = () => {
    if (!practice) setKept(m && matchStarted(m) ? m : null);
    setM(null);
    setPractice(false);
  };
  const throwAway = () => {
    const was = kept;
    dropMatch(keeper);
    setKept(null);
    undoable({
      text: `Threw away ${was.team}${was.match ? ` in ${was.match}` : ''}.`,
      undo: () => returnMatch(keeper, was, 'undo'),
    });
  };
  // One that came back: open it again (the one that's started waits here
  // instead). A change to a saved match opens on its team's page, to look at
  // before it's saved: that match may have been changed since.
  const resumeAside = (x) => {
    const { aside: id, why, look: lookId, saw, ...was } = x;
    if (why === 'edit') {
      const look = data.looks.find((l) => l.src === 'ours' && l.id === lookId);
      if (!look) return api.tell('That match isn’t here. Somebody may have deleted it.');
      setSaid('');
      return openScreen({ at: 'team', n: look.team, edit: { look, was, saw, aside: id } });
    }
    dropAside(keeper, id);
    if (kept) setAside(keeper, kept, 'undo');
    dropMatch(keeper);
    setKept(null);
    setSaid('');
    setPractice(false);
    setM({ ...was, name: teamName(was.team) || was.name });
  };
  const throwAside = (x) => {
    dropAside(keeper, x.aside);
    undoable({ text: `Threw away ${x.team}${x.match ? ` in ${x.match}` : ''}.`, undo: () => setAside(keeper, x, x.why) });
  };
  const saveIt = () => {
    settle(); // the tab bar is under Save
    if (practice) return leaveMatch();
    const was = m;
    const { team, match: label } = m;
    saveMatch(toSave(m)).then((ok) => {
      // Turned down: it's back on the front page, next to one you may have
      // started since.
      if (ok !== false) return;
      setAside(keeper, was, 'save');
      setSaid('');
    });
    dropMatch(keeper);
    setKept(null);
    setM(null);
    goHome();
    // On to the next match. (Not past the end of the schedule.)
    // (One with no match number was some other match: the page stays on its own.)
    const then = label ? labelAfter(schedule, label) : '';
    if (then) setMatch(then === nextScheduled(schedule)?.label ? '' : then);
    const place = tableOrder(picks.order || [], { dont: picks.dont, taken: picks.taken }).open.indexOf(team) + 1;
    requestAnimationFrame(() => page.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' }));
    setSaid(`Saved ${team}${label ? ` in ${label}` : ''}.${place ? ` They’re number ${place} on the pick list.` : ''}`);
  };

  /* ---------- pits ---------- */
  const [pit, setPit] = useState(null); // { team, photo }
  const [pitSaid, setPitSaid] = useState('');
  const [draftsAt, setDraftsAt] = useState(0);
  // Photos from the pits still on this device go up (again) once Scout opens.
  const photosHere = useScoutPhotos(keeper);
  useEffect(() => void (keeper && startPhotos(api, keeper)), [api, keeper]);
  // (One with only a photo so far is started too.)
  const pitDrafts = useMemo(() => {
    const out = loadPits(keeper, { event });
    for (const x of photosHere) if (x.form === pitForm(event, x.team) && !out.has(x.team)) out.set(x.team, {});
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keeper, event, draftsAt, drafts, photosHere]);
  const stuckPhotos = photosHere.filter(isStuck).length;
  const findBox = useRef(null);
  const openPit = (team, photo = null) => {
    setPitSaid('');
    setPit({ team, photo });
  };
  const closePit = () => {
    setPit(null);
    setDraftsAt((n) => n + 1);
  };
  const states = useMemo(() => pitStates(data.pitsAll, event), [data.pitsAll, event]);
  const listed = rows.filter((r) => !r.virtual && r.number !== TEAM_NUMBER);
  const pitLeft = listed.filter((r) => !states.get(r.number)?.done).length;

  /* ---------- others open a screen here ---------- */
  const [adding, setAdding] = useState(false);
  const [partners, setPartners] = useState(false);
  // The tour, or the pit screen's Scout button. The tour's stops need the
  // thing they talk about on the screen: counting opens as practice (nothing
  // is saved), and a pit opens on the first team left.
  useEffect(() => {
    // (Once each: coming back to Scout later doesn't open it again.)
    if (!ask?.tab || ask.n === lastAsk) return;
    lastAsk = ask.n;
    const at = SCREENS[ask.tab];
    setM(null);
    setPit(null);
    setPartners(false);
    setAdding(false);
    setStack(at ? [{ at }] : []);
    if (!ask.tour) return;
    if (ask.tab === 'match') tryIt();
    if (ask.tab === 'pit') setPit({ team: listed.find((r) => !states.get(r.number)?.done)?.number || listed[0]?.number || TEAM_NUMBER, photo: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.n]);

  /* ---------- the screens ---------- */
  const hasPartner = allImports.length > 0;
  // With nothing from a partner there's nothing to choose, and a choice made
  // back then doesn't hide our own.
  useEffect(() => {
    if (!hasPartner && src === 'partner') setSrc('all');
  }, [hasPartner, src, setSrc]);
  const sourceBar = hasPartner ? (
    <div className="segmented s2-src" role="radiogroup" aria-label="Whose scouting counts" data-tour="scout-source">
      {SOURCES.map(([id, label]) => (
        <button key={id} role="radio" aria-checked={src === id} className={`plain-seg${src === id ? ' on' : ''}`} onClick={() => setSrc(id)}>
          {label}
        </button>
      ))}
    </div>
  ) : null;
  // The team list's search and its "more" chips live here, so they're still
  // there when you come back from a team.
  const [listQ, setListQ] = useState('');
  const [allNeeded, setAllNeeded] = useState(false);
  const order = tableOrder((picks.order || []).filter((n) => rows.some((r) => r.number === n)), { dont: picks.dont, taken: picks.taken }).open;
  const plural = (n, a, b = `${a}s`) => `${n} ${n === 1 ? a : b}`;
  const homeRows = [
    { id: 'pit', title: 'Pit scouting', icon: 'wrench', sub: stuckPhotos ? `${plural(stuckPhotos, 'photo')} ${stuckPhotos === 1 ? 'isn’t' : 'aren’t'} up yet` : pitDrafts.size ? `You started ${list([...pitDrafts.keys()].slice(0, 3).map(String))}` : listed.length ? (pitLeft ? `${plural(pitLeft, 'team')} left to visit` : 'Every team is done') : 'Photos and five quick questions', onClick: () => openScreen({ at: 'pit' }), tour: 'scout-tab-pit' },
    { id: 'picks', title: 'Pick list', icon: 'order', sub: order.length ? `First: ${order.slice(0, 3).join(', ')}` : 'Who we’d want as partners', onClick: () => openScreen({ at: 'picks' }), tour: 'scout-tab-picks' },
    { id: 'teams', title: 'All teams', icon: 'team', sub: rows.length ? `${plural(rows.length, 'team')}, ${plural(scouted, 'match', 'matches')} scouted` : 'Every team here, and what we know', onClick: () => openScreen({ at: 'teams' }), tour: 'scout-tab-teams' },
    { id: 'compare', title: 'Compare teams', icon: 'swap', sub: 'Two or three, side by side', onClick: () => openScreen({ at: 'compare', teams: [] }) },
    { id: 'add', title: 'Add a team', icon: 'plus', sub: 'One that isn’t on the list', onClick: () => setAdding(true) },
    ...(isOwner ? [{ id: 'partners', title: 'Partner apps', icon: 'link', sub: 'Share scouting with another team', onClick: () => setPartners(true), tour: 'scout-partners' }] : []),
  ];
  const open = here.at === 'team' ? rows.find((t) => t.number === here.n) || { number: here.n, name: '', sum: summarize([]), info: empty } : null;
  const claims = useMemo(() => allData.filter(isClaim), [allData]);
  return (
    <main className={`content scout s2 sq at-${here.at}`} ref={page}>
      {stack.map((x, i) => (
        <Step key={i} onBack={goBack} />
      ))}
      <header className={`sc-head s2-head${here.at === 'home' ? '' : ' sq-under-title'}`}>
        <PageTitle className="sc-title">Scout</PageTitle>
      </header>

      {here.at === 'home' && (
        <>
          <Home
            event={event}
            eventName={settings.compEvent?.name}
            teams={rows}
            schedule={schedule}
            match={match}
            setMatch={setMatch}
            watchingIn={(label, now) => new Map([...watching(claims, { event, match: label, now, uid: actor.uid })].map(([n, names]) => [n, names.map(nameOf)]))}
            countedIn={(label) => {
              const out = new Map();
              for (const l of data.looks) if (label && l.src === 'ours' && l.match === label) out.set(l.team, [...new Set([...(out.get(l.team) || []), nameOf(l.by)])]);
              return out;
            }}
            mineIn={(label) => data.looks.some((l) => l.src === 'ours' && l.match === label && mineOf(l.entry))}
            onPick={watch}
            onTry={tryIt}
            rows={homeRows}
            draft={kept}
            aside={aside}
            onAside={resumeAside}
            onDropAside={throwAside}
            onResume={resume}
            onThrowAway={throwAway}
            saved={said}
          />
          <SharedLine names={sharing.match} />
        </>
      )}
      {here.at === 'pit' && (
        <>
          <PitPage teams={rows} pits={data.pitsAll} event={event} me={me} keeper={keeper} nameOf={nameOf} drafts={pitDrafts} saved={pitSaid} onOpen={openPit} onBack={goBack} api={api} boxRef={findBox} />
          <SharedLine names={sharing.pit} />
        </>
      )}
      {here.at === 'picks' && <PicksPage rows={rows.filter((r) => !r.virtual)} picks={picks} isManager={isManager} entries={pickEntries} api={api} onOpenTeam={openTeam} onBack={goBack} />}
      {here.at === 'teams' && (
        <TeamsList
          rows={rows}
          needed={needed}
          settings={settings}
          isManager={isManager}
          event={event}
          api={api}
          scouted={scouted}
          sourceBar={sourceBar}
          q={listQ}
          setQ={setListQ}
          allNeeded={allNeeded}
          setAllNeeded={setAllNeeded}
          onBack={goBack}
          onOpen={openTeam}
          onAdd={() => setAdding(true)}
          onCompare={() => openScreen({ at: 'compare', teams: [] })}
          onPit={openPit}
        />
      )}
      {here.at === 'compare' && <Compare rows={rows} picked={here.teams || []} onPick={setCompared} onClose={goBack} onOpenTeam={openTeam} sourceBar={sourceBar} />}
      {here.at === 'team' && (
        <TeamPage
          key={here.n}
          edit={here.edit}
          team={open}
          info={open.info || infoOf(open.number)}
          isManager={isManager}
          canEdit={canEdit}
          api={api}
          event={event}
          picks={picks}
          sourceBar={sourceBar}
          src={src}
          onMakeTask={onMakeTask}
          onBack={goBack}
          onScout={() => watch(open.number, nextFor(schedule, open.number)?.label || '')}
          onPit={() => openPit(open.number)}
          onCompare={() => openScreen({ at: 'compare', teams: [open.number] })}
          onUpdateMatch={updateMatch}
          pitsAll={data.pitsAll}
          me={me}
          keeper={keeper}
          nameOf={nameOf}
        />
      )}

      {m && <CountFlow m={m} set={setM} onSave={saveIt} onClose={leaveMatch} practice={practice} />}
      {pit && (
        <PitFlow
          key={pit.team}
          team={pit.team}
          name={teamName(pit.team)}
          known={allTeams.some((t) => t.number === pit.team)}
          pits={data.pitsAll}
          event={event}
          me={me}
          keeper={keeper}
          nameOf={nameOf}
          mayEdit={(p) => isManager || p.byUid === actor.uid || sameName(rename(p.by || ''), me)}
          photo={pit.photo}
          api={api}
          onClose={closePit}
          onRefused={() => setPitSaid('')}
          onSaved={(n, said) => {
            closePit();
            setPitSaid(`Saved ${n}${teamName(n) ? ` ${teamName(n)}` : ''}. ${said || 'Who’s next?'}`);
            // (Opened from somewhere else than Pit scouting: that line isn't there.)
            if (said && here.at !== 'pit') api.tell(`Saved ${n}. ${said}`);
            if (here.at === 'pit') page.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
          }}
        />
      )}
      {adding && <AddTeam className="sq-add" teams={allTeams} event={event} api={api} onClose={() => setAdding(false)} />}
      {partners && <PartnerApps api={api} onClose={() => (setPartners(false), sharing.refresh())} />}
    </main>
  );
}
// One screen deep: the phone's own back comes out of it.
function Step({ onBack }) {
  useBack(onBack);
  return null;
}

// The box that scrolls the page around el (the app's main area, or the page).
function scrollerOf(el) {
  for (let x = el?.parentElement; x && x !== document.body; x = x.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight) return x;
  }
  return document.scrollingElement;
}

// The next match a team is in (for "Count a match" on its page).
const has = (m, n) => (m.red || []).includes(n) || (m.blue || []).includes(n);
const nextFor = (schedule, n, now = Date.now()) => schedule.find((m) => !isOver(m) && has(m, n) && (!m.time || m.time > now - 4 * 60000)) || null;
// A team's side in a match on the schedule.
function allianceIn(schedule, n, label) {
  const m = schedule.find((x) => x.label === label);
  return m && has(m, n) ? ((m.red || []).includes(n) ? 'red' : 'blue') : '';
}

const SORTS = [
  ['number', 'Number'],
  ['points', 'Points'],
  ['rank', 'Rank'],
  ['score', 'Rating'],
];

function TeamsList({ rows, needed, settings, isManager, event, api, scouted, sourceBar, q, setQ, allNeeded, setAllNeeded, onBack, onOpen, onAdd, onCompare, onPit }) {
  const [sort, setSort] = useLocalStorage('scout2-sort', 'number');
  const neededFor = new Map(needed.map((t) => [t.number, t]));
  const shown = useMemo(() => {
    // While you look for one, the best fits first (misspelled is fine).
    if (q.trim()) return searchTeams(q, rows, { limit: rows.length }).map((r) => r.team);
    const by = {
      number: (a, b) => a.number - b.number,
      points: (a, b) => (b.est ?? -1) - (a.est ?? -1) || a.number - b.number,
      rank: (a, b) => (a.rank?.rank || 999) - (b.rank?.rank || 999) || a.number - b.number,
      score: (a, b) => (b.score ?? -1) - (a.score ?? -1) || a.number - b.number,
    }[sort] || ((a, b) => a.number - b.number);
    return [...rows].sort(by);
  }, [rows, q, sort]);
  return (
    <section className="sc-sec">
      <Head title="All teams" sub={rows.length ? `${rows.length} ${rows.length === 1 ? 'team' : 'teams'}${event && settings.compEvent?.name ? ` at ${settings.compEvent.name}` : ''}, ${scouted} ${scouted === 1 ? 'match' : 'matches'} scouted` : ''} onBack={onBack} back="Back to Scout" />
      {sourceBar}
      <div className="sq-find-box">
        <Icon name="search" size={20} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number or name" aria-label="Find a team" type="text" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        {q && (
          <button type="button" className="sq-find-x" onClick={() => setQ('')} aria-label="Clear">
            <Icon name="cross" size={18} />
          </button>
        )}
      </div>
      <div className="sq-tools kb-fold">
        <button className="btn" onClick={onCompare} data-tour="scout-compare">
          <Icon name="swap" size={18} /> Compare
        </button>
        <button className="btn" onClick={onAdd}>
          <Icon name="plus" size={18} /> Add a team
        </button>
      </div>
      {needed.length > 0 && !q.trim() && (
        <div className="s2-needed" data-tour="scout-needs">
          <div className="s2-needed-head">
            <b>Still need scouting here</b>
            <span className="muted small">
              {needed.length} {needed.length === 1 ? 'team' : 'teams'} without a pit scout or a photo
            </span>
          </div>
          <div className="sc-chips">
            {(allNeeded ? needed : needed.slice(0, 5)).map((t) => (
              <button key={t.number} type="button" className="sc-chip s2-need-chip" onClick={() => onPit(t.number)} title={!t.pit ? 'Needs a pit scout' : 'Needs a photo'}>
                <b className="mono">{t.number}</b>
                <span className="muted small">{!t.pit && !t.photo ? 'pit, photo' : !t.pit ? 'pit' : 'photo'}</span>
              </button>
            ))}
            {needed.length > 5 && (
              <button type="button" className="sc-chip s2-need-chip s2-need-more" onClick={() => setAllNeeded(!allNeeded)}>
                {allNeeded ? 'Fewer' : `${needed.length - 5} more`}
              </button>
            )}
          </div>
        </div>
      )}
      <PullBar settings={settings} isManager={isManager} event={event} api={api} hasTeams={rows.length > 0} />
      {!q.trim() && rows.length > 0 && (
        <div className="segmented sq-sorts kb-fold" role="radiogroup" aria-label="Sort by">
          {SORTS.map(([id, label]) => (
            <button key={id} role="radio" aria-checked={sort === id} className={`plain-seg${sort === id ? ' on' : ''}`} onClick={() => setSort(id)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="sc-empty"><WhenSure of="?ScoutTeams" lines={2}>{isManager ? 'No teams yet. Pull them from FTC Events above, or add them by hand.' : 'No teams yet. Team management pulls them from FTC Events; you can also add one by hand.'}</WhenSure></p>
      ) : shown.length === 0 ? (
        <p className="sc-empty">No team fits “{q}”.</p>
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

