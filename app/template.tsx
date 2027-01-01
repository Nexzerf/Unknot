"use client";

import { motion } from "motion/react";
import type { ReactNode } from "react";
import { useHydrated } from "@/lib/state/prefs";

/** Springs each tab into place. The first page is shown as rendered, without waiting for motion. */
export default function Template({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  return (
    <motion.div
      className="flex flex-1 flex-col"
      initial={hydrated ? { opacity: 0, y: 14 } : false}
      animate={{ opacity: 1, y: 0 }}
    >
      {children}
    </motion.div>
  );
}
