/** A big physical arcade button: a dome on a plinth, drawn with solid edges. Visual only unless given onPress. */
export function ArcadeButton({
  lit = false,
  onPress,
  label,
  className = "",
}: {
  lit?: boolean;
  onPress?: () => void;
  label?: string;
  className?: string;
}) {
  const face = `arcade-face ${lit ? "is-lit" : ""}`;
  return (
    <span className={`arcade ${className}`}>
      <span className="arcade-plinth" aria-hidden="true" />
      {onPress ? (
        <button type="button" className={face} onPointerDown={onPress} onClick={(e) => e.detail === 0 && onPress()}>
          {label}
        </button>
      ) : (
        <span className={face} aria-hidden="true">
          {label}
        </span>
      )}
    </span>
  );
}
