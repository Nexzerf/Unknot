"use client";

import { AnimatePresence, motion, useAnimate } from "motion/react";
import { useEffect } from "react";
import type { ExerciseEvaluation } from "@/lib/biomechanics/exercises";
import { CUES } from "@/lib/content/cues";
import { EXERCISE_COPY, SIDE_LABEL } from "@/lib/content/exercises";
import type { ExerciseId } from "@/lib/biomechanics/exercises";
import { SPRING } from "@/lib/utils/motion";
import { Ring } from "./Ring";

interface DynamicPillProps {
  exerciseId: ExerciseId;
  evaluation: ExerciseEvaluation | null;
  warnings: number;
  paused: boolean;
  lowLight: boolean;
}

/** Finished repetitions only: a dot fills at the moment the voice says it is complete. */
function RepCounter({ done, target }: { done: number; target: number }) {
  return (
    <div className="mt-1 flex items-center gap-2.5">
      {/* Longer sets would push the pill past a phone's edge; the number alone is enough there. */}
      <span className={`flex gap-1.5 ${target > 8 ? "max-sm:hidden" : ""}`} aria-hidden="true">
        {Array.from({ length: target }, (_, index) => (
          <motion.span
            key={index}
            initial={false}
            animate={{
              backgroundColor: index < done ? "#34c759" : "rgba(255, 255, 255, 0.3)",
              scale: index < done ? [1, 1.5, 1] : 1,
            }}
            transition={{ duration: 0.4 }}
            className="size-2 rounded-full"
          />
        ))}
      </span>
      <span className="tabular text-[0.875rem] leading-snug whitespace-nowrap text-white/92">
        ครบแล้ว {done}/{target} ครั้ง
      </span>
    </div>
  );
}

export function DynamicPill({ exerciseId, evaluation, warnings, paused, lowLight }: DynamicPillProps) {
  const [scope, animate] = useAnimate<HTMLDivElement>();

  // A gentle nudge each time form breaks, on top of the amber ring.
  useEffect(() => {
    if (warnings > 0 && scope.current) {
      void animate(scope.current, { x: [0, -7, 5, 0] }, { ...SPRING, duration: 0.42, type: "tween" });
    }
  }, [animate, scope, warnings]);

  const resting = evaluation?.phase === "REST";
  const cue = paused
    ? "พักไว้ก่อน พร้อมแล้วค่อยต่อ"
    : lowLight && evaluation?.cueCode === "no_body"
      ? CUES.low_light
      : (evaluation?.cueTextTh ?? CUES.idle);
  const seconds = evaluation
    ? Math.ceil((resting ? evaluation.restRemainingMs : evaluation.holdRemainingMs) / 1000)
    : 0;
  const colour =
    evaluation?.status === "aligned"
      ? "var(--good)"
      : evaluation?.status === "warning"
        ? "var(--warn)"
        : "#fff";

  return (
    <div ref={scope}>
      <motion.div
        layout
        transition={SPRING}
        style={{ borderRadius: 40 }}
        className="glass-video flex items-center gap-4 py-2.5 pr-6 pl-2.5"
      >
        <motion.div layout="position" transition={SPRING}>
          <Ring
            progress={resting ? 0 : (evaluation?.progress ?? 0)}
            size={60}
            stroke={4}
            colour={colour}
          >
            <span className="tabular text-[1.35rem] leading-none font-semibold">{seconds}</span>
          </Ring>
        </motion.div>
        <motion.div layout="position" transition={SPRING} className="min-w-0">
          <p className="text-[0.875rem] leading-snug text-white/78">
            {EXERCISE_COPY[exerciseId].name}
            {evaluation?.side && ` ${SIDE_LABEL[evaluation.side]}`}
          </p>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.p
              key={cue}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={SPRING}
              className="text-[1.2rem] leading-snug font-semibold whitespace-nowrap max-sm:text-[1.08rem]"
            >
              {cue}
            </motion.p>
          </AnimatePresence>
          {evaluation && <RepCounter done={evaluation.reps} target={evaluation.targetReps} />}
        </motion.div>
      </motion.div>
      <p className="sr-only" role="status">
        {cue}
      </p>
    </div>
  );
}
