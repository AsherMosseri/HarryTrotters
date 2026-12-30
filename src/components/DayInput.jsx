// A date (or time) box that can be empty. An iPad or iPhone fills an empty one
// in with today as soon as its picker opens (autoDate.js): that isn't an
// answer, so the box stays empty and offers "Use today" beside it, for when
// today is the day. Any other day picked in the picker counts right away.
//
// onPick(value) instead of onChange; everything else goes to the input.
import { useEffect, useRef, useState } from 'react';
import { autoWords, filledIn } from '../autoDate.js';
import { isIOS } from '../data/push.js';
import { todayISO } from '../milestones.js';

export default function DayInput({ value, onPick, type = 'date', inputRef, onFocus, onPointerDown, ...rest }) {
  const at = useRef(-Infinity); // when the box was last tapped or got the focus
  const [auto, setAuto] = useState('');
  useEffect(() => {
    if (value) setAuto('');
  }, [value]);
  const now = (then) => (e) => {
    at.current = performance.now();
    then?.(e);
  };
  return (
    <>
      <input
        ref={inputRef}
        type={type}
        value={value || ''}
        onFocus={now(onFocus)}
        onPointerDown={now(onPointerDown)}
        onChange={(e) => {
          const v = e.target.value;
          if (filledIn({ ios: isIOS(), had: value, value: v, since: performance.now() - at.current, auto, today: todayISO(), min: rest.min, max: rest.max })) return setAuto(v);
          setAuto('');
          onPick(v);
        }}
        {...rest}
      />
      {auto && !value && (
        <button
          type="button"
          className="link-btn day-auto"
          onClick={(e) => {
            e.preventDefault(); // it can sit in the box's label
            e.stopPropagation();
            setAuto('');
            onPick(auto);
          }}
        >
          {autoWords(auto, todayISO())}
        </button>
      )}
    </>
  );
}
