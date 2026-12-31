# AGENTS.md — System Architecture & Rules for AI Agents

This document is the canonical source of truth for AI agents (including Claude Code, Gemini CLI, Antigravity, and other coding assistants) and human developers working on the **Synapse** platform.

---

## 1. Platform Purpose & Cognitive Multi-Game Architecture

**Synapse** is a full-stack, multi-game cognitive training platform designed to sharpen mental agility, spatial intuition, and perceptual memory through rapid, calibrated micro-games. The architecture is built around an extensible multi-game workspace sharing core platform services (authentication, user profiles, scores, global leaderboards, and puzzle catalogs).

### Active Games

| Game | Workspace Path / Route | Cognitive Domain | Description |
| :--- | :--- | :--- | :--- |
| **ScaleGuess** | `/games/scale-guess`<br>`/scaleGuess` | Spatial Estimation | Players drag, pan, zoom, and resize 2D SVG silhouettes to estimate real-world dimensions against calibrated reference objects (5 rounds, scored out of 500). Driven by real-world metric scales (meters) and logarithmic scoring curves. |
| **Not Color Blind** | `/games/not-color-blind`<br>`/notColorBlind` | HSB Visual Memory Recall | Players observe dynamic target color swatches across hue, saturation, and brightness (HSB) color spaces before decay, reconstructing the exact color parameters from visual memory (5 rounds, scored out of 500). |
| **Human Benchmark** | `/games/human-benchmark`<br>`/humanBenchmark` | Visual Reaction Speed | Players test raw neural response time by reacting to sudden high-contrast visual color flashes with millisecond resolution (5 rounds, ranked by lowest average ms response latency). |

### Architectural Vision for Additional Games
Each game in Synapse is structured to be modular and self-contained:
- **Game Engine Isolation:** Game state machines, coordinate math, and mechanics live strictly within their dedicated domain directory (`src/games/<game-id>/`).
- **Standardized Route Architecture:**
  - Game Page: `/games/<game-id>`
  - Dedicated Leaderboard Page: `/games/<game-id>/leaderboard`
- **Shared Contracts:** Games integrate with shared platform abstractions for authentication, session submission, score storage, and leaderboard aggregation.
- **Future Expansions:** Modular foundation accommodates upcoming titles such as `SequenceMind` (working memory grid sequencing) and `FlashCount` (subitizing and sensory perception).

### Technology Stack

- **Frontend:**
  - **Framework:** React 19 (`react`, `react-dom`) with TypeScript.
  - **Bundler & Dev Server:** Vite 8 (`@vitejs/plugin-react`).
  - **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`), custom CSS variables (OKLCH color system) in `src/styles.css`.
  - **Animation & Motion:** Motion (`motion`) for layout and physics-based transitions. No second animation library.
  - **Artwork:** home page images are pre-rendered from `scripts/artwork/` (Blender, not a project dependency). No WebGL in the client.
  - **Smooth scroll:** `lenis` (`lenis/react`), browsing routes only.
  - **Fonts:** Anybody (display) and Geist (UI), self-hosted in `public/fonts/` with their OFL files.
  - **Icons:** Lucide React (`lucide-react`).
  - **Auth Client:** `@react-oauth/google`. The browser never talks to Supabase.
- **Backend:**
  - **Framework:** Express 5 (`express`) on Node.js.
  - **Language & Runtime:** TypeScript (`tsx` for dev watch mode, `tsc` for production build).
  - **Shared counters and cache:** `@upstash/redis`, optional.
  - **Database:** PostgreSQL (`pg` `Pool`) with automatic in-memory SQL mock fallback when `DATABASE_URL` is unconfigured.
  - **Auth & Security:** `bcryptjs` (password hashing with 12 salt rounds), `jsonwebtoken` (JWT in an HttpOnly cookie), `google-auth-library` (Google ID token validation), `cors`.
- **Tooling:**
  - **Linter:** `oxlint` (configured via `.oxlintrc.json`).
  - **Process Runner:** `concurrently` (runs server and Vite client concurrently).

---

## 2. Directory Layout & Multi-Game Workspace Organization

```
.
├── .agents/skills/            # Curated AI agent skills library (DO NOT delete or modify existing skills)
├── .claude/                   # Claude Code integration files and skills symlinks
├── public/                    # Static assets served as-is by Vite (silhouettes, fonts, banners)
│   ├── assets/banners/        # Older game banner artworks
│   ├── assets/brand/          # Logo files, generated
│   ├── fonts/                 # anybody.woff2, geist.woff2 and licences
│   └── silhouettes/           # Zero-padded single-path SVGs + ATTRIBUTION.md
├── scripts/brand/             # Logo files from src/data/logo.json
├── scripts/artwork/           # Blender scenes for the home page images
├── scripts/silhouettes/       # Silhouette pipeline: items.json, sources.json, fetch, build/verify
├── server/                    # Express backend application
│   ├── src/
│   │   ├── index.ts           # Express server entry point, CORS, routing, and /api/health
│   │   ├── db.ts              # PostgreSQL connection pool & mock in-memory fallback store
│   │   ├── middleware/        # Express middlewares (auth.ts: optionalAuth & requireAuth)
│   │   └── routes/            # Modular API endpoints
│   │       ├── auth/          # Authentication routes (login, register, google, github, me)
│   │       ├── scores/        # Scores & leaderboard endpoints (submit, me, leaderboard, user)
│   │       ├── notColorBlind.ts # Not Color Blind scores and leaderboard router
│   │       ├── humanBenchmark.ts # Human Benchmark reaction scores and leaderboard router
│   │       └── puzzles.ts     # Puzzles & catalog endpoints (session, daily, items)
│   ├── scripts/               # Server puzzle data pipeline (silhouettes come from scripts/silhouettes/)
│   ├── package.json           # Server dependencies and scripts (CommonJS)
│   └── tsconfig.json          # Server TypeScript configuration
├── src/                       # React client application (ESM, path alias: "@/")
│   ├── App.tsx                # Platform application shell, navigation state, and topbar
│   ├── main.tsx               # React DOM root render, Google OAuth provider
│   ├── styles.css             # Tailwind v4 stylesheet and OKLCH color tokens
│   ├── components/            # auth, common, game, result, home, layout, leaderboard, profile, providers
│   ├── motion/                # Motion tokens, usePageChange, lazyPage, useSequence, Counter (no game imports)
│   ├── context/               # Global state providers (AuthContext.tsx)
│   ├── data/                  # Game catalog definitions, puzzle sets, and mock metrics
│   ├── games/                 # Multi-game modular engine workspace:
│   │   ├── scale-guess/       # Dedicated ScaleGuess game modules, pages, and leaderboard
│   │   ├── not-color-blind/   # Dedicated Not Color Blind HSB memory game modules, pages, and leaderboard
│   │   └── human-benchmark/  # Dedicated Human Benchmark visual reaction speed game modules, pages, and leaderboard
│   ├── hooks/                 # Reusable React hooks (useCamera, useTheme, etc.)
│   ├── lib/                   # Shared client utilities & API clients (authApi.ts, scoreApi.ts, notColorBlindApi.ts, humanBenchmarkApi.ts)
│   ├── pages/                 # Full-page platform route views
│   └── types/                 # Shared TypeScript interfaces
├── package.json               # Root and client dependencies and scripts
└── vite.config.ts             # Vite configuration with proxy /api -> :3001
```

### Modular Code Placement & Routing Guidelines

1. **Game Workspace Convention (`src/games/<game-id>/`):**
   - Every game lives in its dedicated subdirectory under `src/games/<game-id>/`.
   - Contains all game-specific state machines, UI components, calculation algorithms, and dedicated pages.
   - Standard route architecture:
     - Game Page: `/games/<game-id>`
     - Dedicated Leaderboard Page: `/games/<game-id>/leaderboard`
2. **Shared Services:** Place cross-cutting logic in `src/lib/`, `src/components/ui/`, or `server/src/`. Never import game-specific internals into platform-wide hubs.
3. **SVG Assets:** Silhouettes are generated into `public/silhouettes/` by `scripts/silhouettes/` and catalogued in `src/data/catalog.json`.
4. **Backend Endpoints:** Add modular sub-routers under `server/src/routes/` and mount them in `server/src/routes/scores/` or `server/src/index.ts`.

---

## 3. Key Shared Platform Services

### 3.1 Database Schema (`server/src/db.ts`)
The persistence layer operates in **dual-mode**:
- **PostgreSQL / Supabase:** Production and staging environments use a pooled connection (`pg.Pool`) with SSL.
- **In-Memory SQL Mock Store:** When `DATABASE_URL` is omitted or contains placeholder values (`<password>`, `<project-ref>`), the server boots with an in-memory SQL mock store containing seeded profiles, puzzles, and test results.

#### Core Tables:
- **`users`:** Identity records containing `username`, `name`, `email`, `password` (bcrypt hash, nullable for OAuth), `google_id`, `github_id`, `avatar_url` (TEXT for arbitrary URLs or base64 data), `email_verified`, `is_history_public`, and timestamps. Case-insensitive unique indexes on `LOWER(username)` and `LOWER(email)`.
- **`game_results`:** ScaleGuess historical game records storing `user_id` (foreign key to `users(id)`), `mode` (`daily` vs `practice`), `date` (`YYYY-MM-DD`), `total_score` (0–500), `average_error` (percentage error), `elapsed_ms` (time taken in milliseconds), `rounds` (JSONB round breakdowns), and `completed_at`.
- **`not_color_blind_scores`:** Not Color Blind records (`score` 0-500, `target_hsb`, `predicted_hsb`, `time_taken_seconds`).
- **`users.session_version` and `users.recovery_key_hash`:** a token is valid only while its `ver` claim (absent = 0) matches the version; a password change or reset raises it. The recovery key is stored as SHA-256 and works once.
- **`app_user_id` and `submission_id`:** Not Color Blind rows belong to `app_user_id` (the old `user_id UUID` column is unused but kept). All three score tables have `submission_id`, unique per player, so a resent match is stored once.
- **`revoked_sessions`, `rate_limits`:** signed-out token hashes and fixed-window request counts, shared by every server instance.
- **Initialization** (`initDb`, `server/src/ready.ts`): retried with capped backoff until it succeeds; other routes answer 503 meanwhile. One transaction behind an advisory lock. New DDL must be additive and go through `run()` (skips `CREATE TABLE`, `ADD COLUMN`, `CREATE INDEX` already applied) or be guarded by a catalog check. Never serve in-memory data when `DATABASE_URL` is set.
- **Row level security** is enabled on every table with no policy: the Supabase publishable key reaches none of them; the server connects as the table owner.
- **`human_benchmark_scores`:** Human Benchmark records (`average_reaction_ms`, `rounds` JSONB array of ms values, `player_name`, `user_id`).
- **`puzzle_items`:** Object catalog storing `id`, `name`, `category` (`macro`, `micro`, `everyday`, `cosmic`), `actual_measurement_meters` (ground-truth metric size), `axis` (`height`, `width`, `length`, `diameter`), `svg_url`, `view_box` (JSONB `{ x, y, width, height }`), `source`, and timestamps.
- **`puzzles`:** Puzzle pairings containing `id`, `reference_item_id` (FK to `puzzle_items`), `target_item_id` (FK to `puzzle_items`), `category`, `puzzle_type` (`standard`, `daily`), and `active_date`.

### 3.2 Global Leaderboard System
The leaderboard system ranks player performances across game modes with strict determinism.

- **ScaleGuess Ranking Hierarchy (4-Tier Tie-Breaker):**
  1. `total_score DESC` — Highest cumulative score wins.
  2. `average_error ASC` — Lowest average error percentage breaks score ties.
  3. `elapsed_ms ASC` — Faster completion breaks precision ties.
  4. `completed_at ASC` — Earliest submission wins final tie-breaker.
- **Not Color Blind Ranking:**
  1. `score DESC` — Highest recall score wins.
  2. `time_taken_seconds ASC` — Faster recall breaks ties.
- **Human Benchmark Ranking:**
  1. `average_reaction_ms ASC` — Lowest average reaction latency in milliseconds wins (fastest neural reflex).
  2. `created_at ASC` — Earliest submission breaks latency ties.

### 3.3 REST APIs

| Endpoint | Method | Description | Auth Required |
| :--- | :--- | :--- | :--- |
| `/api/health` | GET | `connected`, `initialized` and latency; 503 unless both are true. No error text | No |
| `/api/auth/register` | POST | Register with username and password (an email is ignored) | No |
| `/api/auth/login` | POST | Login with username/email and password; sets the session cookie | No |
| `/api/auth/google` | POST | Google ID token, or access token issued to this client | No |
| `/api/auth/github` | POST | Exchange a GitHub OAuth code | No |
| `/api/auth/password` | POST | Change password (current password required); ends other sessions and drops the recovery key | Required |
| `/api/auth/password/recovery-key` | POST | Create the one recovery key (current password required), shown once | Required |
| `/api/auth/password/reset` | POST | `username`, `recoveryKey`, `newPassword` | No |
| `/api/auth/logout` | POST | Revoke the session and clear the cookie | No |
| `/api/auth/session` | POST | Trade a Bearer token stored by an older client for the cookie | Bearer |
| `/api/auth/me` | GET | Fetch the signed-in user | Required |
| `/api/auth/profile` | PUT, PATCH | Update name and avatar. Changing the avatar requires `previousAvatarUrl` | Required |
| `/api/scores` | POST | ScaleGuess match: five `rounds` of different objects (`targetId`, `guess`, `elapsedMs`); sizes and scores come from the server | Required |
| `/api/scores/me` | GET | Fetch authenticated player's personal score history | Required |
| `/api/scores/leaderboard` | GET | Retrieve ScaleGuess global top 10, best result per player (no query filters) | No |
| `/api/scores/user/:id` | GET | Fetch public player profile and recent match history | No |
| `/api/scores/not-color-blind` | POST | Five `rounds` of `targetHsb`, `predictedHsb`, `timeTakenSeconds`; the server computes the score | Required |
| `/api/scores/not-color-blind/leaderboard` | GET | Fetch Not Color Blind top 50 rankings | No |
| `/api/scores/not-color-blind/user/:userId` | GET | Fetch Not Color Blind player score history | No |
| `/api/scores/human-benchmark` | POST | Five `rounds` of at least 100 ms (stored up to one hour); the server computes the average | Required |
| `/api/scores/human-benchmark/leaderboard` | GET | Fetch Human Benchmark top 50 fastest reflex rankings | No |
| `/api/scores/human-benchmark/user/:userId` | GET | Fetch Human Benchmark player reflex history | No |
| `/api/puzzles/session` | GET | Retrieve a set of 5 randomized calibrated puzzle pairs | No |
| `/api/puzzles/daily` | GET | Retrieve today's deterministic daily challenge set | No |
| `/api/puzzles/items` | GET | List catalogued reference and target items | No |
| `/api/puzzles/seed` | POST | Upsert puzzles from the JSON files | `SEED_SECRET` header, else 404 |

"Required" means `requireAuth`: a request without a valid session (cookie, or Bearer for scripts) gets 401. Guests can play all three games; their results are not saved on the server.

### 3.4 Visual Design: "Solid Play", palette "Premium Obsidian"

Beauty, interactivity and motion take priority over minimalism. A screen that is merely tidy is not finished. Game copy stays short.

#### Identity
Every object has thickness. Silhouettes are solid cut-outs, buttons are keys with an edge that compresses, panels are slabs with a hard offset side.
1. **Extrusion:** depth is a solid, hard-edged offset in a darker shade. Never glow, blur or soft shadow.
2. **Elastic type:** the display face is wide; a result verdict widens as it lands (`.anim-widen`, a `scaleX`). Never animate `font-stretch`: it lays the text out again on every frame.
3. **Cut corner:** large panels and primary keys have one notched top-right corner (`.notch`). No pill shapes.
4. **One colour per game**, set with `data-game`: tangerine (ScaleGuess), lime (Human Benchmark), neutral white (Not Color Blind).

**Banned:** backdrop blur, coloured glows, radial or decorative gradients, blobs, emoji, pulsing decoration, shimmer, nested cards. Hue ramps on colour sliders are data and stay.

#### Logo
Two cell bodies reaching for each other across a gap: a synapse, and an S. The top half (the signal) is tangerine, the bottom half and the word take the text colour.
- Geometry lives once, in `src/data/logo.json`. In the app use `Logo`, `LogoMark` or `LogoWord` (`components/common/Logo.tsx`); after changing the geometry run `node scripts/brand/build.mjs`, which writes `public/favicon.svg`, `public/favicon.ico` and `public/assets/brand/` (icons, link preview image).
- The mark is drawn on a 24 unit grid: show it 12, 24 or 48px high for whole-pixel edges. Keep at least 4 units (the gap) clear around it.
- On light backgrounds use the `-light` files (darker orange, 3.7:1); in one colour use `-mono`. In the neutral room it turns grey by itself.
- Icons, manifest and link preview tags are in `index.html` and `public/manifest.webmanifest`; `test/brand.test.ts` checks the files and sizes. The production address is `SITE_ORIGIN` in `src/lib/routes.ts`; the canonical link is set per route in `App.tsx`. The manifest only names and dresses the app: no service worker.
- The word is drawn, not typed: never set "Synapse" in Anybody as a logo. No gradient, outline, shadow or rotation.

#### Type
Anybody (variable weight and width, OFL) for display; Geist (variable, OFL) for UI and body, with tabular figures. Use the classes, not ad-hoc sizes.

| Class | Use |
| :--- | :--- |
| `.hero-title` / `.section-title` / `.cover-title` | Home page only: Anybody at 106 to 112% width, weight 850. Sentence case |
| `.type-hero` | Result verdict, profile name |
| `.type-title` | Page h1, dialog title |
| `.type-heading` | Section headings, game bar |
| `.type-body` / `.type-ui` / `.type-caption` | Text, controls and tables, labels |
| `.score-xl` / `.score-lg` / `.value` | One per result screen, secondary numbers, inline measurements |

Animated digits go through `<Counter>` (fixed-width cells, final value for screen readers). Minimum text 13px (12px in the footer), inputs 16px, sentence case.

#### Colour
Tokens live in `src/styles.css`. The theme is neutral charcoal: no purple or aubergine anywhere, no tinted shadows. Depth comes from layered surfaces, fine borders and solid near-black extrusion.

| Token | Value | Use |
| :--- | :--- | :--- |
| `--well` | `#08090b` | Sunken tracks, solid shadows |
| `--background` | `#101114` | Page |
| `--section` | `#15171b` | Header, footer, alternate bands, game board |
| `--card` | `#1c1f25` | Elevated surfaces, home collection band |
| `--secondary` / `--accent` | `#252932` / `#2e333d` | Interactive surfaces, hover |
| `--border` | `#30343d` | Decorative borders |
| `--input` | `#747884` | Control borders (3:1) |
| `--foreground` / `--soft` / `--muted-foreground` | `#f5f3ee` / `#a5a7af` / `#989ba5` | Text. Muted is lighter than `#777b85`, which fails 4.5:1 |

Accents (OKLCH): `--tangerine`, `--lime`, `--cyan`, `--coral`, `--blue`. Also `--primary`, `--edge`, `--backdrop`, `--board-grid`. Use tokens, never hex in components (`index.html`, `scripts/brand/build.mjs` and the credits template repeat `--background`; the artwork scenes repeat the palette), and never dim text with opacity. Hue ramps on colour controls are data.
- `[data-game="not-color-blind"]` is a **neutral room**: zero chroma everywhere, header, footer and dialogs included (`:root:has(main[data-game="not-color-blind"])`), because colour judgement needs it. Guess is dashed, truth is solid, so they differ without hue.
- Silhouettes shown outside the board are CSS masks (`Shape`) so they take a token colour on any surface.

#### Layout and components
4px grid; 4px radius on controls and slabs, 8px on dialogs and game surfaces; circles only for avatars, knobs and handles. Building blocks: `.btn` + `.btn-primary|secondary|ghost` (+ `.btn-lg`, `.btn-icon`), `.slab`, `.notch`, `.floor` (the perspective measuring floor: sign-in page, result stages, empty states), `.skeleton`, `.field`, `.tabs`/`.tab`, `Tabs`, `Dialog`, `Shape`, `ArcadeButton`, `MatchStage`. `components/ui/*` is unused; do not grow it.

#### Artwork
- The catalogue silhouettes as solid painted figures on a studio set, one set per game and per ScaleGuess category. Files: `public/assets/home/*.webp`; scenes: `scripts/artwork/scenes.py` (how to render is at the top of the file).
- Figures standing together in the key art and the ScaleGuess cover are at true relative size (one unit is one metre).
- The hero and podium studios are the page colour, and a CSS mask fades their edges; covers leave the top for text and the floor for buttons.
- Decorative: `alt=""`. Below the first screen `loading="lazy"`. At most 120 KB for the hero, 60 KB for any other image.

#### Motion
- Tokens in `src/motion/tokens.ts` (mirrored as `--dur-*`): press 90ms (feedback, leaving a page), fast 160 (hover, closing), base 240 (opening, arriving), slow 420 (results), count 800/1200, stagger 60; `SPRING`, `SPRING_POP`; easing `--ease-out`, `--ease-in-out`, `--ease-pop`. No other durations.
- Animate transform, opacity and clip-path only, never width, height, left or `font-stretch`. A marker on a track moves by `translateX(…cqw)` inside an `@container`. `motion` or CSS only.
- **Page changes** (`usePageChange`): wait for the page's code while the old page stays (at most 400ms), fade out 90ms, then draw the new page already at its scroll position and let it fade in over 240ms with 8px of movement. Pages that share a frame (the three leaderboards; sign in and register) swap in place. The first page, header search and reduced motion do not animate. The page entrance is the only entrance: do not add drops, rises or staggers to what a page shows on arrival (the hero plays its own on the first load only).
- **Pages** are `lazyPage` entries in `src/pages/registry.ts`, fetched ahead when the browser is idle. Do not use `React.lazy` directly: a shown fallback stays for at least 300ms.
- **History:** push entries with `pushEntry` (`src/lib/scrollPlaces.ts`) and pass `history.state` to `replaceState`; scroll restoration depends on the index stored there. Back closes the sign-in dialog.
- **Dialogs:** `Dialog` fades in and out by itself, keeps its content until it is gone and locks the page only while open. `instantExit` when something timed is behind it; `.dialog-sheet` for the phone menu.
- **Loading:** `useAnswer` for page data (last answer at once, refresh behind it, error with retry). A placeholder has the size of what replaces it and the class `late`, so a wait under 150ms shows nothing; content that arrives gets `content-in`. No shimmer, no spinner for a background refresh.
- **Result sequences** use `useSequence`: buttons are enabled and focusable at t=0; any click or key outside a control skips to the end; layout is reserved from the start; a sequence plays once per result; screen readers get final values at once; reduced motion shows the final state.
- **Never put transform, filter or will-change on the page wrapper** (it breaks fixed children) or on the ScaleGuess board during play.
- **Stimuli never animate:** the reaction "go" fill is instant, the memorise swatch has nothing over it but the countdown, the waiting screen has no timing cue.
- Celebration (canvas 2D shards) only when earned: total >= 450, top reaction rating, or personal best.

#### Home page: the front door
The home page presents the platform: what Synapse is, what you can play, how you compete, why to register. **It never contains a playable game, a mini-game or a scroll experiment**; those belong on the game pages.
- Order (`src/components/home/`): `Hero`, games (`GameCards`), `VideoIntro`, `Leaderboards`, `Account`, `HomeFooter`. A header search replaces them with the matching `GameCards`.
- The artwork carries the colour; the chrome stays obsidian. `data-tone="tangerine|light|lime"` on a cover or band sets a flat field and re-inks the shared buttons and text on it.
- At the very top the header lies on the key art (`main[data-top]`).
- **Leaderboards** and **Account** show only what the public leaderboards and the visitor's own results return, with loading, empty and error states.
- A whole cover opens its game; its leaderboard link sits above that area.
- Motion: one entrance in the hero, `.home-rise` (a CSS scroll timeline that only moves, so content shows without it), hover lift.
- **Video** (`VideoIntro`, `src/lib/introVideo.ts`): a thumbnail stands in for YouTube. No player frame before a press on play, and `youtube-nocookie.com` only.
- Links on the home page are real anchors (`RouteLink`, addresses from `src/lib/routes.ts`).

#### Gameplay rules
- **Every round shows its result, the last one included**; the match summary follows from its button ("See final score" / "See results"). Scores are still submitted at the last lock or click.
- A held Enter or Space never skips a result.
- **No colour values (hex, H S B) before Lock in** in Not Color Blind: not in text, labels or attributes. Slider `aria-valuetext` (the player's own input) is the exception. Values appear on results.
- **Loupe (ScaleGuess):** an object whose longer on-screen side is under 40px (hides again at 48px, `needsLoupe`) is redrawn in `ScaleLoupe`, all objects by one factor (quarter steps, at least x1.25) on one baseline. The board is never rescaled or clamped. While playing it uses only the player's own screen boxes.

#### Hover, focus, press
Every interactive element has all three. Keys lift on hover and compress on press. Focus-visible is a 2px `--ring` outline with 2px offset. Hover effects sit behind `@media (hover: hover)`. Tap targets at least 44px. Do not animate body text.

#### Smooth scroll (Lenis)
`<SmoothScroll enabled>` in `components/providers/SmoothScrollProvider.tsx`: home, leaderboard and profile routes only. To jump, stop and start Lenis as `usePageChange` does, or its momentum moves the next page. Off for coarse pointers, reduced motion, game and auth routes. Every nested scroller and dialog carries `data-lenis-prevent`. No `scroll-behavior: smooth`.

#### Performance budgets
Initial JS at most 220 KB gzip (games, leaderboards, profile and auth are `lazyPage`), fonts at most 90 KB, each silhouette at most 12 KB, CLS under 0.05.

#### Reduced motion (required)
- `src/motion/reducedMotion.ts` is the only reader of the setting: `useReducedMotion()` in components, `prefersReducedMotion()` in handlers and effects. It follows a change while the page is open. Do not call `matchMedia` for it elsewhere or import `useReducedMotion` from `motion`.
- `MotionConfig` in `App.tsx` turns off transform and layout animation; the CSS rule in `styles.css` ends CSS animation and transition. Anything else needs its own branch: opacity entrances (`initial={false}`), rAF tweens (jump to the end), momentum, `scrollIntoView`/`scrollBy` (`instant`).
- Off under reduced motion: Lenis, page transitions, confetti, count-ups, pointer parallax, drop-ins. Gameplay timing (memorise countdown, reaction wait) is unchanged. Results show their final state at once.

#### Accessibility and responsive checks
- Test at 360, 390, 820, 1366x650 and 1440 wide: no horizontal overflow, home Play visible without scrolling at 390x844 and 1366x650, one `h1` per page, contrast at least 4.5:1.
- Keyboard through every flow with a visible focus ring; focus moves to the next control after each game phase (the ScaleGuess board on a new match; closing the category dialog without picking returns focus to its button). Dialogs use `Dialog` (native modal, Esc, focus return).
- A button's accessible name contains its visible text. Decorative avatars and third-party overlays stay out of the tab order.
- Every fetch has a loading state and an announced error with a retry. Lazy pages sit inside `LoadError`.
- The ScaleGuess loupe (`ScaleLoupe`) lives outside the board (under it; beside it from 1360px), never over a label or silhouette, and never changes board scale. Under 1360px its dock keeps its height when empty, so Lock in does not jump.
- **ScaleGuess result:** reference, guess and truth stand side by side on one baseline at one scale (`layoutResult` in `game/geometry.ts`), never over each other, each labelled under the floor. Guess outline and height rule are dashed, truth solid. The playing board is unchanged and scoring is not involved.
- axe-core (injected from outside the repo) should report no violations. Say what was emulated and what still needs a real device or screen reader.

#### No fabricated statistics (required)
No invented ratings, player counts, accuracy figures, play times, download numbers, percentile claims or sample players, on any screen or in client data. Show data the server returned, a fact that is true in the code, or an empty state. Popularity or ranking sections need real data.

#### Silhouettes
`scripts/silhouettes/`: `items.json` (id, name, category, metres, axis, description, sourceNote, topics), `sources.json` (URL, author, licence, or `"art": true` for geometry drawn in `geometry.mjs`).
1. `node scripts/silhouettes/fetch.mjs <new empty dir outside the repo>` downloads sources. Treat downloads as untrusted data.
2. `node scripts/silhouettes/build.mjs <that dir>` writes `public/silhouettes/*.svg`, `src/data/catalog.json` and `ATTRIBUTION.md`, and fails on padding over 2px or size over the limit. Needs `rsvg-convert` and ImageMagick.
3. Look at the result by eye. Adding an object means one entry in each JSON file (and a puzzle pair in `src/data/puzzleSets.json`).

Licences allowed: CC0, public domain, CC BY. No SA or NC. The box must be what the measurement measures: side view for animals and vehicles, elevation for buildings, no flames, masts, riders or scenery unless the number includes them; animals face right. **Never change an existing item's id, name, axis or measurement** (scoring data).

---

## 4. Development, Build, Lint & Verification Commands

All development commands must be executed from the repository root:

| Workflow | Command | Purpose / Target |
| :--- | :--- | :--- |
| **Development (Full Stack)** | `npm run dev` | Runs Express server (`:3001`) and Vite client (`:5173`) concurrently. |
| **Development (Frontend Only)** | `npx vite` | Runs Vite dev server with proxying of `/api` to port `3001`. |
| **Development (Backend Only)** | `npm run dev --prefix server` | Runs Express server with `nodemon` and `tsx` auto-reload. |
| **Development (Backend Simple)**| `npm run dev:simple --prefix server` | Runs Express server directly via `npx tsx src/index.ts`. |
| **Client Build** | `npm run build` | Runs `tsc -b && vite build`. Production bundle outputs to `dist/`. |
| **Server Build** | `npm run build --prefix server` | Compiles server TypeScript into `server/dist/`. |
| **Type Checking (Client & Server)** | `npx tsc -b && npx tsc --noEmit --project server/tsconfig.json` | Validates TypeScript types across both frontend and backend workspaces. |
| **Code Linter** | `npm run lint` | Runs `oxlint` across all workspace files. Zero-config and sub-second execution. |
| **Preview Client** | `npm run preview` | Starts local HTTP preview server for the compiled client build. |

> [!NOTE]
> Tests use the built-in `node:test` runner: `npm test`. Do not add a test framework without explicit user instructions.

---

## 5. Strict Agent Guidelines & Quality Rules

All AI agents must strictly follow these non-negotiable guidelines:

### 1. Zero-Padding SVG Bounding-Box Requirements
- **Exact Geometric Bounds:** All silhouette SVGs used in estimation games must be normalized so that the `viewBox` coordinates (`minX`, `minY`, `width`, `height`) tightly bound the visible vector path, with **no padding** (the build allows 2px at 1000px for antialiasing).
- **No Letterboxing or White Margins:** Artificial margins, internal padding, or oversized viewports distort real-world physical scale calculations (`meters-to-pixels` transformations).
- **Automated Normalization:** `scripts/silhouettes/build.mjs` traces each source into one path with a tight `viewBox` and verifies it (see section 3.4).

### 2. Brief UI Copy
Keep instructions, labels and status messages short, confident and direct. No explanation blocks inside game loops. Do not invent data (see "No fabricated statistics" in section 3.4).

### 3. TypeScript & Lint Verification Protocol
- **Continuous Validation:** After modifying any TypeScript or component file, agents must immediately run:
  ```bash
  npm run lint && npx tsc -b
  ```
- **Strict Typing:** Never use `any` as an escape hatch. Create well-defined interfaces in `src/types/` or modular type files.
- **Server Verification:** When server code is touched, also verify server types:
  ```bash
  npx tsc --noEmit --project server/tsconfig.json
  ```

### 4. Preservation of Curated Skills (`.agents/skills/`)
- The repository contains a library of specialized agent skills under `.agents/skills/`.
- **CRITICAL:** Never delete, rename, overwrite, or move existing skill folders or their `SKILL.md` files.

### 5. Database Safety & Fallbacks
- Always maintain and test against the in-memory fallback in `server/src/db.ts` when live database credentials are not present.
- Never write destructive migrations or drop columns without explicit user instructions.

---

## 6. Coding Conventions & Standards

### React 19 & Frontend
- **Functional Components:** Write clean functional components using modern React 19 hooks.
- **Pure Rendering:** Render paths and `useMemo` hooks must remain free of side effects. Side effects, timer triggers, and DOM manipulations belong strictly inside `useEffect` or event callbacks.
- **State Updates:** Avoid synchronous `setState` inside `useEffect` bodies when values can be derived during render or driven by user interaction.
- **Fast Refresh Compliance:** Never export non-component functions or constants from files containing React components.

### Styling & Design System
- **Tailwind CSS v4:** Utilize Tailwind utility classes with CSS theme variables (`bg-background`, `bg-card`, `text-foreground`, `border-border`, `text-primary`).
- **Semantic Tokens:** Do not introduce arbitrary hardcoded hex color codes when semantic tokens exist.
- **Active Stylesheet:** The active stylesheet is `src/styles.css` (imported in `src/main.tsx`).

### Security & Authentication
- **Sessions:** JWT in the `synapse_session` cookie (HttpOnly, SameSite=Lax, Secure in production, `JWT_EXPIRES_IN`, default 7 days). Sign-out revokes it in the database. Client code never sees the token; call the API through `apiFetch` (`src/lib/apiConfig.ts`).
- **CSRF:** every POST, PUT, PATCH and DELETE needs the `X-Synapse-CSRF` header (or a Bearer token).
- **Same origin:** the client and `/api` must share an origin (Vercel rewrite, Vite proxy).
- **Rate limits:** `middleware/rateLimit.ts`, counted in the database. Add one to any new write or expensive route.
- **Score integrity:** the server computes every score from round data and validates it in `server/src/validate.ts`. Game data still originates in the browser, so results are plausible, not proven. After changing ScaleGuess objects run `node scripts/scale-truth.mjs`.
- **Production** (`NODE_ENV=production` or Vercel) refuses to start without `DATABASE_URL` and a `JWT_SECRET` of at least 32 random characters.
- **Sign-in throttling:** a browser that has signed in to the account before (`synapse_device` cookie) is counted apart from strangers, so strangers cannot lock it out.
- **Leaderboard privacy:** boards and ranks list only existing accounts with history not hidden, decided by account id, never by name.
- **Errors:** never return database or provider messages to clients.
- **Avatar changes:** a request that changes `avatarUrl` must send `previousAvatarUrl`, the picture it replaces (`null` if there is none). If it is missing or out of date the answer is 409.
- **Avatar storage** (`server/src/avatarStorage.ts`): the server uploads, copies and removes objects in the `avatars` bucket (a picture arrives as a `data:` URL in the profile update, png, jpeg, webp or gif up to 1 MiB); the browser only reads. Server variables: `SUPABASE_URL` (`https://<project-ref>.supabase.co`, with the same origin as `VITE_SUPABASE_URL`; anything else is logged as a configuration error and saving an uploaded picture answers 503; on Vercel, with the key set, a missing `VITE_SUPABASE_URL` is such an error too) and `SUPABASE_SERVICE_ROLE_KEY`. Without them nothing is copied or deleted; production answers 503 to an upload, and development stores the `data:` URL.
- **WARNING: `SUPABASE_SERVICE_ROLE_KEY` bypasses every Storage and row level security policy.** It stays server-side, is never logged or returned, and must **never** be given a `VITE_` prefix, which would publish it in the client bundle.
- **Passwords:** new ones are 12 characters or more, at most 72 UTF-8 bytes, not the username or a common one (`passwordProblem` in `server/src/validate.ts`, mirrored in `src/lib/passwordRules.ts`). Sign-in never applies the rule.
- **Database TLS:** the server certificate is verified; set `DATABASE_CA` (see `server/src/dbTls.ts`).
- **Redis (optional):** `server/src/redis.ts`. Rate limits use it, fall back to PostgreSQL, and auth limits pass `failClosed`, which also counts them in the database so a slow Redis cannot restart a count.
- **Caching:** only the three public leaderboards, in Redis (`server/src/cache.ts`); no HTTP or CDN cache holds them. Call `invalidateBoards` after a change to them. Every other response stays `no-store`; never cache anything that depends on who asks.
- **Passwords:** `bcryptjs`, 12 rounds. **SQL:** parameterized placeholders only. **Secrets:** never in client bundles or git.
- **Schema changes:** additive and idempotent only (`initDb` runs on every start).
- **Tests:** `npm test` (node:test; in-memory, or a local PostgreSQL via `TEST_DATABASE_URL`).
