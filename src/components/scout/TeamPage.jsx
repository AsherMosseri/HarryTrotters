// Scout 2.0 (4.0): one team's page, and two or three teams side by side.
// The page opens on one summary card (points per phase, how often it parks,
// reliability, problems seen, its autos, the latest photo), then every match
// scouted (ours and a partner's, marked), its autos with a replay, pit
// scouts, photos and videos, and notes. Partner entries their admins marked
// Not used are folded away and left out of every average.
import { useEffect, useRef, useState } from 'react';
import { WhenSure } from '../Waiting.jsx';
import { Icon } from '../shell/icons.jsx';
import TeamStats from '../TeamStats.jsx';
import { DisplayName } from '../common.jsx';
import { confirmDialog, promptDialog } from '../Dialogs.jsx';
import { relTime, useMedia } from '../../util.js';
import { TEAM_NUMBER } from '../../../functions/shared/matches.js';
import { RATINGS, TEAM_NOTES_MAX, balanced, tagKind, tagLabel } from '../../../functions/shared/scout.js';
import { estimate, startCounts } from '../../../functions/shared/scout2.js';
import { ScoreBadge, fmt } from './parts.jsx';
import { PathsView } from './AutoMap.jsx';
import { MatchAnswers } from './Count.jsx';
import { fromSaved, toSave } from './matchModel.js';
import { PitFlow } from './Pit.jsx';
import { loosePhotos, tossPhotos } from './pitSave.js';
import { dropAside, setAside } from './scoutDrafts.js';
import { StarCompare, StarKey, StarView } from './RatingStar.jsx';
import { STAR_NAMES } from './starMath.js';
import { TeamSearch } from './TeamSearch.jsx';
import { settle } from './secondTap.js';
import { Flow, Head } from './pieces.jsx';
import { officially, one } from './pickText.js';

const pct = (v) => (v == null ? '–' : `${Math.round(v)}%`);
const num1 = (v) => (v == null ? '–' : Number.isInteger(v) ? String(v) : v.toFixed(1));

function Badge({ look }) {
  if (look.src !== 'partner') return null;
  return (
    <span className="s2-badge" title={look.scouterTeam ? `Scouted by team ${look.scouterTeam}` : undefined}>
      from {look.partner || 'a partner'}
      {look.by ? ` · ${look.by}` : ''}
    </span>
  );
}

// A match's answers as labeled numbers and chips.
export function LookFields({ d = {} }) {
  const nums = [
    ['Auto Pollen', d.autoPollenHive],
    ['Auto tips', d.autoHiveTips],
    ['Pollen', d.teleopPollen],
    ['Nectar', d.teleopNectar],
    ['Tips', d.teleopHiveTips],
  ].filter(([, v]) => v != null);
  const chips = [
    d.autoDidNothing ? ['Did nothing in auto', 'bad'] : null,
    d.autoLeave ? ['Left the wall', 'good'] : null,
    d.autoPark ? ['Parked in auto', 'good'] : null,
    d.scoringRating ? [`Scoring: ${d.scoringRating}`, d.scoringRating === 'Weak' ? 'bad' : 'good'] : null,
    d.doesNectar ? ['Does Nectar', 'good'] : null,
    d.defense && d.defense !== 'None' ? [`Defense: ${d.defense}`, 'good'] : null,
    d.endgamePark === true ? ['Parked at end', 'good'] : d.endgamePark === false ? ['Didn’t park', 'bad'] : null,
    d.brokeDown ? ['Broke down', 'bad'] : null,
    d.lotsOfFouls ? ['Lots of fouls', 'bad'] : null,
    d.wantPartner ? [`Want them: ${d.wantPartner}`, d.wantPartner === 'No' ? 'bad' : 'good'] : null,
  ].filter(Boolean);
  if (!nums.length && !chips.length) return null;
  return (
    <div className="s2-fields">
      {nums.length > 0 && (
        <div className="s2-nums">
          {nums.map(([l, v]) => (
            <span key={l} className="s2-num">
              <span className="muted">{l}</span> <b className="mono">{v}</b>
            </span>
          ))}
        </div>
      )}
      {chips.length > 0 && (
        <div className="sc-tagline">
          {chips.map(([l, kind]) => (
            <span key={l} className={`sc-tag ${kind}`}>
              {l}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const ratingLine = (r) =>
  RATINGS.filter(([id]) => r?.[id]).map(([id, label]) => (
    <span key={id} className="sc-r">
      <span className="sc-r-l">{label.split(' ')[0]}</span>
      <b className="mono">{num1(r[id])}</b>
    </span>
  ));

// Changing a saved match: everything about it, open on one screen.
// was: the answers of a try that didn't save. saw: what was saved when they
// were given (sawOf).
const sawOf = (l) => JSON.stringify([l.match, l.alliance, l.d, l.ratings, l.note, l.path, l.tags]);
function EditMatch({ look, was = null, saw = '', team, onSave, onClose }) {
  const [m, set] = useState(() => was || fromSaved({ team: look.team, match: look.match, alliance: look.alliance, d: look.d, ratings: look.ratings, note: look.note, path: look.path, tags: look.tags }));
  const wide = useMedia('(min-width: 760px)');
  const title = `Change ${look.match ? `${look.team} in ${look.match}` : look.team}`;
  return (
    <Flow
      label={title}
      className="sq-after"
      onClose={onClose}
      head={<Head title={title} sub={team.name} onBack={onClose} back="Back without saving" />}
      foot={
        <button type="button" className="btn primary sq-save" onClick={() => onSave(toSave(m), m)}>
          Save changes
        </button>
      }
    >
      {saw && saw !== sawOf(look) && (
        <p className="sq-note-box" role="status">
          <span>This match was changed after you wrote this. Saving puts yours in its place.</span>
        </p>
      )}
      <MatchAnswers m={m} set={set} wide={wide} editing />
    </Flow>
  );
}

// "2 scouts want them as a partner, 1 maybe."
const wantText = (w = {}) => {
  const yes = w.Yes || 0;
  const rest = [w.Maybe ? `${w.Maybe} maybe` : '', w.No ? `${w.No} ${w.No === 1 ? 'doesn’t' : 'don’t'}` : ''].filter(Boolean).join(', ');
  if (!yes && !rest) return '';
  return `${yes ? `${yes} ${yes === 1 ? 'scout wants' : 'scouts want'} them as a partner` : 'Nobody has said they want them as a partner'}${rest ? `, ${rest}` : ''}`;
};

export function TeamPage({ team, info, isManager, canEdit, api, event, picks, sourceBar, src, onMakeTask, onBack, onScout, onPit, onCompare, onUpdateMatch, pitsAll, me, keeper = me, nameOf, edit = null }) {
  const [notes, setNotes] = useState(team.notes || '');
  const [made, setMade] = useState([]);
  const [editing, setEditing] = useState(edit); // { look, was, saw, aside }: aside is its card on the front page
  const [editPit, setEditPit] = useState(null);
  const here = useRef({});
  here.current = { open: true, editing };
  useEffect(() => () => void (here.current = { open: false }), []);
  useEffect(() => setNotes(team.notes || ''), [team.notes]);
  const { stats, sum } = info;
  const used = info.looks.filter((l) => l.approved !== false);
  const notUsed = info.looks.filter((l) => l.approved === false);
  const photo = info.photos[0];
  const starts = startCounts(info.paths.map((p) => p.path));
  const problems = stats.problems.brokeDown + stats.problems.lotsOfFouls;
  const score = balanced(sum);
  const saveNotes = () => {
    if (notes.trim() !== (team.notes || '').trim()) api.saveScoutNotes(team.number, notes.trim().slice(0, TEAM_NOTES_MAX));
  };
  const rename_ = async () => {
    const name = await promptDialog({ title: `Name for ${team.number}`, initial: team.name || '', maxLength: 80, okLabel: 'Save' });
    if (name != null) api.saveScoutTeam({ number: team.number, name: name.trim().slice(0, 80), nameHand: true });
  };
  const delLook = async (l) => {
    if (!(await confirmDialog({ title: 'Delete this scouted match?', okLabel: 'Delete', danger: true }))) return;
    api.deleteScoutMatch(l.id, !!l.detail);
  };
  const delPit = async (p) => {
    const photos = p.d?.photos || [];
    const body = !photos.length ? '' : loosePhotos(photos, pitsAll, p.id).length === photos.length ? 'Its photos go too.' : 'Photos another pit scout shows too are kept.';
    if (!(await confirmDialog({ title: 'Delete this pit scout?', body, okLabel: 'Delete', danger: true }))) return;
    // (Its photos only once it's really gone.)
    if (await api.deleteScoutPit(p.id)) tossPhotos(api, team.number, photos);
  };
  const dont = (picks.dont || []).includes(team.number);
  const toggleDont = () => api.saveScoutPicks({ dont: dont ? (picks.dont || []).filter((n) => n !== team.number) : [...(picks.dont || []), team.number] });

  const lookRow = (l) => (
    <li key={l.id} className={`sc-entry s2-look ${l.src}`}>
      <div className="sc-entry-top">
        <b className="mono sc-entry-match">{l.match || 'No match'}</b>
        {l.alliance && <span className={`s2-dot ${l.alliance}`} title={l.alliance === 'red' ? 'Red' : l.alliance === 'blue' ? 'Blue' : 'Both sides'} />}
        <span className="s2-look-est mono" title="Estimated points">
          {estimate(l.d).total} pts
        </span>
        <span className="muted small">
          {l.src === 'ours' ? <DisplayName name={l.by} /> : null}
          {l.at ? ` · ${relTime(l.at)}` : ''}
        </span>
        <Badge look={l} />
        {canEdit(l) && (
          <span className="sc-entry-btns">
            <button className="icon-btn" onClick={() => setEditing({ look: l })} aria-label="Edit this match">
              <Icon name="edit" size={16} />
            </button>
            <button className="icon-btn" onClick={() => delLook(l)} aria-label="Delete this match">
              <Icon name="trash" size={16} />
            </button>
          </span>
        )}
      </div>
      <LookFields d={l.d} />
      {l.nums && (
        <div className="s2-nums">
          {['auto', 'teleop', 'endgame', 'total'].filter((k) => l.nums[k] != null).map((k) => (
            <span key={k} className="s2-num">
              <span className="muted">Their {k === 'teleop' ? 'TeleOp' : k}</span> <b className="mono">{num1(l.nums[k])}</b>
            </span>
          ))}
        </div>
      )}
      {Object.keys(l.ratings || {}).length > 0 && <div className="sc-ratings">{ratingLine(l.ratings)}</div>}
      {(l.tags || []).length > 0 && (
        <div className="sc-tagline">
          {l.tags.map((t) => (
            <span key={t} className={`sc-tag ${tagKind(t)}`}>
              {tagLabel(t)}
            </span>
          ))}
        </div>
      )}
      {l.extra && (
        <p className="muted small s2-extra">
          {Object.entries(l.extra)
            .slice(0, 12)
            .map(([k, v]) => `${k}: ${v}`)
            .join(' · ')}
        </p>
      )}
      {l.note && <p className="sc-entry-note">{l.note}</p>}
      {l.note && onMakeTask && l.src === 'ours' &&
        (made.includes(l.id) ? (
          <p className="sc-made" role="status">
            <Icon name="check" size={14} /> Made it a task
          </p>
        ) : (
          <button
            className="link-btn sc-make"
            onClick={async () => {
              const id = await onMakeTask({
                title: `Team ${team.number}: ${l.note}`.slice(0, 120),
                description: `From a scouting note on team ${team.number}${team.name ? ` (${team.name})` : ''}${l.match ? `, ${l.match}` : ''}: ${l.note}`,
              });
              if (id) setMade((m) => [...m, l.id]);
            }}
          >
            <Icon name="plus" size={14} /> Make this a task
          </button>
        ))}
    </li>
  );

  return (
    <section className="sc-detail s2-team">
      <div className="sc-d-head sq-d-head">
        <button type="button" className="sq-back" onClick={onBack} aria-label="Back">
          <Icon name="left" size={24} />
        </button>
        <span className="sc-d-num mono">{team.number}</span>
        <div className="sc-d-title">
          <h2>{team.name || (team.number === TEAM_NUMBER ? 'Harry Trotters' : 'No name yet')}</h2>
          <p className="muted small">
            {[team.city, officially(team.rank)].filter(Boolean).join('. ')}
          </p>
        </div>
      </div>
      <div className="sc-d-btns">
        <button className="btn primary" onClick={onScout}>
          <Icon name="scout" size={16} /> Count a match
        </button>
        <button className="btn" onClick={onPit}>
          <Icon name="wrench" size={16} /> Pit scout
        </button>
        <button className="btn" onClick={onCompare}>
          <Icon name="swap" size={16} /> Compare
        </button>
        {isManager && (
          <>
            <button className="btn" onClick={toggleDont} aria-pressed={dont}>
              <Icon name="ban" size={16} /> {dont ? 'Pick them again' : 'Don’t pick'}
            </button>
            {!team.virtual && (
              <button className="btn" onClick={rename_}>
                <Icon name="edit" size={16} /> Edit name
              </button>
            )}
          </>
        )}
      </div>
      {sourceBar}

      <div className="s2-card" data-tour="scout-summary">
        <div className="s2-card-main">
          <div className="s2-big">
            <span className="muted small">About</span>
            <b className="mono">{stats.est.total == null ? '–' : Math.round(stats.est.total)}</b>
            <span className="muted small">points a match</span>
          </div>
          <div className="s2-phase-bars">
            {[
              ['Auto', stats.est.auto, 68],
              ['TeleOp', stats.est.teleop, 100],
              ['Endgame', stats.est.endgame, 5],
            ].map(([l, v, max]) => (
              <div key={l} className="sc-bar-row">
                <span className="sc-bar-label">{l}</span>
                <span className="sc-bar-track" aria-hidden="true">
                  <i style={{ width: `${v == null ? 0 : Math.min(100, (v / max) * 100)}%` }} />
                </span>
                <b className="mono sc-bar-n">{num1(v == null ? null : Math.round(v * 10) / 10)}</b>
              </div>
            ))}
          </div>
          <p className="muted tiny">
            From <span className="mono">{stats.n}</span> scouted {stats.n === 1 ? 'match' : 'matches'}
            {src !== 'all' ? (src === 'ours' ? ', ours only' : ', the partner’s only') : ''}. Leaving, parking and Hive tips count; Pollen and Nectar are counts.
          </p>
          {wantText(stats.want) && (
            <p className="sq-want">
              <Icon name="heart" size={16} /> {wantText(stats.want)}
            </p>
          )}
        </div>
        {photo && (
          <a className="s2-card-photo" href={photo.url} target="_blank" rel="noreferrer noopener">
            <img src={photo.thumbUrl || photo.url} alt={`Team ${team.number}’s robot`} loading="lazy" referrerPolicy="no-referrer" />
          </a>
        )}
        <dl className="s2-tiles">
          <div>
            <dt>Parked at end</dt>
            <dd className="mono">{pct(stats.pct.endgamePark)}</dd>
          </div>
          <div>
            <dt>Left the wall</dt>
            <dd className="mono">{pct(stats.pct.autoLeave)}</dd>
          </div>
          <div>
            <dt>Pollen a match</dt>
            <dd className="mono">{num1(stats.avg.pollen == null ? null : Math.round(stats.avg.pollen * 10) / 10)}</dd>
          </div>
          <div>
            <dt>Tips a match</dt>
            <dd className="mono">{num1(stats.avg.tips == null ? null : Math.round(stats.avg.tips * 10) / 10)}</dd>
          </div>
          <div>
            <dt>Does Nectar</dt>
            <dd className="mono">{pct(stats.pct.doesNectar)}</dd>
          </div>
          <div>
            <dt>Scoring</dt>
            <dd>{stats.usual.scoringRating || '–'}</dd>
          </div>
          <div>
            <dt>Reliability</dt>
            <dd className="mono">{fmt(sum.ratings.reliability)}</dd>
          </div>
          <div className={problems ? 'warn' : ''}>
            <dt>Problems seen</dt>
            <dd className="mono">{problems}</dd>
          </div>
        </dl>
        {info.paths.length > 0 && (
          <div className="s2-card-paths">
            <PathsView paths={info.paths} compact />
            <p className="small">
              <b className="mono">{info.paths.length}</b> {info.paths.length === 1 ? 'auto' : 'autos'} drawn
              {starts[0] ? (
                <>
                  , starts most at <b>{starts[0].label}</b>
                </>
              ) : null}
            </p>
          </div>
        )}
      </div>

      <div className="s2-ratings">
        <div className="sc-sub-head">
          <h2>Ratings, 1 to 5</h2>
          <span className="s2-rating-score">
            <ScoreBadge value={score} />
          </span>
        </div>
        <div className="sq-teamstar">
          <StarView value={sum.ratings} label={`Team ${team.number}, our ratings`} />
          <dl className="sq-star-dl">
            {RATINGS.map(([id]) => (
              <div key={id}>
                <dt>{STAR_NAMES[id]}</dt>
                <dd className={sum.ratings[id] == null ? 'none' : ''}>{sum.ratings[id] == null ? 'Not rated' : one(sum.ratings[id])}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="sc-sub-head">
        <h2>Matches</h2>
        <span className="muted small">
          <span className="mono">{used.length}</span>
        </span>
      </div>
      {used.length === 0 ? <p className="sc-empty"><WhenSure of="?ScoutEntries">No matches scouted yet.</WhenSure></p> : <ul className="sc-entries">{used.map(lookRow)}</ul>}
      {notUsed.length > 0 && (
        <details className="s2-notused">
          <summary className="muted small">
            {notUsed.length} marked Not used by their site (left out of the averages)
          </summary>
          <ul className="sc-entries">{notUsed.map(lookRow)}</ul>
        </details>
      )}

      <div className="sc-sub-head">
        <h2>Autos</h2>
        <span className="muted small">
          <span className="mono">{info.paths.length}</span>
        </span>
      </div>
      <PathsView paths={info.paths} />
      {info.autos.length > 0 && (
        <ul className="s2-autos">
          {info.autos.map((a) => (
            <li key={a.id}>
              <b>{a.name || 'Auto'}</b> <Badge look={a} />
              {a.note && <span className="muted small"> {a.note}</span>}
            </li>
          ))}
        </ul>
      )}

      <div className="sc-sub-head">
        <h2>Pit</h2>
        <span className="muted small">
          <span className="mono">{info.pits.length}</span>
        </span>
      </div>
      {info.pits.length === 0 ? (
        <p className="sc-empty">
          No pit scout yet.{' '}
          <button className="link-btn" onClick={onPit}>
            Pit scout them
          </button>
        </p>
      ) : (
        <ul className="sc-entries">
          {info.pits.map((p) => (
            <li key={p.id} className={`sc-entry s2-pitrow${p.approved === false ? ' notused' : ''}`}>
              <div className="sc-entry-top">
                <b>{p.d?.drivetrain || 'Pit scout'}</b>
                <span className="muted small">
                  {p.src === 'ours' ? <DisplayName name={p.by} /> : null}
                  {p.at ? ` · ${relTime(p.at)}` : ''}
                  {event && p.event && p.event !== event ? ` · ${p.event}` : ''}
                </span>
                <Badge look={p} />
                {p.approved === false && <span className="s2-badge muted">Not used</span>}
                {p.src === 'ours' && (isManager || canEdit({ src: 'ours', entry: { createdByUid: p.byUid, createdBy: p.by } })) && (
                  <span className="sc-entry-btns">
                    <button className="icon-btn" onClick={() => setEditPit(p)} aria-label="Edit this pit scout">
                      <Icon name="edit" size={16} />
                    </button>
                    <button className="icon-btn" onClick={() => delPit(p)} aria-label="Delete this pit scout">
                      <Icon name="trash" size={16} />
                    </button>
                  </span>
                )}
              </div>
              <div className="sc-tagline">
                {(p.d?.scoresIn || []).map((x) => (
                  <span key={x} className="sc-tag">
                    Scores in {x}
                  </span>
                ))}
                {(p.d?.autoCapabilities || []).map((x) => (
                  <span key={x} className={`sc-tag${x === 'None' ? ' bad' : ''}`}>
                    Auto: {x}
                  </span>
                ))}
                {p.d?.parksAtEnd != null && <span className={`sc-tag${p.d.parksAtEnd ? '' : ' bad'}`}>{p.d.parksAtEnd ? 'Parks at end' : 'Doesn’t park'}</span>}
                {p.d?.endgameFlowers != null && <span className={`sc-tag${p.d.endgameFlowers ? '' : ' bad'}`}>{p.d.endgameFlowers ? 'Endgame Flowers' : 'No Flowers'}</span>}
              </div>
              {p.d?.extraNotes && <p className="sc-entry-note">{p.d.extraNotes}</p>}
            </li>
          ))}
        </ul>
      )}

      {(info.photos.length > 0 || info.videos.length > 0) && (
        <>
          <div className="sc-sub-head">
            <h2>Photos and videos</h2>
          </div>
          <div className="s2-gallery">
            {info.photos.map((p, i) => (
              <a key={p.url + i} href={p.url} target="_blank" rel="noreferrer noopener" className="s2-gal-item">
                <img src={p.thumbUrl || p.url} alt={`Team ${team.number}’s robot`} loading="lazy" referrerPolicy="no-referrer" />
                <span className="muted tiny">{p.partner ? `from ${p.partner}` : relTime(p.at)}</span>
              </a>
            ))}
          </div>
          {info.videos.length > 0 && (
            <ul className="s2-videos">
              {info.videos.map((v) => (
                <li key={v.id}>
                  <Icon name="video" size={16} />{' '}
                  <a href={v.videoUrl} target="_blank" rel="noreferrer noopener">
                    {v.caption || 'Video'}
                  </a>
                  <span className="muted small">
                    {[v.part, v.match].filter(Boolean).join(' · ')}
                  </span>{' '}
                  <Badge look={v} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <div className="sc-sub-head">
        <h2>Notes</h2>
      </div>
      <textarea
        className="input sc-notes"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={saveNotes}
        maxLength={TEAM_NOTES_MAX}
        rows={3}
        placeholder="What they build, how they drive, what to remember at alliance selection."
        aria-label={`Notes on team ${team.number}`}
      />
      {team.notesBy && team.notes ? (
        <p className="muted tiny">
          Last edited by <DisplayName name={team.notesBy} />
          {team.notesAt ? ` ${relTime(team.notesAt)}` : ''}
        </p>
      ) : null}
      {info.notes.length > 0 && (
        <ul className="sc-entries">
          {info.notes.map((n) => (
            <li key={n.id} className="sc-entry">
              <Badge look={n} /> <span className="muted small">{n.at ? relTime(n.at) : ''}</span>
              <p className="sc-entry-note">{n.note}</p>
            </li>
          ))}
        </ul>
      )}

      <details className="sc-season">
        <summary>
          <h2>Their season (FTCScout)</h2>
        </summary>
        <TeamStats number={team.number} api={api} eventCode={event} />
      </details>

      {editing && (
        <EditMatch
          look={editing.look}
          was={editing.was}
          saw={editing.saw}
          team={team}
          onClose={() => setEditing(null)}
          onSave={(v, m) => {
            const { look, aside } = editing;
            const saw = sawOf(look);
            settle();
            setEditing(null);
            // (Turned down: it opens again with everything in it. Not over
            // something else that's open: then it waits on Scout's front page.)
            onUpdateMatch(look, v).then((ok) => {
              if (ok === false && here.current.open && !here.current.editing) return setEditing({ look, was: m, saw, aside });
              if (aside) dropAside(keeper, aside);
              if (ok === false) setAside(keeper, { ...m, event: look.entry.event || '', look: look.id, saw }, 'edit');
            });
          }}
        />
      )}
      {editPit && <PitFlow team={team.number} name={team.name} pits={pitsAll} event={event} me={me} keeper={keeper} nameOf={nameOf} initial={editPit} api={api} onSaved={(_, said) => (setEditPit(null), said && api.tell(`Saved. ${said}`))} onClose={() => setEditPit(null)} />}
    </section>
  );
}

// ---------- Compare ----------

const SCORING = ['Weak', 'OK', 'Strong'];
const COMPARE_ROWS = [
  ['About points a match', (r) => r.info.stats.est.total, num1r, 'high'],
  ['Auto points', (r) => r.info.stats.est.auto, num1r, 'high'],
  ['TeleOp points', (r) => r.info.stats.est.teleop, num1r, 'high'],
  ['Endgame points', (r) => r.info.stats.est.endgame, num1r, 'high'],
  ['Pollen a match', (r) => r.info.stats.avg.pollen, num1r, 'high'],
  ['Nectar a match', (r) => r.info.stats.avg.teleopNectar, num1r, 'high'],
  ['Hive tips a match', (r) => r.info.stats.avg.tips, num1r, 'high'],
  ['Left the wall', (r) => r.info.stats.pct.autoLeave, pct, 'high'],
  ['Parked in auto', (r) => r.info.stats.pct.autoPark, pct, 'high'],
  ['Parked at end', (r) => r.info.stats.pct.endgamePark, pct, 'high'],
  ['Does Nectar', (r) => r.info.stats.pct.doesNectar, pct, 'high'],
  ['Scoring', (r) => r.info.stats.usual.scoringRating, (v) => v || '–', 'high', (v) => SCORING.indexOf(v)],
  ['Defense', (r) => r.info.stats.usual.defense, (v) => v || '–', null],
  ['Problems seen', (r) => r.info.stats.problems.brokeDown + r.info.stats.problems.lotsOfFouls, (v) => String(v), 'low'],
  ['Drive', (r) => r.info.pits[0]?.d?.drivetrain, (v) => v || '–', null],
  ['Auto (pit)', (r) => (r.info.pits[0]?.d?.autoCapabilities || []).join(', '), (v) => v || '–', null],
  ['Autos drawn', (r) => r.info.paths.length, (v) => String(v), null],
  ['Want them as a partner', (r) => r.info.stats.want?.Yes || 0, (v) => String(v), 'high'],
  ['Rating, 1 to 5', (r) => r.score, (v) => fmt(v), 'high'],
  ...RATINGS.map(([id]) => [`${STAR_NAMES[id]}, 1 to 5`, (r) => r.sum.ratings[id], (v) => fmt(v), 'high']),
  ['Matches scouted', (r) => r.info.stats.n, (v) => String(v), null],
  ['Rank here', (r) => r.rank?.rank || null, (v) => (v ? `#${v}` : '–'), 'low'],
];
function num1r(v) {
  return v == null ? '–' : num1(Math.round(v * 10) / 10);
}

export function Compare({ rows, picked, onPick, onClose, onOpenTeam, sourceBar }) {
  const teams = picked.map((n) => rows.find((r) => r.number === n)).filter(Boolean);
  const left = rows.filter((r) => !picked.includes(r.number));
  // A start: the teams with the most matches scouted.
  const seen = rows.filter((r) => r.sum.n > 0).sort((a, b) => b.sum.n - a.sum.n || a.number - b.number).slice(0, 8);
  return (
    <section className="sc-detail s2-compare" data-tour="scout-compare-table">
      <Head title="Compare teams" sub="Two or three, side by side" onBack={onClose} back="Back" />
      {sourceBar}
      {teams.length > 0 && (
        <div className="sq-cmp-on">
          {teams.map((t, k) => (
            <div key={t.number} className={`sq-cmp-t k${k}`}>
              <StarKey k={k} />
              <span>
                <b>{t.number}</b> {t.name}
              </span>
              <button type="button" onClick={() => onPick(picked.filter((n) => n !== t.number))} aria-label={`Take ${t.number} out`}>
                <Icon name="cross" size={18} />
              </button>
            </div>
          ))}
        </div>
      )}
      {picked.length < 3 && (
        <TeamSearch teams={left} big={!picked.length} limit={6} label="Add a team to compare, by number or name" placeholder={picked.length ? 'Add another: number or name' : 'Number or name'} more={(t) => ({ sub: t.est != null ? `About ${Math.round(t.est)} points a match` : t.sum?.n ? '' : 'Nobody has watched them yet' })} onPick={(n) => onPick([...picked, n])}>
          {!picked.length && seen.length > 0 && (
            <div className="sq-offs">
              {seen.map((r) => (
                <button key={r.number} type="button" className="sq-chip" onClick={() => onPick([...picked, r.number])} title={r.name || undefined}>
                  <Icon name="plus" size={16} /> {r.number}
                </button>
              ))}
            </div>
          )}
        </TeamSearch>
      )}
      {teams.length < 2 && <p className="sq-hint">{teams.length ? 'Add one more to see them over each other.' : 'Pick two or three teams. Their stars go over each other, and the best number in each row is green.'}</p>}
      {teams.length > 1 && teams.some((t) => t.score != null) && (
        <div className="sq-cmp-star">
          <StarCompare series={teams.map((t) => ({ name: `${t.number}`, value: t.sum.ratings }))} />
          <dl className="sq-star-dl many" style={{ '--n': teams.length }}>
            <div className="head" aria-hidden="true">
              <dt />
              {teams.map((t, k) => (
                <dd key={t.number}>
                  <StarKey k={k} />
                  {t.number}
                </dd>
              ))}
            </div>
            {RATINGS.map(([id]) => (
              <div key={id}>
                <dt>{STAR_NAMES[id]}</dt>
                {teams.map((t) => (
                  <dd key={t.number} className={t.sum.ratings[id] == null ? 'none' : ''}>
                    <span className="visually-hidden">{t.number}: </span>
                    {t.sum.ratings[id] == null ? 'No rating' : one(t.sum.ratings[id])}
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </div>
      )}
      {teams.length > 0 && (
        <div className="s2-compare-wrap">
          <table className="s2-compare-table">
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">What</span>
                </th>
                {teams.map((t) => (
                  <th key={t.number} scope="col">
                    <button className="link-btn mono" onClick={() => onOpenTeam(t.number)}>
                      {t.number}
                    </button>
                    <span className="s2-compare-name">{t.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map(([label, get, show, better, rank = (v) => v]) => {
                const vals = teams.map(get);
                const ranks = vals.map((v) => (v == null || v === '' || (typeof rank(v) === 'number' && rank(v) < 0) ? null : rank(v)));
                const known = ranks.filter((v) => typeof v === 'number');
                const best = better && teams.length > 1 && known.length > 1 ? (better === 'high' ? Math.max(...known) : Math.min(...known)) : null;
                const unique = best != null && known.filter((v) => v === best).length < known.length;
                return (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {vals.map((v, i) => (
                      <td key={i} className={`mono${unique && ranks[i] === best ? ' best' : ''}`}>
                        {show(v)}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
