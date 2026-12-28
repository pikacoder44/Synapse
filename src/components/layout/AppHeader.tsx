import { useState } from "react";
import { LogOut, Menu, Search, X } from "lucide-react";
import { motion } from "motion/react";
import { SPRING } from "@/motion/tokens";
import { useAuth } from "@/context/AuthContext";
import { Dialog } from "@/components/common/Dialog";
import { Logo } from "@/components/common/Logo";
import { PlayerAvatar } from "@/components/common/PlayerAvatar";
import type { AppRoute } from "@/App";

interface AppHeaderProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onSignIn: () => void;
  onRegister: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

function SearchField({
  value,
  onChange,
  className = "",
  collapsible = false,
}: {
  value: string;
  /** An icon until focused or filled. */
  collapsible?: boolean;
  onChange: (query: string) => void;
  className?: string;
}) {
  return (
    <div className={collapsible ? "search-pop" : "relative"} data-open={!!value || undefined}>
      <Search
        className="size-4 z-10 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      />
      <input
        type="search"
        aria-label="Search games"
        placeholder="Search games"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            onChange("");
          }
        }}
        className={`field ${collapsible ? "" : "pl-9 pr-11"} ${className}`}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-0 top-1/2 -translate-y-1/2 size-11 flex items-center justify-center text-soft hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

const LEADERBOARDS: { route: AppRoute; label: string }[] = [
  { route: "scaleGuessLeaderboard", label: "ScaleGuess leaderboard" },
  { route: "notColorBlindLeaderboard", label: "Not Color Blind leaderboard" },
  { route: "humanBenchmarkLeaderboard", label: "Human Benchmark leaderboard" },
];

export function AppHeader({
  currentRoute,
  onNavigate,
  onSignIn,
  onRegister,
  searchQuery,
  onSearchChange,
}: AppHeaderProps) {
  const { user, isAuthenticated, isLoading, openLogin, logout, signOutFailed } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const signedInUser = isAuthenticated ? user : null;
  const isLeaderboard = LEADERBOARDS.some((l) => l.route === currentRoute);

  const openStats = () => (signedInUser ? onNavigate("profile") : openLogin());

  const avatar = signedInUser && (
    <span aria-hidden="true" className="contents">
      <PlayerAvatar
        name={signedInUser.username}
        src={signedInUser.avatarUrl || signedInUser.profilePicture}
        size={32}
      />
    </span>
  );

  const navItem = (label: string, active: boolean, onClick: () => void, id?: string) => (
    <button
      type="button"
      id={id}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className="type-ui relative h-14 px-3 text-soft hover:text-foreground transition-colors aria-[current]:text-foreground"
    >
      {label}
      {active && <motion.span layoutId="nav-ink" className="absolute inset-x-0 -bottom-px h-1 bg-tangerine" transition={SPRING} />}
    </button>
  );

  const menuItem = (label: string, onClick: () => void, route?: AppRoute) => (
    <button
      type="button"
      aria-current={route && route === currentRoute ? "page" : undefined}
      onClick={() => {
        setIsMenuOpen(false);
        onClick();
      }}
      className="h-12 px-3 -mx-3 rounded-md text-left text-base font-medium text-soft hover:bg-secondary hover:text-foreground aria-[current]:text-foreground"
    >
      {label}
    </button>
  );

  return (
    // layoutRoot: the header is sticky, so a scroll jump must not count as movement of the ink
    <motion.header layoutRoot className="app-header sticky top-0 z-30 h-14 px-4 sm:px-6 lg:px-8 flex items-center gap-2 max-[359px]:gap-0.5 lg:gap-6 bg-section border-b">
      <button
        type="button"
        onClick={() => onNavigate("home")}
        aria-label="Synapse home"
        className="h-11 shrink-0"
      >
        {/* mt-px: the header border would leave it on a half pixel */}
        <Logo className="h-6 w-auto mt-px" />
      </button>

      <nav aria-label="Main" className="hidden lg:flex items-center gap-2">
        {navItem("Games", currentRoute === "home", () => onNavigate("home"))}
        {navItem(
          "Leaderboards",
          isLeaderboard,
          () => onNavigate("scaleGuessLeaderboard"),
          "open-leaderboard-btn",
        )}
        {navItem("My stats", currentRoute === "profile", openStats)}
      </nav>

      <div className="hidden lg:block ml-auto">
        <SearchField
          collapsible
          value={searchQuery}
          onChange={(query) => {
            onSearchChange(query);
            onNavigate("home");
          }}
          className="h-10 text-sm"
        />
      </div>

      {signedInUser && signOutFailed && (
        <p role="alert" className="type-caption text-destructive absolute top-full inset-x-0 bg-section border-b px-4 py-2 text-center">
          Sign out failed. You are still signed in. Try again.
        </p>
      )}

      {signedInUser ? (
        <div className="flex items-center ml-auto lg:ml-0">
          <button
            type="button"
            onClick={() => onNavigate("profile")}
            aria-label={`${signedInUser.name || `@${signedInUser.username}`}, your profile`}
            className="btn btn-ghost px-1.5 lg:pr-3"
          >
            {avatar}
            <span className="type-ui hidden lg:block max-w-40 truncate">
              {signedInUser.name || `@${signedInUser.username}`}
            </span>
          </button>
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            title="Sign out"
            className="btn btn-ghost btn-icon hidden lg:inline-flex"
          >
            <LogOut />
          </button>
        </div>
      ) : isLoading ? (
        // A returning player: their name is on its way, so no "Sign in" in between
        <div aria-hidden="true" className="late flex items-center gap-2 h-11 px-1.5 lg:pr-14 ml-auto lg:ml-0">
          <span className="skeleton size-8 !rounded-full" />
          <span className="skeleton w-20 h-4 hidden lg:block" />
        </div>
      ) : (
        <div className="flex items-center gap-2 ml-auto lg:ml-0">
          <button type="button" onClick={onSignIn} className="btn btn-ghost">
            Sign in
          </button>
          <button
            type="button"
            onClick={onRegister}
            className="btn btn-secondary hidden lg:inline-flex"
          >
            Register
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsMenuOpen(true)}
        aria-label="Menu"
        aria-haspopup="dialog"
        className="btn btn-ghost btn-icon -mr-3 lg:hidden"
      >
        <Menu />
      </button>

      <Dialog
        open={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        labelledBy="menu-title"
        className="dialog-sheet"
      >
        <div className="flex items-center justify-between h-14 shrink-0 px-4 sm:px-6 border-b">
          <h2 id="menu-title" className="type-heading">
            <Logo className="h-6 w-auto" />
            <span className="sr-only">Menu</span>
          </h2>
          <button
            type="button"
            onClick={() => setIsMenuOpen(false)}
            aria-label="Close menu"
            data-autofocus
            className="btn btn-ghost btn-icon -mr-3"
          >
            <X />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-4 sm:px-6 py-4 flex flex-col">
          <form
            role="search"
            className="mb-3"
            onSubmit={(e) => {
              e.preventDefault();
              setIsMenuOpen(false);
              onNavigate("home");
            }}
          >
            <SearchField value={searchQuery} onChange={onSearchChange} />
          </form>
          {menuItem("Games", () => onNavigate("home"), "home")}
          {LEADERBOARDS.map((l) => (
            <div key={l.route} className="contents">
              {menuItem(l.label, () => onNavigate(l.route), l.route)}
            </div>
          ))}
          {menuItem("My stats", openStats, "profile")}
          <hr className="my-3" />
          {signedInUser ? (
            <>
              <div className="h-12 flex items-center gap-3">
                {avatar}
                <span className="truncate">{signedInUser.name || `@${signedInUser.username}`}</span>
              </div>
              {menuItem("Sign out", logout)}
            </>
          ) : (
            <>
              {menuItem("Register", onRegister)}
              {menuItem("Sign in", onSignIn)}
            </>
          )}
        </div>
      </Dialog>
    </motion.header>
  );
}
