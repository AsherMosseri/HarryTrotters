// The Robot page's cards (Robot2.jsx): the list of pieces, what's new and the
// versions, suggestions, and moving parts around.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { relTime } from '../../util.js';
import { CHANGE_WORDS, DRAWN, countWords, hiddenIn, isOpen, movedCount, movedWords, movesOf, pieceRows, sizeWords, sortPins, stateLabel, stateOf, STATES, unsaved } from '../../robot/robotLogic.js';
import { Panel, Pick, dateOf } from './bits.jsx';

const first = (name) => (name || '').split(' ')[0];
const SOME = 120; // rows at a time: a real robot has thousands

/* ---------- the list of pieces ---------- */
export function Pieces({ robot, hidden, clear, search, setSearch, open, setOpen, onPick, onHide, onShowAll, away, title = 'Pieces', ...panel }) {
  const rows = useMemo(() => pieceRows(robot.tree, { open, query: search }), [robot, open, search]);
  const [upTo, setUpTo] = useState(SOME);
  const end = useRef(null);
  useEffect(() => setUpTo(SOME), [search]);
  const more = rows.length > upTo;
  useEffect(() => {
    if (!more || !end.current) return undefined;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setUpTo((n) => n + SOME), { root: end.current.closest('.rb-body'), rootMargin: '300px' });
    io.observe(end.current);
    return () => io.disconnect();
  }, [more, upTo]);
  const finding = !!search.trim();
  const fold = (key) =>
    setOpen((o) => {
      const n = new Set(o);
      if (!n.delete(key)) n.add(key);
      return n;
    });
  return (
    <Panel label={title} className="tall" {...panel}>
      <div className="rb-find">
        <input className="input" type="search" value={search} placeholder={`Search ${countWords(robot.tree.length, 'piece')}`} aria-label="Search pieces" onChange={(e) => setSearch(e.target.value)} enterKeyHint="search" autoCapitalize="off" autoCorrect="off" />
        {away > 0 && (
          <button type="button" className="rb-btn" onClick={onShowAll}>
            Show all
          </button>
        )}
      </div>
      <ul className="rb-rows">
        {rows.slice(0, upTo).map((n) => {
          const gone = hiddenIn(robot.nodes, hidden, n.key);
          const up = finding && n.parent ? robot.nodes.get(n.parent)?.name : '';
          const note = gone ? 'Hidden' : clear.has(n.key) ? 'See through' : up;
          return (
            <li key={n.key} className={gone ? 'gone' : ''} style={{ '--d': finding ? 0 : Math.min(n.depth, 5) }}>
              {!finding && n.children.length > 0 ? (
                <button type="button" className={`rb-fold${open.has(n.key) ? ' on' : ''}`} aria-expanded={open.has(n.key)} aria-label={`${n.name}, ${countWords(n.children.length, 'piece')} inside`} onClick={() => fold(n.key)}>
                  <Icon name="chevron" size={18} />
                </button>
              ) : (
                <span className="rb-fold" />
              )}
              <button type="button" className="rb-row" onClick={() => onPick(n.key)}>
                <b>{n.name}</b>
                {note && <small>{note}</small>}
              </button>
              <button type="button" className="rb-eye" aria-label={`${gone ? 'Show' : 'Hide'} ${n.name}`} onClick={() => onHide(n.key, !gone)}>
                <Icon name={gone ? 'eyeOff' : 'eye'} size={20} />
              </button>
            </li>
          );
        })}
      </ul>
      {more && (
        <button type="button" className="rb-btn" ref={end} onClick={() => setUpTo((n) => n + SOME)}>
          Show more
        </button>
      )}
      {!rows.length && <p className="rb-none">No piece is called that.</p>}
    </Panel>
  );
}

/* ---------- what's new, and the versions ---------- */
export function News({ tab, setTab, versions, version, other, onVersion, onOther, changes, error, onRetry, which, setWhich, wide, picked, onPick, isManager, onAdd, onDelete, rename, ...panel }) {
  const both = versions.length > 1;
  const at = both ? tab : 'versions';
  return (
    <Panel label={at === 'new' ? 'What’s new' : 'Versions'} {...panel}>
      {both && (
        <Pick
          label="What to see"
          value={at}
          onChange={setTab}
          options={[
            ['new', 'What’s new'],
            ['versions', 'Versions'],
          ]}
        />
      )}
      {at === 'new' ? (
        <>
          <div className="rb-two">
            <label>
              <span>Old</span>
              <select className="input" value={other?.id || ''} onChange={(e) => onOther(e.target.value)}>
                {versions.map((v) => (
                  <option key={v.id} value={v.id} disabled={v.id === version.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>New</span>
              <select className="input" value={version.id} onChange={(e) => onVersion(e.target.value)}>
                {versions.map((v) => (
                  <option key={v.id} value={v.id} disabled={v.id === other?.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Pick
            label="Which one to show"
            value={which}
            onChange={setWhich}
            off={changes ? [] : ['old', 'both']}
            options={[['new', 'New'], ['old', 'Old'], ...(wide ? [['both', 'Side by side']] : [])]}
          />
          {error ? (
            <p className="rb-none" role="alert">
              The older version didn’t open.{' '}
              <button type="button" className="rb-inline" onClick={onRetry}>
                Try again
              </button>
            </p>
          ) : !changes ? (
            <p className="rb-none" role="status">
              Comparing them…
            </p>
          ) : !changes.length ? (
            <p className="rb-none">Nothing was added, removed or moved.</p>
          ) : (
            <ul className="rb-rows changes">
              {changes.slice(0, 300).map((c) => (
                <li key={`${c.kind} ${c.key}`}>
                  <button type="button" className={`rb-row${picked === `${c.kind} ${c.key}` ? ' on' : ''}`} aria-pressed={picked === `${c.kind} ${c.key}`} onClick={() => onPick(c)}>
                    <i className={`rb-dot ${c.kind}`} />
                    <b>{c.name}</b>
                    <small>{c.kind === 'moved' ? movedWords(c.by) : CHANGE_WORDS[c.kind]}</small>
                  </button>
                </li>
              ))}
              {changes.length > 300 && <li className="rb-none">And {(changes.length - 300).toLocaleString('en-US')} more.</li>}
            </ul>
          )}
        </>
      ) : (
        <>
          <ul className="rb-vers">
            {versions.map((v) => (
              <li key={v.id} className={v.id === version.id ? 'on' : ''}>
                <button type="button" className="rb-ver" aria-pressed={v.id === version.id} onClick={() => onVersion(v.id)}>
                  <b>{v.name}</b>
                  <small>
                    {v.id === version.id ? 'On the page now' : dateOf(v.at)}
                    {v.by ? `, added by ${first(rename(v.by))}` : ''}
                  </small>
                  {v.notes && <span>{v.notes}</span>}
                  {v.parts > 0 && (
                    <small>
                      {countWords(v.parts, 'part')}, {sizeWords(v.size || 0)}
                    </small>
                  )}
                </button>
                {isManager && (
                  <button type="button" className="rb-eye" aria-label={`Delete ${v.name}`} onClick={() => onDelete(v)}>
                    <Icon name="trash" size={20} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="rb-btn main" onClick={onAdd}>
            <Icon name="plus" size={20} /> Add a version
          </button>
        </>
      )}
    </Panel>
  );
}

/* ---------- suggestions ---------- */
export const wordsOf = (p) => p.text || DRAWN;
export function PinRow({ pin, name, rename, pic, onResend, onOpen }) {
  const s = stateOf(pin);
  const src = pin.photo?.thumbUrl || pin.photo?.url || pic?.url;
  const row = (
    <button type="button" className="rb-sug" onClick={() => onOpen(pin.id)}>
      {src && <img src={src} alt="" loading="lazy" />}
      <span>
        <b>{wordsOf(pin)}</b>
        <small>
          {name}, by {first(rename(pin.by))} {relTime(pin.at)}
        </small>
      </span>
      <em className={`rb-state ${s}`}>{stateLabel(s)}</em>
    </button>
  );
  if (pic?.state !== 'failed' || pin.photo) return row;
  return (
    <div className="rb-unsent">
      {row}
      <NotSent onResend={() => onResend(pin.id)} />
    </div>
  );
}
const NotSent = ({ onResend }) => (
  <p className="rb-note" role="alert">
    Drawing not sent.{' '}
    <button type="button" className="rb-inline" onClick={onResend}>
      Try again
    </button>
  </p>
);
export function Suggestions({ unsent, onUnsent, pins, version, versions, nameOf, rename, pics, onResend, onOpen, onPieces, ...panel }) {
  const mine = sortPins(pins.filter((p) => p.versionId === version.id));
  const open = mine.filter(isOpen);
  const done = mine.filter((p) => !isOpen(p));
  const older = sortPins(pins.filter((p) => p.versionId !== version.id && isOpen(p) && versions.some((v) => v.id === p.versionId)));
  const [show, setShow] = useState({});
  const list = (pp) => pp.map((p) => <PinRow key={p.id} pin={p} name={nameOf(p)} rename={rename} pic={pics[p.id]} onResend={onResend} onOpen={onOpen} />);
  const fold = (id, label, pp) =>
    pp.length > 0 && (
      <>
        <button type="button" className={`rb-more${show[id] ? ' on' : ''}`} aria-expanded={!!show[id]} onClick={() => setShow((s) => ({ ...s, [id]: !s[id] }))}>
          <span>{label}</span>
          <b>{pp.length}</b>
          <Icon name="chevron" size={18} />
        </button>
        {show[id] && list(pp)}
      </>
    );
  return (
    <Panel label="Suggestions" {...panel}>
      <div className="rb-hint-row">
        <p>Tap a piece on the robot to suggest a change to it.</p>
        <button type="button" className="rb-btn" onClick={onPieces}>
          Pick from a list
        </button>
      </div>
      {unsent.map((x) => (
        <button key={x.id} type="button" className="rb-sug" onClick={() => onUnsent(x)}>
          <span>
            <b>{x.form.text.trim() || DRAWN}</b>
            <small>Tap to open it and send it again</small>
          </span>
          <em className="rb-state bad">Not sent</em>
        </button>
      ))}
      {list(open)}
      {!open.length && <p className="rb-none">{done.length ? 'Nothing left to do on this version.' : 'No suggestions on this version yet.'}</p>}
      {fold('done', 'Done and not doing', done)}
      {fold('older', 'From other versions', older)}
    </Panel>
  );
}

export function OneSuggestion({ pin, name, here, missing, versionName, onVersion, task, part, tasks, parts, onTask, onPart, onState, onMakeTask, onLink, onDelete, canDelete, onPiece, rename, pic, onPhoto, onResend, ...panel }) {
  const s = stateOf(pin);
  const src = pin.photo?.url || pic?.url;
  const [linking, setLinking] = useState(false);
  return (
    <Panel label="Suggestion" title={name} {...panel}>
      <p className="rb-words">{wordsOf(pin)}</p>
      <p className="rb-by">
        {rename(pin.by)}, {relTime(pin.at)}
        {versionName && `, on ${versionName}`}
      </p>
      {missing && <p className="rb-note">This piece isn’t in this version.</p>}
      {src && (
        <button type="button" className="rb-photo" onClick={() => pin.photo && onPhoto(pin.photo)} aria-label="See the drawing bigger" disabled={!pin.photo}>
          <img src={src} alt={`Drawing of the ${name}`} />
        </button>
      )}
      {pic?.state === 'up' && !pin.photo && <p className="rb-note">Sending the drawing…</p>}
      {pic?.state === 'failed' && !pin.photo && <NotSent onResend={onResend} />}
      <Pick label="How it’s going" className="states" value={s} onChange={onState} options={STATES} />
      {(task || part) && (
        <div className="rb-chips">
          {task && (
            <button type="button" className="rb-chip" onClick={() => onTask(task.id)}>
              <Icon name="tasks" size={18} /> <span>{task.title}</span>
            </button>
          )}
          {part && (
            <button type="button" className="rb-chip" onClick={() => onPart(part)}>
              <Icon name="parts" size={18} /> <span>{part.name}</span>
            </button>
          )}
        </div>
      )}
      {linking && (
        <div className="rb-two">
          <label>
            <span>Task</span>
            <select className="input" value={pin.taskId || ''} onChange={(e) => onLink({ taskId: e.target.value })}>
              <option value="">None</option>
              {tasks.filter((t) => t.status !== 'done' || t.id === pin.taskId).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Part</span>
            <select className="input" value={pin.partId || ''} onChange={(e) => onLink({ partId: e.target.value })}>
              <option value="">None</option>
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="rb-acts">
        {!task && (
          <button type="button" className="rb-btn" onClick={onMakeTask}>
            Make a task
          </button>
        )}
        {here ? (
          <button type="button" className="rb-btn" onClick={onPiece}>
            Open the piece
          </button>
        ) : (
          versionName && (
            <button type="button" className="rb-btn" onClick={onVersion}>
              See it on {versionName}
            </button>
          )
        )}
        <button type="button" className="rb-btn" aria-expanded={linking} onClick={() => setLinking((v) => !v)}>
          {task || part ? 'Change links' : 'Link a task or part'}
        </button>
        {canDelete && (
          <button type="button" className="rb-btn danger" onClick={onDelete}>
            Delete
          </button>
        )}
      </div>
    </Panel>
  );
}

/* ---------- moving parts around ---------- */
// (Which way each one goes: waysOf in robotLogic.js.)
const WAYS = {
  move: [
    ['left', 'Left'],
    ['up', 'Up'],
    ['right', 'Right'],
    ['forward', 'Forward'],
    ['down', 'Down'],
    ['back', 'Back'],
  ],
  turn: [
    ['left', 'Turn left'],
    ['up', 'Tilt up'],
    ['rollLeft', 'Roll left'],
    ['right', 'Turn right'],
    ['down', 'Tilt down'],
    ['rollRight', 'Roll right'],
  ],
};
// Off, but the keyboard stays on it: tapping Undo until there's nothing left
// doesn't lose your place.
function Btn({ off, onClick, main, children }) {
  return (
    <button type="button" className={`rb-btn${main ? ' main' : ''}`} aria-disabled={off || undefined} onClick={off ? undefined : onClick}>
      {children}
    </button>
  );
}
export function MoveParts({ name, moved, small, mini, M, how, setHow, onNudge, onBackOne, onUndo, onAllBack, onSave, onIdeas, ideas, onList, idea, ...panel }) {
  const n = movedCount(M);
  // A word in its name is never cut in two, unless it's a very long one.
  const word = Math.max(...name.split(/\s+/).map((w) => w.length));
  const which = (
    <button type="button" className={`rb-part${word > 12 ? ' cut' : word > 8 ? ' mid' : ''}`} onClick={onList} aria-label={`${name}. Pick another part`}>
      <b>{name}</b>
      <Icon name="chevronDown" size={18} />
    </button>
  );
  const kind = (
    <Pick
      label="Move or turn"
      value={how}
      onChange={setHow}
      options={[
        ['move', 'Move'],
        ['turn', 'Turn'],
      ]}
    />
  );
  // On a small phone the part is the heading: the robot needs the room.
  const inHead = small && !!name;
  // And on a very small one it's all in one row. (Put all back shows when no
  // part is picked.)
  const oneRow = mini && !!name;
  const cantSave = !n || !unsaved(M);
  return (
    <Panel
      label="Move parts around"
      className="move"
      close="Done moving parts"
      title={inHead ? which : 'Move parts around'}
      right={inHead ? kind : null}
      sub={inHead ? null : <p>{idea ? `Idea: ${idea}` : 'Just for trying things. The real robot never changes.'}</p>}
      {...panel}
      foot={
        oneRow ? null : (
          <div className="rb-foot-2">
            <Btn main off={cantSave} onClick={onSave}>
              Save this idea
            </Btn>
            <button type="button" className="rb-btn" onClick={onIdeas}>
              Saved ideas{ideas ? ` (${ideas})` : ''}
            </button>
          </div>
        )
      }
    >
      {!name ? (
        <div className="rb-hint-row">
          <p>Tap a part on the robot, then drag its arrows or use the buttons.</p>
          <button type="button" className="rb-btn" onClick={onList}>
            Pick from a list
          </button>
        </div>
      ) : (
        <>
          {!inHead && (
            <div className="rb-what">
              {which}
              {kind}
            </div>
          )}
          <div className="rb-ways" role="group" aria-label={how === 'move' ? 'Move it half an inch' : 'Turn it 15 degrees'}>
            {WAYS[how].map(([id, text]) => (
              <button key={id} type="button" className="rb-btn" onClick={() => onNudge(id)}>
                {text}
              </button>
            ))}
          </div>
          {!small && <p className="rb-small">{how === 'move' ? 'Each tap moves it half an inch.' : 'Each tap turns it 15 degrees.'}</p>}
        </>
      )}
      {(name || n > 0 || M.past.length > 0) && (
        <div className={oneRow ? 'rb-four' : 'rb-three'}>
          <Btn off={!M.past.length} onClick={onUndo}>
            Undo
          </Btn>
          <Btn off={!moved} onClick={onBackOne}>
            {oneRow ? 'Put back' : 'Put it back'}
          </Btn>
          {oneRow ? (
            <>
              <Btn main off={cantSave} onClick={onSave}>
                Save
              </Btn>
              <Btn onClick={onIdeas}>Ideas{ideas ? ` (${ideas})` : ''}</Btn>
            </>
          ) : (
            <Btn off={!n} onClick={onAllBack}>
              Put all back
            </Btn>
          )}
        </div>
      )}
    </Panel>
  );
}

export function Ideas({ layouts, version, versions, actor, rename, onOpen, onDelete, ...panel }) {
  const list = [...layouts].sort((a, b) => (b.versionId === version.id) - (a.versionId === version.id) || (b.at || 0) - (a.at || 0));
  return (
    <Panel label="Saved ideas" {...panel}>
      {list.map((l) => {
        const here = l.versionId === version.id;
        const on = versions.find((v) => v.id === l.versionId)?.name;
        return (
          <div key={l.id} className="rb-idea">
            <button type="button" className="rb-ver" onClick={() => onOpen(l)}>
              <b>{l.name}</b>
              <small>
                {l.kind ? 'Not saved. Tap to open it. ' : `${first(rename(l.by))}, ${relTime(l.at)}. `}{countWords(Object.keys(movesOf(l)).length, 'part')} moved
              </small>
              {!here && on && <small>Made on {on}</small>}
            </button>
            {(l.kind || l.byUid === actor.uid || actor.admin) && (
              <button type="button" className="rb-eye" aria-label={`Delete ${l.name}`} onClick={() => onDelete(l)}>
                <Icon name="trash" size={20} />
              </button>
            )}
          </div>
        );
      })}
      {!list.length && <p className="rb-none">No saved ideas yet. Move some parts, then tap Save this idea.</p>}
    </Panel>
  );
}
