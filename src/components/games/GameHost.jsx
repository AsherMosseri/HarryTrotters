import { Suspense, useEffect, useState } from 'react';
import { lazyPage } from '../lazyPage.jsx';
import { Overlay } from '../common.jsx';
import { onOpenGame } from './launch.js';
import { inArcade } from '../arcade/arcadeMode.js';

// Shows the Tetris / Minesweeper screen when something calls openGame(). The
// screen itself (and the games) load only the first time it opens.
const FunGame = lazyPage(() => import('./FunGame.jsx'), { over: true });

export default function GameHost({ api, actor, roster, isOn = () => true }) {
  const [open, setOpen] = useState(null);
  useEffect(() => onOpenGame((o) => setOpen({ ...o, key: Date.now(), look: inArcade() ? ' arc arc-fun' : '' })), []);
  if (!open) return null;
  return (
    <Overlay>
      <Suspense fallback={<div className={`panel-backdrop center${open.look}`} />}>
        <FunGame key={open.key} start={open} api={api} actor={actor} roster={roster} isOn={isOn} onClose={() => setOpen(null)} />
      </Suspense>
    </Overlay>
  );
}
