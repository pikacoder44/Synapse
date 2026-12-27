import { useId, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { SPRING } from "@/motion/tokens";

interface TabsProps<T extends string> {
  label: string;
  panelId: string;
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}

/** Tab list with arrow-key movement and a gliding indicator. The panel needs `role="tabpanel"` and `panelId`. */
export function Tabs<T extends string>({ label, panelId, tabs, value, onChange, className = "" }: TabsProps<T>) {
  const ink = useId();
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (tabs.findIndex((t) => t.id === value) + step + tabs.length) % tabs.length;
    onChange(tabs[next].id);
    (e.currentTarget.children[next] as HTMLElement).focus();
  };

  return (
    <div role="tablist" aria-label={label} className={`tabs ${className}`} onKeyDown={handleKeyDown}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          aria-controls={panelId}
          tabIndex={tab.id === value ? 0 : -1}
          onClick={() => onChange(tab.id)}
          className="tab"
        >
          {tab.label}
          {tab.id === value && <motion.span layoutId={ink} className="tab-ink" transition={SPRING} />}
        </button>
      ))}
    </div>
  );
}
