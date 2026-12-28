/** Placeholder for a lazily loaded page: the same frame as the page it becomes, tall enough to keep the footer below the screen. */
export function PageSkeleton() {
  return (
    <div className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 py-4 late" role="status" aria-label="Loading">
      <div className="skeleton h-10 w-48" />
      <div className="skeleton h-[calc(100svh-9rem)] mt-4" />
    </div>
  );
}
