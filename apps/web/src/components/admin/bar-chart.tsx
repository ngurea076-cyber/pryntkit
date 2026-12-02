"use client";

import { useId, useState } from "react";

/** Validated single-series colour (brand royal blue). */
const SERIES = "#0b4fd9";
const GRID = "#e6ecf5";
const INK_MUTED = "#6b7280";

/** Value formats (a plain string, because server components can't pass functions to client components). */
export type ChartUnit = "kes" | "count";
const FORMATS: Record<ChartUnit, (v: number) => string> = {
  kes: (v) => `KSh ${Math.round(v).toLocaleString("en-KE")}`,
  count: (v) => Math.round(v).toLocaleString("en-KE"),
};

export interface BarDatum {
  label: string;
  value: number;
}

function niceMax(max: number): number {
  if (max <= 0) return 1;
  // Round up to 1, 2, 2.5, 5 or 10 × a power of ten so axis ticks are readable.
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * pow >= max) ?? 10;
  return step * pow;
}

/**
 * Single-series column chart: thin bars with 4px rounded tops anchored to one baseline,
 * hairline grid, sparse axis labels, hover/focus tooltip on every bar, and a table view.
 */
export function BarChart({
  title,
  data,
  unit,
  height = 180,
}: {
  title: string;
  data: BarDatum[];
  unit: ChartUnit;
  height?: number;
}) {
  const format = FORMATS[unit];
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const width = 640;
  const pad = { top: 12, right: 8, bottom: 22, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const slot = plotW / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(24, slot - 2)); // ≤24px, 2px surface gap between neighbours
  // Distinct, readable tick labels (duplicates appear when the range is tiny).
  const ticks = [0, max / 2, max].filter((t, i, all) => all.findIndex((u) => format(u) === format(t)) === i);
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));
  const total = data.reduce((s, d) => s + d.value, 0);
  const activeDatum = active !== null ? data[active] : null;

  return (
    <figure className="grid gap-2 rounded-md border p-4" aria-labelledby={`${id}-t`}>
      <div className="flex items-baseline justify-between gap-2">
        <figcaption id={`${id}-t`} className="text-sm font-medium">
          {title}
        </figcaption>
        <span className="text-sm tabular-nums text-muted-foreground">Total {format(total)}</span>
      </div>

      {total === 0 ? (
        <p className="flex h-40 items-center justify-center rounded bg-surface text-sm text-muted-foreground">No data in this period</p>
      ) : showTable ? (
        <div className="max-h-56 overflow-y-auto text-sm">
          <table className="w-full">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1 font-normal">Date</th>
                <th className="py-1 text-right font-normal">{title}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.label} className="border-t">
                  <td className="py-1">{d.label}</td>
                  <td className="py-1 text-right tabular-nums">{format(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`${title} by day`}>
            {ticks.map((t) => {
              const y = pad.top + plotH - (t / max) * plotH;
              return (
                <g key={t}>
                  <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke={GRID} strokeWidth={1} />
                  <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize={11} fill={INK_MUTED}>
                    {format(t)}
                  </text>
                </g>
              );
            })}
            {data.map((d, i) => {
              const h = (d.value / max) * plotH;
              const x = pad.left + i * slot + (slot - barW) / 2;
              const y = pad.top + plotH - h;
              const r = Math.min(4, barW / 2, h);
              // Rounded data-end (top), square at the baseline.
              const path =
                h <= 0
                  ? ""
                  : `M${x},${pad.top + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${pad.top + plotH} Z`;
              return (
                <g key={d.label}>
                  {path && <path d={path} fill={SERIES} opacity={active === null || active === i ? 1 : 0.45} />}
                  {/* Hit target: the whole column slot, larger than the mark. */}
                  <rect
                    x={pad.left + i * slot}
                    y={pad.top}
                    width={slot}
                    height={plotH}
                    fill="transparent"
                    tabIndex={0}
                    aria-label={`${d.label}: ${format(d.value)}`}
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className="outline-none"
                  />
                  {i % labelEvery === 0 && (
                    <text x={pad.left + i * slot + slot / 2} y={height - 6} textAnchor="middle" fontSize={11} fill={INK_MUTED}>
                      {d.label.slice(5)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          {activeDatum && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 rounded-md border bg-popover px-3 py-2 text-xs shadow-md"
              style={{ left: `${Math.min(80, Math.max(0, ((pad.left + active! * slot) / width) * 100 - 5))}%` }}
            >
              <div className="text-muted-foreground">{activeDatum.label}</div>
              <div className="font-medium tabular-nums">{format(activeDatum.value)}</div>
            </div>
          )}
        </div>
      )}
      {total > 0 && <button type="button" onClick={() => setShowTable((s) => !s)} className="justify-self-end text-xs text-muted-foreground underline underline-offset-4">
        {showTable ? "Show chart" : "Show table"}
      </button>}
    </figure>
  );
}

/** Horizontal share bars for breakdown tables (single hue, value in text ink). */
export function ShareBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="h-2 w-full rounded-sm bg-secondary" aria-hidden>
      <div className="h-2 rounded-sm" style={{ width: `${pct}%`, backgroundColor: SERIES }} />
    </div>
  );
}
