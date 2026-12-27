import { X } from "lucide-react";
import { Dialog } from "@/components/common/Dialog";
import { Shape } from "@/components/common/Shape";
import {
  CATEGORY_ART,
  SCALE_CATEGORIES,
  TOTAL_SCALE_ITEMS_COUNT,
  type ScaleCategoryId,
} from "@/data/scaleCategories";

export interface CategoryModalProps {
  isOpen: boolean;
  selectedCategory?: ScaleCategoryId;
  onSelectCategory: (category: ScaleCategoryId | undefined) => void;
  onClose: () => void;
  /** "Start playing": keep the selected category. */
  onStart: () => void;
}

export function CategoryModal({
  isOpen,
  selectedCategory,
  onSelectCategory,
  onClose,
  onStart,
}: CategoryModalProps) {
  const rows = [
    {
      id: undefined,
      name: "All categories",
      description: "A mix from molecules to planets",
      itemCount: TOTAL_SCALE_ITEMS_COUNT,
    },
    ...SCALE_CATEGORIES,
  ];

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      labelledBy="category-modal-title"
      className="w-[min(calc(100vw-24px),880px)]"
    >
      <div className="shrink-0 flex items-center justify-between pl-6 pr-4 pt-4 pb-3">
        <h2 id="category-modal-title" className="type-heading">
          Choose a category
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="btn btn-ghost btn-icon"
          aria-label="Close"
        >
          <X />
        </button>
      </div>

      <div
        className="min-h-0 overflow-y-auto border-y grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-2 sm:gap-3 p-3 sm:p-4"
        data-lenis-prevent
      >
        {rows.map((cat, i) => {
          const isSelected = selectedCategory === cat.id;
          return (
            <button
              key={cat.name}
              type="button"
              aria-pressed={isSelected}
              data-autofocus={isSelected || undefined}
              title={cat.description}
              onClick={() => {
                onSelectCategory(cat.id);
                onClose();
              }}
              style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
              className="tile anim-rise group flex flex-col text-left p-3"
            >
              <span className="relative block h-16 sm:h-24 border-b-2 border-current/40">
                <Shape
                  id={CATEGORY_ART[cat.id ?? ""] ?? "trex"}
                  className="absolute inset-0 transition-transform duration-200 origin-bottom group-hover:scale-110"
                />
              </span>
              <span className="type-ui font-semibold block mt-2 leading-tight">{cat.name}</span>
              <span className="flex justify-between text-[13px]">
                <span>{cat.itemCount} items</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="shrink-0 flex items-center justify-between px-6 py-4">
        <span className="type-caption">5 rounds</span>
        <button type="button" onClick={onStart} className="btn btn-primary">
          Start playing
        </button>
      </div>
    </Dialog>
  );
}
export default CategoryModal;
