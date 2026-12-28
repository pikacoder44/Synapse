import { useRef, useCallback, type KeyboardEvent, type PointerEvent } from "react";

interface VerticalSliderProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  gradient: string;
  onChange: (value: number) => void;
  ariaLabel?: string;
  ariaValueText?: string;
}

export function VerticalSlider({
  label,
  value,
  min,
  max,
  step = 1,
  gradient,
  onChange,
  ariaLabel,
  ariaValueText,
}: VerticalSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  const KNOB_DIAMETER = 44;
  const knobRadius = KNOB_DIAMETER / 2;

  const updateFromPointer = useCallback(
    (clientY: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;

      // Bottom is min (0%), Top is max (100%)
      const usableHeight = rect.height - KNOB_DIAMETER;
      const offsetFromBottom = rect.bottom - clientY - knobRadius;
      const ratio = Math.max(0, Math.min(1, offsetFromBottom / usableHeight));

      const rawVal = min + ratio * (max - min);
      const stepped = Math.round(rawVal / step) * step;
      const clamped = Math.max(min, Math.min(max, stepped));
      onChange(clamped);
    },
    [min, max, step, onChange, knobRadius],
  );

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientY);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    updateFromPointer(e.clientY);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release error if already released
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let delta = 0;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      delta = step;
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      delta = -step;
    } else if (e.key === "PageUp") {
      delta = step * 10;
    } else if (e.key === "PageDown") {
      delta = -step * 10;
    } else if (e.key === "Home") {
      onChange(min);
      e.preventDefault();
      return;
    } else if (e.key === "End") {
      onChange(max);
      e.preventDefault();
      return;
    }

    if (delta !== 0) {
      e.preventDefault();
      const next = Math.max(min, Math.min(max, value + delta));
      onChange(next);
    }
  };

  const ratio = (value - min) / (max - min);
  // Position knob so it stays strictly within the track bounds:
  // bottom ranges from 0px (at min) to (height - KNOB_DIAMETER) px (at max)
  const bottomStyle = `calc(${ratio} * (100% - ${KNOB_DIAMETER}px))`;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel || label || "Color slider"}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={ariaValueText}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      className="group relative w-12 sm:w-14 h-full px-1.5 rounded-md cursor-pointer touch-none select-none shrink-0"
    >
      <div
        className="w-full h-full rounded-md border border-input"
        style={{ background: gradient }}
      />
      <div
        className="absolute left-1/2 -translate-x-1/2 w-11 h-11 rounded-full bg-white border-2 border-black pointer-events-none shadow-[0_5px_0_oklch(0.55_0_0)] transition-[scale] duration-(--dur-press) group-active:scale-x-115 group-active:scale-y-85 group-active:shadow-[0_2px_0_oklch(0.55_0_0)]"
        style={{ bottom: bottomStyle }}
      />
    </div>
  );
}
