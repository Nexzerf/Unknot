"use client";

import { AnimatePresence, motion } from "motion/react";
import { useId } from "react";
import type { PainZone } from "@/lib/biomechanics/routine";

export type BodyView = "back" | "front";

interface BodyFigureProps {
  view: BodyView;
  /** 0..1 highlight strength for a zone. */
  intensity: (zone: PainZone) => number;
  onToggle?: (zone: PainZone) => void;
  className?: string;
}

const HEAD =
  "M180 14c24 0 37 18 37 42 0 12-3 23-8 32-6 11-17 20-29 20s-23-9-29-20c-5-9-8-20-8-32 0-24 13-42 37-42Z";

const TORSO =
  "M159 88c1 18-1 30-13 38-20 12-46 17-69 27-27 12-38 34-41 66-3 36-8 96-10 181h37c3-50 10-98 23-142 3 46 8 96 9 142h170c1-46 6-96 9-142 13 44 20 92 23 142h37c-2-85-7-145-10-181-3-32-14-54-41-66-23-10-49-15-69-27-12-8-14-20-13-38-6 8-13 12-21 12s-15-4-21-12Z";

interface ZoneShape {
  zone: PainZone;
  path: string;
  dot: [number, number];
}

const NECK = "M161 76c0 20 0 34-7 44 6 7 16 9 26 9s20-2 26-9c-7-10-7-24-7-44-5 7-12 10-19 10s-14-3-19-10Z";
const TRAP_VIEWER_LEFT =
  "M149 126c-20 13-45 18-68 28-12 6-14 15-4 18 13 3 27-2 40-5 17-4 32-6 43-9 4-10 0-26-11-32Z";
const TRAP_VIEWER_RIGHT =
  "M211 126c20 13 45 18 68 28 12 6 14 15 4 18-13 3-27-2-40-5-17-4-32-6-43-9-4-10 0-26 11-32Z";
const GROOVE_VIEWER_LEFT =
  "M143 176c12-5 27-2 29 11 2 22 2 46-1 66-2 15-17 20-26 8-10-15-14-37-14-56 0-13 4-25 12-29Z";
const GROOVE_VIEWER_RIGHT =
  "M217 176c-12-5-27-2-29 11-2 22-2 46 1 66 2 15 17 20 26 8 10-15 14-37 14-56 0-13-4-25-12-29Z";
const CHEST =
  "M180 184c-8-12-32-17-58-13-22 4-32 20-30 41 2 22 18 36 42 37 21 0 38-9 46-23 8 14 25 23 46 23 24-1 40-15 42-37 2-21-8-37-30-41-26-4-50 1-58 13Z";

/** From behind, the viewer's left is the person's left. From the front it is the other way round. */
const ZONES: Record<BodyView, ZoneShape[]> = {
  back: [
    { zone: "trap-left", path: TRAP_VIEWER_LEFT, dot: [118, 152] },
    { zone: "trap-right", path: TRAP_VIEWER_RIGHT, dot: [242, 152] },
    { zone: "neck", path: NECK, dot: [180, 106] },
    { zone: "scapula-left", path: GROOVE_VIEWER_LEFT, dot: [153, 218] },
    { zone: "scapula-right", path: GROOVE_VIEWER_RIGHT, dot: [207, 218] },
  ],
  front: [
    { zone: "trap-right", path: TRAP_VIEWER_LEFT, dot: [118, 150] },
    { zone: "trap-left", path: TRAP_VIEWER_RIGHT, dot: [242, 150] },
    { zone: "chest", path: CHEST, dot: [180, 206] },
  ],
};

const DETAIL: Record<BodyView, string[]> = {
  back: [
    "M180 138v250",
    // Shoulder blades.
    "M100 184c16-8 38-10 50-3 4 24-3 58-17 86-14-20-27-50-33-83Z",
    "M260 184c-16-8-38-10-50-3-4 24 3 58 17 86 14-20 27-50 33-83Z",
    "M140 330c12 10 26 14 40 14s28-4 40-14",
  ],
  front: [
    "M170 152c-22-4-48-2-74 10",
    "M190 152c22-4 48-2 74 10",
    "M180 176v212",
    "M96 232c20 20 62 22 84 2 22 20 64 18 84-2",
    "M172 148c4 6 12 6 16 0",
  ],
};

/** Upper-body figure with tense zones. Interactive when `onToggle` is given. */
export function BodyFigure({ view, intensity, onToggle, className = "" }: BodyFigureProps) {
  const id = useId();
  const sides = view === "back" ? ["ซ้าย", "ขวา"] : ["ขวา", "ซ้าย"];

  return (
    <div className={className} aria-hidden="true">
      <AnimatePresence mode="wait" initial={false}>
        <motion.svg
          key={view}
          viewBox="0 0 360 400"
          className="block h-auto w-full overflow-visible"
          initial={{ opacity: 0, scaleX: 0.9 }}
          animate={{ opacity: 1, scaleX: 1 }}
          exit={{ opacity: 0, scaleX: 0.9 }}
          transition={{ duration: 0.16 }}
        >
          <defs>
            <linearGradient id={`${id}-skin`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--body-from)" />
              <stop offset="1" stopColor="var(--body-to)" />
            </linearGradient>
            <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0.62" stopColor="#fff" />
              <stop offset="0.98" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="360" height="400">
              <rect width="360" height="400" fill={`url(#${id}-fade)`} />
            </mask>
            <clipPath id={`${id}-body`}>
              <path d={TORSO} />
              <path d={HEAD} />
            </clipPath>
            <radialGradient id={`${id}-glow`}>
              <stop offset="0" stopColor="var(--warn)" stopOpacity="0.95" />
              <stop offset="0.55" stopColor="var(--warn)" stopOpacity="0.5" />
              <stop offset="1" stopColor="var(--warn)" stopOpacity="0" />
            </radialGradient>
          </defs>

          <g mask={`url(#${id}-mask)`}>
            <g fill={`url(#${id}-skin)`} stroke="var(--body-line)" strokeWidth="1.2">
              <path d={TORSO} />
              <path d={HEAD} />
            </g>
            <g fill="none" stroke="var(--body-line)" strokeWidth="1.2" strokeLinecap="round">
              {DETAIL[view].map((path) => (
                <path key={path} d={path} />
              ))}
            </g>
          </g>

          <g clipPath={`url(#${id}-body)`}>
            {ZONES[view].map(({ zone, path, dot }) => {
              const strength = intensity(zone);
              const radius = zone === "chest" ? 104 : zone.startsWith("trap") ? 58 : 52;
              return (
                <g key={zone}>
                  <motion.g
                    initial={false}
                    animate={{ opacity: strength, scale: strength > 0 ? 1 : 0.72 }}
                    style={{ transformOrigin: `${dot[0]}px ${dot[1]}px` }}
                  >
                    <path d={path} fill="var(--warn)" opacity="0.22" />
                    <ellipse
                      cx={dot[0]}
                      cy={dot[1]}
                      rx={radius}
                      ry={zone === "chest" ? 52 : radius * 0.82}
                      fill={`url(#${id}-glow)`}
                    />
                  </motion.g>
                </g>
              );
            })}
          </g>

          {onToggle &&
            ZONES[view].map(({ zone, path, dot }) => {
              const active = intensity(zone) > 0;
              return (
                <g key={zone} onClick={() => onToggle(zone)} className="group cursor-pointer">
                  <path d={path} fill="transparent" stroke="transparent" strokeWidth="16" />
                  <circle
                    cx={dot[0]}
                    cy={dot[1]}
                    r={active ? 5 : 4}
                    strokeWidth="1.5"
                    className={`transition-all duration-200 ${active ? "fill-white stroke-white" : "fill-transparent stroke-ink-3 group-hover:stroke-ink"}`}
                  />
                </g>
              );
            })}

          {onToggle && <g fill="var(--ink-2)" fontSize="13" textAnchor="middle">
            <text x="16" y="176">
              {sides[0]}
            </text>
            <text x="344" y="176">
              {sides[1]}
            </text>
          </g>}
        </motion.svg>
      </AnimatePresence>
    </div>
  );
}
