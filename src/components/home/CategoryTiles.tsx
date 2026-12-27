import { Shape } from "@/components/common/Shape";
import { CATEGORY_ART, SCALE_CATEGORIES, type ScaleCategoryId } from "@/data/scaleCategories";

export function CategoryTiles({ onPick }: { onPick: (category: ScaleCategoryId) => void }) {
  return (
    <div className="mt-6">
      <h4 className="type-ui mb-3">Play a category</h4>
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5 gap-2">
        {SCALE_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            title={cat.description}
            onClick={() => onPick(cat.id)}
            className="tile group flex flex-col items-center gap-1 px-1 pt-2 pb-1.5 min-w-0"
          >
            <Shape id={CATEGORY_ART[cat.id]} className="h-9 w-4/5 transition-colors group-hover:text-tangerine" />
            <span className="text-[13px] font-semibold leading-tight">{cat.shortLabel}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
