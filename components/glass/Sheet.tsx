"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useId, type ReactNode } from "react";
import { SPRING } from "@/lib/utils/motion";
import { IconButton } from "./Button";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/** Modal glass sheet on a native <dialog>, which supplies focus trapping and Escape. */
export function Sheet({ open, onClose, title, children }: SheetProps) {
  const titleId = useId();
  const showModal = useCallback((element: HTMLDialogElement | null) => {
    if (!element || element.open) return;
    element.showModal();
    // Start at the top of the sheet instead of highlighting its close button.
    element.focus();
  }, []);

  return (
    <AnimatePresence>
      {open && (
        <motion.dialog
          ref={showModal}
          tabIndex={-1}
          aria-labelledby={titleId}
          onCancel={(event) => {
            event.preventDefault();
            onClose();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
          initial={{ opacity: 0, y: 36 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={SPRING}
          className="glass glass-dense fixed inset-x-0 top-auto bottom-3 m-auto max-h-[calc(100dvh-1.5rem)] w-[min(30rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-[32px] outline-none sm:inset-y-0"
        >
          <div className="p-6 sm:p-8">
            <div className="mb-5 flex items-start justify-between gap-4">
              <h2 id={titleId} className="pt-1.5 text-[1.45rem] leading-snug font-semibold">
                {title}
              </h2>
              <IconButton label="ปิด" onClick={onClose} className="-mt-0.5 -mr-2">
                <X className="size-5" strokeWidth={1.5} />
              </IconButton>
            </div>
            {children}
          </div>
        </motion.dialog>
      )}
    </AnimatePresence>
  );
}
