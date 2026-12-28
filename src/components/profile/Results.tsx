import type { ReactNode } from "react";
import { Counter } from "@/motion/Counter";

export interface Stat {
  label: string;
  /** Falsy means the player has no result yet; null shows a dash (not known or not shared). */
  value: number | null | undefined;
  unit?: string;
  note?: string;
  /** Edge colour of the game the number belongs to. */
  color?: string;
}

/** One slab per number, two by two on phones when there are four. */
export function StatRow({ stats }: { stats: Stat[] }) {
  return (
    <dl className={`grid gap-4 pr-1.5 ${stats.length === 4 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 max-sm:[&>div:first-child]:col-span-2"}`}>
      {stats.map((s, i) => (
        <div
          key={s.label}
          className="slab anim-drop p-4 max-sm:p-3 min-w-0"
          style={{ borderTop: `8px solid ${s.color ?? "var(--blue)"}`, animationDelay: `${i * 60}ms` }}
        >
          <dt className="type-caption mb-2">{s.label}</dt>
          <dd className="score-lg max-sm:!text-2xl whitespace-nowrap">
            {s.value ? (
              <>
                <Counter value={s.value} />
                {s.unit && <span className="unit text-sm">{s.unit}</span>}
              </>
            ) : (
              <span className="text-muted-foreground">{s.unit || s.value === null ? "–" : 0}</span>
            )}
          </dd>
          {s.note && <dd className="type-caption mt-1">{s.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** One finished game out of 500. */
export function HistoryRow({
  lead,
  score,
  detail,
  completedAt,
  index = 0,
}: {
  lead?: ReactNode;
  score: number;
  detail?: ReactNode;
  completedAt: string;
  index?: number;
}) {
  return (
    <li
      className="anim-rise relative flex items-center gap-4 min-h-14 border-b last:border-b-0"
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
    >
      <span aria-hidden="true" className="draw-x absolute left-0 bottom-0 h-[3px] bg-primary" style={{ width: `${score / 5}%` }} />
      {lead}
      <span className="readout text-lg whitespace-nowrap">
        {score}
        <span className="unit">/ 500</span>
      </span>
      <span className="type-caption">{detail}</span>
      <time dateTime={completedAt} className="type-caption ml-auto whitespace-nowrap">
        {new Date(completedAt).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}
      </time>
    </li>
  );
}
