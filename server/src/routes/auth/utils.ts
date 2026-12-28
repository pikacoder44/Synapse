import pool from "../../db.js";

export interface UserRow {
  id: number;
  username: string;
  name?: string | null;
  email: string | null;
  password: string | null;
  google_id: string | null;
  github_id?: string | null;
  avatar_url: string | null;
  email_verified?: boolean | null;
  given_name?: string | null;
  family_name?: string | null;
  locale?: string | null;
  created_at: string;
  updated_at?: string;
  session_version?: number | null;
  recovery_key_hash?: string | null;
}

export function publicUser(user: UserRow) {
  return {
    id: user.id,
    username: user.username,
    name: user.name || undefined,
    email: user.email || undefined,
    avatarUrl: user.avatar_url || undefined,
    profilePicture: user.avatar_url || undefined,
    googleId: user.google_id || undefined,
    githubId: user.github_id || undefined,
    emailVerified: Boolean(user.email_verified),
    givenName: user.given_name || undefined,
    familyName: user.family_name || undefined,
    locale: user.locale || undefined,
    createdAt: user.created_at,
    hasPassword: Boolean(user.password),
  };
}

export function sanitizeUsername(raw: string): string {
  const clean = raw
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 20);
  return clean || "Player";
}

export const isHttpUrl = (value: string) => value.length <= 2048 && /^https?:\/\//i.test(value);

/** Google and GitHub sign-ins only join an existing account whose address was proved. */
export const LINK_REFUSED = "An account with this email already exists. Sign in the way you first did.";

/**
 * The address a provider sign-in may add to the account: only when the account has none and no
 * other account holds it. A stored address is never replaced.
 */
export async function emailToAdd(user: { email: string | null }, offered: string | null): Promise<string | null> {
  if (user.email || !offered) return null;
  const { rows } = await pool.query('SELECT id FROM users WHERE email IS NOT NULL AND LOWER(email) = LOWER($1)', [offered]);
  return rows.length ? null : offered;
}
