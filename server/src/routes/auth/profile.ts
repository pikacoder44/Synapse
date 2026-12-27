import { Router, Request, Response } from "express";
import pool from "../../db.js";
import { UserRow, publicUser, isHttpUrl } from "./utils.js";
import { rateLimit } from "../../middleware/rateLimit.js";

const router = Router();

// ---------------------------------------------------------------------------
// PATCH & PUT /profile (or /)
// ---------------------------------------------------------------------------
/**
 * Update authenticated user's profile settings (name and profile picture / avatar_url).
 * Body: { name?: string | null, avatarUrl?: string | null, profilePicture?: string | null }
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

  try {
    const { rows: currentRows } = await pool.query<UserRow>(
      "SELECT * FROM users WHERE id = $1",
      [req.user.userId],
    );
    const currentUser = currentRows[0];
    if (!currentUser) {
      console.warn(
        `[handleUpdateProfile] User not found with ID ${req.user.userId}`,
      );
      res.status(404).json({ error: "User not found." });
      return;
    }

    // A picture already stored is kept as it is; a new one must be a link or a small image
    const isNew = cleanAvatar && cleanAvatar !== currentUser.avatar_url;
    if (isNew && !isHttpUrl(cleanAvatar!) && !(cleanAvatar!.startsWith("data:image/") && cleanAvatar!.length <= 1_500_000)) {
      res.status(400).json({ error: "Profile picture must be a valid image URL or image file." });
      return;
    }

    const finalName = name !== undefined ? cleanName : currentUser.name;
    const finalAvatar =
      requestedAvatar !== undefined ? cleanAvatar : currentUser.avatar_url;

    const { rows: updatedRows } = await pool.query<UserRow>(
      `UPDATE users
       SET name = $1,
           avatar_url = $2,
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [finalName, finalAvatar, req.user.userId],
    );

    if (!updatedRows || updatedRows.length === 0) {
      console.error(
        `[handleUpdateProfile] UPDATE returned 0 rows for user ID ${req.user.userId}`,
      );
      res
        .status(500)
        .json({ error: "Failed to update profile settings in database." });
      return;
    }

    const updatedUser = updatedRows[0];
    res.status(200).json({ user: publicUser(updatedUser) });
  } catch (err: unknown) {
    console.error("Update profile error:", err);
    res.status(500).json({ error: "Failed to update profile settings." });
  }
}

const limit = rateLimit({ name: "profile", max: 30, windowSeconds: 600, key: (req) => String(req.user?.userId ?? req.ip) });
router.patch("/profile", limit, handleUpdateProfile);
router.put("/profile", limit, handleUpdateProfile);

export default router;
