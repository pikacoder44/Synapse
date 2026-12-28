import { Router, Request, Response } from "express";
import pool, { isUsingMemoryStore } from "../../db.js";
import { UserRow, publicUser, sanitizeUsername, LINK_REFUSED, emailToAdd } from "./utils.js";
import { startSession } from "../../session.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { describeDbError } from "../../logSafe.js";
import { isProduction } from "../../config.js";

const router = Router();

const githubClientId =
  process.env.GITHUB_CLIENT_ID ||
  process.env.CLIENT_ID ||
  process.env.VITE_GITHUB_CLIENT_ID ||
  "";

const githubClientSecret =
  process.env.GITHUB_CLIENT_SECRET || process.env.CLIENT_SECRET || "";

// ---------------------------------------------------------------------------
// GET /github/callback & GET /callback
// ---------------------------------------------------------------------------
export async function handleGitHubCallback(
  req: Request,
  res: Response,
): Promise<void> {
  const code = typeof req.query.code === "string" ? req.query.code : undefined;
  // With no origin set, production stays on its own: a relative redirect, never localhost
  const clientOrigin = (process.env.CORS_ORIGIN || (isProduction ? "" : "http://localhost:5173")).split(",")[0].trim();
  const state = typeof req.query.state === "string" ? req.query.state : "";

  // A refusal (the player pressed Cancel) goes back with its state too, so the app can tell
  if (!code) {
    const error = typeof req.query.error === "string" ? req.query.error : "missing_github_code";
    res.redirect(`${clientOrigin}/?error=${encodeURIComponent(error)}&state=${encodeURIComponent(state)}`);
    return;
  }

  // Redirect back to frontend with the authorization code parameter
  res.redirect(`${clientOrigin}/?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`);
}

// ---------------------------------------------------------------------------
// POST /github (or POST /)
// ---------------------------------------------------------------------------
/**
 * Exchange a GitHub authorization code and authenticate the user.
 * Body: { code?: string, mock?: boolean }
 */
export async function handleGitHubAuth(
  req: Request,
  res: Response,
): Promise<void> {
  const { code, mock } = req.body ?? {};

  let githubId: string | null = null;
  let username: string | null = null;
  let profileEmail: string | null = null;
  let profileName: string | null = null;
  let avatarUrl: string | null = null;

  try {
    // Only a code exchanged with our own secret: a token from another app proves nothing
    let gitHubAccessToken: string | null = null;

    // 1. If authorization code is provided, exchange it for a GitHub access token
    if (!gitHubAccessToken && typeof code === "string" && code.trim()) {
      if (!githubClientId || !githubClientSecret) {
        console.warn(
          "[GitHub Auth] GITHUB_CLIENT_ID or GITHUB_CLIENT_SECRET not configured in server environment.",
        );
      } else {
        const tokenRes = await fetch(
          "https://github.com/login/oauth/access_token",
          {
            method: "POST",
            signal: AbortSignal.timeout(8000),
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              client_id: githubClientId,
              client_secret: githubClientSecret,
              code: code.trim(),
            }),
          },
        );

        if (tokenRes.ok) {
          const tokenData = (await tokenRes.json()) as {
            access_token?: string;
            error?: string;
            error_description?: string;
          };

          if (tokenData.access_token) {
            gitHubAccessToken = tokenData.access_token;
          } else if (tokenData.error) {
            console.error(
              "[GitHub Auth] Token exchange failed:",
              tokenData.error_description || tokenData.error,
            );
            res.status(401).json({ error: "Failed to exchange GitHub authorization code." });
            return;
          }
        } else {
          res
            .status(401)
            .json({ error: "Unable to reach GitHub OAuth server." });
          return;
        }
      }
    }

    // 2. Query GitHub User API with access token
    if (gitHubAccessToken) {
      const userRes = await fetch("https://api.github.com/user", {
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: `Bearer ${gitHubAccessToken}`,
          Accept: "application/vnd.github.v3+json",
          "User-Agent": "ScaleGuess-App",
        },
      });

      if (!userRes.ok) {
        res
          .status(401)
          .json({ error: "Failed to fetch user profile from GitHub API." });
        return;
      }

      const ghData = (await userRes.json()) as {
        id: number;
        login: string;
        name?: string | null;
        avatar_url?: string | null;
      };

      githubId = String(ghData.id);
      username = ghData.login;
      profileName = ghData.name || ghData.login;
      avatarUrl = ghData.avatar_url || null;
      // Only an address GitHub lists as verified is trusted; the public profile field is not
      {
        try {
          const emailsRes = await fetch("https://api.github.com/user/emails", {
            signal: AbortSignal.timeout(8000),
            headers: {
              Authorization: `Bearer ${gitHubAccessToken}`,
              Accept: "application/vnd.github.v3+json",
              "User-Agent": "ScaleGuess-App",
            },
          });

          if (emailsRes.ok) {
            const emails = (await emailsRes.json()) as Array<{
              email: string;
              primary: boolean;
              verified: boolean;
            }>;
            const primary =
              emails.find((e) => e.primary && e.verified) ||
              emails.find((e) => e.verified);
            if (primary?.email) {
              profileEmail = primary.email.trim().toLowerCase();
            }
          }
        } catch (emailErr) {
          console.warn("[GitHub Auth] Could not retrieve private email:", (emailErr as Error).name);
        }
      }
    } else if (isUsingMemoryStore && (mock || !githubClientId || !githubClientSecret)) {
      // 3. Fallback mock profile for local testing when GitHub App credentials are not yet configured in .env.
      // In-memory store only: it must never create or sign in a made-up account in a real database.
      console.log(
        "[GitHub Auth] Using fallback GitHub Explorer profile (development/testing mode).",
      );
      githubId = "gh_demo_9919";
      username = "github_explorer";
      profileName = "GitHub Explorer";
      profileEmail = "explorer+github@scale.app";
      avatarUrl = "https://avatars.githubusercontent.com/u/9919?v=4";
    } else if (!githubClientId || !githubClientSecret) {
      res.status(503).json({ error: "GitHub sign-in is not available right now." });
      return;
    } else {
      res.status(400).json({ error: "GitHub authorization code is required." });
      return;
    }

    if (!githubId) {
      res.status(400).json({ error: "Unable to retrieve GitHub user identity." });
      return;
    }

    let user: UserRow | undefined;

    // 4. Search by verified githubId
    const { rows: idRows } = await pool.query<UserRow>(
      "SELECT * FROM users WHERE github_id = $1",
      [githubId],
    );
    user = idRows[0];

    if (user) {
      const { rows: updatedRows } = await pool.query<UserRow>(
        `UPDATE users
         SET name = COALESCE($1, name),
             avatar_url = CASE WHEN avatar_url IS NULL OR avatar_url = '' THEN $2 ELSE avatar_url END,
             email = COALESCE($3, email),
             updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [profileName, avatarUrl, await emailToAdd(user, profileEmail), user.id],
      );
      user = updatedRows[0] || user;
    }

    // 5. If not found by github_id, check by verified email
    if (!user && profileEmail) {
      const { rows: emailRows } = await pool.query<UserRow>(
        "SELECT * FROM users WHERE email IS NOT NULL AND LOWER(email) = LOWER($1)",
        [profileEmail],
      );
      user = emailRows[0];
      // Nor may an address move an account that already has a GitHub identity to another one
      if (user && (!user.email_verified || (user.github_id && user.github_id !== githubId))) {
        res.status(409).json({ error: LINK_REFUSED });
        return;
      }

      if (user) {
        const { rows: updatedRows } = await pool.query<UserRow>(
          `UPDATE users
           SET github_id = $1,
               name = COALESCE($2, name),
               avatar_url = CASE WHEN avatar_url IS NULL OR avatar_url = '' THEN $3 ELSE avatar_url END,
               updated_at = NOW()
           WHERE id = $4
           RETURNING *`,
          [githubId, profileName, avatarUrl, user.id],
        );
        user = updatedRows[0] || user;
      }
    }

    // 6. If user doesn't exist, create a new record
    if (!user) {
      const baseUsername = sanitizeUsername(
        username || profileName || "GitHubUser",
      );

      const { rows: existingUsers } = await pool.query<UserRow>(
        "SELECT id FROM users WHERE LOWER(username) = LOWER($1)",
        [baseUsername],
      );

      let finalUsername = baseUsername;
      if (existingUsers.length > 0) {
        finalUsername = `${baseUsername.slice(0, 16)}_${Math.floor(1000 + Math.random() * 9000)}`;
      }

      const { rows: newRows } = await pool.query<UserRow>(
        `INSERT INTO users (username, name, email, github_id, avatar_url, email_verified)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, username, name, email, google_id, github_id, avatar_url, email_verified, created_at`,
        [finalUsername, profileName, profileEmail, githubId, avatarUrl, Boolean(profileEmail)],
      );
      user = newRows[0];
    }

    if (!user) {
      res.status(500).json({
        error:
          "Failed to create or retrieve user profile for GitHub authentication.",
      });
      return;
    }

    startSession(req, res, user);
    res.status(200).json({ user: publicUser(user) });
  } catch (err: unknown) {
    console.error("GitHub auth error:", describeDbError(err));
    if ((err as { code?: string }).code === "23505") {
      res.status(409).json({ error: "That account was just created or linked elsewhere. Try again." });
      return;
    }
    res.status(500).json({ error: "GitHub authentication failed." });
  }
}

router.post("/github", rateLimit({ name: "oauth", max: 30, windowSeconds: 900 }), handleGitHubAuth);
router.get("/github/callback", handleGitHubCallback);
router.get("/callback", handleGitHubCallback);

export default router;
