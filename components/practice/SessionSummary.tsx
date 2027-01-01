"use client";

import Link from "next/link";
import { Button, buttonClass } from "@/components/glass/Button";
import { EXERCISE_COPY } from "@/lib/content/exercises";
import type { StudioSummary } from "@/lib/studio/studioSession";
import { formatClock } from "@/lib/utils/time";

interface SessionSummaryProps {
  summary: StudioSummary;
  onClose: () => void;
  onRepeat: () => void;
}

function encouragement({ alignment, exercises }: StudioSummary): string {
  if (!exercises.some((stats) => stats.completedReps > 0)) return "วันนี้ยังไม่ครบท่า ไว้มาต่อกันใหม่";
  const hikes = exercises.reduce((sum, stats) => sum + stats.shoulderHikes, 0);
  if (hikes >= 5) return "ครั้งหน้าลองผ่อนไหล่ให้ห่างหูอีกนิด";
  if (alignment !== null && alignment >= 85) return "ฟอร์มนิ่งมาก สะบักได้พักเต็มที่";
  return "ทำได้ดีแล้ว ค่อยๆ ไปทีละวัน";
}

export function SessionSummary({ summary, onClose, onRepeat }: SessionSummaryProps) {
  const done = summary.exercises.some((stats) => stats.completedReps > 0);
  const metrics = [
    { label: "เวลาที่ฝึก", value: formatClock(summary.durationSeconds * 1000) },
    { label: "ฟอร์มถูกต้อง", value: summary.alignment === null ? "-" : `${summary.alignment}%` },
    { label: "ไหล่สมมาตร", value: summary.symmetry === null ? "-" : `${summary.symmetry}%` },
  ];
  return (
    <div>
      <h2 className="text-center text-[1.8rem] leading-tight font-semibold">
        {done ? "เสร็จแล้ว เก่งมาก" : "จบการฝึก"}
      </h2>
      <p className="mt-1 text-center text-ink-2">{encouragement(summary)}</p>
      <dl className="mt-7 grid grid-cols-3 gap-2 text-center">
        {metrics.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-[0.875rem] text-ink-2">{label}</dt>
            <dd className="tabular text-[1.9rem] leading-tight font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {summary.exercises.length > 0 && (
        <ul className="mt-6 divide-y divide-hairline border-t border-hairline">
          {summary.exercises.map((stats, index) => (
            <li key={`${stats.exerciseId}-${index}`} className="flex justify-between gap-4 py-2.5">
              <span>{EXERCISE_COPY[stats.exerciseId].name}</span>
              <span className="tabular text-ink-2">
                {stats.completedReps}/{stats.targetReps} ครั้ง
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        <Button variant="quiet" onClick={onRepeat} className="max-sm:order-2">
          ฝึกอีกรอบ
        </Button>
        {done ? (
          <Link href="/progress" className={buttonClass()}>
            ดูพัฒนาการ
          </Link>
        ) : (
          <Button onClick={onClose}>กลับไปเลือกท่า</Button>
        )}
      </div>
    </div>
  );
}
