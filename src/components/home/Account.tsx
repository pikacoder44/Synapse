import { useAuth } from "@/context/AuthContext";
import { LAUNCHER_GAMES, type Bests } from "./launcherData";
import { RouteLink, type Navigate } from "./RouteLink";

const REASONS = [
  ["History", "Your best results and recent matches, kept on your profile."],
  ["Rank", "Your place on the public leaderboards."],
  ["Profile", "A public page other players can open from the leaderboard."],
];

/** Why an account is worth it, next to the visitor's own record as it stands now. */
export function Account({ bests, onNavigate }: { bests: Bests; onNavigate: Navigate }) {
  const { isAuthenticated, isLoading } = useAuth();
  const signedIn = isAuthenticated || isLoading;
  return (
    <section aria-labelledby="account-title" data-tone="tangerine" className="band">
      <div className="wrap grid lg:grid-cols-2 gap-x-16 gap-y-10 items-center">
        <div>
          <h2 id="account-title" className="section-title">{signedIn ? "Your record so far" : "Make your scores count"}</h2>
          <dl className="mt-8 grid gap-5 max-w-[46ch]">
            {REASONS.map(([term, text]) => (
              <div key={term} className="grid sm:grid-cols-[7rem_1fr] gap-x-4">
                <dt className="type-heading">{term}</dt>
                <dd className="text-[17px] leading-snug font-medium">{text}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-9 flex flex-wrap gap-3">
            {signedIn ? (
              <RouteLink to="profile" onNavigate={onNavigate} className="btn btn-primary btn-lg">View my stats</RouteLink>
            ) : (
              <>
                <RouteLink to="register" onNavigate={onNavigate} className="btn btn-primary btn-lg">Create a free account</RouteLink>
                <RouteLink to="login" onNavigate={onNavigate} className="btn btn-ghost btn-lg">Sign in</RouteLink>
              </>
            )}
          </div>
        </div>
        <div className="record notch">
          <h3 className="type-heading">Your best results</h3>
          <ul className="mt-4 border-t">
            {LAUNCHER_GAMES.map((g) => (
              <li key={g.id} className="record-row">
                <img src={`/assets/home/${g.cover}.webp`} alt="" loading="lazy" className="record-art" />
                <span className="min-w-0">
                  <span className="block font-semibold">{g.title}</span>
                  <span className={bests[g.id] ? "score-lg !text-2xl block" : "type-caption block"}>{bests[g.id] ?? "No result yet"}</span>
                </span>
                <RouteLink to={g.play} onNavigate={onNavigate} className="btn btn-secondary ml-auto" aria-label={`Play ${g.title}`}>Play</RouteLink>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
