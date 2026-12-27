/** A graduated rule with a bar and marker. The number beside it is the accessible value. */
export function Meter({ value, max }: { value: number; max: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="meter" aria-hidden="true">
      <div className="meter-bar" style={{ width: `${pct}%` }} />
      <div className="meter-marker" style={{ transform: `translateX(${pct}%)` }} />
    </div>
  );
}
