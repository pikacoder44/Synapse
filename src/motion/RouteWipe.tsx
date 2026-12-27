/** A solid slab in the destination game's colour that crosses the screen. Sits beside the page, never around it. */
export function RouteWipe({ game }: { game?: string }) {
  return <div data-game={game} aria-hidden="true" className="route-wipe" />;
}
