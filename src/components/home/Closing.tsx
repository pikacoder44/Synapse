import { Shape } from "@/components/common/Shape";
import type { AppRoute } from "@/App";

const KEYS: { game: string; route: AppRoute; label: string; art: string }[] = [
  { game: "scale-guess", route: "scaleGuess", label: "ScaleGuess", art: "giraffe" },
  { game: "not-color-blind", route: "notColorBlind", label: "Not Color Blind", art: "light-bulb" },
  { game: "human-benchmark", route: "humanBenchmark", label: "Human Benchmark", art: "rabbit" },
];

export function Closing({ onPlay }: { onPlay: (route: AppRoute) => void }) {
  return (
    <section aria-labelledby="closing-title" className="bg-background py-12 lg:py-20">
      <div className="max-w-[1040px] mx-auto px-4 sm:px-6 text-center">
        <h2 id="closing-title" className="type-hero">
          Three tests. Go.
        </h2>
        <div className="grid gap-6 md:grid-cols-3 mt-6">
          {KEYS.map((k) => (
            <div key={k.game} data-game={k.game} className="group flex flex-col">
              {/* Peeks over the key: the key covers its feet */}
              <Shape
                id={k.art}
                className="mx-auto -mb-2 h-24 w-24 text-primary translate-y-3 transition-transform duration-200 group-hover:translate-y-0 group-focus-within:translate-y-0"
              />
              <button type="button" onClick={() => onPlay(k.route)} className="btn btn-primary btn-lg relative w-full !px-3">
                {k.label}
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
