import { LogoWord } from "@/components/common/Logo";
import { AUTHOR_LINKS } from "@/components/layout/authorLinks";
import { LAUNCHER_GAMES } from "./launcherData";
import { RouteLink, type Navigate } from "./RouteLink";

const LINK = "inline-flex items-center min-h-11 text-soft hover:text-foreground hover:underline underline-offset-4 decoration-2";

/** The home page's own ending: every place on the site, then the name. */
export function HomeFooter({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <footer className="mt-auto overflow-hidden bg-background">
      <div className="wrap pt-12 lg:pt-16 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-8">
        <nav aria-labelledby="footer-games">
          <h2 id="footer-games" className="type-ui">Games</h2>
          <ul className="mt-2">
            {LAUNCHER_GAMES.map((g) => (
              <li key={g.id}>
                <RouteLink to={g.play} onNavigate={onNavigate} className={LINK}>{g.title}</RouteLink>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-labelledby="footer-boards">
          <h2 id="footer-boards" className="type-ui">Leaderboards</h2>
          <ul className="mt-2">
            {LAUNCHER_GAMES.map((g) => (
              <li key={g.id}>
                <RouteLink to={g.board} onNavigate={onNavigate} className={LINK}>{g.title}</RouteLink>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <h2 className="type-ui">Made by</h2>
          <p className="mt-2 min-h-11 flex items-center text-soft">Syed Muhammad Hashir Ali</p>
          <ul className="flex flex-wrap gap-x-5">
            {AUTHOR_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} target="_blank" rel="noopener noreferrer" aria-label={l.ariaLabel} className={LINK}>{l.label}</a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="type-ui">Silhouettes</h2>
          <p className="mt-2">
            <a href="/silhouettes/credits.html" className={LINK}>Sources and credits</a>
          </p>
          <p className="min-h-11 flex items-center text-soft">Synapse 2026</p>
        </div>
      </div>
      <LogoWord className="wrap footer-mark" />
    </footer>
  );
}
