# Claude Code Instructions

@AGENTS.md

---

## Quick-Reference Workflows & Guidelines

**Synapse** is a full-stack multi-game cognitive training platform featuring three core micro-games:
1. **ScaleGuess** (`/games/scale-guess`) — Spatial scale estimation (5 rounds, scored out of 500).
2. **Not Color Blind** (`/games/not-color-blind`) — HSB visual memory recall (5 rounds, scored out of 500).
3. **Human Benchmark** (`/games/human-benchmark`) — Visual reflex reaction speed (5 rounds, ranked by lowest average ms latency).

### Game & Route Architecture
- **Directory Structure:** All game code is isolated under `src/games/<game-id>/` containing state machines, views, components, and API helpers.
- **Route Architecture:**
  - Game Page: `/games/<game-id>`
  - Dedicated Leaderboard Page: `/games/<game-id>/leaderboard`

---

### 1. Standard Commands

Execute all commands from the repository root:

| Command | Description |
| :--- | :--- |
| `npm run dev` | **Development:** Concurrently runs Express API (`:3001`) and Vite client (`:5173`). |
| `npm run build` | **Client Build:** Type-checks and creates production Vite build in `dist/`. |
| `npm run build --prefix server` | **Server Build:** Compiles backend TypeScript to `server/dist/`. |
| `npx tsc -b && npx tsc --noEmit --project server/tsconfig.json` | **Type Checking:** Validates types across client and server workspaces. |
| `npm run lint` | **Code Linter:** Runs `oxlint` across all files for ultra-fast checks. |

---

### 2. Code Style & Architecture Rules

- **Functional React Components:** Use modern React 19 functional components and hooks. Maintain pure rendering without side effects in render functions or `useMemo`.
- **Tailwind CSS Styling:** Use Tailwind CSS v4 utility classes, the shared classes and the OKLCH tokens in `src/styles.css`.
- **Strict TypeScript:** Avoid `any` completely. Define clean, explicit interfaces in `src/types/` or co-located module type files.
- **Brief UI Copy:** Keep HUD metrics, tooltips, instructions, and button labels brief, confident, and direct.

---

### 3. Strict Agent Guardrails

- **Verification Protocol:** Always run `npm run lint && npx tsc -b` after completing edits. If backend code is modified, run server type checks as well.
- **Zero-Padding SVG Bounding Boxes:** Silhouette SVGs used for scale estimation must have tight `viewBox` coordinates with zero padding (`minX`, `minY`, `width`, `height` tightly enclosing vector paths, within 2px at 1000px).
- **Visual direction "Solid Play"**, palette "Premium Obsidian" (neutral charcoal, never purple) (full rules in AGENTS.md section 3.4; follow them for any UI work): solid extrusion instead of glow or blur, elastic Anybody headlines with Geist for UI, one cut corner, one colour per game (tangerine, lime, neutral white), no glassmorphism, gradients or blobs. No colour values before Lock in; every final round shows its result. Beauty, interactivity and motion come before minimalism. The home page presents the platform with pre-rendered artwork and never contains a playable game. `motion` as the only animation library, Lenis on browsing routes only, reaction and colour stimuli never animate.
- **Security rules:** AGENTS.md "Security & Authentication": cookie sessions, `apiFetch`, CSRF header, rate limits, server-computed scores, additive schema only. Run `npm test` after server changes.
- **Reduced motion:** read it only through `src/motion/reducedMotion.ts`; every new animation needs a static end state (AGENTS.md section 3.4).
- **No fabricated statistics:** no invented ratings, player counts, accuracy, play time, downloads or sample players; use real data or an empty state.
- **In-Memory Store Safety:** Maintain the in-memory fallback in `server/src/db.ts` for database operations unless real Supabase credentials are provided.
- **Skills Preservation:** Never delete, rename, or modify files within `.agents/skills/`.

---

### 4. Claude Code Skills Integration

The repository stores all shared skills in `.agents/skills/`.
Claude Code natively looks for skills in `.claude/skills/`.

To enable native skill discovery:
```bash
mkdir -p .claude && ln -s ../.agents/skills .claude/skills
```
Alternatively, read `.agents/skills/<skill_name>/SKILL.md` directly when executing specialized workflows.
