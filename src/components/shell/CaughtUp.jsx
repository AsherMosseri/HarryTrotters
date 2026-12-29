import { useMarket } from '../../market.js';
import { cleanGear, moodLine } from '../../../functions/shared/pets.js';
import { PetArt } from '../PetArt.jsx';
import { PhotoPet, photoPetOf } from '../PetPhoto.jsx';
import { Icon } from './icons.jsx';
import { Quiet } from '../Waiting.jsx';

// 4.0: your pet's face, drawn (or its approved photo), in its mood. null when
// you have no pet (or pets aren't on).
export function PetFace({ name, size = 56 }) {
  const market = useMarket();
  const mine = market?.petOf?.(name);
  if (!mine) return null;
  const tint = cleanGear(mine.pet.gear).palette;
  const drawn = <PetArt species={mine.pet.species} mood={mine.st.mood} stage={mine.st.stage} size={size} still className={tint ? `pet-tint-${tint}` : ''} />;
  const photo = photoPetOf(market, name, mine.pet);
  return photo ? <PhotoPet photo={photo} size={size} title={mine.pet.name} fallback={drawn} /> : drawn;
}

// Your pet and how it's doing: { pet, st, line } or null.
export function usePetMood(name) {
  const market = useMarket();
  const mine = market?.petOf?.(name);
  return mine ? { ...mine, line: moodLine(mine.pet.name, mine.st) } : null;
}

// "All caught up": nothing needs you. Your pet (and its mood) and one next
// thing to do. Today shows it in place of the Needs-you rows; Tasks shows it
// when a list is empty (audit T9).
// next: { label, fact?, onClick } or null. sure: false while the answers are
// still coming in, so it can't be said yet: the same box, with nothing said.
export function CaughtUp({ me, title = 'All caught up', text = '', next = null, className = '', sure = true }) {
  const pet = usePetMood(me);
  if (!sure)
    return (
      <section className={`caught-up cu-wait ${className}`}>
        <span className="cu-face" aria-hidden="true">
          <span className="cu-blank" />
        </span>
        <Quiet className="cu-text" lines={2} />
      </section>
    );
  return (
    <section className={`caught-up ${className}`} aria-label={title}>
      <span className="cu-face" aria-hidden="true">
        {pet ? (
          <PetFace name={me} size={60} />
        ) : (
          <span className="cu-check">
            <Icon name="check" size={28} />
          </span>
        )}
      </span>
      <span className="cu-text">
        <b>{title}</b>
        <small>{text || (pet ? `${pet.line}.` : 'Nothing needs you right now.')}</small>
        {next && (
          <button type="button" className="link-btn cu-next" onClick={next.onClick}>
            {next.label}
            {next.fact ? <span className="cu-fact"> · {next.fact}</span> : null}
            <Icon name="chevron" size={14} />
          </button>
        )}
      </span>
    </section>
  );
}
