import { SCALE_CATEGORIES, TOTAL_SCALE_ITEMS_COUNT } from "@/data/scaleCategories";
import { RouteLink, type Navigate } from "./RouteLink";

/** The ten object sets of ScaleGuess. Each tile starts a match with that set. */
export function Collections({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <section aria-labelledby="collections-title" className="band">
      <div className="wrap section-head">
        <h2 id="collections-title" className="section-title">Ten worlds to size up</h2>
        <p className="type-body">ScaleGuess comes with {TOTAL_SCALE_ITEMS_COUNT} real objects in ten collections. Pick one and start a match.</p>
      </div>
      <ul className="collections">
        {SCALE_CATEGORIES.map((c) => (
          <li key={c.id} className="home-rise">
            <RouteLink to="scaleGuess" category={c.id} onNavigate={onNavigate} className="collection">
              <span className="collection-art">
                <img src={`/assets/home/cat-${c.id}.webp`} alt="" width={720} height={720} loading="lazy" />
              </span>
              <span className="collection-name">{c.name}</span>
              <span className="type-caption">{c.itemCount} objects</span>
            </RouteLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
