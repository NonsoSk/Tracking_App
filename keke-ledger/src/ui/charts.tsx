import { formatDayMonth, formatMonthShort } from '../domain/dates';
import type { Week } from '../domain/ledger';
import { nairaShort } from '../domain/money';
import type { ISODate } from '../domain/types';

/** A ring that fills as the investment is paid back. Passes 100% once in profit. */
export function ProgressRing({ value, size = 112 }: { value: number; size?: number }) {
  const stroke = 12;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const shown = Math.max(0, Math.min(1, value));
  const pct = Math.round(Math.max(0, value) * 100);
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${pct}% paid back`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--mute-soft)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={value >= 1 ? 'var(--good)' : 'var(--keke)'}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${c * shown} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dasharray 600ms ease' }}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.24} fill="var(--ink)">
        {pct}%
      </text>
    </svg>
  );
}

/** The last 12 weeks as coloured blocks. */
export function WeekStrip({ weeks, onPick }: { weeks: Week[]; onPick?: (w: Week) => void }) {
  const last = weeks.slice(-12);
  const pad = 12 - last.length;
  return (
    <div>
      <div className="week-strip">
        {Array.from({ length: pad }, (_, i) => (
          <span key={`pad${i}`} />
        ))}
        {last.map((w) => (
          <button
            key={w.due}
            className={`${w.status}${w.late ? ' late' : ''}`}
            title={`${formatDayMonth(w.due)}: ${w.status}`}
            aria-label={`Week due ${formatDayMonth(w.due)}, ${w.status}`}
            onClick={() => onPick?.(w)}
          />
        ))}
      </div>
      <div className="week-strip-labels" aria-hidden="true">
        {Array.from({ length: pad }, (_, i) => (
          <span key={`padl${i}`} />
        ))}
        {last.map((w, i) => {
          const prev = last[i - 1];
          const newMonth = !prev || prev.due.slice(5, 7) !== w.due.slice(5, 7);
          return <span key={w.due}>{newMonth ? formatMonthShort(w.due) : ''}</span>;
        })}
      </div>
    </div>
  );
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * pow;
}

/** Weekly net (income minus spending) as bars. */
export function WeeklyBars({ points }: { points: { due: ISODate; net: number }[] }) {
  const data = points.slice(-12);
  const W = 320;
  const H = 150;
  const left = 34;
  const top = 10;
  const bottom = 22;
  const plotH = H - top - bottom;
  const maxV = niceMax(Math.max(0, ...data.map((d) => d.net)));
  const minV = Math.min(0, ...data.map((d) => d.net));
  const lo = minV < 0 ? -niceMax(-minV) : 0;
  const y = (v: number) => top + ((maxV - v) / (maxV - lo)) * plotH;
  const slot = (W - left) / Math.max(1, data.length);
  const bw = Math.min(18, slot * 0.6);
  const ticks = lo < 0 ? [maxV, 0, lo] : [maxV, maxV / 2, 0];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money kept each week, last 12 weeks">
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={left} x2={W} y1={y(t)} y2={y(t)} />
          <text className="axis" x={left - 6} y={y(t)} textAnchor="end" dominantBaseline="central">
            {nairaShort(t)}
          </text>
        </g>
      ))}
      {data.map((d, i) => {
        const x = left + i * slot + (slot - bw) / 2;
        const y0 = y(0);
        const y1 = y(d.net);
        const h = Math.max(2, Math.abs(y1 - y0));
        const cls = d.net > 0 ? 'bar-pos' : d.net < 0 ? 'bar-neg' : 'bar-zero';
        return (
          <g key={d.due}>
            <rect className={cls} x={x} y={d.net >= 0 ? y0 - h : y0} width={bw} height={h} rx={4}>
              <title>
                {formatDayMonth(d.due)}: {nairaShort(d.net)}
              </title>
            </rect>
            {(i === 0 || i === data.length - 1 || i % 3 === 0) && (
              <text className="axis" x={x + bw / 2} y={H - 6} textAnchor="middle">
                {formatDayMonth(d.due)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Running total of money kept against the cost of the keke. */
export function PaybackChart({
  points,
  target,
}: {
  points: { due: ISODate; cumulative: number }[];
  target: number;
}) {
  const W = 320;
  const H = 170;
  const left = 40;
  const top = 12;
  const bottom = 22;
  const right = 6;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  if (points.length < 2) return null;
  const maxV = niceMax(Math.max(target, ...points.map((p) => p.cumulative)));
  const minV = Math.min(0, ...points.map((p) => p.cumulative));
  const y = (v: number) => top + ((maxV - v) / (maxV - minV)) * plotH;
  const x = (i: number) => left + (i / (points.length - 1)) * plotW;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.cumulative).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)} ${y(Math.max(0, minV))} L${left} ${y(Math.max(0, minV))} Z`;
  const last = points[points.length - 1];
  const labelIdx = [0, Math.floor((points.length - 1) / 2), points.length - 1];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money kept so far against what the keke cost">
      {[maxV, maxV / 2, 0].map((t) => (
        <g key={t}>
          <line className="grid" x1={left} x2={W - right} y1={y(t)} y2={y(t)} />
          <text className="axis" x={left - 6} y={y(t)} textAnchor="end" dominantBaseline="central">
            {nairaShort(t)}
          </text>
        </g>
      ))}
      {target > 0 && (
        <g>
          <line className="target" x1={left} x2={W - right} y1={y(target)} y2={y(target)} />
          <text className="target-label" x={left + 4} y={y(target) - 5}>
            Cost of keke {nairaShort(target)}
          </text>
        </g>
      )}
      <path className="area" d={area} />
      <path className="line" d={line} />
      <circle className="dot" cx={x(points.length - 1)} cy={y(last.cumulative)} r={5} />
      {labelIdx.map((i) => (
        <text key={i} className="axis" x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}>
          {formatDayMonth(points[i].due)}
        </text>
      ))}
    </svg>
  );
}
