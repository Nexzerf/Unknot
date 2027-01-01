import {
  EXERCISES,
  EXERCISE_IDS,
  type ExerciseId,
  type ExercisePrescription,
  type ExerciseSide,
} from "./exercises";
import { clamp } from "./vector";

export const PAIN_ZONES = [
  "neck",
  "trap-left",
  "trap-right",
  "scapula-left",
  "scapula-right",
  "chest",
] as const;
export type PainZone = (typeof PAIN_ZONES)[number];

export const isPainZone = (value: unknown): value is PainZone =>
  typeof value === "string" && (PAIN_ZONES as readonly string[]).includes(value);

export const ROUTINE_MIN_SECONDS = 180;
export const ROUTINE_MAX_SECONDS = 300;
/** Getting into position before the first repetition, and between repetitions. */
const SETUP_SECONDS = 10;
const TRANSITION_SECONDS = 2;
const MAX_REPS: Record<ExerciseId, number> = {
  "chin-tuck": 12,
  "levator-stretch": 8,
  "w-retraction": 15,
  "chest-opener": 5,
};

export function exerciseSeconds({ exerciseId, reps }: ExercisePrescription): number {
  const { holdSeconds, restSeconds } = EXERCISES[exerciseId];
  return (
    SETUP_SECONDS + reps * (holdSeconds + TRANSITION_SECONDS) + Math.max(0, reps - 1) * restSeconds
  );
}

export const routineSeconds = (routine: readonly ExercisePrescription[]): number =>
  routine.reduce((sum, step) => sum + exerciseSeconds(step), 0);

/**
 * Upper Crossed Syndrome pairing: every tight muscle that gets released is followed by the weak
 * stabiliser that should be holding that position instead.
 *   tight: levator scapulae / upper trapezius, pectorals
 *   weak:  deep neck flexors, lower trapezius / rhomboids
 */
const ZONE_PAIRS: Record<PainZone, { stretch: ExerciseId; activate: ExerciseId }> = {
  neck: { stretch: "levator-stretch", activate: "chin-tuck" },
  "trap-left": { stretch: "levator-stretch", activate: "w-retraction" },
  "trap-right": { stretch: "levator-stretch", activate: "w-retraction" },
  "scapula-left": { stretch: "levator-stretch", activate: "w-retraction" },
  "scapula-right": { stretch: "levator-stretch", activate: "w-retraction" },
  chest: { stretch: "chest-opener", activate: "w-retraction" },
};

/** Release first, then activate: proximal neck control before scapular loading. */
const ORDER: readonly ExerciseId[] = [
  "levator-stretch",
  "chest-opener",
  "chin-tuck",
  "w-retraction",
];

function levatorSide(zones: readonly PainZone[]): ExerciseSide {
  const left = zones.includes("trap-left") || zones.includes("scapula-left");
  const right = zones.includes("trap-right") || zones.includes("scapula-right");
  if (left && !right && !zones.includes("neck")) return "left";
  if (right && !left && !zones.includes("neck")) return "right";
  return "both";
}

/** Builds a 3-5 minute routine for the selected zones. No zones gives the full balanced set. */
export function buildRoutine(zones: readonly PainZone[]): ExercisePrescription[] {
  const ids = new Set<ExerciseId>();
  if (zones.length === 0) {
    EXERCISE_IDS.forEach((id) => ids.add(id));
  } else {
    for (const zone of zones) {
      ids.add(ZONE_PAIRS[zone].stretch);
      ids.add(ZONE_PAIRS[zone].activate);
    }
    // Scapular pain with rounded shoulders rarely settles while the chest stays short.
    if (zones.some((zone) => zone.startsWith("scapula"))) ids.add("chest-opener");
  }

  const side = levatorSide(zones);
  const routine = ORDER.filter((id) => ids.has(id)).map((exerciseId): ExercisePrescription => {
    const sided = EXERCISES[exerciseId].sided;
    const stepSide: ExerciseSide = sided ? side : "both";
    const reps =
      sided && stepSide !== "both"
        ? Math.ceil(EXERCISES[exerciseId].defaultReps * 0.75)
        : EXERCISES[exerciseId].defaultReps;
    return { exerciseId, reps, side: stepSide };
  });
  return fitDuration(routine);
}

/** Adds or removes repetitions, one exercise at a time, until the routine lasts 3-5 minutes. */
function fitDuration(routine: ExercisePrescription[]): ExercisePrescription[] {
  const steps = routine.map((step) => ({ ...step }));
  // Two-sided stretches change in pairs so both sides always get equal work.
  const stride = (step: ExercisePrescription) =>
    EXERCISES[step.exerciseId].sided && step.side === "both" ? 2 : 1;

  for (let guard = 0; guard < 60; guard += 1) {
    const total = routineSeconds(steps);
    if (total >= ROUTINE_MIN_SECONDS && total <= ROUTINE_MAX_SECONDS) break;
    const growing = total < ROUTINE_MIN_SECONDS;
    const candidates = steps.filter((step) =>
      growing
        ? step.reps + stride(step) <= MAX_REPS[step.exerciseId]
        : step.reps - stride(step) >= 2,
    );
    if (candidates.length === 0) break;
    const target = candidates.reduce((best, step) =>
      growing === exerciseSeconds(step) < exerciseSeconds(best) ? step : best,
    );
    target.reps += growing ? stride(target) : -stride(target);
  }
  return steps;
}

/** Two-minute reset offered by Posture Guardian: one release plus one activation. */
export const BREAK_ROUTINE: ExercisePrescription[] = [
  { exerciseId: "levator-stretch", reps: 2, side: "both" },
  { exerciseId: "w-retraction", reps: 6, side: "both" },
];

/** URL form, e.g. `levator-stretch.left.3,w-retraction.both.8`. */
export function serializeRoutine(routine: readonly ExercisePrescription[]): string {
  return routine.map((step) => `${step.exerciseId}.${step.side}.${step.reps}`).join(",");
}

export function parseRoutine(value: string | null | undefined): ExercisePrescription[] {
  if (!value) return [];
  return value
    .split(",")
    .slice(0, 8)
    .flatMap((part): ExercisePrescription[] => {
      const [id, side, reps] = part.split(".");
      const exerciseId = EXERCISE_IDS.find((known) => known === id);
      const parsedReps = Number.parseInt(reps ?? "", 10);
      if (!exerciseId || !Number.isFinite(parsedReps)) return [];
      const parsedSide: ExerciseSide =
        EXERCISES[exerciseId].sided && (side === "left" || side === "right") ? side : "both";
      return [
        { exerciseId, side: parsedSide, reps: clamp(parsedReps, 1, MAX_REPS[exerciseId]) },
      ];
    });
}
