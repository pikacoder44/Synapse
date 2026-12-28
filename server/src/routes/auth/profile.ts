import { Router, Request, Response } from "express";
import pool, { withTransaction } from "../../db.js";
import { UserRow, publicUser, isHttpUrl } from "./utils.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { invalidateBoards } from "../../cache.js";
import {
  copyAvatar, decodeAvatar, isAvatarStorageUrl, ownedObject, removeOldAvatar, uploadAvatar, type CopyFailure,
} from "../../avatarStorage.js";
import { isProduction } from "../../config.js";
import { describeDbError } from "../../logSafe.js";

const router = Router();

const COPY_ERRORS: Record<CopyFailure, { status: number; error: string }> = {
  missing: { status: 409, error: "That picture no longer exists. Reload the page and try again." },
  denied: { status: 503, error: "Picture storage is not available right now." },
  misconfigured: { status: 503, error: "Picture storage is not available right now." },
  timeout: { status: 504, error: "Storing the picture took too long. Try again." },
  failed: { status: 503, error: "Could not store the picture. Try again." },
};

// ---------------------------------------------------------------------------
// PATCH & PUT /profile (or /)
// ---------------------------------------------------------------------------
/**
 * Update authenticated user's profile settings (name and profile picture / avatar_url).
 * Body: { name?: string | null, avatarUrl?: string | null, profilePicture?: string | null,
 *         previousAvatarUrl?: string | null }
 * A request that changes the picture must say which one it replaces, so an out-of-date one is refused.
 * A new file arrives as a base64 `data:` URL and is stored by the server.
 */
export async function handleUpdateProfile(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: "Not authenticated." });
    return;
  }

  const { name, avatarUrl, profilePicture } = req.body ?? {};
  const requestedAvatar = avatarUrl !== undefined ? avatarUrl : profilePicture;

  // Validate name if provided
  let cleanName: string | null = null;
  if (name !== undefined) {
    if (typeof name === "string" && name.trim().length > 0) {
      if (name.trim().length > 60) {
        res
          .status(400)
          .json({ error: "Display name must be 60 characters or fewer." });
        return;
      }
      cleanName = name.trim();
    } else {
      cleanName = null;
    }
  }

  // Validate avatar if provided
  let cleanAvatar: string | null = null;
  if (requestedAvatar !== undefined) {
    if (
      typeof requestedAvatar === "string" &&
      requestedAvatar.trim().length > 0
    ) {
      const trimmed = requestedAvatar.trim();
      cleanAvatar = trimmed;
    } else {
      cleanAvatar = null;
    }
  }

  const userId = req.user.userId;
  const expected: unknown = req.body?.previousAvatarUrl;
  const conflict = { status: 409, error: "Your profile changed elsewhere. Reload the page and try again." };
  // A file stored for this request (upload or copy), which nothing else knows about until it is committed
  let copy: string | null = null;
  const refuse = async ({ status, error }: { status: number; error: string }) => {
    if (copy) await removeOldAvatar(copy, userId);
    res.status(status).json({ error });
  };

  try {
    // Checks and Storage calls come first, so no connection or lock ever waits on the network
    const { rows: seenRows } = await pool.query<UserRow>("SELECT * FROM users WHERE id = $1", [userId]);
    if (!seenRows[0]) {
      console.warn(`[handleUpdateProfile] User not found with ID ${userId}`);
      return await refuse({ status: 404, error: "User not found." });
    }
    // Read now: the in-memory store hands back the row itself, which the update changes
    const previousAvatar = seenRows[0].avatar_url;
    const changes = requestedAvatar !== undefined && cleanAvatar !== (previousAvatar || null);
    let nextAvatar = cleanAvatar;

    if (changes) {
      if (expected === undefined || (expected || null) !== (previousAvatar || null)) return await refuse(conflict);
      // A picture already stored is kept as it is; a new one must be a link or a small image
      const invalid = { status: 400, error: "Profile picture must be a PNG, JPEG, WebP or GIF up to 1 MB, or a link." };
      if (cleanAvatar?.startsWith("data:")) {
        const image = decodeAvatar(cleanAvatar);
        if (!image) return await refuse(invalid);
        const stored = await uploadAvatar(image, userId);
        if (typeof stored !== "string") nextAvatar = copy = stored.url;
        else if (stored !== "unchecked") return await refuse(COPY_ERRORS[stored]);
        // Without storage, only development keeps the picture in the database
        else if (isProduction) return await refuse(COPY_ERRORS.misconfigured);
      } else if (cleanAvatar && !isHttpUrl(cleanAvatar)) {
        return await refuse(invalid);
      } else if (cleanAvatar && isAvatarStorageUrl(cleanAvatar)) {
        // A picture in our storage can only be taken on by its owner, under a name never used before
        const object = ownedObject(cleanAvatar, userId);
        if (!object) return await refuse({ status: 400, error: "That picture is not one of your uploads." });
        const copied = await copyAvatar(object, userId);
        if (typeof copied !== "string") nextAvatar = copy = copied.url;
        else if (copied !== "unchecked") return await refuse(COPY_ERRORS[copied]);
      }
    }

    // NOWAIT: a second save of this profile is refused at once and holds no pooled connection
    const saved = await withTransaction(async (db) => {
      const { rows } = await db.query<UserRow>("SELECT * FROM users WHERE id = $1 FOR NO KEY UPDATE NOWAIT", [userId]);
      const current = rows[0];
      if (!current || (requestedAvatar !== undefined && current.avatar_url !== previousAvatar)) return null;
      const { rows: updated } = await db.query<UserRow>(
        `UPDATE users
         SET name = $1,
             avatar_url = $2,
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [name !== undefined ? cleanName : current.name, changes ? nextAvatar : current.avatar_url, userId],
      );
      return publicUser(updated[0]);
    });
    if (!saved) return await refuse(conflict);
    await invalidateBoards('scale'); // the name and picture show there

    // Only now that the change is committed. The upload the copy was made from is a second, public copy
    // of the picture. Both at once, so a slow Storage stays inside the client's request timeout.
    const [old, source] = await Promise.all([
      changes ? removeOldAvatar(previousAvatar, userId) : "none",
      // `none` for an uploaded file: a `data:` URL names no object
      copy ? removeOldAvatar(cleanAvatar, userId) : "none",
    ]);
    const avatarCleanup = source === "failed" ? "failed" : old;
    res.status(200).json({ user: saved, avatarCleanup });
  } catch (err: unknown) {
    // 55P03: the row is locked by another save of this profile
    if ((err as { code?: string }).code === "55P03") {
      return await refuse({ status: 409, error: "Your profile is being saved elsewhere. Try again." });
    }
    // The copy stays: a commit whose answer was lost may have stored it
    console.error("Update profile error:", describeDbError(err));
    res.status(500).json({ error: "Failed to update profile settings." });
  }
}

const limit = rateLimit({ name: "profile", max: 30, windowSeconds: 600, key: (req) => String(req.user?.userId ?? req.ip) });
router.patch("/profile", limit, handleUpdateProfile);
router.put("/profile", limit, handleUpdateProfile);

export default router;
