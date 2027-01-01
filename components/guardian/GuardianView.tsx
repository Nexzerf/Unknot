"use client";

import { Bell, BellRing, Eye, PictureInPicture2, RotateCcw, Square } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { Button, buttonClass } from "@/components/glass/Button";
import { LiquidGlassCard } from "@/components/glass/LiquidGlass";
import { SegmentedControl } from "@/components/glass/SegmentedControl";
import { Ring } from "@/components/practice/Ring";
import { CameraNotice } from "@/components/shell/CameraNotice";
import { CUES } from "@/lib/content/cues";
import type { GuardianSnapshot } from "@/lib/guardian/guardianController";
import { closePip, isPipSupported, openPip, pipWindow } from "@/lib/guardian/pip";
import { setPrefs, useHydrated, usePrefs } from "@/lib/state/prefs";
import { useStore } from "@/lib/utils/store";
import { formatClock } from "@/lib/utils/time";
import { BREAK_URL, useGuardian } from "./GuardianProvider";
import { postureCopy } from "./postureCopy";

const DELAYS = [1, 3, 5, 10].map((value) => ({ value, label: `${value} นาที` }));

export function GuardianView() {
  const { controller, snapshot } = useGuardian();
  const { phase } = snapshot;
  const monitoring = phase === "watching" || phase === "suspended";

  return (
    <div className="grid flex-1 content-start gap-x-16 gap-y-10 pt-2 lg:grid-cols-[1fr_22rem]">
      <section>
        <h1 className="text-[2rem] leading-tight font-semibold sm:text-[2.5rem]">เฝ้าระวัง</h1>
        <p className="mt-1 max-w-xl text-ink-2">
          ทำงานไปตามปกติ เราดูท่านั่งให้วินาทีละครั้ง แล้วสะกิดเมื่อคอยื่นหรือไหล่เอียงนาน
        </p>

        <div className="mt-8">
          {phase === "off" && <StartPanel onStart={() => void controller.start()} />}
          {phase === "starting" && (
            <p role="status" className="tabular py-16 text-center text-ink-2">
              {snapshot.loadProgress > 0 && snapshot.loadProgress < 1
                ? `กำลังเตรียมตัวช่วย ${Math.round(snapshot.loadProgress * 100)}%`
                : "กำลังเปิดกล้อง"}
            </p>
          )}
          {phase === "error" && snapshot.error && (
            <div className="py-8">
              <CameraNotice code={snapshot.error} />
              <div className="mt-6 text-center">
                <Button onClick={() => void controller.start()}>ลองอีกครั้ง</Button>
              </div>
            </div>
          )}
          {phase === "calibrating" && <Calibration snapshot={snapshot} />}
          {monitoring && <Monitor snapshot={snapshot} />}
        </div>

        {(monitoring || phase === "calibrating") && (
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            <Button
              variant="quiet"
              disabled={phase !== "watching"}
              onClick={() => controller.calibrate()}
            >
              <RotateCcw className="size-4.5" strokeWidth={1.5} aria-hidden="true" />
              ตั้งท่าใหม่
            </Button>
            <Button variant="quiet" onClick={() => controller.stop()}>
              <Square className="size-4.5" strokeWidth={1.5} aria-hidden="true" />
              หยุดเฝ้า
            </Button>
          </div>
        )}
      </section>

      <Settings />
    </div>
  );
}

function StartPanel({ onStart }: { onStart: () => void }) {
  return (
    <div className="flex flex-col items-center py-8 text-center sm:py-14">
      <Eye className="mb-6 size-14" strokeWidth={1} aria-hidden="true" />
      <p className="max-w-sm text-[1.15rem] leading-relaxed">
        นั่งในท่าที่สบายและหลังตรง แล้วให้ Unknot จำท่านี้ไว้เป็นท่าตั้งต้นของคุณ
      </p>
      <Button onClick={onStart} className="mt-7 px-8">
        เริ่มเฝ้าระวัง
      </Button>
    </div>
  );
}

function Calibration({ snapshot }: { snapshot: GuardianSnapshot }) {
  const { controller } = useGuardian();
  const { issue, progress } = snapshot.calibration;
  const attach = useCallback(
    (video: HTMLVideoElement | null) => {
      if (!video) return;
      video.srcObject = controller.mediaStream;
      void video.play().catch(() => undefined);
    },
    [controller],
  );
  const text =
    issue === "hold_still" ? "นิ่งอีกนิดนะ" : issue ? CUES[issue] : "นั่งตัวตรง มองตรงไปข้างหน้า 3 วินาที";
  return (
    <div className="flex flex-col items-center gap-5">
      <Ring progress={progress} size={268} stroke={6} colour="var(--good)" trackOpacity={0.14}>
        <video
          ref={attach}
          muted
          playsInline
          aria-hidden="true"
          className="size-60 -scale-x-100 rounded-full bg-fill object-cover"
        />
      </Ring>
      <p role="status" className="text-center text-[1.1rem] font-medium">
        {text}
      </p>
    </div>
  );
}

function Monitor({ snapshot }: { snapshot: GuardianSnapshot }) {
  const { label, detail, dot } = postureCopy(snapshot);
  const goodShare =
    snapshot.watchedMs > 0 ? Math.round((snapshot.goodMs / snapshot.watchedMs) * 100) : null;
  const facts = [
    { label: "เฝ้ามาแล้ว", value: formatClock(snapshot.watchedMs) },
    { label: "อยู่ในท่าดี", value: goodShare === null ? "-" : `${goodShare}%` },
    { label: "สะกิดไป", value: `${snapshot.alerts} ครั้ง` },
  ];
  return (
    <div className="text-center">
      <p className="flex items-center justify-center gap-2.5 text-[1.15rem] font-medium" role="status">
        <span className={`size-3 rounded-full transition-colors duration-500 ${dot}`} />
        {label}
      </p>
      <p className="tabular mt-3 text-[5rem] leading-none font-semibold tracking-tight sm:text-[6.5rem]">
        {formatClock(snapshot.goodStreakMs)}
      </p>
      <p className="mt-2 text-ink-2">ท่าดีต่อเนื่อง</p>
      <p className="mt-4">{snapshot.lowLight ? CUES.low_light : detail}</p>
      <AnimatePresence>
        {snapshot.state === "drifting" && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
          >
            <Link href={BREAK_URL} className={buttonClass("primary", "mt-4")}>
              พักยืด 2 นาที
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
      <dl className="mx-auto mt-9 grid max-w-md grid-cols-3 border-y border-hairline py-4">
        {facts.map((fact) => (
          <div key={fact.label} className="flex flex-col-reverse">
            <dt className="text-[0.875rem] text-ink-2">{fact.label}</dt>
            <dd className="tabular text-[1.35rem] leading-snug font-semibold">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type Permission = NotificationPermission | "unsupported";
const readPermission = (): Permission =>
  typeof Notification === "undefined" ? "unsupported" : Notification.permission;

const PERMISSION_COPY: Record<Permission, string> = {
  granted: "เปิดอยู่ จะเตือนแม้คุณเปิดหน้าต่างอื่น",
  denied: "ถูกปิดไว้ในเบราว์เซอร์ เปิดได้จากไอคอนข้างช่องที่อยู่เว็บ",
  default: "เปิดไว้เพื่อให้เตือนได้แม้คุณเปิดหน้าต่างอื่น",
  unsupported: "เบราว์เซอร์นี้ไม่รองรับ จะเตือนในหน้านี้แทน",
};

function Settings() {
  const hydrated = useHydrated();
  const { alertDelayMinutes } = usePrefs();
  const { snapshot } = useGuardian();
  const pip = useStore(pipWindow);
  const [asked, setAsked] = useState<Permission | null>(null);
  const permission = asked ?? (hydrated ? readPermission() : "default");
  const pipSupported = hydrated && isPipSupported();
  const monitoring = snapshot.phase === "watching";

  const askPermission = async () => {
    try {
      setAsked(await Notification.requestPermission());
    } catch {
      setAsked(readPermission());
    }
  };

  return (
    <LiquidGlassCard className="h-fit divide-y divide-hairline px-6 py-2">
      <section className="py-5">
        <h2 className="font-semibold">เตือนเมื่อท่าหลุดนาน</h2>
        <div className="-mx-1 mt-3">
          <SegmentedControl
            label="เตือนเมื่อท่าหลุดนาน"
            value={alertDelayMinutes}
            options={DELAYS}
            onChange={(value) => setPrefs({ alertDelayMinutes: value })}
          />
        </div>
      </section>

      <section className="py-5">
        <h2 className="flex items-center gap-2 font-semibold">
          {permission === "granted" ? (
            <BellRing className="size-5" strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Bell className="size-5" strokeWidth={1.5} aria-hidden="true" />
          )}
          การแจ้งเตือน
        </h2>
        <p className="mt-1 text-[0.95rem] leading-relaxed text-ink-2">{PERMISSION_COPY[permission]}</p>
        {permission === "default" && (
          <Button variant="quiet" onClick={() => void askPermission()} className="mt-3 min-h-11 px-5">
            เปิดการแจ้งเตือน
          </Button>
        )}
      </section>

      <section className="py-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <PictureInPicture2 className="size-5" strokeWidth={1.5} aria-hidden="true" />
          ตัวจิ๋วลอยบนจอ
        </h2>
        {hydrated && !pipSupported ? (
          <p className="mt-1 text-[0.95rem] leading-relaxed text-ink-2">
            ใช้ได้กับ Chrome และ Edge บนคอมพิวเตอร์ เบราว์เซอร์นี้ยังเฝ้าระวังและเตือนได้ตามปกติ
          </p>
        ) : (
          <>
            <p className="mt-1 text-[0.95rem] leading-relaxed text-ink-2">
              หน้าต่างเล็กบอกสถานะและเวลาท่าดี ลอยอยู่เหนืองานที่ทำ
            </p>
            <Button
              variant="quiet"
              disabled={!monitoring && !pip}
              onClick={() => (pip ? closePip() : void openPip())}
              className="mt-3 min-h-11 px-5"
            >
              {pip ? "ปิดตัวจิ๋ว" : "เปิดตัวจิ๋ว"}
            </Button>
          </>
        )}
      </section>

      <p className="py-5 text-[0.9rem] leading-relaxed text-ink-2">
        ภาพจากกล้องถูกวิเคราะห์ในเครื่องแล้วทิ้งทันที สิ่งที่บันทึกมีแค่ตัวเลขเฉลี่ยทุก 2 นาที
      </p>
    </LiquidGlassCard>
  );
}
