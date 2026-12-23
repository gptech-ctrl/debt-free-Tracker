import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { addMonthsStart } from '@dft/core';
import { cx } from '../cx';
import { niceMax } from '../chart-math';
import { readableOn } from '../colors';
import styles from './Charts.module.css';

function useSize<T extends Element>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      setSize((s) =>
        s.w === Math.round(r.width) && s.h === Math.round(r.height)
          ? s
          : { w: Math.round(r.width), h: Math.round(r.height) },
      );
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export interface PayoffChartProps {
  /** Balance per month, index 0 = `start`. */
  plan: readonly number[];
  /** Comparison line (dashed), e.g. minimum payments only. */
  base?: readonly number[] | null;
  /** Draw the dashed line over the plan area instead of under it. */
  baseOnTop?: boolean;
  /** Label at the payoff point, e.g. "Debt-free Mar 2029". */
  endLabel?: string;
  /** Month of index 0. */
  start: Date;
  /** BCP-47 locale for month labels. */
  locale: string;
  /** Y-axis labels, e.g. core formatCompact. */
  formatAxis: (v: number) => string;
  label: string;
  height?: number;
}

/** Balance-over-time chart ported from the prototype: dashed baseline, filled plan line that draws in. */
export function PayoffChart({
  plan,
  base,
  baseOnTop,
  endLabel,
  start,
  locale,
  formatAxis,
  label,
  height = 260,
}: PayoffChartProps) {
  const [ref, { w: W, h: H }] = useSize<SVGSVGElement>();
  const line = useRef<SVGPolylineElement>(null);
  const [len, setLen] = useState<number | null>(null);

  let body: ReactNode = null;
  if (W && H && plan.length) {
    const narrow = W < 520;
    const L = narrow ? 46 : 58,
      R = narrow ? 10 : 18,
      T = 12,
      B = 26;
    const n = Math.max(plan.length, base?.length ?? 0, 2);
    const yMax = niceMax(Math.max(...plan, ...(base ?? [0])));
    const x = (i: number) => L + ((W - L - R) * i) / (n - 1);
    const y = (v: number) => T + (H - T - B) * (1 - v / yMax);
    const parts: ReactNode[] = [];
    for (let k = 0; k <= 4; k++) {
      if (narrow && k % 2) continue;
      const v = (yMax * k) / 4;
      parts.push(
        <g key={`y${k}`}>
          <line className={styles.grid} x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
          <text x={L - 8} y={y(v) + 4} textAnchor="end">
            {formatAxis(v)}
          </text>
        </g>,
      );
    }
    const yrs = (n - 1) / 12;
    const room = Math.max(2, Math.floor((W - L - R) / (narrow ? 58 : 72)));
    if (yrs >= 2) {
      const step = [1, 2, 5, 10, 20].find((s) => yrs / s <= room) ?? 25;
      for (let i = 1; i < n; i++) {
        const d = addMonthsStart(start, i);
        if (d.getMonth() === 0 && d.getFullYear() % step === 0)
          parts.push(
            <g key={`x${i}`}>
              <line className={styles.grid} x1={x(i)} x2={x(i)} y1={H - B} y2={H - B + 5} />
              <text x={x(i)} y={H - 6} textAnchor="middle">
                {d.getFullYear()}
              </text>
            </g>,
          );
      }
    } else {
      const fmt = new Intl.DateTimeFormat(locale, { month: 'short' });
      const step = Math.max(1, Math.ceil((n - 1) / room));
      for (let i = 0; i < n; i += step)
        parts.push(
          <text key={`m${i}`} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : 'middle'}>
            {fmt.format(addMonthsStart(start, i))}
          </text>,
        );
    }
    const baseLine = base ? (
      <polyline
        key="base"
        fill="none"
        stroke="var(--mute)"
        strokeWidth={2}
        strokeDasharray="5 5"
        points={base.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
      />
    ) : null;
    if (!baseOnTop) parts.push(baseLine);
    const pts = plan.map((v, i) => `${x(i)},${y(v)}`).join(' ');
    const last = plan.length - 1;
    parts.push(
      <polygon
        key="area"
        className={styles.area}
        fill="var(--blue-soft)"
        points={`${x(0)},${y(0)} ${pts} ${x(last)},${y(0)}`}
      />,
      <polyline
        key="plan"
        ref={line}
        className={cx(len != null && styles.draw)}
        style={len != null ? { ['--len' as string]: len } : undefined}
        fill="none"
        stroke="var(--blue)"
        strokeWidth={3}
        strokeLinejoin="round"
        points={pts}
      />,
    );
    if (baseOnTop) parts.push(baseLine);
    if (endLabel) {
      const ex = x(last),
        ey = y(0),
        right = ex > W - 120;
      parts.push(
        <circle
          key="endc"
          cx={ex}
          cy={ey}
          r={5}
          fill="var(--blue)"
          stroke="var(--bg)"
          strokeWidth={2}
        />,
        <text
          key="endl"
          className={styles.endl}
          x={right ? ex - 10 : ex + 10}
          y={ey - 12}
          textAnchor={right ? 'end' : 'start'}
        >
          {endLabel}
        </text>,
      );
    }
    body = parts;
  }

  // Measure the line once, on first draw, so it animates in only the first time.
  useLayoutEffect(() => {
    if (len == null && line.current?.getTotalLength) setLen(line.current.getTotalLength());
  }, [body, len]);

  return (
    <svg ref={ref} className={styles.chart} style={{ height }} role="img" aria-label={label}>
      {body}
    </svg>
  );
}

export function ChartLegend({
  items,
}: {
  items: readonly { label: ReactNode; dashed?: boolean }[];
}) {
  return (
    <div className={styles.legend}>
      {items.map((it, i) => (
        <span key={i}>
          <i className={it.dashed ? styles.dash : undefined} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

/** Vertical bars, e.g. monthly totals. */
export function VBars({
  bars,
  label,
  dense,
}: {
  /** Many bars (a month of days): less room between them. */
  dense?: boolean;
  bars: readonly {
    label: string;
    value: number;
    color?: string;
    title?: string;
    /** Drawn above the bar, e.g. a short amount. */
    display?: string;
  }[];
  label: string;
}) {
  const max = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  return (
    <div className={cx(styles.vbars, dense && styles.dense)} role="img" aria-label={label}>
      {bars.map((b, i) => (
        <div key={i} title={b.title}>
          {b.display && <span>{b.display}</span>}
          <i
            style={{
              height: `${(Math.max(0, b.value) / max) * 100}%`,
              // With text above and below, only the room between them is the bar's.
              ...(b.display && { height: `calc(${Math.max(0, b.value) / max} * (100% - 42px))` }),
              background: b.color ?? 'var(--blue)',
              ['--i' as string]: i,
            }}
          />
          <span>{b.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Horizontal bar rows: label · bar · value. */
export function HBars({
  rows,
}: {
  rows: readonly { label: ReactNode; value: number; display: ReactNode; color?: string }[];
}) {
  const max = Math.max(0, ...rows.map((r) => r.value)) || 1;
  return (
    <div>
      {rows.map((r, i) => (
        <div key={i} className={styles.brow}>
          <span className={styles.blabel}>{r.label}</span>
          <span>
            <i
              className={cx(styles.bbar, 'ui-grow')}
              style={{
                width: `${(Math.max(0, r.value) / max) * 100}%`,
                background: r.color ?? 'var(--blue)',
              }}
            />
          </span>
          <b className="num">{r.display}</b>
        </div>
      ))}
    </div>
  );
}

/** One stacked bar split into coloured parts (e.g. 50/30/20 buckets). */
export function SplitBar({
  parts,
  label,
}: {
  parts: readonly { value: number; color: string; text?: string }[];
  label: string;
}) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0) || 1;
  return (
    <div className={styles.sbar} role="img" aria-label={label}>
      {parts
        .filter((p) => p.value > 0)
        .map((p, i) => (
          <i
            key={i}
            className="ui-grow"
            style={{ flex: p.value, background: p.color, color: readableOn(p.color) }}
          >
            {/* Too narrow to read on a phone; the aria-label and legend still carry it. */}
            {p.value / total >= 0.08 ? p.text : null}
          </i>
        ))}
    </div>
  );
}
