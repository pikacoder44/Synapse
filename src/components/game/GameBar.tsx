import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

interface GameBarProps {
  title: ReactNode;
  onBack: () => void;
  backLabel?: string;
  children?: ReactNode;
}

export function GameBar({ title, onBack, backLabel = "Back to all games", children }: GameBarProps) {
  return (
    <div className="h-12 flex items-center sm:gap-2 -ml-3">
      <button type="button" onClick={onBack} aria-label={backLabel} className="btn btn-ghost btn-icon">
        <ArrowLeft />
      </button>
      <div className="type-heading min-w-0 text-[15px] max-[359px]:text-[13px] max-sm:[font-stretch:100%] sm:text-lg truncate">{title}</div>
      <div className="ml-auto shrink-0 flex items-center sm:gap-2">{children}</div>
    </div>
  );
}
