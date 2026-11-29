export function Marquee({ words, outlineIndexes = [2] }: { words: string[]; outlineIndexes?: number[] }) {
  const underline = 1;
  const row = (hidden: boolean) => (
    <div className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={hidden || undefined}>
      {words.map((w, i) => (
        <span
          key={w}
          className={`relative whitespace-nowrap font-serif text-[clamp(3.5rem,11vw,7.5rem)] font-semibold leading-[1.25] tracking-tight ${
            outlineIndexes.includes(i) ? "outline-text" : "text-ink"
          }`}
        >
          {w}
          {i === underline ? (
            <svg
              className="absolute -bottom-1 left-0 h-4 w-full text-accent"
              viewBox="0 0 300 16"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M3 10 C60 3, 130 14, 190 7 S280 6, 297 9" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
            </svg>
          ) : null}
        </span>
      ))}
    </div>
  );
  return (
    <div className="hero-gradient overflow-hidden border-b border-line py-6 sm:py-10" aria-hidden="true">
      <div className="flex w-max animate-marquee motion-reduce:animate-none">
        {row(false)}
        {row(true)}
      </div>
    </div>
  );
}
