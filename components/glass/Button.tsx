import type { ComponentPropsWithoutRef } from "react";

type Variant = "primary" | "quiet" | "video";

const variants: Record<Variant, string> = {
  primary: "bg-ink text-canvas hover:opacity-88",
  quiet: "bg-fill text-ink hover:bg-hairline",
  video: "bg-white/16 text-white hover:bg-white/24",
};

const base =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[1rem] font-medium whitespace-nowrap transition-[opacity,background-color,scale] duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40";

export const buttonClass = (variant: Variant = "primary", className = ""): string =>
  `${base} ${variants[variant]} ${className}`;

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ComponentPropsWithoutRef<"button"> & { variant?: Variant }) {
  return <button {...props} type={type} className={buttonClass(variant, className)} />;
}

export function IconButton({
  label,
  tone = "surface",
  className = "",
  ...props
}: Omit<ComponentPropsWithoutRef<"button">, "aria-label"> & {
  label: string;
  tone?: "surface" | "video";
}) {
  const look = tone === "video" ? "text-white hover:bg-white/16" : "text-ink hover:bg-fill";
  return (
    <button
      {...props}
      type="button"
      aria-label={label}
      title={label}
      className={`grid size-11 shrink-0 place-items-center rounded-full transition-[background-color,scale] duration-200 active:scale-95 disabled:opacity-40 ${look} ${className}`}
    />
  );
}
