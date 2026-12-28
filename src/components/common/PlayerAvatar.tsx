import { useState } from "react";

interface PlayerAvatarProps {
  name: string;
  src?: string | null;
  size: 20 | 32 | 40 | 96 | 128;
}

/** Decorative: the player's name is always printed beside it. */
export function PlayerAvatar({ name, src, size }: PlayerAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const box = { width: size, height: size };

  if (src && src !== failedSrc) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(src)}
        style={box}
        className="rounded-full object-cover shrink-0 bg-secondary"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      style={{ ...box, fontSize: Math.max(12, size * 0.42) }}
      className="rounded-full bg-secondary text-foreground font-semibold inline-flex items-center justify-center shrink-0 select-none"
    >
      {(name.charAt(0) || "P").toUpperCase()}
    </span>
  );
}
