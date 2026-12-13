import { PetWithGear } from '../PetGear.jsx';
import { PhotoPet } from '../PetPhoto.jsx';
import { Icon } from '../shell/icons.jsx';
import { movingOn } from './kit.js';
import { wake } from '../../petgames/sfx.js';
import { isTouch } from '../../util.js';

// Bits the 3.6 pet games (Pet Stack, Pet Catch, Pet Putt) share: the pet
// itself (its drawing in its gear and shape, or its real photo), the sound
// switch, and the pause panel.

// Your pet as the other games draw it: PetArt in its colors and gear (chubby
// when it is), or its photo when you chose that.
export function GamePet({ pet, photo, stage, chubby, mood = 'happy', size }) {
  const drawn = <PetWithGear species={pet.species} gear={pet.gear} stage={stage} chubby={chubby} mood={mood} size={size} still={!movingOn()} />;
  return photo ? <PhotoPet photo={photo} size={size} fit fallback={drawn} className="pg-photo" /> : drawn;
}

// The sound on/off button: it flips Pet Jam's "Hit sounds" (one switch for
// every pet game's sounds).
export function SoundButton({ settings, setSettings }) {
  const on = settings?.hitSound !== false;
  return (
    <button
      className="pg-hud-btn"
      onClick={() => {
        wake();
        setSettings?.({ ...settings, hitSound: !on });
      }}
      aria-label={on ? 'Sound off' : 'Sound on'}
      aria-pressed={on}
    >
      <Icon name={on ? 'sound' : 'soundOff'} size={19} />
    </button>
  );
}
// { on, volume } for sfx.play, from Pet Jam's settings.
export const soundOf = (settings) => ({ on: settings?.hitSound !== false, volume: settings?.hitVolume ?? 0.5 });

export function PausePanel({ onResume, onRestart, onQuit, children }) {
  return (
    <div className="pg-panel" role="dialog" aria-label="Paused">
      <b className="pg-panel-title">Paused</b>
      {children}
      <div className="pg-panel-btns">
        <button className="btn primary" onClick={onResume} autoFocus={!isTouch}>
          Keep going
        </button>
        {onRestart && (
          <button className="btn" onClick={onRestart}>
            Start over
          </button>
        )}
        <button className="btn" onClick={onQuit}>
          Quit
        </button>
      </div>
    </div>
  );
}
