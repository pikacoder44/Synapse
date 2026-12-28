/** Round progress as a tiny bar chart: each finished block fills to that round's share. */
export function RoundTicks({ current, total, fills = [] }: { current: number; total: number; fills?: number[] }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex items-end gap-1 h-6" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`relative w-4 sm:w-6 h-6 bg-secondary rounded-sm overflow-hidden ${
              i + 1 === current ? "outline-2 outline-foreground" : ""
            }`}
          >
            <span
              className="absolute inset-0 bg-primary origin-bottom transition-transform duration-(--dur-slow)"
              style={{ transform: `scaleY(${fills[i] === undefined ? 0 : Math.max(0.12, Math.min(1, fills[i]))})` }}
            />
          </span>
        ))}
      </div>
      <span className="type-ui whitespace-nowrap">
        Round {current} of {total}
      </span>
    </div>
  );
}
