// "Suggest a change" on the Robot page (4.0): what should change, in words or
// drawn on a picture of the piece as you see it now, or both.
import { useEffect, useRef } from 'react';
import { Icon } from '../shell/icons.jsx';
import { AutoTextarea } from '../common.jsx';

const W = 900;
const H = 690;
const INK = '#e8380d';

function drawLines(g, lines, scale = 1) {
  g.lineWidth = 10 * scale;
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = INK;
  for (const l of lines) {
    g.beginPath();
    l.forEach(([x, y], i) => (i ? g.lineTo(x * scale, y * scale) : g.moveTo(x * scale, y * scale)));
    if (l.length === 1) g.lineTo(l[0][0] * scale + 0.1, l[0][1] * scale);
    g.stroke();
  }
}
// The picture with what was drawn on it, as a small photo.
function photoOf(picture, lines) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#f6f9fd');
  sky.addColorStop(1, '#d3deec');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  g.drawImage(picture, 0, 0);
  drawLines(g, lines);
  return new Promise((yes) => c.toBlob(yes, 'image/jpeg', 0.85));
}

// form: { text, lines, taskId, partId }, kept by the page while it's open.
export const emptySuggestion = () => ({ text: '', lines: [], taskId: '', partId: '', linking: false });
// Enough to send; and anything at all that would be lost.
export const started = (f) => !!f && (!!f.text.trim() || f.lines.length > 0);
export const begun = (f) => started(f) || !!(f?.taskId || f?.partId);

export function SuggestForm({ picture, form, setForm, tasks, parts }) {
  const pic = useRef(null);
  const ink = useRef(null);
  const live = useRef(null); // the line being drawn
  const lines = form.lines;
  useEffect(() => {
    if (picture && pic.current) pic.current.getContext('2d').drawImage(picture, 0, 0);
  }, [picture]);
  const paint = (extra) => {
    const g = ink.current?.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, W, H);
    drawLines(g, extra ? [...lines, extra] : lines);
  };
  useEffect(() => paint(live.current)); // after every change
  const at = (e) => {
    const b = ink.current.getBoundingClientRect();
    return [Math.round(((e.clientX - b.left) / b.width) * W), Math.round(((e.clientY - b.top) / b.height) * H)];
  };
  const down = (e) => {
    if (live.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    live.current = [at(e)];
    live.current.id = e.pointerId;
    paint(live.current);
  };
  const move = (e) => {
    if (live.current?.id !== e.pointerId) return;
    const p = at(e);
    const q = live.current[live.current.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 3) return;
    live.current.push(p);
    paint(live.current);
  };
  const up = (e) => {
    if (live.current?.id !== e.pointerId) return;
    const line = [...live.current];
    live.current = null;
    setForm((f) => ({ ...f, lines: [...f.lines, line] }));
  };
  const open = tasks.filter((t) => t.status !== 'done');
  const done = tasks.filter((t) => t.status === 'done');
  return (
    <div className="rb-form">
      {picture && (
        <div className="rb-draw">
          <canvas ref={pic} width={W} height={H} aria-hidden="true" />
          <canvas ref={ink} width={W} height={H} className="rb-ink" role="img" aria-label="A picture of this piece you can draw on. Drawing is optional." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
          {!lines.length && <p>Draw on it if that helps</p>}
          {lines.length > 0 && (
            <div className="rb-draw-btns">
              <button type="button" className="rb-btn" onClick={() => setForm((f) => ({ ...f, lines: f.lines.slice(0, -1) }))}>
                <Icon name="rotateCcw" size={18} /> Undo
              </button>
              <button type="button" className="rb-btn" onClick={() => setForm((f) => ({ ...f, lines: [] }))}>
                Clear
              </button>
            </div>
          )}
        </div>
      )}
      <div className="rb-form-2">
        <label className="rb-say">
          <span>What should change?</span>
          <AutoTextarea className="input" value={form.text} maxLength={1000} maxHeight={200} placeholder="Like: make this wheel wider so it grabs better" onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))} />
        </label>
        {!form.linking ? (
          <button type="button" className="rb-link" onClick={() => setForm((f) => ({ ...f, linking: true }))}>
            <Icon name="link" size={18} /> Link a task or a part
          </button>
        ) : (
          <div className="rb-links">
            <label>
              <span>Task</span>
              <select className="input" value={form.taskId} onChange={(e) => setForm((f) => ({ ...f, taskId: e.target.value }))}>
                <option value="">None</option>
                {open.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
                {done.length > 0 && (
                  <optgroup label="Done">
                    {done.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label>
              <span>Part</span>
              <select className="input" value={form.partId} onChange={(e) => setForm((f) => ({ ...f, partId: e.target.value }))}>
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
      </div>
    </div>
  );
}
export { photoOf };
