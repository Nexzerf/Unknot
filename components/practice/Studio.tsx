"use client";

import { Pause, Play, ScanFace, SkipForward, Volume2, VolumeX, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Button, IconButton } from "@/components/glass/Button";
import { LiquidGlassCard, LiquidGlassPill } from "@/components/glass/LiquidGlass";
import { CameraNotice } from "@/components/shell/CameraNotice";
import type { CalibrationIssue } from "@/lib/biomechanics/calibration";
import type { ExercisePrescription } from "@/lib/biomechanics/exercises";
import { CUES } from "@/lib/content/cues";
import { EXERCISE_COPY } from "@/lib/content/exercises";
import { getPrefs, setPrefs, usePrefs } from "@/lib/state/prefs";
import { studioActive } from "@/lib/state/shell";
import { StudioSession, type StudioSnapshot } from "@/lib/studio/studioSession";
import { useStore } from "@/lib/utils/store";
import { DynamicPill } from "./DynamicPill";
import { Ring } from "./Ring";
import { SessionSummary } from "./SessionSummary";

interface StudioProps {
  routine: readonly ExercisePrescription[];
  onExit: () => void;
  onRepeat: () => void;
}

/** Full-screen practice. Mount it to open the camera; unmount it to release everything. */
export function Studio({ routine, onExit, onRepeat }: StudioProps) {
  const [session, setSession] = useState<StudioSession | null>(null);
  const [attempt, setAttempt] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    studioActive.set(true);
    document.documentElement.style.overflow = "hidden";
    return () => {
      studioActive.set(false);
      document.documentElement.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const next = new StudioSession(routine);
    next.unlockAudio(getPrefs().muted);
    const observer = new ResizeObserver(([entry]) =>
      next.resize(entry.contentRect.width, entry.contentRect.height),
    );
    observer.observe(canvas);
    void next.start(video, canvas);
    setSession(next);
    return () => {
      observer.disconnect();
      next.dispose();
    };
  }, [routine, attempt]);

  // Keep the screen awake: users are not touching the device while they hold a pose.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let active = true;
    const request = () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      navigator.wakeLock
        .request("screen")
        .then((sentinel) => {
          if (active) lock = sentinel;
          else void sentinel.release();
        })
        .catch(() => undefined);
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 bg-canvas p-2 sm:p-3"
      role="region"
      aria-label="ห้องฝึก"
      // Opened from a notification there has been no tap yet, so sound starts with the first one.
      onPointerDown={() => session?.resumeAudio()}
    >
      <div className="relative h-full w-full overflow-hidden rounded-[32px] bg-[#1c1c1e] text-white">
        {/* Mirrored like a real mirror. Landmarks stay unmirrored, so left and right remain true. */}
        <video
          ref={videoRef}
          muted
          playsInline
          aria-hidden="true"
          className="absolute inset-0 h-full w-full -scale-x-100 object-cover"
        />
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full -scale-x-100"
        />
        {session && (
          <StudioOverlay
            session={session}
            routine={routine}
            onExit={onExit}
            onRepeat={onRepeat}
            onRetry={() => setAttempt((count) => count + 1)}
          />
        )}
      </div>
    </div>
  );
}

const CALIBRATION_HINT: Record<NonNullable<CalibrationIssue>, string> = {
  no_body: CUES.no_body,
  turn_front: CUES.turn_front,
  turn_side: CUES.turn_side,
  hold_still: "นิ่งอีกนิดนะ",
};

function calibrationText({ issue, view }: StudioSnapshot["calibration"]): string {
  if (issue) return CALIBRATION_HINT[issue];
  return view === "side"
    ? "หันข้าง นั่งตัวตรง มองตรงไปข้างหน้า 3 วินาที"
    : "นั่งตัวตรง มองตรงไปข้างหน้า 3 วินาที";
}

interface StudioOverlayProps extends StudioProps {
  session: StudioSession;
  onRetry: () => void;
}

function StudioOverlay({ session, routine, onExit, onRepeat, onRetry }: StudioOverlayProps) {
  const snapshot = useStore(session.store);
  const { muted } = usePrefs();
  const { phase, calibration, evaluation, paused, stepIndex } = snapshot;
  const step = routine[stepIndex];
  const running = phase === "briefing" || phase === "calibrating" || phase === "active";

  const toggleMute = () => {
    setPrefs({ muted: !muted });
    session.setMuted(!muted);
  };

  return (
    <>
      <div className="absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] flex flex-col items-center gap-3 sm:top-5">
        <AnimatePresence mode="popLayout">
          {phase === "active" && (
            <motion.div
              key="pill"
              initial={{ opacity: 0, y: -36, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -36, scale: 0.9 }}
            >
              <DynamicPill
                exerciseId={step.exerciseId}
                evaluation={evaluation}
                warnings={snapshot.warnings}
                paused={paused}
                lowLight={snapshot.lowLight}
              />
            </motion.div>
          )}
          {snapshot.lowLight && running && (
            <motion.div key="light" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <LiquidGlassPill tone="video" role="status" className="px-5 py-2 text-[0.95rem]">
                {CUES.low_light}
              </LiquidGlassPill>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {phase === "calibrating" && (
          <motion.div
            key="calibration"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.05 }}
            className="absolute inset-0 grid place-items-center"
          >
            <div className="flex flex-col items-center gap-6 px-5">
              <div className="rounded-full shadow-[inset_0_1px_1px_rgb(255_255_255/0.4),0_0_0_1px_rgb(255_255_255/0.14)]">
                <Ring
                  progress={calibration.progress}
                  size={300}
                  stroke={7}
                  colour="var(--good)"
                  trackOpacity={0.35}
                />
              </div>
              <LiquidGlassPill
                tone="video"
                role="status"
                className="px-6 py-3 text-center text-[1.1rem] leading-snug font-medium"
              >
                {calibrationText(calibration)}
              </LiquidGlassPill>
            </div>
          </motion.div>
        )}

        {phase === "briefing" && (
          <motion.div
            key={`briefing-${stepIndex}`}
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            className="absolute inset-x-3 bottom-24 mx-auto max-w-lg sm:bottom-28"
          >
            <Briefing session={session} snapshot={snapshot} step={step} total={routine.length} />
          </motion.div>
        )}

        {(phase === "error" || phase === "finished") && (
          <motion.div
            key="panel"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 grid place-items-center overflow-y-auto bg-canvas p-4"
          >
            <LiquidGlassCard className="w-full max-w-md p-6 text-ink sm:p-8">
              {phase === "error" && snapshot.error && (
                <>
                  <CameraNotice code={snapshot.error} />
                  <div className="mt-7 grid grid-cols-2 gap-2">
                    <Button variant="quiet" onClick={onExit}>
                      กลับ
                    </Button>
                    <Button onClick={onRetry}>ลองอีกครั้ง</Button>
                  </div>
                </>
              )}
              {phase === "finished" && snapshot.summary && (
                <SessionSummary summary={snapshot.summary} onClose={onExit} onRepeat={onRepeat} />
              )}
            </LiquidGlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      {running && (
        <div className="absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] flex justify-center sm:bottom-6">
          <LiquidGlassPill tone="video" className="flex items-center gap-1 p-1.5">
            <IconButton tone="video" label="จบการฝึก" onClick={() => (evaluation || stepIndex > 0 ? void session.finish() : onExit())}>
              <X className="size-5.5" strokeWidth={1.5} />
            </IconButton>
            <IconButton tone="video" label={muted ? "เปิดเสียงโค้ช" : "ปิดเสียงโค้ช"} onClick={toggleMute}>
              {muted ? (
                <VolumeX className="size-5.5" strokeWidth={1.5} />
              ) : (
                <Volume2 className="size-5.5" strokeWidth={1.5} />
              )}
            </IconButton>
            <IconButton tone="video" label={paused ? "ฝึกต่อ" : "หยุดชั่วคราว"} onClick={() => session.togglePause()}>
              {paused ? (
                <Play className="size-5.5" strokeWidth={1.5} />
              ) : (
                <Pause className="size-5.5" strokeWidth={1.5} />
              )}
            </IconButton>
            <IconButton
              tone="video"
              label="ตั้งค่าท่าตั้งต้นใหม่"
              disabled={phase === "briefing"}
              onClick={() => session.recalibrate()}
            >
              <ScanFace className="size-5.5" strokeWidth={1.5} />
            </IconButton>
            <IconButton tone="video" label="ข้ามท่านี้" onClick={() => session.skip()}>
              <SkipForward className="size-5.5" strokeWidth={1.5} />
            </IconButton>
          </LiquidGlassPill>
        </div>
      )}
    </>
  );
}

interface BriefingProps {
  session: StudioSession;
  snapshot: StudioSnapshot;
  step: ExercisePrescription;
  total: number;
}

function Briefing({ session, snapshot, step, total }: BriefingProps) {
  const copy = EXERCISE_COPY[step.exerciseId];
  const { ready, loadProgress, cameraReady, stepIndex, briefingSeconds } = snapshot;
  const loading = !cameraReady
    ? "กำลังเปิดกล้อง"
    : loadProgress < 1
      ? `กำลังเตรียมโค้ช ${Math.round(loadProgress * 100)}%`
      : "อีกนิดเดียว";
  return (
    <LiquidGlassCard tone="video" className="p-5 sm:p-6">
      <p className="tabular text-[0.9rem] text-white/78">
        ท่าที่ {stepIndex + 1} จาก {total}
      </p>
      <h2 className="text-[1.6rem] leading-snug font-semibold">{copy.name}</h2>
      <p className="text-white/85">{copy.benefit}</p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 leading-relaxed text-white/92 marker:text-white/60">
        {copy.steps.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <p className="mt-3 text-[0.9rem] leading-relaxed text-white/78">{copy.caution}</p>
      <Button
        variant="video"
        disabled={!ready}
        onClick={() => session.beginStep()}
        className="tabular mt-4 w-full disabled:opacity-70"
      >
        {ready ? `พร้อมแล้ว เริ่มเลย ${briefingSeconds}` : loading}
      </Button>
    </LiquidGlassCard>
  );
}
