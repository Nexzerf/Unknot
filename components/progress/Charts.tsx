"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { DayValue } from "@/lib/progress/aggregate";
import { dayLabel, weekdayLabel } from "@/lib/utils/time";
import { useWidth } from "./useWidth";

const HEIGHT = 196;
const PAD = { top: 18, right: 34, bottom: 26, left: 8 };

interface ChartProps {
  title: string;
  series: readonly DayValue[];
  unit: string;
}

interface Hover {
  index: number | null;
  onPointerMove: (event: PointerEvent<SVGSVGElement>) => void;
  onPointerLeave: () => void;
  onKeyDown: (event: KeyboardEvent<SVGSVGElement>) => void;
  onBlur: () => void;
}

/** Crosshair by pointer or arrow keys, snapping to the nearest selectable day. */
function useHover(xs: readonly number[], selectable: readonly number[]): Hover {
  const [index, setIndex] = useState<number | null>(null);
  return {
    index: index !== null && selectable.includes(index) ? index : null,
    onPointerMove: (event) => {
      if (selectable.length === 0) return;
      const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
      setIndex(
        selectable.reduce((best, i) => (Math.abs(xs[i] - x) < Math.abs(xs[best] - x) ? i : best)),
      );
    },
    onPointerLeave: () => setIndex(null),
    onKeyDown: (event) => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (step === 0 || selectable.length === 0) return;
      event.preventDefault();
      setIndex((current) => {
        const at = current === null ? -1 : selectable.indexOf(current);
        if (at === -1) return step === 1 ? selectable[0] : selectable[selectable.length - 1];
        return selectable[Math.min(Math.max(at + step, 0), selectable.length - 1)];
      });
    },
    onBlur: () => setIndex(null),
  };
}

function Tooltip({ x, width, item, unit }: { x: number; width: number; item: DayValue; unit: string }) {
  return (
    <div
      className="glass pointer-events-none absolute -top-9 z-10 -translate-x-1/2 rounded-2xl px-3.5 py-1.5 text-center whitespace-nowrap"
      style={{ left: Math.min(Math.max(x, 52), Math.max(width - 52, 52)) }}
    >
      <p className="tabular leading-snug font-semibold">
        {item.value}
        {unit}
      </p>
      <p className="tabular text-[0.8rem] leading-snug text-ink-2">{dayLabel(item.day)}</p>
    </div>
  );
}

function XLabels({ series, xs }: { series: readonly DayValue[]; xs: readonly number[] }) {
  const weekly = series.length <= 7;
  const every = weekly ? 1 : Math.ceil(series.length / 5);
  return series.map((item, index) => {
    const fromEnd = series.length - 1 - index;
    if (fromEnd % every !== 0) return null;
    return (
      <text
        key={item.day}
        x={xs[index]}
        y={HEIGHT - 6}
        textAnchor="middle"
        className="tabular fill-ink-2 text-[12px]"
      >
        {weekly ? weekdayLabel(item.day) : dayLabel(item.day)}
      </text>
    );
  });
}

function GridLine({ y, width, label }: { y: number; width: number; label: string }) {
  return (
    <g>
      <line x1={PAD.left} x2={width - PAD.right} y1={y} y2={y} stroke="var(--hairline)" />
      <text x={width - PAD.right + 8} y={y + 4} className="tabular fill-ink-2 text-[12px]">
        {label}
      </text>
    </g>
  );
}

/** Daily score from 0 to 100. The line bridges days without data instead of dropping to zero. */
export function TrendChart({ title, series, unit }: ChartProps) {
  const [ref, width] = useWidth();
  const plot = { w: Math.max(width - PAD.left - PAD.right, 0), h: HEIGHT - PAD.top - PAD.bottom };
  const inset = 10;
  const xs = series.map(
    (_, index) =>
      PAD.left + inset + (index / Math.max(series.length - 1, 1)) * Math.max(plot.w - inset * 2, 0),
  );
  const yOf = (value: number) => PAD.top + (1 - value / 100) * plot.h;
  const known = series.flatMap((item, index) => (item.value === null ? [] : [index]));
  const hover = useHover(xs, known);

  const line = known
    .map((index, order) => `${order === 0 ? "M" : "L"}${xs[index]} ${yOf(series[index].value ?? 0)}`)
    .join("");
  const last = known.at(-1);
  const marked = hover.index ?? last;

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`${title} ${known.map((i) => `${dayLabel(series[i].day)} ${series[i].value}${unit}`).join(", ")}`}
          className="block touch-pan-y rounded-xl"
          onPointerMove={hover.onPointerMove}
          onPointerLeave={hover.onPointerLeave}
          onKeyDown={hover.onKeyDown}
          onBlur={hover.onBlur}
        >
          {[0, 50, 100].map((value) => (
            <GridLine key={value} y={yOf(value)} width={width} label={String(value)} />
          ))}
          <XLabels series={series} xs={xs} />
          {hover.index !== null && (
            <line
              x1={xs[hover.index]}
              x2={xs[hover.index]}
              y1={PAD.top}
              y2={PAD.top + plot.h}
              stroke="var(--ink-3)"
            />
          )}
          {known.length > 1 && (
            <>
              <path
                d={`${line}L${xs[known[known.length - 1]]} ${yOf(0)}L${xs[known[0]]} ${yOf(0)}Z`}
                fill="var(--ink)"
                opacity="0.06"
              />
              <path
                d={line}
                fill="none"
                stroke="var(--ink)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}
          {marked !== undefined && (
            <circle
              cx={xs[marked]}
              cy={yOf(series[marked].value ?? 0)}
              r="5"
              fill="var(--ink)"
              stroke="var(--canvas)"
              strokeWidth="2"
            />
          )}
        </svg>
      )}
      {hover.index !== null && (
        <Tooltip x={xs[hover.index]} width={width} item={series[hover.index]} unit={unit} />
      )}
    </div>
  );
}

function niceMax(value: number): number {
  return [5, 10, 20, 30, 60, 120, 240].find((step) => value <= step) ?? Math.ceil(value / 60) * 60;
}

/** Practice minutes per day. */
export function BarChart({ title, series, unit }: ChartProps) {
  const [ref, width] = useWidth();
  const plot = { w: Math.max(width - PAD.left - PAD.right, 0), h: HEIGHT - PAD.top - PAD.bottom };
  const band = plot.w / series.length;
  const barWidth = Math.min(24, Math.max(band - 2, 2), band * 0.62 + 2);
  const xs = series.map((_, index) => PAD.left + band * (index + 0.5));
  const max = niceMax(Math.max(...series.map((item) => item.value ?? 0)));
  const yOf = (value: number) => PAD.top + (1 - value / max) * plot.h;
  const known = series.flatMap((item, index) => (item.value ? [index] : []));
  const hover = useHover(xs, known);

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`${title} ${known.map((i) => `${dayLabel(series[i].day)} ${series[i].value}${unit}`).join(", ")}`}
          className="block touch-pan-y rounded-xl"
          onPointerMove={hover.onPointerMove}
          onPointerLeave={hover.onPointerLeave}
          onKeyDown={hover.onKeyDown}
          onBlur={hover.onBlur}
        >
          {[0, max / 2, max].map((value) => (
            <GridLine key={value} y={yOf(value)} width={width} label={String(value)} />
          ))}
          <XLabels series={series} xs={xs} />
          {known.map((index) => {
            const top = yOf(series[index].value ?? 0);
            const height = Math.max(PAD.top + plot.h - top, 2);
            const radius = Math.min(4, barWidth / 2, height);
            const left = xs[index] - barWidth / 2;
            const bottom = PAD.top + plot.h;
            return (
              <path
                key={series[index].day}
                d={`M${left} ${bottom}V${bottom - height + radius}q0 ${-radius} ${radius} ${-radius}h${barWidth - radius * 2}q${radius} 0 ${radius} ${radius}V${bottom}Z`}
                fill="var(--ink)"
                opacity={hover.index === null || hover.index === index ? 1 : 0.35}
                className="transition-opacity"
              />
            );
          })}
        </svg>
      )}
      {hover.index !== null && (
        <Tooltip x={xs[hover.index]} width={width} item={series[hover.index]} unit={unit} />
      )}
    </div>
  );
}
