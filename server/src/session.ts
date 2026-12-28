import crypto from 'node:crypto';
import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import pool, { isUsingMemoryStore } from './db.js';
import { getJwtSecret, isProduction } from './config.js';

export const SESSION_COOKIE = 'synapse_session';

export interface JwtPayload {
  userId: number;
  username: string;
  exp?: number;
  /** Every token issued since cookie sessions has one; tokens stored by the old client do not. */
  jti?: string;
  /** The account's session_version when it was issued. Absent means 0. */
  ver?: number;
}

export function signToken(userId: number, username: string, version = 0, lifetimeSeconds?: number): string {
  const expiresIn = lifetimeSeconds ?? (process.env.JWT_EXPIRES_IN ?? '7d') as jwt.SignOptions['expiresIn'];
  return jwt.sign({ userId, username, ver: version }, getJwtSecret(), { expiresIn, algorithm: 'HS256', jwtid: crypto.randomUUID() });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    return jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as JwtPayload;
  } catch {
    return null;
  }
}

function cookieOptions(req: Request) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: isProduction || req.secure, path: '/' };
}

/** Sign the user in: the token only ever lives in an HttpOnly cookie. */
export function startSession(
  req: Request,
  res: Response,
  user: { id: number; username: string; session_version?: number | null },
  lifetimeSeconds?: number,
): void {
  const token = signToken(user.id, user.username, user.session_version ?? 0, lifetimeSeconds);
  const maxAge = ((verifyToken(token)?.exp ?? 0) * 1000) - Date.now();
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(req), maxAge });
}

export function endSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(req));
}

export function readCookieToken(req: Request): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === SESSION_COOKIE) return value.join('=') || null;
  }
  return null;
}

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const memoryRevoked = new Set<string>();

/** Signed-out tokens are refused by every instance until they would have expired anyway. */
export async function revokeToken(token: string): Promise<void> {
  const payload = verifyToken(token);
  if (!payload) return;
  const hash = hashToken(token);
  if (isUsingMemoryStore) {
    memoryRevoked.add(hash);
    return;
  }
  await pool.query(
    `INSERT INTO revoked_sessions (token_hash, expires_at) VALUES ($1, to_timestamp($2))
     ON CONFLICT (token_hash) DO NOTHING`,
    [hash, payload.exp ?? Math.floor(Date.now() / 1000) + 30 * 86400],
  );
  await pool.query('DELETE FROM revoked_sessions WHERE expires_at < NOW()');
}

/**
 * Not signed out, and issued since the account's sessions were last ended (password change or reset).
 * One database round trip.
 */
export async function isSessionLive(token: string, payload: JwtPayload): Promise<boolean> {
  const hash = hashToken(token);
  if (isUsingMemoryStore) {
    if (memoryRevoked.has(hash)) return false;
    const { rows } = await pool.query<{ session_version?: number }>('SELECT * FROM users WHERE id = $1', [payload.userId]);
    return !!rows[0] && (rows[0].session_version ?? 0) === (payload.ver ?? 0);
  }
  const { rows } = await pool.query(
    `SELECT 1 FROM users WHERE id = $1 AND session_version = $2
       AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = $3)`,
    [payload.userId, payload.ver ?? 0, hash],
  );
  return rows.length > 0;
}
