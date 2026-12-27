import { Shape } from "@/components/common/Shape";
import { ArcadeButton } from "@/components/common/ArcadeButton";
import { LINEUP, NARROW_LINEUP, type DioramaId } from "./figures";

const solid = (side: string) => ({
  filter: `drop-shadow(3px 0 0 ${side}) drop-shadow(3px 1px 0 ${side}) drop-shadow(2px 1px 0 ${side})`,
});

/** The same diorama built from DOM: instant, and what stays when 3D is unavailable. */
export function StageFallback({ active }: { active: DioramaId }) {
  const narrow = window.innerWidth < 640;
  return (
    <div className="absolute inset-0 [container-type:size] overflow-hidden">
      <div
        className="absolute inset-0 transition-transform duration-300 ease-out"
        style={{ transform: "translate3d(calc(var(--px, 0) * -14px), calc(var(--py, 0) * -6px), 0)" }}
      >
        <div key={active} className="absolute inset-0 anim-rise">
          {active === "scale-guess" &&
            (narrow ? NARROW_LINEUP : LINEUP).map((f) => {
              // Same framing as the camera: unit size from whichever side is tighter
              const unit = narrow ? "min(11.5cqh, 13cqw)" : "min(11.8cqh, 10cqw)";
              return (
                <span
                  key={f.id}
                  className="absolute text-reference"
                  style={{
                    ...solid("var(--edge)"),
                    left: `calc(50% + ${f.x} * ${unit})`,
                    bottom: `calc(14% - ${f.z} * 3cqh)`,
                    height: `calc(${f.height} * ${unit})`,
                    width: `calc(${f.height * f.aspect} * ${unit})`,
                    translate: "-50% 0",
                    zIndex: Math.round(f.z * 10) + 30,
                  }}
                >
                  <Shape id={f.id} className={`size-full ${f.id === "trex" ? "text-tangerine" : ""}`} />
                </span>
              );
            })}
          {active === "not-color-blind" && (
            <span
              className="absolute left-1/2 bottom-[16%] -translate-x-1/2 h-[56%] aspect-[2/1] rounded-[50%] shadow-[0_18px_0_var(--well)]"
              style={{
                background: "conic-gradient(red, #ff0, lime, cyan, blue, magenta, red)",
                mask: "radial-gradient(closest-side, transparent 66%, #000 67%)",
              }}
            />
          )}
          {active === "human-benchmark" && (
            <div data-game="human-benchmark" className="absolute left-1/2 bottom-[16%] -translate-x-1/2">
              <ArcadeButton className="!w-[min(70cqw,100cqh)]" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
