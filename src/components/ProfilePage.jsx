import { useEffect, useMemo, useState } from 'react';
import { WhenSure } from './Waiting.jsx';
import { mondayOf, parseDay, todayISO } from '../milestones.js';
import { gradientStops, nameProps } from '../nitro.js';
import { SUBTEAM_COLORS, gradeLabel } from '../config.js';
import { activeStatus } from '../people.js';
import { borderProps } from '../borders.js';
import { fullTime, relTime, useEscape, useMedia } from '../util.js';
import { Avatar, CloseIcon, DisplayName, Overlay, RealName, partsOf, StatusDot, usePeople } from './common.jsx';
import { ProfileEffect, SubteamBadges, SubteamIcon } from './People.jsx';
import { hoursOf, mergedMs } from '../../functions/shared/hours.js';
import { streaksOf } from '../../functions/shared/streaks.js';
import { lastLabText } from '../../functions/shared/activity.js';
import CountUp from './CountUp.jsx';
import { PetCard } from './Pet.jsx';
import { PetSticker, usePetPhoto } from './PetPhoto.jsx';
import { PetExtras } from './PetFamily.jsx';
import { useMarket } from '../market.js';
import { KudosButton, KudosSection } from './Kudos.jsx';

// Hours are added up the same way as the Shifts page (shared/hours.js).
const fmtHours = (ms) => hoursOf(ms).toFixed(1);

// The full profile, like Discord's: a big banner, the person's look, and
// tabs for About, Activity, and Team. Opened from the profile card.
export default function ProfilePage({
  name,
  actor,
  tasks,
  shifts,
  // Team management only (Workspace passes null to everyone else): whether
  // they're inactive (functions/shared/activity.js).
  activity = null,
  joinedAt,
  lastSeen,
  notes,
  api,
  onPerson,
  onMessage,
  onEdit,
  onOpenTask,
  onClose,
  // 4.0's Kudos ({ list, give, remove, focus }), null without it.
  kudos = null,
}) {
  useEscape(onClose);
  const people = usePeople();
  const market = useMarket();
  const hasPet = !!market?.petOf(name);
  const petCount = market?.petsOf(name).length || 0;
  // A photo of their real pet, even with no pet in the app.
  const realPet = usePetPhoto(name);
  const phone = useMedia('(max-width: 760px)');
  const [tab, setTab] = useState('about');
  // A kudos notification opens your profile at the Kudos section (on About).
  useEffect(() => {
    if (kudos?.focus?.name === name) setTab('about');
  }, [kudos?.focus, name]);
  const [note, setNote] = useState(notes[name] || '');
  useEffect(() => setNote(notes[name] || ''), [name, notes]);
  const me = name === actor.name;
  const profile = people?.profileOf(name) || {};
  const info = people?.infoOf(name) || {};
  const status = activeStatus(profile);
  const online = people?.isOnline(name);
  const themed = profile.theme?.a && profile.theme?.b;
  const banner = profile.banner?.url;
  const border = borderProps(profile.cardBorder);

  const mine = useMemo(() => shifts.filter((s) => s.person === name), [shifts, name]);
  const onShift = mine.find((s) => !s.end);
  const monday = parseDay(mondayOf(todayISO())).getTime();
  const weekHours = mergedMs(mine.filter((s) => s.start >= monday));
  const seasonHours = mergedMs(mine);
  const streak = useMemo(() => streaksOf(name, shifts), [name, shifts]);
  const open = tasks.filter((t) => t.status !== 'done' && (t.assignees || []).includes(name));
  const done = tasks
    .filter((t) => t.status === 'done' && (t.assignees || []).includes(name))
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
  const lastShift = [...mine].sort((a, b) => b.start - a.start)[0];
  const subteammates = useMemo(() => {
    const out = new Map();
    for (const s of info.subteams || []) {
      out.set(
        s,
        (people?.roster || []).filter((n) => n !== name && (people?.infoOf(n)?.subteams || []).includes(s)),
      );
    }
    return out;
  }, [people, info.subteams, name]);
  const daysOnTeam = joinedAt ? Math.max(1, Math.round((Date.now() - joinedAt) / 86400000)) : 0;

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div
          className={`dialog profile-page ${border.className}`}
          style={border.style}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={`${name}'s profile`}
        >
          <div
            className={`pp${themed ? ' themed' : ''}`}
            style={{
              ...(themed
                ? { '--pc-grad': `linear-gradient(180deg, ${gradientStops([profile.theme.a, profile.theme.m, profile.theme.b])})` }
                : {}),
              '--pc-ring': themed ? profile.theme.a : 'var(--surface)',
            }}
          >
            <div
              className="pp-banner"
              style={
                banner
                  ? { backgroundImage: `url("${banner}")` }
                  : {
                      background:
                        profile.bannerColor ||
                        (themed ? `color-mix(in srgb, ${profile.theme.a} 70%, #000)` : info.color || 'var(--accent)'),
                    }
              }
            />
            <button className="icon-btn profile-close" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
            <div className="pp-head">
              <div className="pc-avatar pp-avatar">
                <Avatar
                  name={name}
                  size={phone ? 92 : 120}
                  showOnline
                  decoration={profile.decoration}
                  decorationCustom={profile.decorationCustom}
                />
              </div>
              {status && (
                <div className="pc-bubble pp-bubble">
                  <p className="profile-status">
                    {status.emoji} {status.text}
                  </p>
                </div>
              )}
              <div className="pp-actions">
                {!me && (
                  <button className="btn primary" onClick={onMessage}>
                    Message
                  </button>
                )}
                <KudosButton name={name} actor={actor} kudos={kudos} />
                {(me || actor.admin) && (
                  <button className="btn" onClick={onEdit}>
                    Edit profile
                  </button>
                )}
              </div>
            </div>
            <div className="pp-panel">
              <div className="pp-title">
                {partsOf(people, name).main !== name || partsOf(people, name).sub ? (
                  <h2 className="pc-name-pair">
                    <span {...nameProps(profile, info.color, partsOf(people, name).main, 'pp-name')}>{partsOf(people, name).main}</span>{' '}
                    {partsOf(people, name).sub && <RealName name={partsOf(people, name).sub} />}
                  </h2>
                ) : (
                  <h2 {...nameProps(profile, info.color, name, 'pp-name')}>{name}</h2>
                )}
                <SubteamBadges subteams={info.subteams} className="pp-badges" />
              </div>
              <p className="pc-sub">
                {profile.pronouns && <span className="pronouns">{profile.pronouns} · </span>}
                {online ? (
                  <>
                    <span className="online-inline" aria-hidden="true" />
                    Online now
                  </>
                ) : lastSeen ? (
                  `Last seen ${relTime(lastSeen)}`
                ) : (
                  'Offline'
                )}
                {onShift && (
                  <span className="pp-onshift">
                    {' '}
                    · At the lab since {new Date(onShift.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </span>
                )}
              </p>
              {activity?.inactive && (
                <p className="pp-inactive muted small" title="Only team management sees this">
                  Inactive · {lastLabText(activity.lastAt)}
                  {activity.why === 'manual' ? ' · marked on the Roster' : ''}
                </p>
              )}
              {status && (
                <p className="profile-status pp-status-inline">
                  {status.emoji} {status.text}
                </p>
              )}
              <div className="segmented pp-tabs" role="tablist">
                {[
                  ['about', 'About'],
                  ['activity', 'Activity'],
                  ['team', 'Team'],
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
              </div>

              {tab === 'about' && (
                <div className="pp-body">
                  {hasPet ? (
                    <section className="profile-section">
                      <h3>{petCount > 1 ? 'Pets' : 'Pet'}</h3>
                      <PetCard name={name} />
                      <PetExtras name={name} />
                    </section>
                  ) : (
                    realPet && (
                      <section className="profile-section">
                        <h3>Pet</h3>
                        <PetSticker photo={realPet} size={96} />
                      </section>
                    )
                  )}
                  {profile.about && (
                    <section className="profile-section">
                      <h3>About me</h3>
                      <p className="about-text">{profile.about}</p>
                    </section>
                  )}
                  <KudosSection name={name} actor={actor} kudos={kudos} />
                  <section className="profile-section">
                    <h3>Team</h3>
                    {(info.title || info.grade) && (
                      <p className="profile-title">{[info.title, info.grade && gradeLabel(info.grade)].filter(Boolean).join(' · ')}</p>
                    )}
                    {info.subteams?.length > 0 && (
                      <div className="profile-pills">
                        {info.subteams.map((s) => (
                          <span key={s} className="pill" style={{ '--pill': SUBTEAM_COLORS[s] || 'var(--muted)' }}>
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                    {info.responsibilities?.some((r) => !(info.subteams || []).includes(r)) && (
                      <p className="muted small">{info.responsibilities.join(' · ')}</p>
                    )}
                  </section>
                  {joinedAt > 0 && (
                    <section className="profile-section">
                      <h3>Member since</h3>
                      <p>
                        {new Date(joinedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}
                        <span className="muted small"> · {daysOnTeam === 1 ? '1 day' : `${daysOnTeam} days`} on the team</span>
                      </p>
                    </section>
                  )}
                  {!me && (
                    <section className="profile-section">
                      <h3>Note</h3>
                      <textarea
                        className="input pp-note"
                        rows={2}
                        maxLength={500}
                        value={note}
                        placeholder="Only you can see this. Tap to add a note…"
                        onChange={(e) => setNote(e.target.value)}
                        onBlur={() => note !== (notes[name] || '') && api.saveNote(name, note.trim())}
                        aria-label={`Your note about ${name}`}
                      />
                    </section>
                  )}
                </div>
              )}

              {tab === 'activity' && (
                <div className="pp-body">
                  <div className="pp-stats">
                    <div>
                      <b>
                        <CountUp value={hoursOf(weekHours)} format={(h) => h.toFixed(1)} />
                      </b>
                      <span>hours this week</span>
                    </div>
                    <div>
                      <b>
                        <CountUp value={hoursOf(seasonHours)} format={(h) => h.toFixed(1)} />
                      </b>
                      <span>hours this season</span>
                    </div>
                    <div>
                      <b>
                        <CountUp value={done.length} />
                      </b>
                      <span>tasks done</span>
                    </div>
                    <div>
                      <b>
                        <CountUp value={open.length} />
                      </b>
                      <span>open tasks</span>
                    </div>
                    <div title="Days in a row with a shift. Weekends and breaks never break your streak, and a shift on one still counts.">
                      <b>{streak.daily}</b>
                      <span>day shift streak</span>
                    </div>
                    <div title="Weeks in a row with at least one shift. Weeks with no school don’t break it.">
                      <b>{streak.weekly}</b>
                      <span>week shift streak</span>
                    </div>
                  </div>
                  <section className="profile-section">
                    <h3>At the lab</h3>
                    <p>
                      {onShift
                        ? `On shift now${onShift.note ? `: ${onShift.note}` : ''}`
                        : lastShift
                          ? `Last shift ${relTime(lastShift.start)} (${fmtHours((lastShift.end || Date.now()) - lastShift.start)} h)`
                          : 'No shifts yet'}
                    </p>
                  </section>
                  <section className="profile-section">
                    <h3>Working on</h3>
                    {open.length ? (
                      <ul className="pp-tasks">
                        {open.slice(0, 5).map((t) => (
                          <li key={t.id}>
                            <button className="link-btn" onClick={() => onOpenTask(t.id)}>
                              <StatusDot status={t.status} /> {t.title}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted"><WhenSure of="Tasks">Nothing open.</WhenSure></p>
                    )}
                  </section>
                  <section className="profile-section">
                    <h3>Recently finished</h3>
                    {done.length ? (
                      <ul className="pp-tasks">
                        {done.slice(0, 5).map((t) => (
                          <li key={t.id}>
                            <button className="link-btn" onClick={() => onOpenTask(t.id)}>
                              {t.title}
                            </button>
                            {t.completedAt && <span className="muted tiny"> · {relTime(t.completedAt)}</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted"><WhenSure of="Tasks">Nothing finished yet.</WhenSure></p>
                    )}
                  </section>
                </div>
              )}

              {tab === 'team' && (
                <div className="pp-body">
                  {subteammates.size ? (
                    [...subteammates].map(([s, names]) => (
                      <section key={s} className="profile-section">
                        <h3>
                          <SubteamIcon s={s} size={16} /> {s}
                        </h3>
                        {names.length ? (
                          <div className="pp-mates">
                            {names.map((n) => (
                              <button key={n} className="pp-mate" onClick={() => onPerson(n)}>
                                <Avatar name={n} size={28} showOnline />
                                <DisplayName name={n} />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="muted small">Just {name.split(' ')[0]} so far.</p>
                        )}
                      </section>
                    ))
                  ) : (
                    <p className="muted">Not on a subteam yet.</p>
                  )}
                </div>
              )}
              {profile.updatedAt && <p className="muted tiny pp-foot">Profile updated {fullTime(profile.updatedAt)}</p>}
            </div>
            <ProfileEffect id={profile.effect} custom={profile.effectCustom} />
          </div>
        </div>
      </div>
    </Overlay>
  );
}
