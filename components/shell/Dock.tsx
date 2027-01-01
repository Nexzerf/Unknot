"use client";

import { ChartNoAxesColumn, Eye, PersonStanding, Sun, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGuardian } from "@/components/guardian/GuardianProvider";
import { studioActive } from "@/lib/state/shell";
import { SPRING } from "@/lib/utils/motion";
import { useStore } from "@/lib/utils/store";

const TABS: readonly { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "วันนี้", icon: Sun },
  { href: "/practice", label: "ฝึกท่า", icon: PersonStanding },
  { href: "/guardian", label: "เฝ้าระวัง", icon: Eye },
  { href: "/progress", label: "พัฒนาการ", icon: ChartNoAxesColumn },
];

export function Dock() {
  const pathname = usePathname();
  const hidden = useStore(studioActive);
  const { phase, state } = useGuardian().snapshot;

  return (
    <AnimatePresence initial={false}>
      {!hidden && (
        <motion.nav
          aria-label="เมนูหลัก"
          initial={{ y: 96 }}
          animate={{ y: 0 }}
          exit={{ y: 96 }}
          transition={SPRING}
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <ul className="glass pointer-events-auto flex w-full max-w-md rounded-[30px] p-1.5">
            {TABS.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <li key={href} className="flex-1">
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex flex-col items-center gap-0.5 rounded-[24px] py-2 text-[0.8rem] leading-snug transition-colors ${active ? "font-medium text-ink" : "text-ink-2 hover:text-ink"}`}
                  >
                    {active && (
                      <motion.span
                        layoutId="dock-pill"
                        transition={SPRING}
                        className="absolute inset-0 rounded-[24px] bg-fill"
                      />
                    )}
                    <span className="relative">
                      <Icon className="size-[1.4rem]" strokeWidth={1.5} aria-hidden="true" />
                      {href === "/guardian" && phase === "watching" && (
                        <span
                          className={`absolute -top-0.5 -right-1.5 size-2 rounded-full ${state === "drifting" ? "bg-warn" : state === "good" ? "bg-good" : "bg-ink-3"}`}
                        >
                          <span className="sr-only">กำลังเฝ้าระวัง</span>
                        </span>
                      )}
                    </span>
                    <span className="relative">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}
