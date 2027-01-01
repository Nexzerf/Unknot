"use client";

import { MotionConfig } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/brand/Logo";
import { GuardianProvider } from "@/components/guardian/GuardianProvider";
import { studioActive } from "@/lib/state/shell";
import { SPRING } from "@/lib/utils/motion";
import { useStore } from "@/lib/utils/store";
import { AccountProvider } from "./AccountProvider";
import { Dock } from "./Dock";
import { ScreeningSheet } from "./ScreeningSheet";
import { ThemeToggle } from "./ThemeToggle";

/** Persistent frame around every tab. Guardian lives here, so it survives navigation. */
export function AppShell({ children }: { children: ReactNode }) {
  const immersive = useStore(studioActive);
  return (
    <MotionConfig reducedMotion="user" transition={SPRING}>
      <AccountProvider>
        <GuardianProvider>
          <div className="mx-auto flex min-h-dvh w-full max-w-[68rem] flex-col px-5 pb-32 sm:px-8">
            <header
              className="flex h-18 shrink-0 items-center justify-between"
              inert={immersive || undefined}
            >
              <Link href="/" aria-label="Unknot หน้าแรก" className="flex min-h-11 items-center rounded-full">
                <Wordmark />
              </Link>
              <ThemeToggle />
            </header>
            <main className="flex flex-1 flex-col">{children}</main>
          </div>
          <Dock />
          <ScreeningSheet />
        </GuardianProvider>
      </AccountProvider>
    </MotionConfig>
  );
}
