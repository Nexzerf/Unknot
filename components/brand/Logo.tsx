/** Two shoulder blades drawn as one loosened thread: the knot has just come undone. */
export function Emblem({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13.9 25.2C9.7 22 5.6 17 5.6 11.6c0-4.2 4.2-5.4 6.6-2.2 1.6 2.2 2.1 5.4 2.1 8.6" />
        <path d="M18.1 25.2c4.2-3.2 8.3-8.2 8.3-13.6 0-4.2-4.2-5.4-6.6-2.2-1.6 2.2-2.1 5.4-2.1 8.6" />
      </g>
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <Emblem className="size-7" />
      <span className="text-[1.3rem] leading-none font-semibold tracking-[-0.045em]">Unknot</span>
    </span>
  );
}
