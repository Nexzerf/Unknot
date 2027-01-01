import type { ComponentPropsWithoutRef } from "react";

type Tone = "surface" | "video";

const toneClass: Record<Tone, string> = { surface: "glass", video: "glass-video" };

/** Floating panel. `tone="video"` is the variant for use over the live camera. */
export function LiquidGlassCard({
  tone = "surface",
  className = "",
  ...props
}: ComponentPropsWithoutRef<"div"> & { tone?: Tone }) {
  return <div {...props} className={`${toneClass[tone]} rounded-[28px] ${className}`} />;
}

export function LiquidGlassPill({
  tone = "surface",
  className = "",
  ...props
}: ComponentPropsWithoutRef<"div"> & { tone?: Tone }) {
  return <div {...props} className={`${toneClass[tone]} rounded-full ${className}`} />;
}
