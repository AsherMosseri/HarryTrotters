import './roster4.css';
import { WhenSure } from './Waiting.jsx';
import { useMemo, useState } from 'react';
import {
  DEFAULT_GRADE,
  GRADES,
  gradeLabel,
  isManagerName,
  cleanName,
  knownName,
  sameName,
  ORG_GROUPS,
  SUBTEAM_COLORS,
  TEAM_NAME,
  TEAM_NICKNAME,
} from '../config.js';
import { useV4 } from '../controls.js';
import { ownDuties, seesOverdue, subteamCards } from '../rosterView.js';
import { personId } from '../data/diff.js';
import { todayISO } from '../milestones.js';
import { Avatar, CloseIcon, DisplayName, Overlay, PlainName, PlusIcon } from './common.jsx';
import { relTime, useEscape, isTouch, useMedia, useLocalStorage } from '../util.js';
import Dialog4, { Field4 } from './Dialog4.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { Icon } from './shell/icons.jsx';
import { lastLabText } from '../../functions/shared/activity.js';
import { OWNER } from '../../functions/shared/team.js';
import { isOverdue } from '../../functions/shared/school.js';

// Team Management sits under the team name with the subteams below it;
// Secretary is a support role that hangs off to the side of Team Management.
const LEAD_GROUP = 'Team Management';
const STAFF_GROUP = 'Secretary';
const EMPTY_ROLE = { title: '', subteams: [], responsibilities: [] };

// Inactive members (functions/shared/activity.js): team management can keep
// someone active or mark them inactive; Automatic follows the 3-week rule.
// Team management never go inactive on their own; only the owner can mark
// one inactive by hand (functions/managers.js activeMode).
const MODES = [
  ['', 'Automatic'],
  ['active', 'Keep active'],
  ['inactive', 'Inactive'],
];
const MANAGER_MODES = MODES.filter(([id]) => id !== 'active');
// Team management kept them active by hand (it said “Kept active”, which
// didn't say what for).
const KEPT = 'Stays active without lab time';
// The mode a person is in now: a manual "inactive" they've clocked in since
// no longer counts, so it shows as Automatic.
const modeOf = (act) => (act?.override === 'active' ? 'active' : act?.why === 'manual' ? 'inactive' : '');
// "Last at the lab 26 days ago", plus why when that alone doesn't say it.
const whyText = (act) => [lastLabText(act.lastAt), act.why === 'manual' && 'Marked inactive'].filter(Boolean).join(' · ');

function StatusField({ act, mode, setMode, manager }) {
  const note =
    manager && mode !== 'inactive'
      ? 'Team management stay active even with no lab time.'
      : mode === 'active'
      ? 'Stays active even with no lab time.'
      : mode === 'inactive'
        ? 'Off the leaderboards, and lab check-ins and required polls don’t ask them. Nothing is deleted. Clocking in makes them active again.'
        : `Inactive after 3 weeks with no lab time.${act?.inactive && act.why === 'auto' ? ' Inactive now.' : ''}`;
  return (
    <>
      <span className="field-label">Status</span>
      <div className="segmented status-modes" role="radiogroup" aria-label="Status">
        {(manager ? MANAGER_MODES : MODES).map(([id, label]) => (
          <button
            type="button"
            key={id || 'auto'}
            role="radio"
            aria-checked={mode === id}
            className={`plain-seg${mode === id ? ' on' : ''}`}
            onClick={() => setMode(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="muted small status-note">
        {note} {lastLabText(act?.lastAt || 0)}.
      </p>
    </>
  );
}

// person.isNew = adding someone to the team (asks for their name).
// Managers' names are the team management list (settings/managers), so they
// can't be renamed here. The owner can switch team management on or off
// (functions/managers.js); their name and everything keyed by it stay.
function PersonDialog({ person, taken, managers, isOwner, act, onClose, onSave, onRemove, onPerson }) {
  useEscape(onClose);
  const [name, setName] = useState(person.name || '');
  const canRename = !person.isNew && !isManagerName(person.name, managers);
  const nameChanged = person.isNew || name.trim() !== person.name;
  const nameTaken = nameChanged && taken.some((n) => n !== person.name && sameName(n, name));
  const managerName = nameChanged && isManagerName(name, managers);
  const nameError = nameTaken ? `${knownName(name, taken)} is already on the team.` : managerName ? 'That name belongs to a team manager.' : '';
  const [title, setTitle] = useState(person.title || '');
  const [subteams, setSubteams] = useState(person.subteams || []);
  const [resp, setResp] = useState((person.responsibilities || []).join('\n'));
  const [grade, setGrade] = useState(person.grade || DEFAULT_GRADE);
  const toggle = (s) => setSubteams(subteams.includes(s) ? subteams.filter((x) => x !== s) : [...subteams, s]);
  // Only the owner sees a manager's status (act is null otherwise).
  const [mode, setMode] = useState(modeOf(act));
  const wasManager = !person.isNew && isManagerName(person.name, managers);
  const [manager, setManager] = useState(wasManager);
  const canSwitch = isOwner && !person.isNew && !sameName(person.name, OWNER);
  const four = useV4();
  // 4.0: adding someone starts with just the name, grade and subteams.
  const [more, setMore] = useState(!person.isNew);
  const submit = () => {
    if (!name.trim() || nameError) return;
    onSave(
      {
        name: person.isNew || canRename ? cleanName(name) : person.name,
        removed: false,
        title: title.trim(),
        grade,
        subteams: ORG_GROUPS.filter((s) => subteams.includes(s)),
        responsibilities: resp
          .split('\n')
          .map((r) => r.replace(/^[-•*]\s*/, '').trim())
          .filter(Boolean),
      },
      act && mode !== modeOf(act) ? mode : null,
      canSwitch && manager !== wasManager ? manager : null,
    );
  };

  const teamPick = (
    <div className="assignee-picker">
      {ORG_GROUPS.map((s) => (
        <button
          type="button"
          key={s}
          className={`person sub-toggle${subteams.includes(s) ? ' on' : ''}`}
          aria-pressed={subteams.includes(s)}
          style={{ '--c': SUBTEAM_COLORS[s] }}
          onClick={() => toggle(s)}
        >
          <span className="dot" /> {s}
        </button>
      ))}
    </div>
  );
  const managerSwitch = canSwitch && (
    <div className="pd-manager">
      <div>
        <span className="field-label">Team management</span>
        <p className="muted small">
          {manager ? 'They can approve new people, edit the team, and change team settings.' : 'Turn it on to let them approve new people, edit the team, and change team settings.'}{' '}
          Their name, coins and everything else stay the same.
        </p>
      </div>
      <label className="switch" title="Team management">
        <input type="checkbox" checked={manager} onChange={(e) => setManager(e.target.checked)} aria-label="Team management" />
        <span />
      </label>
    </div>
  );
  const status = act && <StatusField act={act} mode={mode} setMode={setMode} manager={wasManager} />;

  if (four)
    return (
      <Dialog4
        title={person.isNew ? 'Add a person' : `Edit ${person.name}`}
        go={person.isNew ? 'Add to team' : 'Save'}
        ready={!!name.trim() && !nameError}
        onClose={onClose}
        onSubmit={submit}
        extra={
          onRemove && (
            <button type="button" className="link-btn danger d4-delete" onClick={onRemove}>
              Remove from team
            </button>
          )
        }
      >
        <div className="d4-card">
          {(person.isNew || canRename) && (
            <Field4 label="Name" id="p4-who">
              <input
                id="p4-who"
                className="input"
                autoFocus={person.isNew && !isTouch}
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="First and last name"
                maxLength={60}
              />
            </Field4>
          )}
          {canRename && name.trim() && name.trim() !== person.name && !nameError && (
            <p className="muted small">Their tasks, milestones, and org chart entry will switch to “{name.trim()}”.</p>
          )}
          {nameError && <p className="form-error">{nameError}</p>}
          <Field4 label="Grade" id="p4-grade">
            <select id="p4-grade" className="input" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)}
                </option>
              ))}
            </select>
          </Field4>
          <div className="d4-field">
            <span className="field-label">Subteams</span>
            {teamPick}
          </div>
        </div>
        <div className="d4-card rt4-more">
          <button type="button" className="d4-more" aria-expanded={more} onClick={() => setMore(!more)}>
            More details <Icon name={more ? 'chevronUp' : 'chevronDown'} size={18} />
          </button>
          {more && (
            <>
              <Field4 label="Role" id="p4-role">
                <input id="p4-role" className="input" autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Captain, CAD Lead" />
              </Field4>
              <Field4 label="Responsibilities, one per line" id="p4-resp">
                <textarea id="p4-resp" className="input" rows={4} value={resp} onChange={(e) => setResp(e.target.value)} placeholder="Keeps the parts inventory" />
              </Field4>
              {managerSwitch}
              {status}
            </>
          )}
        </div>
      </Dialog4>
    );

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <form
          className="dialog"
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="panel-head">
            {person.isNew ? (
              <h2>Add a person</h2>
            ) : (
              <button type="button" className="pd-who" onClick={() => onPerson?.(person.name)} title="Open their profile">
                <Avatar name={person.name} size={30} />
                <h2>{person.name}</h2>
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {(person.isNew || canRename) && (
            <>
              {canRename && (
                <label className="field-label" htmlFor="p-who">
                  Name
                </label>
              )}
              <input
                id="p-who"
                className="input big"
                autoFocus={person.isNew && !isTouch}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                maxLength={60}
              />
            </>
          )}
          {canRename && name.trim() && name.trim() !== person.name && !nameError && (
            <p className="muted small">Their tasks, milestones, and org chart entry will switch to “{name.trim()}”.</p>
          )}
          {nameError && <p className="form-error">{nameError}</p>}
          <div className="fields">
            <label className="field-label" htmlFor="p-role">
              Role
            </label>
            <input
              id="p-role"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Captain, CAD Lead, Secretary"
            />
            <label className="field-label" htmlFor="p-grade">
              Grade
            </label>
            <select id="p-grade" className="input" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {gradeLabel(g)}
                </option>
              ))}
            </select>
            <span className="field-label">Subteams</span>
            {teamPick}
          </div>
          <label className="field-label" htmlFor="p-resp">
            Responsibilities — one per line
          </label>
          <textarea
            id="p-resp"
            className="input description"
            rows={5}
            value={resp}
            onChange={(e) => setResp(e.target.value)}
            placeholder={'Builds and maintains the intake\nKeeps the parts inventory'}
          />
          {managerSwitch}
          {status}
          <div className="row gap end">
            {onRemove && (
              <button type="button" className="link-btn danger" onClick={onRemove}>
                Remove from team
              </button>
            )}
            <span className="spacer" />
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <button className="btn primary" disabled={!name.trim() || !!nameError}>
              {person.isNew ? 'Add to team' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  );
}

function MemberChip({ p, onEdit, onPerson }) {
  const inner = (
    <>
      <Avatar name={p.name} size={26} />
      <span>
        <b>
          <PlainName name={p.name} />
        </b>
        {p.title && <small>{p.title}</small>}
      </span>
    </>
  );
  // The manager opens the editor; everyone else, the person's profile.
  return (
    <button className="org-member" onClick={() => (onEdit ? onEdit(p) : onPerson?.(p.name))}>
      {inner}
    </button>
  );
}

// Team management: new names waiting to be let in (they can't see or do
// anything until then). Approve puts them on the Roster; Turn away signs
// them out and frees the name.
function JoinRequests({ requests, api }) {
  const [busy, setBusy] = useState('');
  const answer = async (r, approve) => {
    if (
      !approve &&
      !(await confirmDialog({
        title: `Turn ${r.name} away?`,
        body: 'They’re signed out and the name is free again. They can ask again with the team code.',
        okLabel: 'Turn away',
        danger: true,
      }))
    )
      return;
    setBusy(r.id);
    await api.answerJoin(r.name, approve);
    setBusy('');
  };
  return (
    <section className="join-reqs" aria-label="Waiting to join">
      <div className="sec-head">
        <h2>
          Waiting to join <span className="mono">{requests.length}</span>
        </h2>
      </div>
      <ul>
        {requests.map((r) => (
          <li key={r.id} className="join-req">
            <Avatar name={r.name} size={34} />
            <div className="join-req-who">
              <b>{r.name}</b>
              <span>
                New name · signed in <span className="mono">{relTime(r.at)}</span>
              </span>
            </div>
            <div className="join-req-btns">
              <button className="btn" disabled={busy === r.id} onClick={() => answer(r, false)}>
                Turn away
              </button>
              <button className="btn primary" disabled={busy === r.id} onClick={() => answer(r, true)}>
                <Icon name="check" size={16} /> Approve
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="muted small">Approve only people you know. Until then they can’t see or do anything in the app.</p>
    </section>
  );
}

// Team management: people who haven't come to the lab for 3 weeks, or who
// they marked inactive (functions/shared/activity.js), folded at the bottom.
// Teammates don't see this; for them the Roster stays as it was.
function InactiveSection({ people, activity, onEdit, onPerson, onKeep }) {
  const [busy, setBusy] = useState('');
  return (
    <details className="roster-inactive">
      <summary>
        <h2 className="team-heading">
          Inactive <span className="mono">{people.length}</span>
        </h2>
      </summary>
      <p className="muted small">
        No lab time for 3 weeks, or marked inactive. They’re off the leaderboards, and lab check-ins and required polls don’t ask them. Their
        account, coins, pets and chats stay. Clocking in makes them active again.
      </p>
      <ul className="roster-list">
        {people.map((p) => {
          const act = activity.get(p.name);
          return (
            <li key={p.name} className="roster-row roster-row-inactive">
              <button className="roster-pic" onClick={() => onPerson?.(p.name)} aria-label={`${p.name}'s profile`}>
                <Avatar name={p.name} size={34} />
              </button>
              <div className="roster-who">
                <button className="roster-name" onClick={() => onPerson?.(p.name)}>
                  <PlainName name={p.name} />
                </button>
                <span>{whyText(act)}</span>
              </div>
              <div className="roster-inactive-btns">
                <button
                  className="btn small-btn"
                  disabled={busy === p.name}
                  onClick={async () => {
                    if (!(await confirmDialog({ title: `Keep ${p.name.split(' ')[0]} active?`, body: 'They’ll show as active again.', okLabel: 'Keep active' }))) return;
                    setBusy(p.name);
                    await onKeep(p.name);
                    setBusy('');
                  }}
                >
                  Keep active
                </button>
                {onEdit && (
                  <button className="link-btn" onClick={() => onEdit(p)}>
                    Edit
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

// 4.0: everything about one person, from a tap on their row.
function PersonSheet({ p, seesLate, kept, onEdit, onProfile, onClose }) {
  useEscape(onClose);
  const duties = ownDuties(p.responsibilities, p.subteams);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className="dialog d4 rt4-sheet" role="dialog" aria-label={p.name} onClick={(e) => e.stopPropagation()}>
          <div className="panel-head">
            <Avatar name={p.name} size={52} />
            <div className="rt4-who">
              <DisplayName name={p.name} as="b" />
              <span className="muted">{[p.title, gradeLabel(p.grade)].filter(Boolean).join(' · ')}</span>
            </div>
            <span className="spacer" />
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          <div className="d4-card">
            <div className="d4-field">
              <span className="field-label">Subteams</span>
              {p.subteams.length ? (
                <div className="roster-teams">
                  {p.subteams.map((sub) => (
                    <span key={sub} style={{ '--c': SUBTEAM_COLORS[sub] || 'var(--muted)' }}>
                      {sub}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="muted">No subteam yet</span>
              )}
            </div>
            {duties.length > 0 && (
              <div className="d4-field">
                <span className="field-label">Responsibilities</span>
                <ul className="rt4-duties">
                  {duties.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="d4-field">
              <span className="field-label">Tasks</span>
              <span>
                {p.open} open
                {seesLate && p.overdue > 0 && <span className="overdue-count"> · {p.overdue} overdue</span>}
              </span>
            </div>
            {kept && <p className="muted small">{KEPT}</p>}
          </div>
          <div className="d4-foot rt4-foot">
            {onEdit && (
              <button className="btn" onClick={onEdit}>
                Edit
              </button>
            )}
            <button className="btn primary" onClick={onProfile}>
              Profile
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}

// wrapped (4.0): team management's Season Wrapped section (wrapped/WrappedAdmin.jsx), or null.
export default function TeamView({ roster, activity = new Map(), joinRequests = [], roles, tasks, api, isManager, isOwner, managers, rename, onPerson, me = '', wrapped = null }) {
  const four = useV4();
  const phone = useMedia('(max-width: 760px)');
  const [tab, setTab] = useLocalStorage('roster-tab', 'people'); // 4.0: 'people' | 'subteams'
  const [shownName, setShownName] = useState(''); // whose sheet is open (4.0)
  const [editing, setEditing] = useState(null);
  const today = todayISO();

  const people = useMemo(() => {
    const saved = Object.fromEntries(roles.map((r) => [r.id, r]));
    return roster.map((name) => {
      const role = saved[personId(name)] || EMPTY_ROLE;
      const mine = tasks.filter((t) => t.status !== 'done' && (t.assignees || []).includes(name));
      return {
        name,
        ...(role.addedAt && { addedAt: role.addedAt }),
        title: role.title || '',
        grade: role.grade || DEFAULT_GRADE,
        subteams: role.subteams || [],
        responsibilities: role.responsibilities || [],
        open: mine.length,
        overdue: mine.filter((t) => isOverdue(t.dueDate, today)).length,
      };
    });
  }, [roster, roles, tasks, today]);

  // The org chart shows active people only: someone inactive (3 weeks with no
  // lab time, or marked inactive) drops off their branch until they're back.
  // The People list below still has them (folded away for team management).
  const onChart = people.filter((p) => !activity.get(p.name)?.inactive);
  const inTeam = (s) => onChart.filter((p) => p.subteams.includes(s));
  // 4.0: a tap on anyone opens their sheet, and Edit is in it.
  const open4 = (n) => setShownName(n);
  const onEdit = isManager && !four ? setEditing : null;
  const onTap = four ? open4 : onPerson;
  const groups = ORG_GROUPS.filter((s) => s !== LEAD_GROUP && s !== STAFF_GROUP).map((s) => ({ name: s, members: inTeam(s) }));
  const groupBox = (name, className = '') => {
    const members = inTeam(name);
    return (
      <div className={`org-box ${className}`} style={{ '--c': SUBTEAM_COLORS[name] }}>
        <h3>{name}</h3>
        <div className="org-members">
          {members.map((p) => (
            <MemberChip key={p.name} p={p} onEdit={onEdit} onPerson={onTap} />
          ))}
          {!members.length && <span className="muted small"><WhenSure of={['?People', '?Profiles']}>No one yet</WhenSure></span>}
        </div>
      </div>
    );
  };
  const unassigned = onChart.filter((p) => !p.subteams.length);
  // Team management: inactive people fold away at the bottom. A manager's
  // status is the owner's to change, so only the owner sees it.
  const canStatus = (n) => !isManagerName(n, managers) || (isOwner && !sameName(n, OWNER));
  const actOf = (n) => (isManager && canStatus(n) ? activity.get(n) : null);
  const inactivePeople = isManager
    ? people.filter((p) => actOf(p.name)?.inactive).sort((a, b) => (actOf(b.name).lastAt || 0) - (actOf(a.name).lastAt || 0))
    : [];
  const listed = inactivePeople.length ? people.filter((p) => !actOf(p.name)?.inactive) : people;

  const chart = (
    <section className="org">
      <div className="org-root">
        <b>{TEAM_NAME}</b>
        <span>{TEAM_NICKNAME}</span>
      </div>
      <div className="org-stem" />
      {groupBox(LEAD_GROUP, 'org-lead')}
      <div className="org-staff-row">
        <span />
        <span className="org-staff-stem" />
        <div className="org-staff">
          <span className="org-staff-line" />
          {groupBox(STAFF_GROUP, 'org-secretary')}
        </div>
      </div>
      <div className="org-stem" />
      <div className="org-branches">
        {groups.map((g) => (
          <div key={g.name} className="org-box" style={{ '--c': SUBTEAM_COLORS[g.name] }}>
            <h3>{g.name}</h3>
            <div className="org-members">
              {g.members.map((p) => (
                <MemberChip key={p.name} p={p} onEdit={onEdit} onPerson={onTap} />
              ))}
              {!g.members.length && <span className="muted small"><WhenSure of={['?People', '?Profiles']}>No one yet</WhenSure></span>}
            </div>
          </div>
        ))}
      </div>
      {unassigned.length > 0 && (
        <div className="org-box org-unassigned">
          <h3>No subteam yet</h3>
          <div className="org-members">
            {unassigned.map((p) => (
              <MemberChip key={p.name} p={p} onEdit={onEdit} onPerson={onTap} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
  const inactive = inactivePeople.length > 0 && (
    <InactiveSection
      people={inactivePeople}
      activity={activity}
      onEdit={four ? null : setEditing}
      onPerson={onTap}
      onKeep={(name) => api.setActiveMode(name, isManagerName(name, managers) ? '' : 'active')}
    />
  );
  const editor = editing && (
    <PersonDialog
      person={editing}
      taken={roster}
      managers={managers}
      isOwner={isOwner}
      act={editing.isNew ? null : actOf(editing.name)}
      onClose={() => setEditing(null)}
      onPerson={(n) => {
        setEditing(null);
        onPerson?.(n);
      }}
      onRemove={
        editing.isNew || isManagerName(editing.name, managers)
          ? null
          : async () => {
              if (
                !(await confirmDialog({
                  title: `Remove ${editing.name} from the team?`,
                  body: 'They’re signed out everywhere and their password is deleted. They leave the org chart and pickers, but their messages, tasks, shifts and coins stay. If they sign in again, they wait for you to let them in.',
                  okLabel: 'Remove',
                  danger: true,
                }))
              )
                return;
              const p = editing;
              setEditing(null);
              await api.saveRole({
                name: p.name,
                title: p.title,
                grade: p.grade,
                subteams: p.subteams,
                responsibilities: p.responsibilities,
                removed: true,
              });
            }
      }
      onSave={async (form, mode, manager) => {
        const p = editing;
        // Status and team management change what someone can do, so they ask first.
        // (Someone new has no name on their card yet, only in the form.)
        const first = (p.name || form.name).split(' ')[0];
        const asks = [
          mode === 'inactive' && `${first} will be marked inactive.`,
          mode === 'active' && `${first} will be kept active.`,
          mode === '' && `${first} goes back to the 3-week rule.`,
          manager === true && `${first} gets team management.`,
          manager === false && `${first} loses team management.`,
        ].filter(Boolean);
        if (asks.length && !(await confirmDialog({ title: 'Save these changes?', body: asks.join(' '), okLabel: 'Save' }))) return;
        setEditing(null);
        // When they were added (activity.js gives new people 3 weeks to come).
        const data = { ...form, addedAt: p.isNew ? Date.now() : p.addedAt };
        if (!data.addedAt) delete data.addedAt;
        if (p.isNew || data.name === p.name) await api.saveRole(data);
        // A rename the server refused (its note shows): nothing else changes.
        else if (!(await api.renamePerson(p.name, data.name, data))) return;
        if (mode !== null) await api.setActiveMode(data.name, mode);
        if (manager !== null) await api.setManager(data.name, manager);
      }}
    />
  );

  if (four) {
    const shown = shownName && people.find((p) => p.name === shownName);
    return (
      <main className="content team team4">
        {isManager && joinRequests.length > 0 && <JoinRequests requests={joinRequests} api={api} />}
        {isManager && wrapped}
        <div className="rt4-top">
          <div className="seg-tabs rt4-tabs" role="group" aria-label="Show">
            {[
              ['people', 'People'],
              ['subteams', 'Subteams'],
            ].map(([id, label]) => (
              <button key={id} aria-pressed={(tab === 'subteams' ? 'subteams' : 'people') === id} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {isManager && (
            <button className="btn primary" onClick={() => setEditing({ isNew: true, title: '', subteams: [], responsibilities: [] })}>
              <PlusIcon /> Add a person
            </button>
          )}
        </div>
        {tab === 'subteams' ? (
          phone ? (
            <div className="rt4-cards">
              {subteamCards(onChart).map((g) => (
                <section key={g.name} className="rt4-card" style={{ '--c': SUBTEAM_COLORS[g.name] || 'var(--muted)' }}>
                  <h2>
                    <span className="rt4-dot" /> {g.name} <span className="muted">{g.members.length}</span>
                  </h2>
                  {g.members.length ? (
                    <ul>
                      {g.members.map((p) => (
                        <li key={p.name}>
                          <button className="rt4-row" onClick={() => open4(p.name)}>
                            <Avatar name={p.name} size={32} />
                            <span className="rt4-text">
                              <b>
                                <PlainName name={p.name} />
                              </b>
                              {p.title && <small>{p.title}</small>}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted"><WhenSure of={['?People', '?Profiles']}>No one yet</WhenSure></p>
                  )}
                </section>
              ))}
            </div>
          ) : (
            chart
          )
        ) : (
          <>
            <ul className="rt4-card rt4-people">
              {listed.map((p) => (
                <li key={p.name}>
                  <button className="rt4-row" onClick={() => open4(p.name)}>
                    <Avatar name={p.name} size={38} />
                    <span className="rt4-text">
                      <b>
                        <PlainName name={p.name} />
                      </b>
                      <small>
                        {gradeLabel(p.grade)}
                        {p.title && ` · ${p.title}`}
                      </small>
                    </span>
                    <span className="rt4-dots" role="img" aria-label={p.subteams.join(', ') || 'No subteam yet'} title={p.subteams.join(', ')}>
                      {p.subteams.map((sub) => (
                        <span key={sub} className="rt4-dot" style={{ '--c': SUBTEAM_COLORS[sub] || 'var(--muted)' }} />
                      ))}
                    </span>
                    <Icon name="chevron" size={16} />
                  </button>
                </li>
              ))}
            </ul>
            {inactive}
          </>
        )}
        {shown && !editing && (
          <PersonSheet
            p={shown}
            seesLate={seesOverdue({ me, isManager }, shown.name)}
            kept={!!actOf(shown.name)?.kept}
            onEdit={isManager ? () => setEditing(shown) : null}
            onProfile={() => {
              setShownName('');
              onPerson?.(shown.name);
            }}
            onClose={() => setShownName('')}
          />
        )}
        {editor}
      </main>
    );
  }

  return (
    <main className="content team">
      {isManager && joinRequests.length > 0 && <JoinRequests requests={joinRequests} api={api} />}
      {isManager && wrapped}
      {chart}

      <div className="row gap team-heading-row">
        <h2 className="team-heading grow">People</h2>
        {isManager ? (
          <button className="btn primary" onClick={() => setEditing({ isNew: true, title: '', subteams: [], responsibilities: [] })}>
            <PlusIcon /> Add person
          </button>
        ) : (
          <span className="muted small">Only team management can change roles.</span>
        )}
      </div>
      <ul className="roster-list">
        {listed.map((p) => (
          <li key={p.name} className="roster-row">
            <button className="roster-pic" onClick={() => onPerson?.(p.name)} aria-label={`${p.name}'s profile`}>
              <Avatar name={p.name} size={34} />
            </button>
            <div className="roster-who">
              <button className="roster-name" onClick={() => onPerson?.(p.name)}>
                <PlainName name={p.name} />
              </button>
              <span>
                {p.title || 'Team member'} · {gradeLabel(p.grade)}
                {actOf(p.name)?.kept && ` · ${KEPT}`}
              </span>
            </div>
            <div className="roster-teams">
              {p.subteams.map((sub) => (
                <span key={sub} style={{ '--c': SUBTEAM_COLORS[sub] || 'var(--muted)' }}>
                  {sub}
                </span>
              ))}
            </div>
            <div className="roster-resp">
              {p.responsibilities.length ? ownDuties(p.responsibilities, p.subteams).join(', ') : <span className="muted">Nothing listed</span>}
            </div>
            <div className="roster-tasks">
              {p.open} open
              {p.overdue > 0 && seesOverdue({ me, isManager }, p.name) && <span className="overdue-count"> · {p.overdue} overdue</span>}
            </div>
            {isManager && (
              <button className="link-btn" onClick={() => setEditing(p)}>
                Edit
              </button>
            )}
          </li>
        ))}
      </ul>

      {inactive}
      {editor}
    </main>
  );
}
