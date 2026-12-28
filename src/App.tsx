import { LoadError } from "@/components/common/LoadError";
import { useReducedMotion } from "@/motion/reducedMotion";
import { useState, useEffect, useRef, Suspense } from "react";
import { Shape } from "@/components/common/Shape";
import { PageSkeleton } from "@/components/common/Skeleton";
import { usePageChange } from "@/motion/usePageChange";
import { DUR } from "@/motion/tokens";
import { useAuth } from "@/context/AuthContext";
import { AuthModal } from "@/components/auth/AuthModal";
import { HomePage } from "@/pages/HomePage";
import { AppHeader } from "@/components/layout/AppHeader";
import { Footer } from "@/components/layout/Footer";
import { HomeFooter } from "@/components/home/HomeFooter";
import { SmoothScroll } from "@/components/providers/SmoothScrollProvider";
import { MotionConfig } from "motion/react";
import { PageWrapper } from "@/components/layout/PageWrapper";
import { pathFor, readRoute, SITE_ORIGIN, type RouteState } from "@/lib/routes";
import {
  AuthPage,
  HumanBenchmarkLeaderboardPage,
  HumanBenchmarkPage,
  NotColorBlindLeaderboardPage,
  NotColorBlindPage,
  preloadRoute,
  preloadWhenIdle,
  ProfilePage,
  PublicProfilePage,
  ScaleGuessLeaderboardPage,
  ScaleGuessPage,
} from "@/pages/registry";
import type { ScaleCategoryId } from "@/data/scaleCategories";

export type AppRoute =
  | "home"
  | "scaleGuess"
  | "scaleGuessLeaderboard"
  | "notColorBlind"
  | "notColorBlindLeaderboard"
  | "humanBenchmark"
  | "humanBenchmarkLeaderboard"
  | "login"
  | "register"
  | "profile"
  | "leaderboard"
  | "publicProfile";

const HOME_TITLE = document.title;
const ROUTE_TITLES: Partial<Record<AppRoute, string>> = {
  scaleGuess: "ScaleGuess",
  scaleGuessLeaderboard: "ScaleGuess leaderboard",
  notColorBlind: "Not Color Blind",
  notColorBlindLeaderboard: "Not Color Blind leaderboard",
  humanBenchmark: "Human Benchmark",
  humanBenchmarkLeaderboard: "Human Benchmark leaderboard",
  login: "Sign in",
  register: "Create account",
  profile: "Profile",
  publicProfile: "Player profile",
};

const pageId = ({ route, identifier }: RouteState) => (route === "publicProfile" ? `publicProfile-${identifier || 1}` : route);
const PAGES = {
  read: () => readRoute(),
  idOf: pageId,
  // The leaderboards share one frame and so do the two auth forms: only what differs changes
  frameOf: (page: RouteState) =>
    page.route.endsWith("Leaderboard") ? "leaderboard" : page.route === "login" || page.route === "register" ? "auth" : pageId(page),
  prepare: (page: RouteState) => preloadRoute(page.route, DUR.hold),
};

/** The full-page auth form; wide screens stand three things on the floor beside it. */
function AuthScreen({ mode, onDone }: { mode: "login" | "register"; onDone: () => void }) {
  return (
    <main className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 py-10 grid lg:grid-cols-[minmax(0,1fr)_420px] gap-12 items-stretch">
      <div className="relative overflow-hidden hidden lg:flex items-end justify-center gap-8 min-h-[520px] pb-16" aria-hidden="true">
        <div className="floor" />
        <Shape id="giraffe" className="relative w-44 h-96 text-tangerine" />
        <Shape id="human" className="relative w-20 h-44 text-foreground" />
        <Shape id="rabbit" className="relative w-24 h-24 text-lime" />
      </div>
      <div className="slab notch self-start w-full min-w-0 max-w-[452px] mx-auto p-4 sm:p-6">
        <AuthPage key={mode} initialMode={mode} onSuccess={onDone} onClose={onDone} />
      </div>
    </main>
  );
}

export function App() {
  const { openLogin, openRegister } = useAuth();

  const { page: routeState, open } = usePageChange<RouteState>(PAGES);
  const [searchQuery, setSearchQuery] = useState("");
  const currentRoute = routeState.route;
  const publicProfileIdentifier = routeState.identifier;
  const reduced = useReducedMotion();

  useEffect(preloadWhenIdle, []);

  const navigateTo = (route: AppRoute, param?: string | number, category?: ScaleCategoryId) => {
    // Typing in the header search moves home at once: a delayed switch would let the old page take focus back
    const instant = (document.activeElement as HTMLInputElement | null)?.type === "search";
    if (route === "publicProfile" && param !== undefined) {
      const identifier = String(param);
      open({ route, identifier }, pathFor(route, undefined, identifier), { instant });
      return;
    }
    const canonicalRoute = route === "leaderboard" ? "scaleGuessLeaderboard" : route;
    open({ route: canonicalRoute, category }, pathFor(canonicalRoute, category), { instant });
  };

  // Auth opens in place over a game or leaderboard, so a finished match is not lost
  const opensAuthInPlace =
    currentRoute === "scaleGuess" ||
    currentRoute === "notColorBlind" ||
    currentRoute === "humanBenchmark" ||
    currentRoute === "scaleGuessLeaderboard" ||
    currentRoute === "notColorBlindLeaderboard" ||
    currentRoute === "humanBenchmarkLeaderboard" ||
    currentRoute === "leaderboard";

  const lastLeaderboardRef = useRef<AppRoute>("scaleGuessLeaderboard");
  useEffect(() => {
    const title = ROUTE_TITLES[currentRoute];
    document.title = title ? `${title} · Synapse` : HOME_TITLE;
    if (currentRoute.endsWith("Leaderboard")) lastLeaderboardRef.current = currentRoute;
  }, [currentRoute]);

  // Set here, not in index.html: that one file serves every route, and old addresses such as /scaleGuess still work
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.append(link);
    }
    link.href = SITE_ORIGIN + (currentRoute === "publicProfile" ? window.location.pathname : pathFor(currentRoute));
  }, [currentRoute, publicProfileIdentifier]);

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "never"}>
      <SmoothScroll enabled={currentRoute === "home" || currentRoute === "profile" || currentRoute === "publicProfile" || currentRoute.toLowerCase().endsWith("leaderboard")} />
      <div className="min-h-svh flex flex-col">
        <AppHeader
          currentRoute={currentRoute}
          onNavigate={navigateTo}
          onSignIn={() => (opensAuthInPlace ? openLogin() : navigateTo("login"))}
          onRegister={() => (opensAuthInPlace ? openRegister() : navigateTo("register"))}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <div id="page" className="flex-1 flex flex-col">
        <PageWrapper key={PAGES.frameOf(routeState)} enter={routeState.enter}>
          <LoadError>
          <Suspense fallback={<PageSkeleton />}>
          {currentRoute === "login" || currentRoute === "register" ? (
            <AuthScreen mode={currentRoute} onDone={() => navigateTo("home")} />
          ) : currentRoute === "profile" ? (
            <ProfilePage
              onBack={() => navigateTo("home")}
              onOpenLogin={openLogin}
            />
          ) : currentRoute === "scaleGuess" ? (
            <ScaleGuessPage
              initialCategory={routeState.category}
              onBackToHome={() => navigateTo("home")}
              onNavigateLeaderboard={() => navigateTo("scaleGuessLeaderboard")}
            />
          ) : currentRoute === "scaleGuessLeaderboard" || currentRoute === "leaderboard" ? (
            <ScaleGuessLeaderboardPage
              onNavigate={navigateTo}
              onBackToGame={() => navigateTo("scaleGuess")}
              onOpenLogin={openLogin}
            />
          ) : currentRoute === "notColorBlind" ? (
            <NotColorBlindPage
              onBackToHome={() => navigateTo("home")}
              onNavigateLeaderboard={() => navigateTo("notColorBlindLeaderboard")}
            />
          ) : currentRoute === "notColorBlindLeaderboard" ? (
            <NotColorBlindLeaderboardPage
              onNavigate={navigateTo}
              onBackToGame={() => navigateTo("notColorBlind")}
              onOpenLogin={openLogin}
            />
          ) : currentRoute === "humanBenchmark" ? (
            <HumanBenchmarkPage
              onBackToHome={() => navigateTo("home")}
              onNavigateLeaderboard={() => navigateTo("humanBenchmarkLeaderboard")}
              onOpenLogin={openLogin}
            />
          ) : currentRoute === "humanBenchmarkLeaderboard" ? (
            <HumanBenchmarkLeaderboardPage
              onNavigate={navigateTo}
              onBackToGame={() => navigateTo("humanBenchmark")}
              onOpenLogin={openLogin}
            />
          ) : currentRoute === "publicProfile" ? (
            <PublicProfilePage
              key={String(publicProfileIdentifier || 1)}
              identifier={publicProfileIdentifier || 1}
              onBackToLeaderboard={() => navigateTo(lastLeaderboardRef.current)}
              onNavigateToSelfSettings={() => navigateTo("profile")}
            />
          ) : (
            <HomePage
              onNavigate={navigateTo}
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery("")}
            />
          )}
          </Suspense>
          </LoadError>
          {currentRoute === "home" ? <HomeFooter onNavigate={navigateTo} /> : <Footer />}
        </PageWrapper>
        </div>

        <AuthModal />
      </div>
    </MotionConfig>
  );
}

export default App;
