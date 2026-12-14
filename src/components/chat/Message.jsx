import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../shell/icons.jsx';
import { personId } from '../../data/diff.js';
import { CommandCard, Trotbot } from './Commands.jsx';
import { AutoTextarea, Avatar, DisplayName, Overlay, RealName, StatusDot, usePeople } from '../common.jsx';
import { borderProps } from '../../borders.js';
import { isJumbo, renderRich } from './format.jsx';
import { EmojiPicker, PollDialog, QUICK_MAX } from './Pickers.jsx';
import { CUSTOM_RE } from './emoji.js';
import { isCoinCommand, useControls, useV4 } from '../../controls.js';
import { myPicks, pollTally, sentByMe } from '../../people.js';
import { hidesResults, hidesVoters, optionLabel, pickBounds, pickRule, pollHeadline, usesVoteButton, writeCounts } from '../../../functions/shared/polls.js';
import { nameKey } from '../../../functions/shared/team.js';
import { v4Message } from '../../../functions/shared/v4.js';
import { BUILT_IN_GLYPHS, seasonReactions } from '../../../functions/shared/winter.js';
import { useWinter } from '../../winter.js';
import { useMarket } from '../../market.js';
import { glows } from '../../../functions/shared/market.js';
import { PetBadge } from '../Pet.jsx';
import { REPORTS_TO, ReportDialog, reportInfo } from '../Disputes.jsx';
import { REQUESTS_TO } from '../../config.js';
import { Sheet } from '../PhoneChrome.jsx';
import { useEscape } from '../../util.js';
import { hasAnswered } from '../../../functions/shared/polls.js';
import { usePress } from './gestures.js';

export const QUICK_REACTIONS = ['👍', '✅', '😂', '❤️', '🔥', '👀'];
// Commands that post a poll: the poll is the card (Trotbot's name on top).
const POLL_COMMANDS = ['wyr', 'hottake', 'vs'];
// Your quick reactions (the picker's Edit, saved on your profile), or the first three.
const quickOf = (profile) => (Array.isArray(profile?.quickReactions) ? profile.quickReactions.slice(0, QUICK_MAX) : QUICK_REACTIONS.slice(0, 3));

// A picker that floats next to the message's buttons, above them when there's
// no room below, and always fully on screen (no scrolling the chat to reach
// it). Phones pin it near the top (CSS). A tap outside closes it.
function FloatingPicker({ anchor, onClose, children }) {
  const box = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = box.current;
      // The buttons can be hidden for a moment (the pointer left the message
      // when the picker opened): keep the last spot.
      if (!a || !el || (!a.width && !a.height)) return;
      if (window.innerWidth <= 760) return setPos({});
      const h = el.offsetHeight;
      const w = el.offsetWidth;
      // What you can see: the keyboard covers the bottom, and iOS may pan the view.
      const vv = window.visualViewport;
      const vt = vv?.offsetTop || 0;
      const vh = vt + (vv?.height || window.innerHeight);
      const below = a.bottom + 6;
      const above = a.top - 6 - h;
      const top = below + h <= vh - 8 ? below : above >= vt + 8 ? above : Math.max(vt + 8, vh - 8 - h);
      const left = Math.min(Math.max(8, a.right - w), window.innerWidth - w - 8);
      setPos({ top, left });
    };
    place();
    const ro = new ResizeObserver(place);
    if (box.current) ro.observe(box.current);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [anchor]);
  return (
    <Overlay>
      <div className="picker-scrim" onClick={onClose} />
      <div ref={box} className="floating-picker" style={pos ? pos : { visibility: 'hidden' }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </Overlay>
  );
}

// 4.0's reaction bar: five reactions (your quick ones first), then Reply,
// Task and More…, every button a finger's size (44 px), next to the message
// you held. Escape, a tap outside or picking something closes it.
const fiveOf = (quick) => [...new Set([...(quick || []), ...QUICK_REACTIONS])].slice(0, 5);
function PressBar({ anchor, quick, season = [], teamEmoji, mineOf, onReact, onReply, onTask, onMore, onClose }) {
  const box = useRef(null);
  const [pos, setPos] = useState(null);
  useEscape(onClose);
  useLayoutEffect(() => {
    const a = anchor.current?.getBoundingClientRect();
    const el = box.current;
    if (!el) return;
    const vv = window.visualViewport;
    const vt = vv?.offsetTop || 0;
    const vh = vt + (vv?.height || window.innerHeight);
    const h = el.offsetHeight;
    const w = el.offsetWidth;
    const r = a || { top: vh / 2, bottom: vh / 2, left: 0, right: window.innerWidth };
    const above = r.top - 8 - h;
    const top = above >= vt + 8 ? above : r.bottom + 8 + h <= vh - 8 ? r.bottom + 8 : Math.max(vt + 8, vh - 8 - h);
    const left = Math.min(Math.max(8, (r.left + r.right) / 2 - w / 2), window.innerWidth - w - 8);
    setPos({ top, left });
    el.querySelector('button')?.focus({ preventScroll: true });
  }, [anchor]);
  return (
    <Overlay>
      <div className="b4-scrim" onClick={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())} />
      <div ref={box} className="b4-bar" role="menu" aria-label="Message actions" style={pos || { visibility: 'hidden' }}>
        {quick.length > 0 && (
          <div className="b4-bar-emoji">
            {quick.map((e) => (
              <button key={e} type="button" role="menuitem" className={mineOf(e) ? 'on' : ''} onClick={() => onReact(e)} aria-label={`React ${glyphName(e)}`}>
                <ReactionGlyph emoji={e} teamEmoji={teamEmoji} />
              </button>
            ))}
          </div>
        )}
        {/* 4.0 winter: the season's reactions, a second row. */}
        {quick.length > 0 && season.length > 0 && (
          <div className="b4-bar-emoji b4-bar-season" aria-label="Winter reactions">
            {season.map((e) => (
              <button key={e} type="button" role="menuitem" className={mineOf(e) ? 'on' : ''} onClick={() => onReact(e)} aria-label={`React ${glyphName(e)}`}>
                <ReactionGlyph emoji={e} teamEmoji={teamEmoji} />
              </button>
            ))}
          </div>
        )}
        <div className="b4-bar-acts">
          {onReply && (
            <button type="button" role="menuitem" onClick={onReply}>
              <Icon name="reply" size={18} /> Reply
            </button>
          )}
          {onTask && (
            <button type="button" role="menuitem" onClick={onTask}>
              <Icon name="tasks" size={18} /> Task
            </button>
          )}
          <button type="button" role="menuitem" onClick={onMore}>
            <Icon name="more" size={18} /> More…
          </button>
        </div>
      </div>
    </Overlay>
  );
}

// Whether a message still has something to show with some features switched
// off (Controls): a GIF-only message disappears when GIFs are off.
// four: 4.0 is on for the viewer. What came with it (the daily jackpot, the
// board games and Parts Empire, tournaments, big-win posts) is hidden without
// it, even when the owner tries them out before the launch. me: the viewer;
// a jackpot card about them (their own tickets, or their win or refund from
// before 4.0 was held back) still shows.
export function messageShows(m, feat, four = true, me = '') {
  // First: a 4.0 card stays hidden whatever it is (a Cat Cup match is a pet battle).
  if (!four && v4Message(m, me)) return false;
  if (m.cmd?.name === 'battle') return feat('petBattles');
  if (m.cmd?.name === 'jackpot' && !feat('jackpot')) return false;
  if (m.cmd && isCoinCommand(m.cmd.name)) return feat('coins');
  if (m.deleted || m.cmd || (m.text && !m.poll)) return true;
  return !!(
    (m.poll && feat('polls')) ||
    (m.gif && feat('gifs')) ||
    (m.sticker && feat('stickers')) ||
    (m.files?.length && feat('files')) ||
    (m.photo && feat('photos'))
  );
}
// What a message is, for a reply to one with no text: "Replying to Sam: a poll".
export function whatIs(m) {
  if (!m || m.deleted) return 'a message';
  if (m.poll) return 'a poll';
  if (m.sticker) return 'a sticker';
  if (m.gif) return 'a GIF';
  if (m.files?.length) return 'a file';
  if (m.photo) return 'a photo';
  return 'a message';
}
// One formatter for every message (making one per call, as toLocaleTimeString
// does, was the slowest part of drawing the chat). Same text.
const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
export const timeOf = (ms) => {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? d.toLocaleTimeString() : TIME.format(d);
};

// A YouTube link's video id, for the inline player.
export function youtubeId(url) {
  const m = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(url || '');
  return m?.[1] || '';
}

function YouTube({ id }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="yt" onClick={(e) => e.stopPropagation()}>
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
          title="YouTube video"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        <button className="yt-thumb" onClick={() => setPlaying(true)} aria-label="Play video">
          <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
          <span className="yt-play">▶</span>
        </button>
      )}
    </div>
  );
}

function LinkPreview({ p, canHide, onHide }) {
  return (
    <div className="link-card" onClick={(e) => e.stopPropagation()}>
      <div className="grow">
        <div className="muted tiny">{p.site}</div>
        <a href={p.url} target="_blank" rel="noreferrer noopener" className="link-card-title">
          {p.title}
        </a>
        {p.description && <p className="small">{p.description}</p>}
      </div>
      {p.image && <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      {canHide && (
        <button className="icon-btn small link-card-hide" onClick={onHide} title="Remove preview" aria-label="Remove preview">
          ✕
        </button>
      )}
    </div>
  );
}

// A steady made-up order for anonymous answers (the same on every phone).
function scramble(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

// A written-answer poll: everyone types their own answer (votes.text).
function TextPoll({ m, actor, onAnswer, onEnd, onReopen, canEnd }) {
  const answers = Object.keys(m.votes?.text || {}).length;
  const closed = !!m.poll.closed;
  return (
    <div className="poll poll-text" onClick={(e) => e.stopPropagation()}>
      <div className="poll-q">{m.poll.question}</div>
      <div className="muted tiny">
        {closed ? 'Poll ended' : 'Write your answer'} · {answers} {answers === 1 ? 'answer' : 'answers'}
        {m.poll.required && !closed && <span className="poll-required"> · Everyone has to answer</span>}
        {hidesResults(m.poll) ? ' · Answers hidden until it ends' : hidesVoters(m.poll) && ' · Anonymous until it ends'}
      </div>
      <WrittenAnswers m={m} actor={actor} onAnswer={onAnswer} closed={closed} />
      {canEnd && <PollControls closed={closed} onEnd={onEnd} onReopen={onReopen} />}
    </div>
  );
}

// The written answers under a poll (a written-answer poll, or a choice poll
// that also takes written answers), with a box to write or edit yours.
function WrittenAnswers({ m, actor, onAnswer, closed, optional, noBox = false }) {
  const me = personId(actor.name);
  const answers = Object.entries(m.votes?.text || {})
    .map(([id, a]) => ({ id, ...a }))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
  const mine = m.votes?.text?.[me];
  // Anonymous until it ends: no names, and a fixed order that doesn't give
  // away who answered when.
  const hidden = hidesVoters(m.poll);
  if (hidden) answers.sort((a, b) => scramble(a.id + m.id) - scramble(b.id + m.id));
  // Results hidden until it ends: only your own answer shows.
  const secret = hidesResults(m.poll);
  if (secret) answers.splice(0, answers.length, ...answers.filter((a) => a.id === me));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [all, setAll] = useState(false);
  const shown = all ? answers : answers.slice(0, 5);
  const save = async () => {
    await onAnswer(draft);
    setEditing(false);
  };
  return (
    <div className={optional ? 'poll-write' : undefined}>
      {optional && (!noBox || answers.length > 0) && (
        <div className="muted tiny poll-write-head">{closed || noBox ? 'Written answers' : 'Or write your own'}</div>
      )}
      {!closed && !noBox && (!mine || editing) && (
        <div className="poll-answer-box">
          <AutoTextarea
            className="input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={optional ? 'Your own answer' : 'Your answer'}
            maxLength={1000}
            aria-label="Your answer"
          />
          <div className="row gap">
            <button className="btn primary small-btn" disabled={!draft.trim()} onClick={save}>
              {mine ? 'Save' : 'Send'}
            </button>
            {editing && (
              <button className="btn small-btn" onClick={() => setEditing(false)}>
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
      {shown.length > 0 && (
        <ul className="poll-answers">
          {shown.map((a) => (
            <li key={a.id} className={a.id === me ? 'mine' : ''}>
              {!hidden && <Avatar name={a.name} size={22} />}
              <div className="grow">
                <b className="small">{hidden ? (a.id === me ? 'You' : 'Anonymous') : a.name}</b>
                <div className="poll-answer-text">{a.text}</div>
              </div>
              {a.id === me && !closed && !editing && !noBox && (
                <button
                  className="link-btn small"
                  onClick={() => {
                    setDraft(a.text);
                    setEditing(true);
                  }}
                >
                  Edit
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {answers.length > 5 && (
        <button className="link-btn small" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${answers.length} answers`}
        </button>
      )}
    </div>
  );
}

// Ending a poll asks first; an ended poll can be reopened. For its poster
// and team management.
function PollControls({ closed, onEnd, onReopen }) {
  const [asking, setAsking] = useState(false);
  if (closed)
    return (
      <button className="link-btn small" onClick={onReopen}>
        Reopen poll
      </button>
    );
  if (!asking)
    return (
      <button className="link-btn small" onClick={() => setAsking(true)}>
        End poll
      </button>
    );
  return (
    <div className="poll-confirm" role="group" aria-label="End this poll?">
      <span className="small">End this poll? No one can vote until it’s reopened.</span>
      <button
        className="btn small-btn danger"
        onClick={() => {
          setAsking(false);
          onEnd();
        }}
      >
        End poll
      </button>
      <button className="btn small-btn" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </div>
  );
}

function Poll({ m, actor, onVote, onPicks, onEnd, onReopen, canEnd, onAnswer }) {
  if (m.poll.kind === 'text') return <TextPoll m={m} actor={actor} onAnswer={onAnswer} onEnd={onEnd} onReopen={onReopen} canEnd={canEnd} />;
  return <ChoicePoll m={m} actor={actor} onVote={onVote} onPicks={onPicks} onEnd={onEnd} onReopen={onReopen} canEnd={canEnd} onAnswer={onAnswer} />;
}

// What a poll asks people to do, in a few words ("Pick up to 3").
export function pickWords(poll) {
  const r = pickRule(poll);
  if (r.mode === 'upto') return `Pick up to ${r.n}`;
  if (r.mode === 'exact') return `Pick exactly ${r.n}`;
  return r.mode === 'any' ? 'Pick one or more' : 'Pick one';
}

// A choice or people poll. Single-pick polls (and old any-number polls) vote
// with a tap; polls with a pick rule (up to / exactly N, any number) have you
// choose, then press Vote, so a half pick is never saved.
function ChoicePoll({ m, actor, onVote, onPicks, onEnd, onReopen, canEnd, onAnswer }) {
  const people = usePeople();
  const rename = people?.rename || ((n) => n);
  const me = personId(actor.name);
  const { poll } = m;
  // Only votes that follow the poll's rule count (shared/polls.js).
  const t = pollTally(m, { rename });
  const votes = t.votes;
  const counts = poll.options.map((o) => t.counts[o.id] || 0);
  const nVoters = t.voters.size;
  const max = Math.max(1, ...counts);
  const closed = !!poll.closed;
  const picking = usesVoteButton(poll);
  const bounds = pickBounds(poll, me, rename);
  const stored = myPicks(m, actor.name, rename);
  const mineValid = t.voters.has(me);
  const [draft, setDraft] = useState(null); // the picks being made (null: your saved vote)
  // Your own written answer as one of your picks (shared/polls.js writeCounts).
  const ownPick = writeCounts(poll);
  const savedText = m.votes?.text?.[me]?.text || '';
  const [textDraft, setTextDraft] = useState(null); // null: your saved answer
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const editing = picking && !closed && (draft !== null || textDraft !== null || !mineValid);
  const shown = editing ? (draft ?? stored) : stored;
  const ownText = ownPick ? (editing ? (textDraft ?? savedText) : savedText) : '';
  const own = ownText.trim() ? 1 : 0;
  const n = shown.length + own;
  const fits = n >= bounds.min && n <= bounds.max;
  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(''), 3500);
    return () => clearTimeout(id);
  }, [hint]);
  const isPeople = poll.kind === 'people';
  const hidden = hidesVoters(poll); // anonymous until it ends
  const secret = hidesResults(poll); // only how many voted, until it ends
  const selfBlocked = (o) => poll.selfVote === false && !!o.person && nameKey(rename(o.person)) === me;
  const toggle = (o) => {
    if (!picking) return onVote(o.id, !votes[o.id]?.[me]);
    if (shown.includes(o.id)) {
      setHint('');
      return setDraft(shown.filter((x) => x !== o.id));
    }
    if (n >= bounds.max)
      return setHint(bounds.min === bounds.max ? `You can pick ${bounds.max}. Unselect one to change.` : `You can pick up to ${bounds.max}`);
    setHint('');
    setDraft([...shown, o.id]);
  };
  const submit = async () => {
    setBusy(true);
    const saved = await (ownPick ? onPicks(shown, ownText.trim()) : onPicks(shown));
    setBusy(false);
    if (saved) {
      setDraft(null);
      setTextDraft(null);
      setHint('');
    }
  };
  // "Pick 2 more", "2 of 3 picked", "Pick up to 3".
  const counter =
    bounds.min === bounds.max
      ? n === bounds.max
        ? `${n} of ${bounds.max} picked`
        : `${n} of ${bounds.max} picked · pick ${bounds.max - n} more`
      : poll.pick?.mode === 'any'
        ? n
          ? `${n} picked`
          : 'Pick one or more'
        : n
          ? `${n} of ${bounds.max} picked`
          : `Pick up to ${bounds.max}`;
  const lead = (o, i) => !secret && counts[i] > 0 && t.leaders.has(o.id);
  // Someone above the last place is leading; those level at it are tied for it.
  const leadWord = (i) => (t.tied && counts[i] === t.line ? 'Tied' : closed ? (t.cut > 1 ? 'Top pick' : 'Winner') : 'Leading');
  const long = poll.options.length > 8;
  const headline = closed && nVoters ? pollHeadline(m, { rename }) : '';
  return (
    <div className={`poll${isPeople ? ' poll-people' : ''}`} onClick={(e) => e.stopPropagation()}>
      <div className="poll-q">{poll.question}</div>
      <div className="muted tiny">
        {closed ? 'Poll ended' : `${pickWords(poll)}${poll.write ? (ownPick ? ', your own answer counts as one' : ' or write your own') : ''}`} · {nVoters}{' '}
        {nVoters === 1 ? 'vote' : 'votes'}
        {poll.required && !closed && <span className="poll-required"> · Everyone has to answer</span>}
        {poll.selfVote === false && !closed && ' · No voting for yourself'}
        {secret ? ' · Results hidden until it ends' : hidden && ' · Anonymous until it ends'}
      </div>
      <div className={`poll-list${long ? ' scroll' : ''}`} role="group" aria-label="Choices" tabIndex={long ? 0 : undefined}>
        {poll.options.map((o, i) => {
          const picked = shown.includes(o.id) && (editing || mineValid);
          const names = hidden ? [] : Object.values(votes[o.id] || {});
          const blocked = selfBlocked(o);
          const pct = nVoters ? Math.round((counts[i] / nVoters) * 100) : 0;
          return (
            <button
              key={o.id}
              className={`poll-opt${picked ? ' mine' : ''}${picking ? ' pick' : ''}${lead(o, i) ? ' lead' : ''}`}
              disabled={closed || blocked}
              role={picking ? 'checkbox' : undefined}
              aria-checked={picking ? picked : undefined}
              onClick={() => toggle(o)}
              title={blocked ? 'You can’t vote for yourself here' : secret ? 'Results show when the poll ends' : hidden ? (counts[i] ? `${counts[i]} ${counts[i] === 1 ? 'vote' : 'votes'}, anonymous until it ends` : 'No votes yet') : names.join(', ') || 'No votes yet'}
            >
              {!secret && <span className="poll-bar" style={{ width: `${(counts[i] / max) * 100}%`, opacity: counts[i] ? 1 : 0 }} />}
              <span className="poll-check">{picked ? '✓' : ''}</span>
              {isPeople && o.person && <Avatar name={o.person} size={26} decoration="" />}
              <span className="grow">
                {optionLabel(o, rename)}
                {blocked && <span className="muted tiny"> (you)</span>}
                {lead(o, i) && <span className="poll-lead">{leadWord(i)}</span>}
              </span>
              <span className="poll-voters">
                {names.slice(0, 3).map((nm) => (
                  <Avatar key={nm} name={nm} size={18} decoration="" />
                ))}
              </span>
              {!secret && <b>{counts[i]}</b>}
              {!secret && picking && nVoters > 0 && <span className="poll-pct mono">{pct}%</span>}
            </button>
          );
        })}
        {ownPick && (editing || own > 0) && (
          <div className={`poll-opt pick poll-own${own ? ' mine' : ''}`}>
            <span className="poll-check">{own ? '✓' : ''}</span>
            {editing ? (
              <AutoTextarea
                className="input grow"
                value={ownText}
                onChange={(e) => {
                  setHint('');
                  setTextDraft(e.target.value);
                }}
                placeholder={!own && shown.length >= bounds.max ? 'Unpick one to write your own' : 'Write your own (counts as a pick)'}
                disabled={!own && shown.length >= bounds.max}
                maxLength={1000}
                aria-label="Your own answer"
              />
            ) : (
              <span className="grow">
                <span className="muted tiny">Your own: </span>
                {ownText}
              </span>
            )}
          </div>
        )}
      </div>
      {long && (
        <div className="muted tiny">
          {poll.options.length} {isPeople ? 'people' : 'choices'}: scroll the list to see everyone
        </div>
      )}
      {picking && !closed && (
        <div className="poll-pickbar">
          <span className="poll-counter small" role="status" aria-live="polite">
            {hint || counter}
          </span>
          {editing ? (
            <span className="row gap">
              {(draft !== null || textDraft !== null) && mineValid && (
                <button
                  className="btn small-btn"
                  onClick={() => {
                    setDraft(null);
                    setTextDraft(null);
                  }}
                >
                  Cancel
                </button>
              )}
              <button className="btn primary small-btn" disabled={!fits || busy} onClick={submit}>
                {mineValid ? 'Update vote' : 'Vote'}
              </button>
            </span>
          ) : (
            <button
              className="btn small-btn"
              onClick={() => {
                setDraft(stored);
                if (ownPick) setTextDraft(savedText);
              }}
            >
              Change vote
            </button>
          )}
        </div>
      )}
      {picking && !closed && !mineValid && stored.length > 0 && draft === null && (
        <div className="muted tiny">Your earlier picks don’t match this poll’s rule, so they don’t count. Pick again.</div>
      )}
      {headline && (
        <div className="poll-result" role="status">
          <span className="muted tiny">{t.cut > 1 || t.tied ? 'Final result' : 'Winner'}</span>
          <b>{headline}</b>
        </div>
      )}
      {poll.write && <WrittenAnswers m={m} actor={actor} onAnswer={onAnswer} closed={closed} optional noBox={ownPick} />}
      {canEnd && <PollControls closed={closed} onEnd={onEnd} onReopen={onReopen} />}
    </div>
  );
}

const fmtSize = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
// A file in a message: videos and audio play inline, pictures show, anything
// else is a download card.
function Attachment({ f }) {
  const kind = f.type.split('/')[0];
  if (kind === 'video')
    return <video className="msg-video" src={f.url} controls playsInline preload="metadata" onClick={(e) => e.stopPropagation()} />;
  if (kind === 'audio') return <audio className="msg-audio" src={f.url} controls preload="metadata" onClick={(e) => e.stopPropagation()} />;
  if (kind === 'image')
    return (
      <a href={f.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
        <img className="msg-image-file" src={f.url} alt={f.name} loading="lazy" />
      </a>
    );
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  return (
    <a className="file-card" href={f.url} target="_blank" rel="noreferrer" download={f.name} onClick={(e) => e.stopPropagation()}>
      <span className="file-icon">{(ext || 'file').slice(0, 4).toUpperCase()}</span>
      <span className="grow">
        <b className="file-name">{f.name}</b>
        <span className="muted tiny">{fmtSize(f.size)}</span>
      </span>
      <span className="file-dl">⬇</span>
    </a>
  );
}

// The big moment when a super reaction lands: the emoji blows up over the
// chat from the reaction, with a shockwave and a spray of little copies and
// sparks, then shrinks back into place.
function SuperBurst({ from, emoji, teamEmoji, mega }) {
  const r = from.current?.getBoundingClientRect();
  if (!r) return null;
  return (
    <Overlay>
      <div className={`super-fx${mega ? ' mega' : ''}`} style={{ left: r.left + r.width / 2, top: r.top + r.height / 2 }} aria-hidden="true">
        <span className="super-fx-wave" />
        <span className="super-fx-wave late" />
        {Array.from({ length: 14 }, (_, i) => (
          <i key={i} className="super-fx-spark" style={{ '--a': `${i * (360 / 14)}deg`, '--d': `${90 + (i % 3) * 40}px` }} />
        ))}
        {Array.from({ length: mega ? 12 : 6 }, (_, i) => (
          <span key={i} className="super-fx-mini" style={{ '--a': `${i * (mega ? 30 : 60) + 30}deg` }}>
            <ReactionGlyph emoji={emoji} teamEmoji={teamEmoji} />
          </span>
        ))}
        <span className="super-fx-big">
          <ReactionGlyph emoji={emoji} teamEmoji={teamEmoji} />
        </span>
      </div>
    </Overlay>
  );
}

// A super reaction: bursts when someone adds one (and again when you point at
// it, like replaying it).
// mega: someone on it bought Mega super reactions (the market's chat extras).
function SuperChip({ emoji, who, mine, teamEmoji, onClick, fresh, mega }) {
  const count = Object.keys(who).length;
  const last = useRef(count);
  const chip = useRef(null);
  // A chip that appears after the message was already showing (someone just
  // added it) starts with a burst too.
  const [burst, setBurst] = useState(fresh);
  useEffect(() => {
    if (!burst) return;
    const t = setTimeout(() => setBurst(false), 1600);
    return () => clearTimeout(t);
  }, [burst]);
  useEffect(() => {
    if (count > last.current) setBurst(true);
    last.current = count;
  }, [count]);
  return (
    <button
      ref={chip}
      className={`reaction super${mine ? ' mine' : ''}${burst ? ' burst' : ''}${mega ? ' mega' : ''}`}
      title={`Super reaction: ${Object.values(who).join(', ')}`}
      onClick={onClick}
      onPointerEnter={(e) => e.pointerType === 'mouse' && !burst && setBurst(true)}
    >
      {burst && <SuperBurst from={chip} emoji={emoji} teamEmoji={teamEmoji} mega={mega} />}
      <span className="super-glyph">
        <ReactionGlyph emoji={emoji} teamEmoji={teamEmoji} />
        {burst && (
          <span className="burst-ring" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} style={{ '--a': `${i * 45}deg` }} />
            ))}
          </span>
        )}
      </span>{' '}
      {count}
    </button>
  );
}

// A reaction's name for screen readers (the built-in :dreidel: has a word).
const glyphName = (e) => BUILT_IN_GLYPHS[e] || e;

// The app's own drawn reactions (4.0 winter's dreidel; there's no emoji for
// one). Shown to everyone, so a reaction from someone with 4.0 never shows
// up as text. Plain shapes, no letters.
function DreidelGlyph() {
  return (
    <svg className="glyph-dreidel" viewBox="0 0 20 20" width="1.1em" height="1.1em" role="img" aria-label="Dreidel">
      <rect x="8.8" y="1.2" width="2.4" height="4" rx="1" fill="#8d9bb0" />
      <path d="M4.6 5 H15.4 V11.6 L10 18.6 L4.6 11.6 Z" fill="#2a62c9" stroke="#163d86" strokeWidth="1" strokeLinejoin="round" />
      <path d="M4.6 5 H10 V16" fill="#4f86e0" opacity="0.65" />
      <path d="M6.6 8 H13.4" stroke="#e8eef8" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

// Shows a reaction: a normal emoji, the app's own drawn one, or a team emoji's picture.
export function ReactionGlyph({ emoji, teamEmoji }) {
  if (emoji === ':dreidel:') return <DreidelGlyph />;
  const custom = CUSTOM_RE.exec(emoji);
  if (custom) {
    const e = teamEmoji.find((t) => t.name === custom[1]);
    return e ? <img className="custom-emoji" src={e.url} alt={emoji} /> : <span>{emoji}</span>;
  }
  return <span>{emoji}</span>;
}

export default function Message({
  m,
  first,
  conv,
  ctx,
  actor,
  isManager,
  canPost,
  taskById,
  selected,
  onSelect,
  api,
  teamEmoji,
  onManageEmoji,
  onReply,
  onEdit,
  onMakeTask,
  onOpenTask,
  onPhoto,
  onJump,
  onPerson,
  picking, // choosing messages to delete: a tap checks this one (if it can be deleted)
  picked,
  onPick,
  onStartPick,
  onAskDelete,
  quoted, // the message this one replies to, when it's loaded
  // 4.0 chat: bubbles (yours on the right, grouped by sender; runLast: the
  // last of its group, with the avatar beside it). A tap does nothing; press
  // and hold opens the reaction bar (pressed), swipe right replies.
  bubbles = false,
  runLast = true,
  tourMark = false,
  pressed = false,
  onPress = () => {},
  // A poll opens from one bubble in this conversation (not in #arcade).
  pollBubble = false,
}) {
  const [picker, setPicker] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [editPoll, setEditPoll] = useState(false);
  // Report a casino result to the owner, Asher (Disputes.jsx).
  const [reporting, setReporting] = useState(false);
  const canReport = !!reportInfo(m, actor.name, usePeople()?.rename) && !!api.dispute;
  // The owner (Asher) can refund or take back a game's coins from its card (CardActions.jsx).
  const canFix = !!actor.admin && actor.name === REQUESTS_TO && !!api.ownerRefund;
  const actionsRef = useRef(null);
  const quick = quickOf(usePeople()?.profileOf(actor.name));
  const feat = useControls().isOn;
  const four = useV4();
  const market = useMarket();
  const mine = sentByMe(m, actor);
  // The author's message border (Edit profile → Style → Borders).
  const frame = borderProps(usePeople()?.profileOf(m.by)?.msgBorder);
  // Team emoji off: reactions with them are hidden too. Reactions off: none.
  const shownReaction = ([emoji, who]) => who && Object.keys(who).length && (feat('teamEmoji') || BUILT_IN_GLYPHS[emoji] || !CUSTOM_RE.test(emoji));
  // 4.0 winter: the season's reactions (pressing a message), and your look's
  // one in the hover row.
  const winter = useWinter();
  const seasonal = seasonReactions({ four, day: winter.day });
  const lookReaction = seasonal.length ? winter.lookDef?.reaction || '❄️' : null;
  const reactions = feat('reactions') ? Object.entries(m.reactions || {}).filter(shownReaction) : [];
  const myRoles = ctx.myRoles || [];
  // Highlight messages that ping me (not my own).
  const mentionsMe =
    !mine &&
    feat('mentions') &&
    ((m.mentions || []).includes(actor.name) || (m.everyone && feat('everyone')) || (m.roles || []).some((r) => myRoles.includes(r)));
  const react = (emoji) => {
    if (picker === 'super') return superReact(emoji);
    const on = !(m.reactions?.[emoji] && m.reactions[emoji][actor.uid]);
    api.react(conv, m.id, emoji, on);
    setPicker(false);
  };
  const superReact = (emoji) => {
    const on = !m.supers?.[emoji]?.[actor.uid];
    api.superReact(conv, m.id, emoji, on);
    setPicker(false);
  };
  const supers = feat('reactions') ? Object.entries(m.supers || {}).filter(shownReaction) : [];
  // Set once the message has rendered, so later super reactions animate.
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
  }, []);
  // The message's buttons sit just above it, so near the top of the list
  // they'd be cut off: then they go just below it, or inside the list's top
  // edge if that doesn't fit either. On phones they sit inside the message,
  // under it, and the list scrolls a little if they're past the bottom.
  const placeActions = (reveal = false) => {
    const bar = actionsRef.current;
    const list = bar?.closest('.msg-list');
    if (!bar || !list || !bar.offsetHeight) return;
    bar.style.top = '';
    bar.style.bottom = '';
    const room = list.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const box = bar.parentElement.getBoundingClientRect();
    if (b.top < room.top + 2) {
      const below = box.bottom + 14;
      const top = below - b.height >= room.top + 2 && below <= room.bottom - 2 ? below - b.height : room.top + 4;
      bar.style.bottom = 'auto';
      bar.style.top = `${top - box.top}px`;
    } else if (reveal && b.bottom > room.bottom - 2) list.scrollTop += b.bottom - room.bottom + 6;
  };
  useLayoutEffect(() => {
    if (!selected) return;
    placeActions(true);
    const list = actionsRef.current?.closest('.msg-list');
    const onScroll = () => placeActions();
    list?.addEventListener('scroll', onScroll, { passive: true });
    return () => list?.removeEventListener('scroll', onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  const yt = feat('linkPreviews') && (youtubeId(m.preview?.url) || youtubeId(/https?:\/\/\S+/.exec(m.text || '')?.[0]));
  const jumbo = !m.poll && isJumbo(m.text, ctx.emoji);
  // 4.0: the whole message, for the reaction picker opened from its menu.
  const rootRef = useRef(null);
  const [more, setMore] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const replyOk = canPost && feat('replies') && !m.deleted;
  const press = usePress({ onHold: () => !m.deleted && onPress(m.id), onSwipe: replyOk ? () => onReply(m) : null, on: bubbles && !picking });
  const showPollBubble = bubbles && pollBubble && m.poll && feat('polls') && !m.deleted;
  const pollPlain = (
    <Poll
      m={m}
      actor={actor}
      canEnd={mine || isManager}
      onVote={(optionId, on) => api.vote(conv, m, optionId, on)}
      onPicks={(ids, text) => api.votePicks(conv, m, ids, text)}
      onAnswer={(text) => api.answerPoll(conv, m, text)}
      onEnd={() => api.editMessage(conv, m.id, { poll: { ...m.poll, closed: true } })}
      onReopen={() => api.editMessage(conv, m.id, { poll: { ...m.poll, closed: false } })}
    />
  );
  const people = usePeople();

  return (
    <div
      ref={rootRef}
      className={`msg${first ? ' first' : ''}${(selected || picker) && !picking ? ' selected' : ''}${mentionsMe ? ' mentions-me' : ''}${m.pinned && feat('pins') ? ' pinned' : ''}${picking ? ' picking' : ''}${picked ? ' picked' : ''}${glows(market?.extras, m) ? ' glow' : ''}${bubbles ? ` b4${mine ? ' mine' : ''}${runLast ? ' run-last' : ''}${m.bot ? ' b4-bot' : ''}${pressed ? ' pressed' : ''}` : ''}`}
      id={`msg-${m.id}`}
      data-tour={tourMark ? 'chat-bubble' : undefined}
      {...press}
      onPointerEnter={(e) => e.pointerType === 'mouse' && requestAnimationFrame(() => placeActions())}
      onClickCapture={(e) => {
        press.onClickCapture?.(e);
        // Choosing messages: a tap anywhere on one checks or unchecks it.
        if (!picking) return;
        e.preventDefault();
        e.stopPropagation();
        if (mine || isManager) onPick(m);
      }}
      onClick={(e) => {
        // 4.0: a tap does nothing (hold for the menu).
        if (bubbles) return;
        if (e.target.closest('a,button,input,.emoji-picker,.spoiler:not(.shown)')) return;
        // A game or casino card: a tap that just misses a tile or a button (or
        // lands on one that's disabled) isn't a tap on the message. Its buttons
        // would open under the card, and on a phone the chat would scroll up to
        // show them, moving the card under the next tap. The card's top line
        // still opens them.
        if (e.target.closest('.cmd-arcade, .cmd-money, .cmd-card-request, .cmd-card-dailyq') && !e.target.closest('.cmd-head')) return;
        onSelect(selected ? null : m.id);
      }}
    >
      {picking && (mine || isManager) && (
        <span className={`msg-pick${picked ? ' on' : ''}`} aria-hidden="true">
          {picked ? '✓' : ''}
        </span>
      )}
      {bubbles ? (
        !mine && (
          <div className="msg-gutter">
            {!runLast ? null : m.bot ? (
              <span className="cmd-bot" aria-hidden="true">
                <Icon name="robot" size={18} />
              </span>
            ) : (
              <button className="avatar-btn" onClick={(e) => onPerson(m.by, e)} aria-label={m.by}>
                <Avatar name={m.by} size={30} />
              </button>
            )}
          </div>
        )
      ) : (
      <div className="msg-gutter">
        {first && m.bot ? (
          <span className="cmd-bot big" aria-hidden="true">
            <Icon name="robot" size={22} />
          </span>
        ) : first ? (
          <button className="avatar-btn" onClick={(e) => onPerson(m.by, e)} aria-label={m.by}>
            <Avatar name={m.by} size={36} />
          </button>
        ) : (
          <span className="msg-time-hover">{timeOf(m.at)}</span>
        )}
      </div>
      )}
      <div className="msg-body">
        {first && bubbles && (
          <div className="msg-head b4-head">
            {mine ? null : m.bot ? (
              <>
                <b>Trotbot</b> <span className="cmd-tag">BOT</span>
              </>
            ) : (
              <DisplayName as="button" name={m.by} className="name-btn" onClick={(e) => onPerson(m.by, e)} />
            )}{' '}
            <span className="muted tiny">{timeOf(m.at)}</span>
            {m.pinned && feat('pins') && (
              <span className="msg-pinned" title={`Pinned by ${m.pinnedBy}`}>
                <Icon name="pin" size={13} /> Pinned
              </span>
            )}
          </div>
        )}
        {first && !bubbles && (
          <div className="msg-head">
            {m.bot ? (
              <>
                <b>Trotbot</b> <span className="cmd-tag">BOT</span>
              </>
            ) : (
              <>
                <DisplayName as="button" name={m.by} className="name-btn" onClick={(e) => onPerson(m.by, e)} />
                <PetBadge name={m.by} />
              </>
            )}{' '}
            <span className="muted tiny">{timeOf(m.at)}</span>
            {m.pinned && feat('pins') && (
              <span className="msg-pinned" title={`Pinned by ${m.pinnedBy}`}>
                <Icon name="pin" size={13} /> Pinned
              </span>
            )}
          </div>
        )}
        {m.replyTo && feat('replies') && (
          <button className="msg-reply-quote" onClick={() => onJump(m.replyTo.id)}>
            <Icon name="reply" size={14} /> <b>{m.replyTo.by?.split(' ')[0]}</b>{' '}
            {m.replyTo.text || m.replyTo.what || whatIs(quoted)}
          </button>
        )}
        {m.deleted ? (
          <div className="msg-text muted">
            <i>Message deleted</i>
          </div>
        ) : (
          <>
            {m.text && !m.poll && (!m.cmd || m.cmd.name === 'me') && (
              <div className={`msg-text${jumbo ? ' jumbo' : ''}${m.cmd ? ' msg-me' : ''} ${frame.className}`} style={frame.style}>
                {m.cmd ? (
                  <em>
                    <MeName name={m.by} /> {renderRich(m.text, ctx)}
                  </em>
                ) : (
                  renderRich(m.text, ctx)
                )}
                {m.editedAt && feat('editing') && <span className="muted tiny edited"> (edited)</span>}
              </div>
            )}
            {m.cmd && !['me', ...POLL_COMMANDS].includes(m.cmd.name) && (
              <CommandCard
                m={m}
                conv={conv}
                onPerson={onPerson}
                me={actor.name}
                onMove={(move) => api.play({ action: 'move', conv, msgId: m.id, move })}
                onBuy={(n, game = 'lottery') => api.play({ action: 'run', game, args: [String(n)], conv })}
                onChallenge={(args) => api.play({ action: 'run', game: 'challenge', args, conv })}
                onRun={(game, args) => api.play({ action: 'run', game, args, conv })}
                onTourney={(op, extra) => api.play({ action: 'tourney', op, id: m.id, conv, ...extra })}
                manager={isManager}
                onAsk={(action) => api.coinRequest({ action, conv, id: m.id })}
                onReport={canReport ? () => setReporting(true) : null}
                onFix={canFix ? (person, mode) => api.ownerRefund({ conv, msgId: m.id, person, mode }) : null}
              />
            )}
            {POLL_COMMANDS.includes(m.cmd?.name) && <Trotbot name={m.cmd.name} />}
            {showPollBubble ? (
              <button type="button" className="msg-text poll-bubble" onClick={() => setPollOpen(true)}>
                <span>
                  <b>Poll:</b> {m.poll.question}
                </span>{' '}
                <span className="poll-bubble-go">{m.poll.closed ? 'See results' : hasAnswered(m, actor.name, people?.rename) ? 'Change vote' : 'Vote'} ›</span>
              </button>
            ) : (
              m.poll && feat('polls') && pollPlain
            )}
            {m.gif && feat('gifs') && <img className="msg-gif" src={m.gif.url} alt={m.gif.title || 'GIF'} loading="lazy" />}
            {m.sticker && feat('stickers') && (
              <img className="msg-sticker" src={m.sticker.url} alt={`Sticker: ${m.sticker.name}`} title={m.sticker.name} loading="lazy" />
            )}
            {(feat('files') ? m.files || [] : []).map((f) => (
              <Attachment key={f.path || f.url} f={f} />
            ))}
            {m.photo && feat('photos') && (
              <button className="msg-photo" onClick={() => onPhoto(m)} aria-label="Open photo">
                <img src={m.photo.thumbUrl || m.photo.url} alt="" loading="lazy" />
              </button>
            )}
            {yt ? (
              <YouTube id={yt} />
            ) : (
              m.preview && feat('linkPreviews') && <LinkPreview p={m.preview} canHide={mine} onHide={() => api.hidePreview(conv, m.id, m.preview)} />
            )}
            {(m.taskIds || []).filter((id) => taskById[id]).length > 0 && (
              <div className="msg-tasks">
                {m.taskIds
                  .filter((id) => taskById[id])
                  .map((id) => (
                    <button key={id} className="task-chip" onClick={() => onOpenTask(id)}>
                      <StatusDot status={taskById[id].status} /> {taskById[id].title}
                    </button>
                  ))}
              </div>
            )}
          </>
        )}
        {(reactions.length > 0 || supers.length > 0) && (
          <div className="msg-reactions">
            {supers.map(([emoji, who]) => (
              <SuperChip
                key={`s-${emoji}`}
                fresh={shown.current}
                emoji={emoji}
                who={who}
                mine={!!who[actor.uid]}
                mega={Object.values(who).some((n) => market?.extras.mega.has(n))}
                teamEmoji={teamEmoji}
                onClick={() => superReact(emoji)}
              />
            ))}
            {reactions.map(([emoji, who]) => (
              <button
                key={emoji}
                className={`reaction${who[actor.uid] ? ' mine' : ''}`}
                title={Object.values(who).join(', ')}
                onClick={() => react(emoji)}
              >
                <ReactionGlyph emoji={emoji} teamEmoji={teamEmoji} /> {Object.keys(who).length}
              </button>
            ))}
          </div>
        )}
        {/* 4.0: the reaction bar for keyboards and screen readers (holding is for fingers). */}
        {bubbles && !m.deleted && !picking && (
          <button type="button" className="sr-only" onClick={() => onPress(m.id)}>
            Actions for this message
          </button>
        )}
        {/* Tap a message to see who reacted with what. */}
        {selected && !removing && (reactions.length > 0 || supers.length > 0) && (
          <div className="reacted-by" aria-label="Who reacted">
            {[...supers.map(([e, who]) => [e, who, true]), ...reactions.map(([e, who]) => [e, who, false])].map(([emoji, who, sup]) => (
              <div key={`${sup ? 's' : 'r'}-${emoji}`}>
                <span className="reacted-glyph">
                  <ReactionGlyph emoji={emoji} teamEmoji={teamEmoji} />
                  {sup && (
                    <span className="reacted-super" title="Super reaction">
                      <Icon name="superReact" size={12} />
                    </span>
                  )}
                </span>
                <span>{Object.values(who).join(', ')}</span>
              </div>
            ))}
          </div>
        )}
        {removing && (
          <div className="msg-reactions remove-mode">
            <span className="muted small">Remove a reaction:</span>
            {/* Super reactions too: they're kept apart from the normal ones. */}
            {[...supers.map(([e]) => [e, true]), ...reactions.map(([e]) => [e, false])].map(([emoji, sup]) => (
              <button
                key={`${sup ? 's' : 'r'}-${emoji}`}
                className="reaction"
                title={sup ? 'Super reaction' : undefined}
                onClick={() => {
                  if (sup) api.removeSuperReaction(conv, m.id, emoji);
                  else api.removeReaction(conv, m.id, emoji);
                  if (reactions.length + supers.length <= 1) setRemoving(false);
                }}
              >
                <ReactionGlyph emoji={emoji} teamEmoji={teamEmoji} />
                {sup && (
                  <span className="reacted-super">
                    <Icon name="superReact" size={12} />
                  </span>
                )}{' '}
                ✕
              </button>
            ))}
            <button className="link-btn" onClick={() => setRemoving(false)}>
              Done
            </button>
          </div>
        )}
      </div>
      {!m.deleted && !picking && (
        <div className="msg-actions" ref={actionsRef} onClick={(e) => e.stopPropagation()}>
          {/* 4.0: a bigger Task action, first in the menu (easier Tasks). */}
          {four && feat('makeTask') && (
            <button className="act-task-big" onClick={() => onMakeTask(m)} title="Make a task from this message" aria-label="Make a task">
              <Icon name="tasks" size={18} /> <span>Task</span>
            </button>
          )}
          {feat('reactions') && (
            <>
              {quick.map((e) => (
                <button key={e} onClick={() => react(e)} aria-label={`React ${glyphName(e)}`}>
                  <ReactionGlyph emoji={e} teamEmoji={teamEmoji} />
                </button>
              ))}
              {lookReaction && !quick.includes(lookReaction) && (
                <button className="act-season" onClick={() => react(lookReaction)} aria-label={`React ${glyphName(lookReaction)}`}>
                  <ReactionGlyph emoji={lookReaction} teamEmoji={teamEmoji} />
                </button>
              )}
              <button onClick={() => setPicker((p) => !p)} aria-label="More reactions" title="More reactions">
                <Icon name="smilePlus" size={18} />
              </button>
              <button
                onClick={() => setPicker((p) => (p === 'super' ? false : 'super'))}
                aria-label="Super reaction"
                title="Super reaction (animated)"
                className={picker === 'super' ? 'on' : ''}
              >
                <Icon name="superReact" size={18} />
              </button>
            </>
          )}
          {canPost && feat('replies') && (
            <button onClick={() => onReply(m)} title="Reply" aria-label="Reply">
              <Icon name="reply" size={18} />
            </button>
          )}
          {/* Pinning is for people who can post here (and team management). */}
          {feat('pins') && (canPost || isManager) && (
            <button
              className={m.pinned ? 'on' : ''}
              onClick={() => api.pin(conv, m.id, !m.pinned)}
              title={m.pinned ? 'Unpin' : 'Pin to this channel'}
              aria-label={m.pinned ? 'Unpin' : 'Pin'}
            >
              <Icon name="pin" size={18} /> <span className="act-label">{m.pinned ? 'Unpin' : 'Pin'}</span>
            </button>
          )}
          {!four && feat('makeTask') && (
            <button onClick={() => onMakeTask(m)} title="Make a task from this message" aria-label="Make a task">
              <Icon name="tasks" size={18} /> <span className="act-label">Task</span>
            </button>
          )}
          {m.poll && feat('polls') && (mine || isManager) && (
            <button onClick={() => setEditPoll(true)} title="Edit poll: question, choices, written answers" aria-label="Edit poll">
              <Icon name="edit" size={18} />
            </button>
          )}
          {mine && feat('editing') && !m.poll && !m.cmd && (
            <button onClick={() => onEdit(m)} title="Edit" aria-label="Edit">
              <Icon name="edit" size={18} />
            </button>
          )}
          {isManager && reactions.length + supers.length > 0 && (
            <button onClick={() => setRemoving(true)} title="Remove reactions" aria-label="Remove reactions">
              <Icon name="smileOff" size={18} />
            </button>
          )}
          {canReport && (
            <button onClick={() => setReporting(true)} title={`Report this result to ${REPORTS_TO}`} aria-label="Report this result">
              <Icon name="flag" size={18} /> <span className="act-label">Report</span>
            </button>
          )}
          {(mine || isManager) && (
            <button onClick={() => onStartPick(m)} title="Select messages (to delete several)" aria-label="Select messages">
              <Icon name="select" size={18} />
            </button>
          )}
          {(mine || isManager) && (
            <button className="danger-text" onClick={() => onAskDelete([m])} title="Delete" aria-label="Delete">
              <Icon name="trash" size={18} />
            </button>
          )}
          {picker && feat('reactions') && (
            <FloatingPicker anchor={bubbles ? rootRef : actionsRef} onClose={() => setPicker(false)}>
              <EmojiPicker
                title={
                  picker === 'super' ? (
                    <span className="super-title">
                      <Icon name="superReact" size={16} /> Super reaction
                    </span>
                  ) : (
                    ''
                  )
                }
                onPick={react}
                onClose={() => setPicker(false)}
                teamEmoji={teamEmoji}
                canManage={isManager}
                onManage={() => {
                  setPicker(false);
                  onManageEmoji();
                }}
                quick={picker === 'super' ? null : quick}
                onSaveQuick={(list) => api.saveProfile(actor.name, { quickReactions: list })}
                className="reaction-picker"
              />
            </FloatingPicker>
          )}
        </div>
      )}
      {pressed && bubbles && (
        <PressBar
          anchor={rootRef}
          quick={feat('reactions') ? fiveOf(quick) : []}
          season={seasonal}
          teamEmoji={teamEmoji}
          mineOf={(e) => !!m.reactions?.[e]?.[actor.uid]}
          onReact={(e) => {
            onPress(null);
            react(e);
          }}
          onReply={replyOk ? () => (onPress(null), onReply(m)) : null}
          onTask={feat('makeTask') ? () => (onPress(null), onMakeTask(m)) : null}
          onMore={() => {
            onPress(null);
            setMore(true);
          }}
          onClose={() => onPress(null)}
        />
      )}
      {more && (
        <Sheet title="Message" onClose={() => setMore(false)} className="b4-more">
          <div className="more-list">
            {(() => {
              const item = (key, icon, label, run, cls = '') => (
                <button
                  key={key}
                  type="button"
                  className={`more-row${cls ? ` ${cls}` : ''}`}
                  onClick={() => {
                    setMore(false);
                    run();
                  }}
                >
                  <Icon name={icon} size={20} />
                  <span className="grow">{label}</span>
                </button>
              );
              return [
                feat('reactions') && item('react', 'smilePlus', 'More reactions', () => setPicker(true)),
                feat('reactions') && item('super', 'superReact', 'Super reaction', () => setPicker('super')),
                replyOk && item('reply', 'reply', 'Reply', () => onReply(m)),
                m.text && !m.cmd && item('copy', 'copy', 'Copy text', () => navigator.clipboard?.writeText(m.text).catch(() => {})),
                feat('pins') && (canPost || isManager) && item('pin', 'pin', m.pinned ? 'Unpin' : 'Pin to this channel', () => api.pin(conv, m.id, !m.pinned)),
                feat('makeTask') && item('task', 'tasks', 'Make a task', () => onMakeTask(m)),
                m.poll && feat('polls') && (mine || isManager) && item('poll', 'edit', 'Edit poll', () => setEditPoll(true)),
                mine && feat('editing') && !m.poll && !m.cmd && item('edit', 'edit', 'Edit', () => onEdit(m)),
                isManager && reactions.length + supers.length > 0 && item('unreact', 'smileOff', 'Remove reactions', () => setRemoving(true)),
                canReport && item('report', 'flag', `Report this result to ${REPORTS_TO}`, () => setReporting(true)),
                (mine || isManager) && item('select', 'select', 'Select messages', () => onStartPick(m)),
                (mine || isManager) && item('delete', 'trash', 'Delete', () => onAskDelete([m]), 'danger-text'),
              ].filter(Boolean);
            })()}
          </div>
          {(reactions.length > 0 || supers.length > 0) && (
            <div className="reacted-by b4-reacted" aria-label="Who reacted">
              {[...supers.map(([e, who]) => [e, who, true]), ...reactions.map(([e, who]) => [e, who, false])].map(([emoji, who, sup]) => (
                <div key={`${sup ? 's' : 'r'}-${emoji}`}>
                  <span className="reacted-glyph">
                    <ReactionGlyph emoji={emoji} teamEmoji={teamEmoji} />
                  </span>
                  <span>{Object.values(who).join(', ')}</span>
                </div>
              ))}
            </div>
          )}
        </Sheet>
      )}
      {pollOpen && showPollBubble && (
        <Sheet title="Poll" onClose={() => setPollOpen(false)} className="b4-poll">
          {pollPlain}
        </Sheet>
      )}
      {reporting && (
        <ReportDialog
          m={m}
          conv={conv}
          api={api}
          onClose={() => setReporting(false)}
        />
      )}
      {editPoll && (
        <PollDialog
          editing={m.poll}
          votes={m.votes}
          onClose={() => setEditPoll(false)}
          onCreate={async (poll) => {
            await api.editMessage(conv, m.id, { poll });
            setEditPoll(false);
          }}
        />
      )}
    </div>
  );
}

// The name on a /me line: their first name, or their display name with the
// real first name beside it (3.12).
function MeName({ name }) {
  const people = usePeople();
  const real = people?.rename ? people.rename(name || '') : name || '';
  const display = people?.displayOf?.(real) || '';
  const firstName = real.split(' ')[0];
  if (!display) return <b className="me-name">{firstName}</b>;
  // Display or first name first, as you like names shown (Appearance → Names).
  const { main, sub } = people?.partsFor ? people.partsFor(firstName, display) : { main: display, sub: firstName };
  return (
    <>
      <b className="me-name">{main}</b>
      {sub && <> <RealName name={sub} /></>}
    </>
  );
}
