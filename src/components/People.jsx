// Profile card (tap someone's name or picture) and the profile editor
// (pictures, about me, Nitro-style looks, status).
import { useEffect, useRef, useState } from 'react';
import { SUBTEAM_COLORS, gradeLabel } from '../config.js';
import FxCanvas from '../fx/FxCanvas.jsx';
import { FX } from '../fx/effects.js';
import {
  DECORATIONS,
  EFFECTS,
  MOTIONS,
  NAMEPLATES,
  NAME_EFFECTS,
  NAME_FONTS,
  SWATCHES,
  effectById,
  gradientStops,
  nameProps,
} from '../nitro.js';
import { DEFAULT_BORDER, borderProps } from '../borders.js';
import BorderEditor from './BorderEditor.jsx';
import { EmojiPicker, GifPicker } from './chat/Pickers.jsx';
import { activeStatus } from '../people.js';
import { useEscape } from '../util.js';
import { profileView, useControls, useV4 } from '../controls.js';
import { Avatar, CloseIcon, Nameplate, Overlay, PlusIcon, RealName, partsOf, usePeople } from './common.jsx';
import { DAILY_CHANGES, DISPLAY_MAX, shownName } from '../../functions/shared/displayNames.js';
import { nameChange, themeToSave } from '../profileSave.js';
import './you.css';
import DecorationEditor from './DecorationEditor.jsx';
import { DEFAULT_DECO } from './decoRender.jsx';
import { PopupAds } from './Ads.jsx';
import { Icon } from './shell/icons.jsx';
import { confirmDialog } from './Dialogs.jsx';
import { lastLabText } from '../../functions/shared/activity.js';
import { KudosButton, KudosSection } from './Kudos.jsx';

const STATUS_IDEAS = [
  ['🔧', 'At the lab'],
  ['💻', 'Coding'],
  ['📐', 'Doing CAD'],
  ['📚', 'Studying'],
  ['🚗', 'On my way'],
  ['🤒', 'Out sick'],
];
const CLEAR_AFTER = [
  ['never', "Don't clear"],
  ['1h', '1 hour'],
  ['4h', '4 hours'],
  ['today', 'Today'],
];

// The last character typed (whole emoji, even ones made of several code points).
function lastGrapheme(text) {
  if (!text) return '';
  const parts = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter().segment(text)].map((s) => s.segment) : [...text];
  return parts[parts.length - 1];
}

function untilFor(choice) {
  const now = Date.now();
  if (choice === '1h') return now + 3600000;
  if (choice === '4h') return now + 4 * 3600000;
  if (choice === 'today') {
    const d = new Date();
    d.setHours(23, 59, 59, 0);
    return d.getTime();
  }
  return 0;
}

// Drifting particles over the profile card.
// Drifting particles over the profile card: a preset, or your own emoji,
// GIF, or picture (custom: { kind: 'emoji' | 'image', value, motion }).
export function ProfileEffect({ id, custom, fps, density, intro = true, replayKey }) {
  if (FX[id]) {
    return (
      <div className="profile-effect fx-host" aria-hidden="true">
        <FxCanvas id={id} fps={fps} density={density} intro={intro} replayKey={replayKey} />
      </div>
    );
  }
  const e = effectById[id];
  const isCustom = id === 'custom' && custom?.value;
  if (!isCustom && (!e?.icon || id === 'custom')) return null;
  const cls = isCustom ? `fx-custom fx-move-${custom.motion || 'fall'}` : `fx-${id}`;
  return (
    <div className={`profile-effect ${cls}`} aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} style={{ '--i': i, '--x': `${(i * 37) % 100}%`, '--d': `${3 + ((i * 7) % 5)}s` }}>
          {isCustom ? custom.kind === 'image' ? <img src={custom.value} alt="" /> : custom.value : id === 'confetti' ? '' : e.icon}
        </span>
      ))}
    </div>
  );
}

// Picks a custom effect: an emoji, a GIPHY GIF, or your own picture.
export function CustomEffect({ value, onChange, upload }) {
  const [panel, setPanel] = useState(null); // 'emoji' | 'gif'
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef(null);
  const v = value || { kind: 'emoji', value: '', motion: 'fall' };
  const pickFile = async (f) => {
    setErr('');
    if (!f.type.startsWith('image/')) return setErr('Pick a picture or GIF.');
    if (f.type === 'image/gif' && f.size > 2e6) return setErr('That GIF is too big (2 MB max).');
    setBusy(true);
    try {
      const small = f.type === 'image/gif' ? f : await shrinkParticle(f);
      const stored = await upload(small, v.path);
      onChange({ ...v, kind: 'image', value: stored.url, path: stored.path });
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="custom-effect">
      <div className="row gap custom-effect-pick">
        <span className="custom-effect-now" title="Your effect">
          {v.value ? v.kind === 'image' ? <img src={v.value} alt="" /> : v.value : '?'}
        </span>
        <button className="btn" onClick={() => setPanel(panel === 'emoji' ? null : 'emoji')}>
          Emoji
        </button>
        <button className="btn" onClick={() => setPanel(panel === 'gif' ? null : 'gif')}>
          GIF
        </button>
        <button className="btn" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? 'Uploading…' : 'Picture'}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => (e.target.files[0] && pickFile(e.target.files[0]), (e.target.value = ''))}
        />
      </div>
      {panel === 'emoji' && (
        <EmojiPicker
          className="effect-picker"
          onPick={(em) => {
            onChange({ ...v, kind: 'emoji', value: em });
            setPanel(null);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'gif' && (
        <div className="effect-gif">
          <GifPicker
            onPick={(gif) => {
              onChange({ ...v, kind: 'image', value: gif.url });
              setPanel(null);
            }}
            onUpload={(f) => {
              setPanel(null);
              pickFile(f);
            }}
            onClose={() => setPanel(null)}
          />
        </div>
      )}
      <div className="segmented">
        {MOTIONS.map((m) => (
          <button key={m.id} className={(v.motion || 'fall') === m.id ? 'active' : ''} onClick={() => onChange({ ...v, motion: m.id })}>
            {m.label}
          </button>
        ))}
      </div>
      {err && <p className="form-error">{err}</p>}
    </div>
  );
}

// Still pictures become 96px PNGs (transparency kept) so 14 of them stay light.
export async function shrinkParticle(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 96 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  return new File([blob], 'effect.png', { type: 'image/png' });
}

// Little badges beside the name, like Discord's: team management and each
// subteam, as line icons.
const BADGE_ICONS = {
  'Team Management': 'shield',
  CAD: 'ruler',
  Mechanical: 'wrench',
  Assembly: 'nut',
  Electrical: 'bolt',
  Programming: 'code',
  Secretary: 'edit',
};
export const SubteamIcon = ({ s, size = 15 }) => <Icon name={BADGE_ICONS[s] || 'tag'} size={size} />;
export function SubteamBadges({ subteams = [], className = '' }) {
  if (!subteams.length) return null;
  return (
    <span className={`pc-badges ${className}`} aria-label="Badges">
      {subteams.map((s) => (
        <span key={s} className="pc-badge" title={s} aria-label={s} style={{ color: SUBTEAM_COLORS[s] || 'var(--muted)' }}>
          <SubteamIcon s={s} />
        </span>
      ))}
    </span>
  );
}

// The card itself, also used as the live preview in the editor (with `look`
// overriding the saved profile). Discord-style: the profile colors fill the
// whole card, the avatar sits in a cutout in the banner with the status in a
// bubble beside it, and the effect plays over everything.
function CardBody({ name, look, actor, tasks, streak, children, replayKey }) {
  const people = usePeople();
  const info = people?.infoOf(name) || {};
  const profile = { ...(people?.profileOf(name) || {}), ...look };
  const status = activeStatus(profile);
  const online = people?.isOnline(name);
  const open = tasks.filter((t) => t.status !== 'done' && (t.assignees || []).includes(name));
  const themed = profile.theme?.a && profile.theme?.b;
  const banner = profile.banner?.url;
  const top = themed ? profile.theme.a : 'var(--surface)';
  return (
    <div
      className={`pc${themed ? ' themed' : ''}`}
      style={{
        ...(themed
          ? { '--pc-grad': `linear-gradient(180deg, ${gradientStops([profile.theme.a, profile.theme.m, profile.theme.b])})` }
          : {}),
        '--pc-ring': top,
      }}
    >
      <div
        className="pc-banner"
        style={
          banner
            ? { backgroundImage: `url("${banner}")` }
            : {
                // With profile colors, the banner is a deeper shade of the top color (like Discord).
                background:
                  profile.bannerColor || (themed ? `color-mix(in srgb, ${profile.theme.a} 70%, #000)` : info.color || 'var(--accent)'),
              }
        }
      />
      <div className="pc-head">
        <div className="pc-avatar">
          <Avatar name={name} size={92} showOnline decoration={profile.decoration} decorationCustom={profile.decorationCustom} />
        </div>
        {status && (
          <div className="pc-bubble">
            <p className="profile-status">
              {status.emoji} {status.text}
            </p>
          </div>
        )}
      </div>
      <div className="pc-panel">
        <div className="pc-title">
          {partsOf(people, name).main !== name || partsOf(people, name).sub ? (
            // A display name (3.12): shown the way you like names (Appearance → Names).
            <h2 className="pc-name-pair">
              <span {...nameProps(profile, info.color, partsOf(people, name).main, 'pc-name')}>{partsOf(people, name).main}</span>{' '}
              {partsOf(people, name).sub && <RealName name={partsOf(people, name).sub} />}
            </h2>
          ) : (
            <h2 {...nameProps(profile, info.color, name, 'pc-name')}>{name}</h2>
          )}
          <SubteamBadges subteams={info.subteams} />
        </div>
        <p className="pc-sub">
          {profile.pronouns && <span className="pronouns">{profile.pronouns} · </span>}
          {online ? (
            <>
              <span className="online-inline" aria-hidden="true" />
              Online now
            </>
          ) : (
            'Offline'
          )}
        </p>
        {profile.about && (
          <div className="profile-section">
            <h3>About me</h3>
            <p className="about-text">{profile.about}</p>
          </div>
        )}
        {(info.title || info.grade || info.subteams?.length > 0) && (
          <div className="profile-section">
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
          </div>
        )}
        {info.responsibilities?.length > 0 && (
          <div className="profile-section">
            <h3>Responsibilities</h3>
            <p>{info.responsibilities.join(' · ')}</p>
          </div>
        )}
        <div className="profile-section">
          <h3>Open tasks</h3>
          <p>
            {open.length
              ? `${open.length} open: ${open
                  .slice(0, 3)
                  .map((t) => t.title)
                  .join(' · ')}${open.length > 3 ? '…' : ''}`
              : 'None'}
          </p>
        </div>
        {streak && (
          <div className="profile-section">
            <h3>Streaks</h3>
            <StreakLine streak={streak} />
          </div>
        )}
        {children}
      </div>
      <ProfileEffect id={profile.effect} custom={profile.effectCustom} replayKey={replayKey} />
    </div>
  );
}

// Shift streaks (shared/streaks.js): days in a row, weeks in a row.
export function StreakLine({ streak }) {
  return (
    <p className="streak-line" title="Weekends and breaks never break these streaks, and a shift on one still counts.">
      <span>
        <b className="mono">{streak.daily}</b> {streak.daily === 1 ? 'day' : 'days'}
      </span>
      <span>
        <b className="mono">{streak.weekly}</b> {streak.weekly === 1 ? 'week' : 'weeks'}
      </span>
      <span className="muted">in a row at the lab</span>
    </p>
  );
}

// activity: team management only (functions/shared/activity.js), so an
// inactive teammate shows as that, quietly, to them and nobody else.
// kudos: 4.0's Kudos ({ list, give, remove, show }), null without it.
export function ProfileCard({ name, actor, tasks, streak, activity = null, kudos = null, onClose, onMessage, onEdit, onFull }) {
  useEscape(onClose);
  const people = usePeople();
  const me = name === actor.name;
  const border = borderProps(people?.profileOf(name)?.cardBorder);
  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div
          className={`dialog profile-card ${border.className}`}
          style={border.style}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-label={name}
        >
          <button className="icon-btn profile-close" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
          <CardBody name={name} actor={actor} tasks={tasks} streak={streak}>
            {activity?.inactive && (
              <p className="pp-inactive muted small" title="Only team management sees this">
                Inactive · {lastLabText(activity.lastAt)}
              </p>
            )}
            {onFull && (
              <button className="link-btn small pc-full" onClick={onFull}>
                View full profile <Icon name="chevron" size={14} />
              </button>
            )}
            <KudosSection name={name} actor={actor} kudos={kudos} compact onMore={() => (kudos?.show ? kudos.show(name) : onFull?.())} />
            <div className="row gap profile-actions">
              {me ? (
                <button className="btn primary grow" onClick={onEdit}>
                  Edit profile
                </button>
              ) : (
                <>
                  <button className="btn primary grow" onClick={onMessage}>
                    Message
                  </button>
                  <KudosButton name={name} actor={actor} kudos={kudos} />
                  {actor.admin && (
                    <button className="btn" onClick={onEdit}>
                      Edit profile
                    </button>
                  )}
                </>
              )}
            </div>
            <PopupAds where="profile" />
          </CardBody>
        </div>
      </div>
    </Overlay>
  );
}

// Square crop of a photo: drag to move, slider to zoom. Saves a 256px JPEG.
function Cropper({ file, onDone, onCancel }) {
  const [img, setImg] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef(null);
  const SIZE = 240;

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Scale so the shorter side fills the circle, then zoom.
  const base = img ? SIZE / Math.min(img.width, img.height) : 1;
  const scale = base * zoom;
  const w = img ? img.width * scale : 0;
  const h = img ? img.height * scale : 0;
  const clamp = (p) => ({
    x: Math.min(0, Math.max(SIZE - w, p.x)),
    y: Math.min(0, Math.max(SIZE - h, p.y)),
  });
  // Center on load and keep the image covering the circle when zooming.
  useEffect(() => {
    if (img) setPos(clamp({ x: (SIZE - img.width * base) / 2, y: (SIZE - img.height * base) / 2 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img]);
  useEffect(() => setPos((p) => clamp(p)), [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    const out = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = out;
    const ctx = canvas.getContext('2d');
    const k = out / SIZE;
    ctx.drawImage(img, pos.x * k, pos.y * k, w * k, h * k);
    canvas.toBlob((blob) => onDone(blob), 'image/jpeg', 0.88);
  };

  return (
    <div className="cropper">
      <div
        className="crop-area"
        style={{ width: SIZE, height: SIZE }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, start: pos };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const d = drag.current;
          setPos(clamp({ x: d.start.x + e.clientX - d.x, y: d.start.y + e.clientY - d.y }));
        }}
        onPointerUp={() => (drag.current = null)}
      >
        {img && (
          <img src={img.src} alt="" draggable={false} style={{ width: w, height: h, transform: `translate(${pos.x}px, ${pos.y}px)` }} />
        )}
      </div>
      <label className="row gap small">
        <span>Zoom</span>
        <input type="range" min="1" max="4" step="0.01" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="grow" />
      </label>
      <p className="muted small">Drag to move the picture inside the circle.</p>
      <div className="row gap">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary grow" onClick={save} disabled={!img}>
          Use this picture
        </button>
      </div>
    </div>
  );
}

// Banners: 960×320 JPEG (center crop), or a GIF kept as it is.
async function prepareBanner(file) {
  if (file.type === 'image/gif') {
    if (file.size > 6e6) throw new Error('That GIF is too big for a banner (6 MB max).');
    return file;
  }
  const bmp = await createImageBitmap(file);
  const W = 960;
  const H = 320;
  const k = Math.max(W / bmp.width, H / bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  canvas.getContext('2d').drawImage(bmp, (W - bmp.width * k) / 2, (H - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  return new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
}

function ColorRow({ value, onChange, allowNone = true }) {
  return (
    <div className="swatches">
      {allowNone && (
        <button className={`swatch none${!value ? ' on' : ''}`} onClick={() => onChange('')} title="None" aria-label="None">
          ⌀
        </button>
      )}
      {SWATCHES.map((c) => (
        <button
          key={c}
          className={`swatch${value === c ? ' on' : ''}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
          aria-label={c}
        />
      ))}
      <label className="swatch custom" title="Any color">
        <input type="color" value={value || '#6366f1'} onChange={(e) => onChange(e.target.value)} />
        <PlusIcon size={14} />
      </label>
    </div>
  );
}

// Your profile (or, for team management, anyone's): pictures, about me,
// pronouns, name style, decoration, effect, profile colors, and status.
// Ask for a new font, effect, decoration, etc. Goes to the 💡 feature requests.
export const STYLE_KINDS = [
  ['font', 'Font'],
  ['name-effect', 'Name effect'],
  ['nameplate', 'Nameplate'],
  ['decoration', 'Avatar decoration'],
  ['effect', 'Profile effect'],
  ['border', 'Border'],
  ['style', 'Something else'],
];
// /request style opens this same form in a small window (RequestForms.jsx),
// with what was typed after it filled in.
export function StyleRequest({ kind, setKind, onSend, initialText = '', autoFocus = false, id = 'style-request' }) {
  const [text, setText] = useState(initialText);
  const [sent, setSent] = useState(false);
  const send = async () => {
    const label = STYLE_KINDS.find(([k]) => k === kind)?.[1] || 'Style';
    if (await onSend(`${label}: ${text.trim()}`, kind)) {
      setText('');
      setSent(true);
    }
  };
  return (
    <div className="style-request" id={id}>
      <h3 className="field-label">Want something new?</h3>
      <p className="muted tiny">Ask for a font, effect, decoration, or anything else. It goes straight to Asher.</p>
      <div className="row gap wrap">
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="What kind">
          {STYLE_KINDS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        {/* A box on its own line that wraps: beside the picker, it cut off its own hint. */}
        <textarea
          className="input style-request-text"
          rows={2}
          value={text}
          maxLength={300}
          onChange={(e) => (setText(e.target.value), setSent(false))}
          placeholder="Describe it, like “a lightning name effect”"
          aria-label="Your idea"
          autoFocus={autoFocus}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey) return;
            e.preventDefault();
            if (text.trim()) send();
          }}
        />
        <button className="btn primary" disabled={!text.trim()} onClick={send}>
          Send
        </button>
      </div>
      {sent && <p className="request-sent">Sent! You’ll get a notification when it’s added.</p>}
    </div>
  );
}

// Display name (3.12): any name you like, saved on the server (functions/names.js),
// always shown with your real name beside it. Team management can clear anyone's.
// 4.0: the box is part of the page's one Save (typed and setTyped from the
// editor; null while it hasn't been touched), so it has no Save of its own.
function DisplayNameField({ name, me, admin, typed: draft, setTyped }) {
  const people = usePeople();
  const four = useV4();
  const had = people?.displayOf?.(name) || '';
  const [own, setOwn] = useState(had);
  const text = four ? (draft ?? had) : own;
  const setText = four ? setTyped : setOwn;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  useEffect(() => setOwn(had), [had]);
  if (!people?.setDisplayName || (!me && !(admin && had))) return null;
  const send = async (req) => {
    // Each change of your own uses up one of today's few, and an Undo would use
    // up another, so it asks first instead.
    if (me) {
      const typedNow = (req.display || '').trim();
      const ok = await confirmDialog({
        title: req.action === 'clear' ? 'Go back to your real name?' : `Change your display name to “${typedNow}”?`,
        body: `You can change it ${DAILY_CHANGES} times a day, and this uses one.`,
        okLabel: req.action === 'clear' ? 'Use my real name' : 'Change it',
      });
      if (!ok) return;
    }
    setBusy(true);
    setMsg(null);
    const r = await people.setDisplayName(req);
    setBusy(false);
    if (r?.ok) setMsg({ ok: true, text: req.action === 'clear' ? (me ? 'Back to your real name.' : 'Cleared.') : 'Saved.' });
    else setMsg({ ok: false, text: [r?.note?.title, r?.note?.body].filter(Boolean).join(' ') || 'That didn’t go through.' });
  };
  if (!me)
    return (
      <div className="dn-field">
        <h3 className="field-label">Display name</h3>
        <p className="small">
          Shows as <b>{shownName(name, had)}</b>
        </p>
        <button className="btn small danger" disabled={busy} onClick={() => send({ action: 'clear', person: name })}>
          {busy ? 'Clearing…' : 'Clear display name'}
        </button>
        {msg && (
          <p className={msg.ok ? 'small muted' : 'form-error'} role="status">
            {msg.text}
          </p>
        )}
      </div>
    );
  const typed = text.trim();
  const left = DISPLAY_MAX - Array.from(typed).length;
  return (
    <div className="dn-field">
      <h3 className="field-label">Display name</h3>
      <p className="muted tiny">
        {four
          ? 'Any name you like. Your real name shows after it in ( ), unless someone turns that off in their Appearance.'
          : 'Any name you like. Your real name always shows next to it, so everyone knows it’s you.'}
      </p>
      <div className="row gap dn-row">
        <input
          className="input"
          value={text}
          maxLength={DISPLAY_MAX * 4}
          onChange={(e) => setText(e.target.value.replace(/[\r\n]+/g, ' '))}
          onKeyDown={(e) => !four && e.key === 'Enter' && typed && typed !== had && send({ action: 'set', display: text })}
          placeholder={name}
          aria-label="Display name"
        />
        {!four && (
          <button className="btn small primary" disabled={busy || !typed || typed === had || left < 0} onClick={() => send({ action: 'set', display: text })}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        )}
      </div>
      <p className={`tiny ${left < 0 ? 'form-error' : 'muted'}`}>
        {typed ? (
          <>
            Shows as <b>{shownName(name, typed)}</b>. {left < 0 ? `${-left} too many characters.` : `${left} characters left.`}
          </>
        ) : (
          `Up to ${DISPLAY_MAX} characters.`
        )}{' '}
        You can change it {DAILY_CHANGES} times a day.
      </p>
      {had && (!four || typed) && (
        <button className="link-btn small" disabled={busy} onClick={() => (four ? setText('') : send({ action: 'clear' }))}>
          Use my real name
        </button>
      )}
      {msg && (
        <p className={msg.ok ? 'small muted' : 'form-error'} role="status">
          {msg.text}
        </p>
      )}
    </div>
  );
}

// Your card, small, always in view on a phone while you try looks on (4.0; the
// whole card is at the end of the page). Tapping it goes there.
function MiniCard({ name, look, typed, onOpen }) {
  const people = usePeople();
  const info = people?.infoOf(name) || {};
  const shown = typed || name;
  const themed = look.theme?.a && look.theme?.b;
  const banner = people?.profileOf(name)?.banner?.url;
  const border = borderProps(look.cardBorder);
  const status = look.status && `${look.status.emoji} ${look.status.text}`.trim();
  return (
    <div className="pe4-mini">
      <button type="button" className={`pe4-card ${border.className}`} style={border.style} onClick={onOpen} aria-label="See your whole card">
        <span
          className="pe4-side"
          style={
            banner
              ? { backgroundImage: `url("${banner}")` }
              : { background: look.bannerColor || (themed ? `color-mix(in srgb, ${look.theme.a} 70%, #000)` : info.color || 'var(--accent)') }
          }
        >
          <Avatar name={name} size={36} decoration={look.decoration} decorationCustom={look.decorationCustom} own />
        </span>
        <span
          className={`pe4-text${themed ? ' themed' : ''}`}
          style={themed ? { background: `linear-gradient(90deg, ${gradientStops([look.theme.a, look.theme.m, look.theme.b])})` } : undefined}
        >
          <Nameplate plate={look.nameplate} live />
          <span className="pe4-words">
            <span {...nameProps(look, info.color, shown, 'pe4-name')}>{shown}</span>
            {status && <span className="pe4-status">{status}</span>}
          </span>
        </span>
        <ProfileEffect id={look.effect} custom={look.effectCustom} />
      </button>
    </div>
  );
}

export function ProfileEditor({ name, actor, api, tasks = [], onClose }) {
  // Looks switched off in Controls can't be changed here either.
  const { isOn, v4: four } = useControls();
  const people = usePeople();
  useEscape(onClose);
  const profile = people?.profileOf(name) || {};
  const me = name === actor.name;
  const current = activeStatus(profile);
  const [tab, setTab] = useState('profile');
  const [borderFor, setBorderFor] = useState('card');
  const [reqKind, setReqKind] = useState('font');
  const askFor = (k) => {
    setReqKind(k);
    setTimeout(() => {
      document.getElementById('style-request')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.querySelector('#style-request textarea')?.focus({ preventScroll: true });
    }, 30);
  };
  // 4.0: the one box at the end of Style asks for anything (this was there six times).
  const More = ({ k }) =>
    four ? null : (
      <button className="link-btn small ask-more" onClick={() => askFor(k)}>
        Want another? Request one
      </button>
    );
  const [look, setLook] = useState({
    about: profile.about || '',
    pronouns: profile.pronouns || '',
    decoration: profile.decoration || '',
    decorationCustom: profile.decorationCustom || null,
    cardBorder: profile.cardBorder || null,
    msgBorder: profile.msgBorder || null,
    effect: profile.effect || '',
    effectCustom: profile.effectCustom || null,
    nameStyle: profile.nameStyle || { font: '', colors: [] },
    nameplate: profile.nameplate || null,
    theme: profile.theme || null,
    bannerColor: profile.bannerColor || '',
  });
  const [typedName, setTypedName] = useState(null); // 4.0: the display name, until Save
  const had = people?.displayOf?.(name) || '';
  const [emoji, setEmoji] = useState(current?.emoji || '');
  const [text, setText] = useState(current?.text || '');
  const [clearAfter, setClearAfter] = useState('never');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const avatarInput = useRef(null);
  const bannerInput = useRef(null);
  const set = (patch) => setLook((l) => ({ ...l, ...patch }));
  const colors = look.nameStyle.colors || [];

  const run = async (what, fn) => {
    setBusy(what);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e?.message || String(e));
    } finally {
      setBusy('');
    }
  };
  const pickAvatar = (f) => {
    // GIFs stay animated (no cropping); other pictures go through the cropper.
    if (f.type === 'image/gif') {
      if (!isOn('gifAvatars') || !isOn('gifs')) return setErr('GIF profile pictures are off right now. Pick a regular picture.');
      if (f.size > 4e6) return setErr('That GIF is too big for a picture (4 MB max).');
      run('avatar', () => api.uploadAvatar(name, f, profile.photo?.path));
    } else setFile(f);
  };
  // 4.0: one Save for the whole page. A name change uses up one of the day's
  // few, so it asks first, before anything is saved; and if the server says no
  // to the name, the page stays open and says so (the rest is saved).
  const saveAll = async () => {
    const change = me && people?.setDisplayName ? nameChange(typedName, had) : null;
    if (change?.tooLong) {
      setTab('profile');
      setErr(`Your display name is ${change.tooLong} character${change.tooLong === 1 ? '' : 's'} too long.`);
      return;
    }
    if (change) {
      const ok = await confirmDialog({
        title: change.action === 'clear' ? 'Go back to your real name?' : `Change your display name to “${change.display}”?`,
        body: `You can change it ${DAILY_CHANGES} times a day, and this uses one.`,
        okLabel: change.action === 'clear' ? 'Use my real name' : 'Change it',
      });
      if (!ok) return;
    }
    save(change);
  };
  const save = (change) =>
    run('save', async () => {
      const patch = { ...look, theme: themeToSave(look.theme), about: look.about.trim().slice(0, 190), pronouns: look.pronouns.trim().slice(0, 40) };
      // Status: yours, or anyone's for team management. Only saved when changed, so its "clear after" time is kept.
      const statusChanged = emoji !== (current?.emoji || '') || text.trim() !== (current?.text || '') || clearAfter !== 'never';
      if (statusChanged)
        patch.status = text.trim() || emoji ? { emoji, text: text.trim().slice(0, 80), until: untilFor(clearAfter) } : null;
      await api.saveProfile(name, patch);
      if (change) {
        const r = await people.setDisplayName(change);
        if (!r?.ok) {
          setTab('profile');
          throw new Error(`Your name didn’t change. ${[r?.note?.title, r?.note?.body].filter(Boolean).join(' ') || 'That didn’t go through.'} Everything else is saved.`);
        }
      }
      onClose();
    });
  const preview = profileView({ ...look, status: text || emoji ? { emoji, text } : null }, isOn);
  const foot = (
    <>
      {err && (
        <p className="form-error" role="alert">
          {err}
        </p>
      )}
      <div className="row gap editor-save">
        <span className="spacer" />
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" onClick={() => (four ? saveAll() : save())} disabled={!!busy}>
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
      </div>
    </>
  );

  return (
    <Overlay>
      <div className="panel-backdrop center" onClick={onClose}>
        <div className={`dialog profile-editor${four ? ' pe4' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Edit profile">
          <div className="panel-head">
            <h2>{me ? 'Your profile' : `${name.split(' ')[0]}'s profile`}</h2>
            <span className="spacer" />
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
          {file ? (
            <Cropper
              file={file}
              onDone={(blob) => {
                setFile(null);
                run('avatar', () => api.uploadAvatar(name, blob, profile.photo?.path));
              }}
              onCancel={() => setFile(null)}
            />
          ) : (
            <div className="editor-grid">
              {four && (
                <MiniCard
                  name={name}
                  look={preview}
                  typed={(typedName ?? had).trim()}
                  onOpen={() => document.querySelector('.editor-preview')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                />
              )}
              <div className="editor-form">
                <div className="segmented editor-tabs" role="tablist" aria-label="Edit your profile">
                  {[['profile', 'Profile'], ['style', 'Style'], ...(isOn('status') ? [['status', 'Status']] : [])].map(([id, label]) => (
                    <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                {tab === 'profile' && (
                  <>
                    <DisplayNameField name={name} me={me} admin={!!actor.admin} typed={typedName} setTyped={setTypedName} />
                    {isOn('profilePictures') && (
                      <>
                        <h3 className="field-label">Picture</h3>
                        <div className="row gap">
                          <button className="btn" onClick={() => avatarInput.current?.click()} disabled={!!busy}>
                            {busy === 'avatar' ? 'Saving…' : profile.photo ? 'Change picture' : 'Add a picture'}
                          </button>
                          {profile.photo && (
                            <button
                              className="link-btn danger-text"
                              onClick={() => run('avatar', () => api.removeAvatar(name, profile.photo))}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        {isOn('gifAvatars') && isOn('gifs') && <p className="muted tiny">GIFs stay animated.</p>}
                        <input
                          ref={avatarInput}
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={(e) => (e.target.files[0] && pickAvatar(e.target.files[0]), (e.target.value = ''))}
                        />
                      </>
                    )}
                    {isOn('banners') && (
                      <>
                        <h3 className="field-label">Banner</h3>
                        <div className="row gap">
                          <button className="btn" onClick={() => bannerInput.current?.click()} disabled={!!busy}>
                            {busy === 'banner' ? 'Saving…' : profile.banner ? 'Change banner' : 'Add a banner image'}
                          </button>
                          {profile.banner && (
                            <button
                              className="link-btn danger-text"
                              onClick={() => run('banner', () => api.removeBanner(name, profile.banner))}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <input
                          ref={bannerInput}
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={(e) => {
                            const f = e.target.files[0];
                            e.target.value = '';
                            if (f) run('banner', async () => api.uploadBanner(name, await prepareBanner(f), profile.banner?.path));
                          }}
                        />
                        {!profile.banner && (
                          <>
                            <p className="muted tiny">Or a banner color:</p>
                            <ColorRow value={look.bannerColor} onChange={(c) => set({ bannerColor: c })} />
                          </>
                        )}
                      </>
                    )}
                    <h3 className="field-label">Pronouns</h3>
                    <input
                      className="input"
                      value={look.pronouns}
                      maxLength={40}
                      onChange={(e) => set({ pronouns: e.target.value })}
                      placeholder="e.g. she/her, he/him, they/them"
                    />
                    <h3 className="field-label">About me</h3>
                    <textarea
                      className="input about-input"
                      value={look.about}
                      maxLength={190}
                      rows={3}
                      onChange={(e) => set({ about: e.target.value })}
                      placeholder="What you do on the team, what you're good at…"
                    />
                    <p className="muted tiny right">{190 - look.about.length} left</p>
                  </>
                )}
                {tab === 'style' && (
                  <>
                    {isOn('fonts') && (
                      <>
                        <h3 className="field-label">Name font</h3>
                        <div className="choice-grid">
                          {NAME_FONTS.map((f) => (
                            <button
                              key={f.id}
                              className={`choice${(look.nameStyle.font || '') === f.id ? ' on' : ''}`}
                              style={f.css ? { fontFamily: f.css } : undefined}
                              onClick={() => set({ nameStyle: { ...look.nameStyle, font: f.id } })}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                        <More k="font" />
                      </>
                    )}
                    {isOn('nameEffects') && (
                      <>
                        <h3 className="field-label">Name color</h3>
                        <ColorRow
                          value={colors[0] || ''}
                          onChange={(c) => set({ nameStyle: { ...look.nameStyle, colors: c ? [c, colors[1] || ''] : [] } })}
                        />
                        {colors[0] && (
                          <>
                            <p className="muted tiny">Second color for a gradient (optional):</p>
                            <ColorRow
                              value={colors[1] || ''}
                              onChange={(c) =>
                                set({ nameStyle: { ...look.nameStyle, colors: c ? [colors[0], c, colors[2] || ''] : [colors[0]] } })
                              }
                            />
                          </>
                        )}
                        {colors[0] && colors[1] && (
                          <>
                            <p className="muted tiny">Third color (optional):</p>
                            <ColorRow
                              value={colors[2] || ''}
                              onChange={(c) => set({ nameStyle: { ...look.nameStyle, colors: [colors[0], colors[1], c] } })}
                            />
                          </>
                        )}
                      </>
                    )}
                    {isOn('nameEffects') && (
                      <>
                        <h3 className="field-label">Name effect</h3>
                        <div className="ne-grid">
                          {NAME_EFFECTS.map((e) => (
                            <button
                              key={e.id}
                              className={`ne-choice${(look.nameStyle.effect || '') === e.id ? ' on' : ''}`}
                              aria-pressed={(look.nameStyle.effect || '') === e.id}
                              onClick={() => set({ nameStyle: { ...look.nameStyle, effect: e.id } })}
                            >
                              <span
                                data-deco-own="1"
                                {...nameProps(
                                  { nameStyle: { ...look.nameStyle, effect: e.id } },
                                  people?.infoOf(name)?.color,
                                  name.split(' ')[0],
                                  'ne-sample',
                                )}
                              >
                                {name.split(' ')[0]}
                              </span>
                              <span className="ne-label">{e.label}</span>
                            </button>
                          ))}
                        </div>
                        <More k="name-effect" />
                      </>
                    )}
                    {isOn('nameplates') && (
                      <>
                        <h3 className="field-label">Nameplate</h3>
                        <p className="muted tiny">Shows behind your name in the members list and in DMs.</p>
                        <div className="np-grid">
                          {NAMEPLATES.map((np) => {
                            const colors = look.nameplate?.colors || ['#6366f1', '#ec4899'];
                            const plate = np.id === 'custom' ? { id: 'custom', colors } : np.id ? { id: np.id } : null;
                            return (
                              <button
                                key={np.id}
                                className={`np-choice${(look.nameplate?.id || '') === np.id ? ' on' : ''}`}
                                aria-pressed={(look.nameplate?.id || '') === np.id}
                                onClick={() => set({ nameplate: plate })}
                              >
                                <Nameplate plate={plate} live />
                                <span>{np.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        {look.nameplate?.id === 'custom' && (
                          <div className="row gap">
                            {[0, 1].map((i) => (
                              <label key={i} className="row gap-sm small">
                                {i ? 'Right' : 'Left'}{' '}
                                <input
                                  type="color"
                                  value={look.nameplate.colors?.[i] || (i ? '#ec4899' : '#6366f1')}
                                  onChange={(e) => {
                                    const colors = [...(look.nameplate.colors || ['#6366f1', '#ec4899'])];
                                    colors[i] = e.target.value;
                                    set({ nameplate: { id: 'custom', colors } });
                                  }}
                                />
                              </label>
                            ))}
                          </div>
                        )}
                        <More k="nameplate" />
                      </>
                    )}
                    {isOn('decorations') && (
                      <>
                        <h3 className="field-label">Avatar decoration</h3>
                        <div className="choice-grid deco-grid">
                          {DECORATIONS.map((d) => (
                            <button
                              key={d.id}
                              className={`choice${look.decoration === d.id ? ' on' : ''}`}
                              onClick={() =>
                                set(
                                  d.id === 'custom' && !look.decorationCustom
                                    ? { decoration: d.id, decorationCustom: DEFAULT_DECO }
                                    : { decoration: d.id },
                                )
                              }
                              title={d.label}
                            >
                              <Avatar
                                name={name}
                                size={36}
                                decoration={d.id}
                                decorationCustom={d.id === 'custom' ? look.decorationCustom || DEFAULT_DECO : undefined}
                                own
                              />
                              <span className="tiny">{d.label}</span>
                            </button>
                          ))}
                        </div>
                        {look.decoration === 'custom' && (
                          <DecorationEditor
                            name={name}
                            value={look.decorationCustom || DEFAULT_DECO}
                            onChange={(c) => set({ decorationCustom: c })}
                            upload={(file, oldPath) => api.uploadEffectImage(name, file, oldPath)}
                          />
                        )}
                        <More k="decoration" />
                      </>
                    )}
                    {isOn('profileEffects') && (
                      <>
                        <h3 className="field-label">Profile effect</h3>
                        <div className="fx-tiles">
                          {EFFECTS.map((f) => (
                            <button
                              key={f.id}
                              className={`fx-tile${look.effect === f.id ? ' on' : ''}`}
                              aria-pressed={look.effect === f.id}
                              onClick={() => set({ effect: f.id })}
                            >
                              <span className="fx-tile-pic" aria-hidden="true">
                                {FX[f.id] ? (
                                  <FxCanvas id={f.id} fps={30} density={2.2} intro={false} />
                                ) : (
                                  <span className="fx-tile-icon">{f.icon || '∅'}</span>
                                )}
                              </span>
                              <span className="fx-tile-label">{f.label}</span>
                            </button>
                          ))}
                        </div>
                        {look.effect === 'custom' && (
                          <CustomEffect
                            value={look.effectCustom}
                            onChange={(c) => set({ effectCustom: c })}
                            upload={(file, oldPath) => api.uploadEffectImage(name, file, oldPath)}
                          />
                        )}
                        <More k="effect" />
                      </>
                    )}
                    {isOn('profileColors') && (
                      <>
                        <h3 className="field-label">Profile colors</h3>
                        <div className="row gap">
                          <label className="row gap-sm small">
                            Top{' '}
                            <input
                              type="color"
                              value={look.theme?.a || '#6366f1'}
                              onChange={(e) => set({ theme: { ...look.theme, a: e.target.value, b: look.theme?.b || '#ec4899' } })}
                            />
                          </label>
                          {look.theme?.m ? (
                            <label className="row gap-sm small">
                              Middle{' '}
                              <input
                                type="color"
                                value={look.theme.m}
                                onChange={(e) => set({ theme: { ...look.theme, m: e.target.value } })}
                              />
                              <button
                                className="icon-btn small"
                                aria-label="Remove middle color"
                                onClick={() => set({ theme: { a: look.theme.a, b: look.theme.b } })}
                              >
                                <CloseIcon />
                              </button>
                            </label>
                          ) : (
                            <button
                              className="link-btn small"
                              onClick={() => set({ theme: { a: look.theme?.a || '#6366f1', b: look.theme?.b || '#ec4899', m: '#f59e0b' } })}
                            >
                              ＋ Middle color
                            </button>
                          )}
                          <label className="row gap-sm small">
                            Bottom{' '}
                            <input
                              type="color"
                              value={look.theme?.b || '#ec4899'}
                              onChange={(e) => set({ theme: { ...look.theme, a: look.theme?.a || '#6366f1', b: e.target.value } })}
                            />
                          </label>
                          {look.theme && (
                            <button className="link-btn small" onClick={() => set({ theme: null })}>
                              Reset
                            </button>
                          )}
                        </div>
                      </>
                    )}
                    {isOn('borders') && (
                      <>
                        <h3 className="field-label">Borders</h3>
                        <div className="segmented">
                          {[
                            ['card', 'Profile card'],
                            ['msg', 'My messages'],
                            ['avatar', 'Avatar'],
                          ].map(([id, label]) => (
                            <button key={id} className={`plain-seg${borderFor === id ? ' on' : ''}`} onClick={() => setBorderFor(id)}>
                              {label}
                            </button>
                          ))}
                        </div>
                        {borderFor === 'card' && (
                          <BorderEditor
                            value={look.cardBorder || { ...DEFAULT_BORDER, style: 'none' }}
                            onChange={(cardBorder) => set({ cardBorder })}
                          />
                        )}
                        {borderFor === 'msg' && (
                          <BorderEditor
                            value={look.msgBorder || { ...DEFAULT_BORDER, style: 'none', radius: 12 }}
                            maxRadius={24}
                            onChange={(msgBorder) => set({ msgBorder })}
                            sample={
                              <div className="border-sample">
                                <span
                                  className={`msg-text ${borderProps(look.msgBorder).className}`}
                                  style={borderProps(look.msgBorder).style}
                                >
                                  This is how your messages look.
                                </span>
                              </div>
                            }
                          />
                        )}
                        {borderFor === 'avatar' && (
                          <div className="border-editor">
                            <p className="muted small">
                              Your avatar’s border is its decoration ring: any style, up to 3 colors, thickness, and spin.
                            </p>
                            <button
                              className="btn"
                              onClick={() => {
                                set(
                                  look.decorationCustom
                                    ? { decoration: 'custom' }
                                    : { decoration: 'custom', decorationCustom: DEFAULT_DECO },
                                );
                                setTimeout(
                                  () => document.querySelector('.deco-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                                  50,
                                );
                              }}
                            >
                              Edit my avatar border
                            </button>
                          </div>
                        )}
                        <More k="border" />
                      </>
                    )}
                    {isOn('requests') && <StyleRequest kind={reqKind} setKind={setReqKind} onSend={api.addRequest} />}
                  </>
                )}
                {tab === 'status' && isOn('status') && (
                  <>
                    <div className="row gap">
                      <input
                        className="input status-emoji"
                        value={emoji}
                        onChange={(e) => setEmoji(lastGrapheme(e.target.value.trim()))}
                        placeholder="🙂"
                        aria-label="Status emoji"
                      />
                      {/* Two lines tall and it wraps: a long status ran off the end. */}
                      <textarea
                        className="input grow status-text"
                        rows={2}
                        value={text}
                        maxLength={80}
                        onChange={(e) => setText(e.target.value.replace(/[\r\n]+/g, ' '))}
                        placeholder={me ? 'What are you up to?' : `What's ${name.split(' ')[0]} up to?`}
                        aria-label="Status"
                      />
                    </div>
                    <div className="status-ideas">
                      {STATUS_IDEAS.map(([e, t]) => (
                        <button
                          key={t}
                          className="chip"
                          onClick={() => {
                            setEmoji(e);
                            setText(t);
                          }}
                        >
                          {e} {t}
                        </button>
                      ))}
                    </div>
                    <label className="clear-after small">
                      <span>Clear after</span>
                      <select className="input" value={clearAfter} onChange={(e) => setClearAfter(e.target.value)}>
                        {CLEAR_AFTER.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </label>
                    {(emoji || text) && (
                      <button
                        className="link-btn"
                        onClick={() => {
                          setEmoji('');
                          setText('');
                        }}
                      >
                        Clear status
                      </button>
                    )}
                  </>
                )}
                {!four && foot}
              </div>
              <div className="editor-preview">
                <h3 className="field-label">Preview</h3>
                <div
                  className={`profile-card preview-card ${borderProps(isOn('borders') && look.cardBorder).className}`}
                  style={borderProps(isOn('borders') && look.cardBorder).style}
                >
                  <CardBody name={name} actor={actor} tasks={tasks} look={preview} />
                </div>
              </div>
              {four && <div className="pe4-foot">{foot}</div>}
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}
