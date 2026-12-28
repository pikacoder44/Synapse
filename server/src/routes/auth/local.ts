import { Router, Request, Response, NextFunction, RequestHandler } from "express";
import bcrypt from "bcryptjs";
import pool from "../../db.js";
import { UserRow, publicUser, isHttpUrl } from "./utils.js";
import { endSessionCookie, readDevice, rememberDevice, revokeToken, startSession } from "../../session.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { accountKey, clientKey, networkKey } from "../../limitKeys.js";
import { passwordProblem } from "../../validate.js";
import { describeDbError } from "../../logSafe.js";
import { isAvatarStorageUrl } from "../../avatarStorage.js";

const router = Router();

const loginName = (req: Request) => accountKey(req.body?.username);
const registerLimit = rateLimit({ name: "register", max: 10, windowSeconds: 3600 });
// For strangers. Per address and account, then per address alone against spraying many names. Both
// come first, so a blocked address spends nothing of the account's allowance
const addressAccountLimit = rateLimit({ name: "login", max: 10, windowSeconds: 900, key: (req) => `${clientKey(req.ip)}:${loginName(req)}` });
const addressLimit = rateLimit({ name: "login-ip", max: 60, windowSeconds: 900 });
// Then one IPv6 allocation takes at most a third of an account's shared allowance, and cannot walk its
// /64s to try name after name
const networkAccountLimit = rateLimit({ name: "login-net-account", max: 10, windowSeconds: 900, key: (req) => `${networkKey(req.ip)}:${loginName(req)}`, failClosed: true });
const networkLimit = rateLimit({ name: "login-net", max: 300, windowSeconds: 900, key: (req) => networkKey(req.ip) });
// Against many addresses: one allowance per account for browsers it does not know. Anyone can use it
// up, so a browser that has signed in to the account before is counted on its own instead
const strangerLimit = rateLimit({ name: "login-account", max: 30, windowSeconds: 900, key: loginName, failClosed: true });
// For a known browser only, and apart from strangers' counts, which someone sharing its address could
// fill. Each sign-in gives a new device id, so the second limit keeps the owner from doing so endlessly
const deviceLimit = rateLimit({ name: "login-device", max: 10, windowSeconds: 900, key: (req) => readDevice(req)!.id, failClosed: true });
const deviceAddressLimit = rateLimit({ name: "login-device-ip", max: 30, windowSeconds: 900, key: (req) => `${clientKey(req.ip)}:${readDevice(req)!.userId}`, failClosed: true });

/** Runs the limits in turn; the first that refuses answers, and the rest count nothing. */
const inTurn = (limits: RequestHandler[], req: Request, res: Response, next: NextFunction): void => {
  const [first, ...rest] = limits;
  if (!first) return next();
  // Express sees only the outer call, so a rejection here would otherwise end the process
  void Promise.resolve(first(req, res, () => inTurn(rest, req, res, next))).catch(next);
};

async function findUser(identifier: string): Promise<UserRow | undefined> {
  const { rows } = await pool.query<UserRow>(
    `SELECT * FROM users
     WHERE LOWER(username) = LOWER($1)
        OR (email IS NOT NULL AND LOWER(email) = LOWER($1))`,
    [identifier.trim()],
  );
  return rows[0];
}

async function loginLimit(req: Request, res: Response, next: NextFunction) {
  const device = readDevice(req);
  const name: unknown = req.body?.username;
  const user = device && typeof name === "string" ? await findUser(name) : undefined;
  const known = !!user && user.id === device!.userId && (user.session_version ?? 0) === device!.version;
  inTurn(
    known
      ? [deviceLimit, deviceAddressLimit]
      : [addressAccountLimit, addressLimit, networkAccountLimit, networkLimit, strangerLimit],
    req, res, next,
  );
}
// Compared against when there is no account, so both cases take the same time
const NO_USER_HASH = bcrypt.hashSync("no-such-user", 12);

// ---------------------------------------------------------------------------
// POST /register
// ---------------------------------------------------------------------------
/**
 * Register a new user with username and password.
 * Profile picture and name are optional; an email is not accepted.
 * Body: { username: string, password: string, name?: string, avatarUrl?: string }
 */
router.post("/register", registerLimit, async (req: Request, res: Response): Promise<void> => {
  const { username, password, name, avatarUrl } = req.body ?? {};

  // --- Validation ---
  if (typeof username !== "string" || username.trim().length === 0) {
    res.status(400).json({ error: "Username is required." });
    return;
  }
  const cleanUsername = username.trim();
  if (cleanUsername.length > 32) {
    res.status(400).json({ error: "Username must be 32 characters or fewer." });
    return;
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(cleanUsername)) {
    res.status(400).json({
      error:
        "Username may only contain letters, numbers, underscores, and hyphens.",
    });
    return;
  }
  const passwordError = passwordProblem(password, cleanUsername);
  if (passwordError) {
    res.status(400).json({ error: passwordError });
    return;
  }

  const cleanName: string | null =
    typeof name === "string" && name.trim().length > 0
      ? name.trim().slice(0, 60)
      : null;

  let cleanAvatarUrl: string | null = null;
  if (typeof avatarUrl === "string" && isHttpUrl(avatarUrl.trim())) {
    cleanAvatarUrl = avatarUrl.trim();
  }
  // A new account has uploaded nothing, so a stored picture here is someone else's
  if (cleanAvatarUrl && isAvatarStorageUrl(cleanAvatarUrl)) {
    res.status(400).json({ error: "That picture is not one of your uploads." });
    return;
  }

  // --- Hash password & insert ---
  const hashedPassword = await bcrypt.hash(password, 12);

  try {
    const { rows } = await pool.query<UserRow>(
      `INSERT INTO users (username, password, email, name, avatar_url)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, username, name, email, password, avatar_url, google_id, github_id, email_verified, created_at`,
      // No email: an unproved one would stop its owner signing in with Google or GitHub
      [cleanUsername, hashedPassword, null, cleanName, cleanAvatarUrl],
    );

    const newUser = rows[0];
    startSession(req, res, newUser);
    rememberDevice(req, res, newUser);
    res.status(201).json({ user: publicUser(newUser) });
  } catch (err: unknown) {
    const errObj = err as {
      code?: string;
      message?: string;
      constraint?: string;
    };
    // PostgreSQL unique-violation error code
    if (errObj.code === "23505") {
      const msg = (errObj.message || "") + (errObj.constraint || "");
      if (msg.includes("email") || msg.includes("users_email_lower_idx")) {
        res.status(409).json({ error: "This email is already registered." });
        return;
      }
      res.status(409).json({ error: "Username is already taken." });
      return;
    }
    console.error("Register error:", describeDbError(err));
    res.status(500).json({ error: "An unexpected database error occurred." });
  }
});

// ---------------------------------------------------------------------------
// POST /login
// ---------------------------------------------------------------------------
/**
 * Login with username OR email + password.
 * Body: { username: string, password: string }
 */
router.post("/login", loginLimit, async (req: Request, res: Response): Promise<void> => {
  const { username, password } = req.body ?? {};

  if (typeof username !== "string" || typeof password !== "string" || password.length > 200) {
    res
      .status(400)
      .json({ error: "Username/email and password are required." });
    return;
  }

  const user = await findUser(username);

  // An unknown name and a Google or GitHub account take the same path and the same time as a wrong
  // password, and get the same answer: none of the three is revealed
  const passwordMatch = await bcrypt.compare(password, user?.password || NO_USER_HASH);

  if (!user?.password || !passwordMatch) {
    res.status(401).json({
      error: "Invalid username or password. If you signed up with Google or GitHub, use that button.",
    });
    return;
  }

  startSession(req, res, user);
  rememberDevice(req, res, user);
  res.status(200).json({ user: publicUser(user) });
});

// ---------------------------------------------------------------------------
// POST /logout and POST /session
// ---------------------------------------------------------------------------
router.post("/logout", async (req: Request, res: Response): Promise<void> => {
  if (req.sessionToken) await revokeToken(req.sessionToken);
  endSessionCookie(req, res);
  res.status(204).end();
});

/** Moves a signed-in browser from the old stored Bearer token to the cookie, then retires that token. */
router.post("/session", async (req: Request, res: Response): Promise<void> => {
  // Only a pre-cookie token, and only for the time it had left: an exchange must never extend a session
  const { jti, exp } = req.user ?? {};
  if (!req.sessionToken || !req.headers.authorization || jti || !exp) {
    res.status(401).json({ error: "Not authenticated." });
    return;
  }
  const { rows } = await pool.query<UserRow>("SELECT * FROM users WHERE id = $1", [req.user!.userId]);
  if (!rows[0]) {
    res.status(401).json({ error: "Not authenticated." });
    return;
  }
  await revokeToken(req.sessionToken);
  startSession(req, res, rows[0], Math.max(1, exp - Math.floor(Date.now() / 1000)));
  res.status(200).json({ user: publicUser(rows[0]) });
});

// ---------------------------------------------------------------------------
// GET /me
// ---------------------------------------------------------------------------
/**
 * Return the currently authenticated user's profile.
 * Requires a valid Bearer token.
 */
router.get("/me", async (req: Request, res: Response): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Not authenticated." });
    return;
  }

  try {
    const { rows } = await pool.query<UserRow>(
      "SELECT * FROM users WHERE id = $1",
      [req.user.userId],
    );
    const user = rows[0] as UserRow | undefined;

    if (!user) {
      endSessionCookie(req, res);
      res.status(401).json({ error: "Not authenticated." });
      return;
    }

    // A browser signed in before device cookies existed, or through Google or GitHub
    const device = readDevice(req);
    if (req.sessionToken && req.user.exp && (device?.userId !== user.id || device.version !== (user.session_version ?? 0))) {
      rememberDevice(req, res, user, { token: req.sessionToken, exp: req.user.exp });
    }
    res.status(200).json({ user: publicUser(user) });
  } catch (err: unknown) {
    console.error("Get /me error:", describeDbError(err));
    res.status(500).json({ error: "Database query failed." });
  }
});

export default router;
