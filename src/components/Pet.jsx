import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { onXp, onXpHold, xpHeld } from '../petXp.js';
import { PetArt } from './PetArt.jsx';
import { cleanGear, moodLine, mascotState, ringOf, speciesFor as adoptable, speciesOf, titleOf } from '../../functions/shared/pets.js';
import { useV4 } from '../controls.js';
import { useMarket } from '../market.js';
import { Icon } from './shell/icons.jsx';
import { Quiet } from './Waiting.jsx';
import { confirmDialog, promptDialog } from './Dialogs.jsx';
import { PetWithGear } from './PetGear.jsx';
import { RequestPetLink } from './PetRequest.jsx';
import { PetSticker, PhotoPet, photoPetOf, usePetPhoto } from './PetPhoto.jsx';
import { AdoptWaitNote, PetNeglect } from './PetDeath.jsx';
import { BattleButton, BattleRecord } from './PetBattle.jsx';

// Pets (H3): the art lives in PetArt.jsx. They breathe, hop when happy and
// droop when sad, only while "Moving things" plays (shell.css), with
// transform-only keyframes so iPads stay smooth.
export { PetArt };

// A small still pet next to a name in chat (when its owner shows it there).
export function PetBadge({ name }) {
  const market = useMarket();
  const mine = market?.petOf(name);
  if (!mine || mine.pet.inChat === false) return null;
  // A ring around it from level 10 (bronze) up to 100 (All-Star); its fur tint too.
  const ring = ringOf(mine.st.level);
  const tint = cleanGear(mine.pet.gear).palette;
  const drawn = <PetArt species={mine.pet.species} mood={mine.st.mood} stage={mine.st.stage} size={18} still className={tint ? `pet-tint-${tint}` : ''} />;
  const photo = photoPetOf(market, name, mine.pet);
  return (
    <span className={`pet-badge${ring ? ` ring-${ring}` : ''}`} title={`${mine.pet.name}, level ${mine.st.level}, ${titleOf(mine.st.level)}`}>
      {photo ? <PhotoPet photo={photo} size={18} fallback={drawn} /> : drawn}
    </span>
  );
}

export function Meter({ label, value, tone }) {
  return (
    <div className={`pet-meter ${tone || (value < 30 ? 'low' : value < 60 ? 'mid' : 'high')}${value > 100 ? ' over' : ''}`}>
      <span className="pet-meter-label">{label}</span>
      <span className="pet-meter-bar" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <span style={{ transform: `scaleX(${Math.min(1, Math.max(0.02, value / 100))})` }} />
      </span>
      <span className="pet-meter-num mono">{value}</span>
    </div>
  );
}

// "Loves clover": each species' favorite food (just for fun; any item feeds any pet).
export function FavoriteFood({ species }) {
  const food = speciesOf(species)?.food;
  return food ? <p className="muted tiny pf-food">Loves {food}</p> : null;
}

// How much XP the next level needs, and about how much lab time that is
// (15 minutes an XP point; games and feeding make it sooner, 3.12).
export function nextLevelLine(st) {
  if (st.to <= st.from) return 'Top level';
  const need = Math.max(1, st.to - st.xp);
  const min = need * 15;
  const t = min < 60 ? `${min} min` : `${Math.round((min / 60) * 2) / 2} h`;
  return `${need.toLocaleString()} XP to level ${st.level + 1} (about ${t} of lab time)`;
}

// The XP bar to the next level (3.12): the bar, "37 / 60 XP", and where the
// XP came from (lab time, games and feeding). Same on the pet card, the
// Pets shelf, Pet City and profiles.
export function XpBar({ st, compact = false }) {
  const top = st.to <= st.from;
  const have = Math.max(0, st.xp - st.from);
  const span = Math.max(1, st.to - st.from);
  return (
    <div className={`xp-box${compact ? ' compact' : ''}`}>
      <div className="xp-row">
        <span className="xp-label">XP</span>
        <span
          className="pet-xp"
          role="meter"
          aria-label={top ? 'Top level' : `XP to level ${st.level + 1}`}
          aria-valuemin={0}
          aria-valuemax={span}
          aria-valuenow={top ? span : have}
          title={nextLevelLine(st)}
        >
          <span style={{ transform: `scaleX(${top ? 1 : Math.max(0.02, Math.min(1, have / span))})` }} />
        </span>
        <span className="xp-num mono">{top ? 'Top' : `${have.toLocaleString()} / ${span.toLocaleString()}`}</span>
      </div>
      {!compact && (
        <p className="muted tiny xp-line">
          {nextLevelLine(st)}
          {st.earnedXp > 0 && (
            <>
              {' · '}
              <span className="xp-from">
                {st.labXp.toLocaleString()} from lab time, {st.earnedXp.toLocaleString()} from games and food
              </span>
            </>
          )}
        </p>
      )}
    </div>
  );
}

// "+3 XP for Biscuit" and level-ups at the top of the screen (src/petXp.js
// sends them). Mounted once, in Workspace; it sits above games and dialogs.
export function XpPop() {
  // One at a time: a level-up waits for the "+3 XP" before it (at most a few waiting).
  const [queue, setQueue] = useState([]);
  useEffect(() => onXp((p) => setQueue((q) => [...q, p].slice(-4))), []);
  // Not over a game being played: it covered the score. It shows when the run ends.
  const held = useSyncExternalStore(onXpHold, xpHeld);
  const pop = held ? null : queue[0] || null;
  useEffect(() => {
    if (!pop) return undefined;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), 3300);
    return () => clearTimeout(t);
  }, [pop]);
  if (!pop || typeof document === 'undefined') return null;
  const m = /^(\+\d+ XP)(.*)$/.exec(pop.text);
  return createPortal(
    <div key={pop.n} className={`xp-pop${pop.up ? ' up' : ''}`} role="status" aria-live="polite">
      {m ? (
        <>
          <span className="xp-plus">{m[1]}</span>
          {m[2]}
        </>
      ) : (
        pop.text
      )}
    </div>,
    document.body,
  );
}

// A pet with its level and needs: on profiles, and big on the market's Pets
// shelf (with `onCare`, the owner's buttons).
export function PetCard({ name, big = false, owner = false, onCare }) {
  const market = useMarket();
  const mine = market?.petOf(name);
  const [busy, setBusy] = useState(false);
  const photo = usePetPhoto(name);
  if (!mine) return null;
  const { pet, st } = mine;
  const asPet = photoPetOf(market, name, pet);
  const act = async (data) => {
    setBusy(true);
    await market.run('pet', data);
    setBusy(false);
  };
  return (
    <div className={`pet-card${big ? ' big' : ''} mood-${st.mood}`}>
      <div className="pp-pair">
        <div className="pet-stage">
          {(() => {
            const drawn = <PetWithGear species={pet.species} mood={st.mood} stage={st.stage} size={big ? 148 : 92} title={`${pet.name} the ${pet.species}`} gear={pet.gear} chubby={st.chubby} />;
            return asPet ? <PhotoPet photo={asPet} size={big ? 148 : 92} title={pet.name} fallback={drawn} /> : drawn;
          })()}
        </div>
        {!asPet && <PetSticker photo={photo} size={big ? 96 : 64} />}
      </div>
      <div className="pet-info">
        <div className="pet-name-row">
          <b className="pet-name">{pet.name}</b>
          <span className="pet-level">
            Level <span className="mono">{st.level}</span>
          </span>
        </div>
        <p className="pet-title">{titleOf(st.level)}</p>
        <p className="pet-mood">{moodLine(pet.name, st)}</p>
        <PetNeglect owner={name} pet={pet} mine={name === market.me} />
        <FavoriteFood species={pet.species} />
        <BattleRecord owner={name} born={pet.adoptedAt} />
        <XpBar st={st} />
        <Meter label="Food" value={st.food} />
        <Meter label="Fun" value={st.fun} />
        {/* A teammate's pet: challenge it (Battle opens the sheet; Workspace sends it). */}
        {!owner && name !== market.me && (
          <div className="pet-actions">
            <BattleButton owner={name} born={pet.adoptedAt} small />
          </div>
        )}
        {owner && (
          <div className="pet-actions">
            {onCare && (
              <button className="btn small" onClick={onCare}>
                <Icon name="market" size={16} /> Care for {pet.name}
              </button>
            )}
            <label className="pet-toggle">
              <input type="checkbox" checked={pet.inChat !== false} disabled={busy} onChange={(e) => act({ action: 'inChat', on: e.target.checked })} />
              Show next to my name in chat
            </label>
            <button
              className="link-btn small"
              disabled={busy}
              onClick={async () => {
                const n = await promptDialog({ title: 'Rename your pet', initial: pet.name, maxLength: 24, okLabel: 'Rename' });
                if (n && n.trim() && n.trim() !== pet.name) act({ action: 'rename', name: n });
              }}
            >
              Rename
            </button>
            <button
              className="link-btn small danger"
              disabled={busy}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `Rehome ${pet.name}?`,
                  body: `${pet.name} goes to a good home. Its level doesn’t come back.`,
                  okLabel: 'Rehome',
                  danger: true,
                });
                if (ok) act({ action: 'release' });
              }}
            >
              Rehome
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// Adopting: pick a species and a name. Optional; nothing happens until you tap Adopt.
// more: adopting another one (there's already a pet; the intro is left out).
export function AdoptPet({ more = false, onDone }) {
  const market = useMarket();
  const four = useV4();
  const [species, setSpecies] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // A pet that died holds back a new one for a while: just say how long.
  if (market?.death?.wait)
    return (
      <div className="adopt">
        <AdoptWaitNote />
      </div>
    );
  return (
    <div className="adopt">
      {!more && (
        <p className="muted small">
          A pet is optional. It grows with your time at the lab, shows on your profile, and gets hungry and bored if nobody looks after it. Left
          with no food and no fun for a whole week, it dies (you get warnings first, and it sleeps safely while you’re away from the lab).
        </p>
      )}
      <div className="adopt-grid" role="radiogroup" aria-label="Pick a pet" data-tour="pet-adopt">
        {/* The pig came with 4.0 (the server refuses it without it too). */}
        {adoptable(four).map((s) => (
          <button
            key={s.id}
            role="radio"
            aria-checked={species === s.id}
            className={`adopt-tile${species === s.id ? ' on' : ''}`}
            onClick={() => setSpecies(s.id)}
          >
            <PetArt species={s.id} mood={species === s.id ? 'happy' : 'ok'} stage="baby" size={72} still={species !== s.id} />
            <span>{s.name}</span>
          </button>
        ))}
      </div>
      <div className="adopt-row">
        <input className="input grow" maxLength={24} value={name} placeholder="Its name" onChange={(e) => setName(e.target.value)} aria-label="Pet name" />
        <button
          className="btn primary"
          disabled={!species || !name.trim() || busy}
          onClick={async () => {
            setBusy(true);
            setError('');
            const r = await market.run('pet', { action: 'adopt', species, name });
            setBusy(false);
            if (r?.note) setError([r.note.title, r.note.body].filter(Boolean).join(' '));
            else if (r?.ok) onDone?.();
          }}
        >
          Adopt
        </button>
      </div>
      {error && <p className="danger small">{error}</p>}
      {!more && <RequestPetLink />}
    </div>
  );
}

// The team mascot on Today: the robot, cheered up by the whole team's school week.
export function MascotCard({ shifts, tasks, logs, roster, known = true }) {
  const m = mascotState({ shifts, tasks, logs, roster });
  // The hours, tasks and logs it's made of aren't in yet.
  if (!known)
    return (
      <section className="today-sec mascot m-ok">
        <div className="sec-head">
          <h2>Team robot</h2>
        </div>
        <Quiet lines={3} />
      </section>
    );
  const LABEL = { hours: 'Lab hours', tasks: 'Tasks done', logs: 'Lab logs', streaks: 'On a streak' };
  const line = m.exams
    ? 'Exam week. Resting until school’s back to normal.'
    : m.onBreak
    ? 'On break. Resting until school starts again.'
    : m.mood === 'happy' ? 'Fully charged. The team’s been busy.' : m.mood === 'ok' ? 'Running fine. A little more would help.' : 'Low battery. It misses the team.';
  return (
    <section className={`today-sec mascot m-${m.mood}`}>
      <div className="sec-head">
        <h2>Team robot</h2>
        <span className="mascot-energy" title="Energy from the last 5 school days (weekends, breaks and exam weeks don’t count against it)">
          Energy <span className="mono">{m.energy}%</span>
        </span>
      </div>
      <div className="mascot-body">
        {/* The robot itself stands in the band at the top of Today (with this mood). */}
        <div className="mascot-text">
          <p className="mascot-line">{line}</p>
          <span className="mascot-battery" aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.max(0.03, m.energy / 100)})` }} />
          </span>
          <ul className="mascot-parts">
            {m.parts.map((p) => (
              <li key={p.key} className={p.pct >= 1 ? 'done' : ''}>
                <span>{LABEL[p.key]}</span>
                {/* Past the goal: just the number and a check (80.9/25 read like a mistake). */}
                <span className="mono">
                  {p.key === 'hours' ? `${p.have.toFixed(1)} h` : p.have}
                  {p.pct >= 1 ? <span className="mascot-check"> ✓</span> : <span className="mascot-of">/{p.goal}{p.key === 'hours' ? ' h' : ''}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {m.tips.length > 0 && (
        <div className="mascot-tips">
          <h3>What would cheer it up</h3>
          <ul>
            {m.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
