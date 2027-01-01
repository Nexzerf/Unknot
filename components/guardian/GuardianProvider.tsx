"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { IconButton, buttonClass } from "@/components/glass/Button";
import { BREAK_ROUTINE, serializeRoutine } from "@/lib/biomechanics/routine";
import type { PostureSample } from "@/lib/biomechanics/posture";
import { GuardianController, type GuardianSnapshot } from "@/lib/guardian/guardianController";
import { closePip, pipWindow } from "@/lib/guardian/pip";
import { getPrefs, usePrefs } from "@/lib/state/prefs";
import { studioActive } from "@/lib/state/shell";
import { useStore } from "@/lib/utils/store";
import { PipPill } from "./PipPill";

export const BREAK_URL = `/practice?q=${serializeRoutine(BREAK_ROUTINE)}&start=1`;

const ALERT_COPY: Record<NonNullable<PostureSample["reason"]> | "general", string> = {
  head: "คอเริ่มยื่นมาสักพักแล้ว",
  tilt: "ไหล่เริ่มเอียงมาสักพักแล้ว",
  general: "นั่งท่าเดิมมาสักพักแล้ว",
};

interface GuardianValue {
  controller: GuardianController;
  snapshot: GuardianSnapshot;
}

const GuardianContext = createContext<GuardianValue | null>(null);

export function useGuardian(): GuardianValue {
  const value = useContext(GuardianContext);
  if (!value) throw new Error("useGuardian must be used inside GuardianProvider");
  return value;
}

export function GuardianProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [controller] = useState(
    () => new GuardianController(getPrefs().alertDelayMinutes * 60_000),
  );
  const [alert, setAlert] = useState<string | null>(null);
  const snapshot = useStore(controller.store);
  const pip = useStore(pipWindow);
  const inStudio = useStore(studioActive);
  const { alertDelayMinutes } = usePrefs();

  useEffect(() => {
    controller.setAlertDelay(alertDelayMinutes * 60_000);
  }, [controller, alertDelayMinutes]);

  useEffect(() => {
    return controller.subscribeAlerts((reason) => {
      const title = ALERT_COPY[reason ?? "general"];
      setAlert(title);
      if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
      try {
        const notification = new Notification(title, {
          body: "ยืดเส้นสัก 2 นาทีกันไหม แตะเพื่อเริ่มได้เลย",
          icon: "/icon.svg",
          tag: "unknot-posture",
          lang: "th",
        });
        notification.onclick = () => {
          window.focus();
          router.push(BREAK_URL);
          notification.close();
        };
      } catch {
        // Android Chrome only allows notifications from service workers; the banner covers it.
      }
    });
  }, [controller, router]);

  // Practice Studio needs the camera, so monitoring steps aside and returns afterwards.
  useEffect(() => {
    if (inStudio) controller.suspend();
    else if (controller.store.get().phase === "suspended") void controller.start();
  }, [controller, inStudio]);

  useEffect(() => {
    const save = () => {
      if (document.visibilityState === "hidden") controller.flush();
    };
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      closePip();
      controller.stop();
    };
  }, [controller]);

  const value = useMemo(() => ({ controller, snapshot }), [controller, snapshot]);
  const showAlert = alert !== null && !inStudio;

  return (
    <GuardianContext.Provider value={value}>
      {children}
      {pip && createPortal(<PipPill snapshot={snapshot} />, pip.document.body)}
      <AnimatePresence>
        {showAlert && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -28 }}
            className="glass fixed inset-x-3 top-3 z-50 mx-auto flex max-w-lg items-center gap-3 rounded-[28px] py-2.5 pr-2 pl-5"
          >
            <span className="size-2.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
            <span className="flex-1 leading-snug font-medium">{alert}</span>
            <Link
              href={BREAK_URL}
              onClick={() => setAlert(null)}
              className={buttonClass("primary", "min-h-11 px-4")}
            >
              พักยืด 2 นาที
            </Link>
            <IconButton label="ปิดการเตือน" onClick={() => setAlert(null)}>
              <X className="size-5" strokeWidth={1.5} />
            </IconButton>
          </motion.div>
        )}
      </AnimatePresence>
    </GuardianContext.Provider>
  );
}
