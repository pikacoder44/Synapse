/**
 * Change a password, and recover an account without any email provider: a signed-in user creates one
 * recovery key, shown once and stored hashed, which later sets a new password exactly once.
 * Google and GitHub accounts have no password and recover through their provider.
 */
import crypto from "node:crypto";
import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import pool from "../../db.js";
import { UserRow } from "./utils.js";
import { rememberDevice, startSession } from "../../session.js";
import { requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { passwordProblem } from "../../validate.js";

const router = Router();

/** 128 random bits need no slow hash. Case, dashes and spaces are how the key is shown, not part of it. */
const hashKey = (key: string) =>
  crypto.createHash("sha256").update(key.toLowerCase().replace(/[\s-]/g, "")).digest("hex");

const limits = { windowSeconds: 900, failClosed: true };
// A stolen session must not get unlimited guesses at the current password. Counted per session, so
// it cannot use up the owner's own, who needs it to change the password and end the stolen one
const ownLimit = rateLimit({ name: "password", max: 10, ...limits, key: (req) => req.user?.jti ?? String(req.user?.userId ?? req.ip) });
// By address only. A 128 bit key cannot be guessed, and a count per account would let anyone block
// its owner's recovery, which is also the way back in when strangers use up the sign-in allowance
const resetLimit = rateLimit({ name: "reset-ip", max: 10, ...limits });

/** The signed-in user, once the current password is proved. Otherwise answers and returns null. */
async function proveCurrent(req: Request, res: Response): Promise<UserRow | null> {
  const { currentPassword } = req.body ?? {};
  const { rows } = await pool.query<UserRow>("SELECT * FROM users WHERE id = $1", [req.user!.userId]);
  const user = rows[0];
  if (user && !user.password) {
    res.status(400).json({ error: "This account signs in with Google or GitHub and has no password." });
    return null;
  }
  // 400, not 401: the session is fine, and the client signs out on 401
  if (!user?.password || typeof currentPassword !== "string" || !(await bcrypt.compare(currentPassword, user.password))) {
    res.status(400).json({ error: "Current password is incorrect." });
    return null;
  }
  return user;
}

const CHANGED_ELSEWHERE = { error: "Your password changed elsewhere. Sign in again." };

/** Body: { currentPassword, newPassword }. Ends every other session and drops the recovery key. */
router.post("/password", requireAuth, ownLimit, async (req: Request, res: Response): Promise<void> => {
  const user = await proveCurrent(req, res);
  if (!user) return;
  const { newPassword } = req.body;
  const problem = passwordProblem(newPassword, user.username);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  // The old key goes too: whoever knew the old password could have made it
  const { rows } = await pool.query<UserRow>(
    `UPDATE users SET password = $1, recovery_key_hash = NULL, session_version = session_version + 1, updated_at = NOW()
     WHERE id = $2 AND session_version = $3 RETURNING *`,
    [await bcrypt.hash(newPassword, 12), user.id, user.session_version ?? 0],
  );
  if (!rows[0]) {
    res.status(409).json(CHANGED_ELSEWHERE);
    return;
  }
  startSession(req, res, rows[0]);
  rememberDevice(req, res, rows[0]);
  res.status(204).end();
});

/** Body: { currentPassword }. Replaces any earlier key. The answer is the only time it is readable. */
router.post("/password/recovery-key", requireAuth, ownLimit, async (req: Request, res: Response): Promise<void> => {
  const user = await proveCurrent(req, res);
  if (!user) return;
  const recoveryKey = crypto.randomBytes(16).toString("hex").match(/.{4}/g)!.join("-");
  const { rows } = await pool.query(
    "UPDATE users SET recovery_key_hash = $1 WHERE id = $2 AND password = $3 RETURNING id",
    [hashKey(recoveryKey), user.id, user.password],
  );
  if (!rows[0]) {
    res.status(409).json(CHANGED_ELSEWHERE);
    return;
  }
  res.status(201).json({ recoveryKey });
});

/** Body: { username, recoveryKey, newPassword }. Signs nobody in (the device cookie is not a session). Every failure to match reads the same. */
router.post("/password/reset", resetLimit, async (req: Request, res: Response): Promise<void> => {
  const { username, recoveryKey, newPassword } = req.body ?? {};
  if (typeof username !== "string" || typeof recoveryKey !== "string") {
    res.status(400).json({ error: "Username and recovery key are required." });
    return;
  }
  // Judged on what was sent alone, so it says nothing about any account
  const problem = passwordProblem(newPassword, username);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  // Hashed before the lookup, so a miss takes as long as a hit
  const hashed = await bcrypt.hash(newPassword, 12);
  // One statement checks and spends the key, so it cannot be used twice at once
  const { rows } = await pool.query<UserRow>(
    `UPDATE users SET password = $1, recovery_key_hash = NULL, session_version = session_version + 1, updated_at = NOW()
     WHERE LOWER(username) = LOWER($2) AND recovery_key_hash = $3 AND password IS NOT NULL RETURNING id, session_version`,
    [hashed, username.trim(), hashKey(recoveryKey)],
  );
  if (!rows[0]) {
    res.status(400).json({ error: "That username and recovery key do not match." });
    return;
  }
  rememberDevice(req, res, rows[0]);
  res.status(204).end();
});

export default router;
