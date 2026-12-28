import logo from "@/data/logo.json";

/** Decorative: the control or text around it carries the name. Whole-pixel edges at heights of 12, 24 and 48px. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path className="text-tangerine" d={logo.signal} />
      <path d={logo.receptor} />
    </svg>
  );
}

/** Mark and wordmark together, two colours. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${logo.width} ${logo.height}`} fill="currentColor" className={className} aria-hidden="true">
      <path className="text-tangerine" d={logo.signal} />
      <path d={logo.receptor} />
      <path fillRule="evenodd" d={logo.word} />
    </svg>
  );
}

/** The word alone, one colour. */
export function LogoWord({ className }: { className?: string }) {
  return (
    <svg viewBox={logo.wordBox.join(" ")} fill="currentColor" className={className} aria-hidden="true">
      <path fillRule="evenodd" d={logo.word} />
    </svg>
  );
}
