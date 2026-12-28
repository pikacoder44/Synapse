import { LoadError } from "@/components/common/LoadError";
import { prefersReducedMotion, useReducedMotion } from "@/motion/reducedMotion";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { Shape } from "@/components/common/Shape";
import { PageSkeleton } from "@/components/common/Skeleton";
import { RouteWipe } from "@/motion/RouteWipe";
import { useAuth } from "@/context/AuthContext";
import { AuthModal } from "@/components/auth/AuthModal";
import { HomePage } from "@/pages/HomePage";
import { AppHeader } from "@/components/layout/AppHeader";
import { Footer } from "@/components/layout/Footer";
import { SmoothScroll } from "@/components/providers/SmoothScrollProvider";
import { MotionConfig } from "motion/react";
import { PageWrapper } from "@/components/layout/PageWrapper";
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

const AuthPage = lazy(() => import("@/components/auth/AuthPage").then((m) => ({ default: m.AuthPage })));
const ScaleGuessPage = lazy(() => import("@/games/scale-guess/ScaleGuessPage").then((m) => ({ default: m.ScaleGuessPage })));
const NotColorBlindPage = lazy(() => import("@/games/not-color-blind/NotColorBlindPage").then((m) => ({ default: m.NotColorBlindPage })));
const HumanBenchmarkPage = lazy(() => import("@/games/human-benchmark/HumanBenchmarkPage").then((m) => ({ default: m.HumanBenchmarkPage })));
const ScaleGuessLeaderboardPage = lazy(() => import("@/games/scale-guess/ScaleGuessLeaderboardPage").then((m) => ({ default: m.ScaleGuessLeaderboardPage })));
const NotColorBlindLeaderboardPage = lazy(() => import("@/games/not-color-blind/NotColorBlindLeaderboardPage").then((m) => ({ default: m.NotColorBlindLeaderboardPage })));
const HumanBenchmarkLeaderboardPage = lazy(() => import("@/games/human-benchmark/HumanBenchmarkLeaderboardPage").then((m) => ({ default: m.HumanBenchmarkLeaderboardPage })));
const ProfilePage = lazy(() => import("@/pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const PublicProfilePage = lazy(() => import("@/pages/PublicProfilePage").then((m) => ({ default: m.PublicProfilePage })));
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

interface RouteState {
  route: AppRoute;
  identifier?: string;
  category?: ScaleCategoryId;
}

/** The full-page auth form; wide screens stand three things on the floor beside it. */
function AuthScreen({ mode, onDone }: { mode: "login" | "register"; onDone: () => void }) {
  return (
    <main className="flex-1 w-full max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 py-10 grid lg:grid-cols-[minmax(0,1fr)_420px] gap-12 items-stretch">
      <div className="relative overflow-hidden hidden lg:flex items-end justify-center gap-8 min-h-[520px] pb-16" aria-hidden="true">
        <div className="floor" />
        <Shape id="giraffe" className="relative w-44 h-96 text-tangerine anim-drop" />
        <Shape id="human" className="relative w-20 h-44 text-foreground anim-drop [animation-delay:90ms]" />
        <Shape id="rabbit" className="relative w-24 h-24 text-lime anim-drop [animation-delay:180ms]" />
      </div>
      <div className="slab notch self-start w-full min-w-0 max-w-[452px] mx-auto p-4 sm:p-6">
        <AuthPage key={mode} initialMode={mode} onSuccess={onDone} onClose={onDone} />
      </div>
    </main>
  );
}

function getRouteInfoFromPath(pathname: string, search = window.location.search): RouteState {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  const searchParams = new URLSearchParams(search);
  const cat = searchParams.get("category") as ScaleCategoryId | null;
  const category = cat || undefined;

  if (
    path === "/games/scale-guess/leaderboard" ||
    path === "/scaleguess/leaderboard" ||
    path === "/leaderboard"
  ) {
    return { route: "scaleGuessLeaderboard" };
  }
  if (path === "/games/scale-guess" || path === "/scaleguess") {
    return { route: "scaleGuess", category };
  }
  if (
    path === "/games/not-color-blind/leaderboard" ||
    path === "/notcolorblind/leaderboard"
  ) {
    return { route: "notColorBlindLeaderboard" };
  }
  if (path === "/games/not-color-blind" || path === "/notcolorblind") {
    return { route: "notColorBlind" };
  }
  if (
    path === "/games/human-benchmark/leaderboard" ||
    path === "/humanbenchmark/leaderboard"
  ) {
    return { route: "humanBenchmarkLeaderboard" };
  }
  if (path === "/games/human-benchmark" || path === "/humanbenchmark") {
    return { route: "humanBenchmark" };
  }
  if (path === "/login") return { route: "login" };
  if (path === "/register") return { route: "register" };
  if (path === "/profile") return { route: "profile" };
  if (path.startsWith("/profile/") || path.startsWith("/user/")) {
    const rawSegments = pathname.split("/").filter(Boolean);
    const id = rawSegments[1] || "";
    return { route: "publicProfile", identifier: id };
  }
  return { route: "home" };
}

export function App() {
  const { openLogin, openRegister } = useAuth();

  const [routeState, setRouteState] = useState<RouteState>(() =>
    getRouteInfoFromPath(window.location.pathname),
  );
  const [searchQuery, setSearchQuery] = useState("");

  // The wipe plays for in-app navigation only, never for back and forward
  const [wipe, setWipe] = useState<{ id: number; game?: string } | null>(null);
  const pendingRoute = useRef(0);
  const show = (next: RouteState) => {
    clearTimeout(pendingRoute.current);
    // Typing in the header search moves home at once: a delayed switch would let the old page take focus back
    const typing = (document.activeElement as HTMLInputElement | null)?.type === "search";
    if (next.route === routeState.route || typing || prefersReducedMotion()) {
      setRouteState(next);
      return;
    }
    const game = next.route.startsWith("scaleGuess") ? "scale-guess" : next.route.startsWith("notColorBlind") ? "not-color-blind" : next.route.startsWith("humanBenchmark") ? "human-benchmark" : undefined;
    setWipe((w) => ({ id: (w?.id ?? 0) + 1, game }));
    pendingRoute.current = window.setTimeout(() => setRouteState(next), 180);
  };

  const currentRoute = routeState.route;
  const reduced = useReducedMotion();
  const publicProfileIdentifier = routeState.identifier;

  useEffect(() => {
    function handleLocation() {
      clearTimeout(pendingRoute.current);
      setRouteState(getRouteInfoFromPath(window.location.pathname));
    }

    window.addEventListener("popstate", handleLocation);
    return () => window.removeEventListener("popstate", handleLocation);
  }, []);

  const navigateTo = (
    route: AppRoute,
    param?: string | number,
    category?: ScaleCategoryId,
  ) => {
    if (route === "publicProfile" && param !== undefined) {
      const id = String(param);
      show({ route: "publicProfile", identifier: id });
      const targetPath = /^\d+$/.test(id) ? `/profile/${id}` : `/user/${encodeURIComponent(id)}`;
      if (window.location.pathname !== targetPath) {
        history.pushState(null, "", targetPath);
      }
      return;
    }

    const canonicalRoute = route === "leaderboard" ? "scaleGuessLeaderboard" : route;
    show({ route: canonicalRoute, category });

    const targetPath =
      canonicalRoute === "home"
        ? "/"
        : canonicalRoute === "scaleGuess"
        ? category
          ? `/games/scale-guess?category=${category}`
          : "/games/scale-guess"
        : canonicalRoute === "scaleGuessLeaderboard"
        ? "/games/scale-guess/leaderboard"
        : canonicalRoute === "notColorBlind"
        ? "/games/not-color-blind"
        : canonicalRoute === "notColorBlindLeaderboard"
        ? "/games/not-color-blind/leaderboard"
        : canonicalRoute === "humanBenchmark"
        ? "/games/human-benchmark"
        : canonicalRoute === "humanBenchmarkLeaderboard"
        ? "/games/human-benchmark/leaderboard"
        : `/${canonicalRoute}`;

    if (`${window.location.pathname}${window.location.search}` !== targetPath) {
      history.pushState(null, "", targetPath);
    }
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

  const pageKey =
    currentRoute === "publicProfile"
      ? `publicProfile-${publicProfileIdentifier || 1}`
      : currentRoute;

  const lastLeaderboardRef = useRef<AppRoute>("scaleGuessLeaderboard");
  useEffect(() => {
    const title = ROUTE_TITLES[currentRoute];
    document.title = title ? `${title} · Synapse` : HOME_TITLE;
    if (currentRoute.endsWith("Leaderboard")) lastLeaderboardRef.current = currentRoute;
  }, [currentRoute]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pageKey]);

  return (
    <MotionConfig reducedMotion={reduced ? "always" : "never"}>
      <SmoothScroll enabled={currentRoute === "home" || currentRoute === "profile" || currentRoute === "publicProfile" || currentRoute.toLowerCase().endsWith("leaderboard")} />
      {wipe && <RouteWipe key={wipe.id} game={wipe.game} />}
      <div className="min-h-svh flex flex-col">
        <AppHeader
          currentRoute={currentRoute}
          onNavigate={navigateTo}
          onSignIn={() => (opensAuthInPlace ? openLogin() : navigateTo("login"))}
          onRegister={() => (opensAuthInPlace ? openRegister() : navigateTo("register"))}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <PageWrapper key={pageKey}>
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
        </PageWrapper>

        <Footer />
        <AuthModal />
      </div>
    </MotionConfig>
  );
}

export default App;
