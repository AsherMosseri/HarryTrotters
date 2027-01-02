// The Robot page's 3D part, asked for when it's needed (three.js is big), and
// the file of the version on the screen.
import { useCallback, useEffect, useRef, useState } from 'react';
import { chunk } from '../../chunks.js';

let got = null;
export const loadViewer = () =>
  (got ||= chunk(() => Promise.all([import('../../robot/viewer.js'), import('../../robot/bigModel.js'), import('../../robot/model.js')]).then(([v, b, m]) => ({ ...v, ...b, diffModels: m.diffModels }))).catch((e) => {
    got = null;
    throw e;
  }));

export function useEngine(on) {
  const [s, set] = useState({ engine: null, error: null });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!on || s.engine) return undefined;
    let here = true;
    loadViewer().then(
      (engine) => here && set({ engine, error: null }),
      (error) => here && set({ engine: null, error: Object.assign(error, { code: 'page' }) }),
    );
    return () => {
      here = false;
    };
  }, [on, tries, s.engine]);
  return [s.engine, s.error, useCallback(() => (set({ engine: null, error: null }), setTries((n) => n + 1)), [])];
}

// One version's robot, ready to show. letGo: the picture stops using it,
// before its memory is given back.
export function useRobotFile(engine, version, letGo) {
  const [s, set] = useState({ id: '', robot: null, error: null, progress: null });
  const [tries, setTries] = useState(0);
  const free = useRef(letGo);
  free.current = letGo;
  const id = version?.id || '';
  const now = useRef(version);
  now.current = version;
  const url = version?.url || version?.sample || '';
  useEffect(() => {
    if (!engine || !id) return undefined;
    const stop = new AbortController();
    let robot = null;
    let shown = 0;
    set({ id, robot: null, error: null, progress: null });
    engine
      .openRobot(now.current, {
        signal: stop.signal,
        onProgress: (p) => {
          const t = performance.now();
          if (stop.signal.aborted || (t - shown < 90 && p.step === 'download')) return;
          shown = t;
          set((x) => ({ ...x, progress: p }));
        },
      })
      .then((r) => {
        if (stop.signal.aborted) return r.dispose();
        robot = r;
        set({ id, robot: r, error: null, progress: null });
      })
      .catch((error) => {
        if (stop.signal.aborted) return;
        console.warn('robot', error);
        set({ id, robot: null, error, progress: null });
      });
    return () => {
      stop.abort();
      if (!robot) return;
      free.current?.(robot);
      robot.dispose();
      set({ id: '', robot: null, error: null, progress: null });
    };
  }, [engine, id, url, tries]);
  const mine = s.id === id;
  return { robot: mine ? s.robot : null, error: mine ? s.error : null, progress: mine ? s.progress : null, retry: useCallback(() => setTries((n) => n + 1), []) };
}
