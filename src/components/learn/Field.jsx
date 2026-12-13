// The BIOBUZZ field from above, red side on the left (inches, 144 x 144;
// functions/shared/autoPath.js). Learn's auto planner and Scout's auto
// mapping draw on it.
import { AUTO } from '../../../functions/shared/autoPath.js';

const F = AUTO.field;
const rect = (r) => ({ x: r.x0, y: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0 });

// plain: no shading on the other side and no LAUNCH box (those belong to
// the Learn game); Scout draws real robots on either side.
export function Field({ children, svgRef, onDown, onMove, onUp, plain = false, label = 'BIOBUZZ field, red side on the left', className = '' }) {
  const tiles = [];
  for (let i = 1; i < 6; i++) tiles.push(<path key={`v${i}`} d={`M${i * 24} 0V${F}`} />, <path key={`h${i}`} d={`M0 ${i * 24}H${F}`} />);
  return (
    <svg
      ref={svgRef}
      className={`lq-field${className ? ` ${className}` : ''}`}
      viewBox={`-6 -6 ${F + 12} ${F + 12}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      role="img"
      aria-label={label}
    >
      <rect x={-6} y={-6} width={F + 12} height={F + 12} rx={4} className="lq-f-wall" />
      <rect x={0} y={0} width={F} height={F} className="lq-f-tiles" />
      <g className="lq-f-seams">{tiles}</g>
      {/* ALLIANCE walls */}
      <rect x={-6} y={24} width={4} height={96} className="lq-f-red" />
      <rect x={F + 2} y={24} width={4} height={96} className="lq-f-blue" />
      {/* the other side during AUTO (G402) */}
      {!plain && <rect x={72} y={0} width={72} height={F} className="lq-f-theirs" />}
      <path d={`M72 0V${F}`} className="lq-f-mid" />
      {/* LOADING ZONES and GARDENS */}
      <rect {...rect(AUTO.loadingZone)} className="lq-f-lz red" />
      <rect x={F - 11} y={96} width={11} height={23} className="lq-f-lz blue" />
      <rect x={0} y={F - 2} width={23} height={2} className="lq-f-garden red" />
      <rect x={F - 23} y={0} width={23} height={2} className="lq-f-garden blue" />
      {/* where this game launches from */}
      {!plain && <rect {...rect(AUTO.launch)} rx={3} className="lq-f-launch" />}
      {!plain && (
        <text x={(AUTO.launch.x0 + AUTO.launch.x1) / 2} y={AUTO.launch.y0 + 7} textAnchor="middle" className="lq-f-label">
          LAUNCH
        </text>
      )}
      {/* the HIVE structure: frame, red and blue HIVES (two CELLS each) */}
      <rect {...rect(AUTO.frame)} rx={2} className="lq-f-frame" />
      <rect x={50} y={52} width={20} height={14} rx={2} className="lq-f-cell red" />
      <rect x={50} y={78} width={20} height={14} rx={2} className="lq-f-cell red up" />
      <rect x={74} y={52} width={20} height={14} rx={2} className="lq-f-cell blue up" />
      <rect x={74} y={78} width={20} height={14} rx={2} className="lq-f-cell blue" />
      <text x={72} y={74} textAnchor="middle" className="lq-f-label dark">
        HIVES
      </text>
      {/* FLOWERS (two are the other side's) */}
      {[...AUTO.stations.filter((s) => s.id.startsWith('flower')), { id: 'fb1', x: 141, y: 48 }, { id: 'fb2', x: 96, y: 141 }].map((s) => (
        <g key={s.id} transform={`translate(${s.x} ${s.y})`}>
          <circle r={4.5} className="lq-f-flower" />
          <circle r={1.6} className="lq-f-flower-in" />
        </g>
      ))}
      {children}
    </svg>
  );
}

