"use client";

import { motion } from "motion/react";
import { Play } from "lucide-react";
import { Button } from "@/components/glass/Button";
import { LiquidGlassCard } from "@/components/glass/LiquidGlass";
import { EXERCISES, type ExercisePrescription } from "@/lib/biomechanics/exercises";
import { routineSeconds } from "@/lib/biomechanics/routine";
import { EXERCISE_COPY, prescriptionText } from "@/lib/content/exercises";

interface RoutineCardProps {
  routine: readonly ExercisePrescription[];
  personalised: boolean;
  onStart: () => void;
}

export function RoutineCard({ routine, personalised, onStart }: RoutineCardProps) {
  const minutes = Math.max(1, Math.round(routineSeconds(routine) / 60));
  return (
    <LiquidGlassCard className="p-5 sm:p-7">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[1.25rem] leading-snug font-semibold">
          {personalised ? "ชุดท่าสำหรับวันนี้" : "ชุดสมดุลทั้งคอและสะบัก"}
        </h2>
        <p className="tabular shrink-0 text-ink-2">{minutes} นาที</p>
      </div>
      <ol className="mt-3 divide-y divide-hairline">
        {routine.map((step) => {
          const { kind, holdSeconds, sided } = EXERCISES[step.exerciseId];
          return (
            <motion.li
              key={step.exerciseId}
              layout="position"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex items-baseline justify-between gap-4 py-2.5"
            >
              <span>
                <span className="block leading-snug font-medium">
                  {EXERCISE_COPY[step.exerciseId].name}
                </span>
                <span className="tabular block text-[0.875rem] leading-relaxed text-ink-2">
                  {prescriptionText(step, holdSeconds, sided)}
                </span>
              </span>
              <span className="shrink-0 text-[0.875rem] text-ink-2">
                {kind === "stretch" ? "คลายที่ตึง" : "ปลุกที่อ่อนแรง"}
              </span>
            </motion.li>
          );
        })}
      </ol>
      <Button onClick={onStart} className="mt-4 w-full">
        <Play className="size-5" strokeWidth={1.5} aria-hidden="true" />
        เริ่มฝึกเลย
      </Button>
    </LiquidGlassCard>
  );
}
