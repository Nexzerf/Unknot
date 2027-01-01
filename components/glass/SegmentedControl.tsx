"use client";

import { motion } from "motion/react";
import { useId } from "react";
import { SPRING } from "@/lib/utils/motion";

interface SegmentedControlProps<T extends string | number> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: SegmentedControlProps<T>) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full bg-fill p-1">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`tabular relative min-h-10 rounded-full px-4 text-[0.95rem] whitespace-nowrap transition-colors ${selected ? "font-medium text-ink" : "text-ink-2 hover:text-ink"}`}
          >
            {selected && (
              <motion.span
                layoutId={`${id}-pill`}
                transition={SPRING}
                className="absolute inset-0 rounded-full bg-surface shadow-[0_0_0_0.5px_rgb(0_0_0/0.06),0_2px_6px_-2px_rgb(0_0_0/0.16)] dark:bg-white/16"
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
