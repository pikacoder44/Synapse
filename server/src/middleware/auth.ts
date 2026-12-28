import { Request, Response, NextFunction } from 'express';
import { isSessionLive, readCookieToken, verifyToken, type JwtPayload } from '../session.js';

export type { JwtPayload };

/** Extend Express Request to carry the decoded JWT payload */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: JwtPayload;
      sessionToken?: string;
    }
  }
}

/**
 * Cookie-authenticated writes must carry this header. A page on another site cannot set it without a
 * CORS preflight, which only allowed origins pass. Bearer requests are not sent by browsers on their own.
 */
export function requireCsrfHeader(req: Request, res: Response, next: NextFunction) {
  const safe = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS';
  if (safe || req.headers['x-synapse-csrf'] || req.headers.authorization?.startsWith('Bearer ')) {
    next();
    return;
  }
  res.status(403).json({ error: 'Request blocked. Reload the page and try again.' });
}

/**
 * Optional auth middleware.
 * Reads the session cookie (or a Bearer token) and attaches `req.user`.
 * Calls next() regardless – routes decide whether auth is required.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : readCookieToken(req);
  const payload = token ? verifyToken(token) : null;
  // A database error here rejects, and Express answers 500: never treat it as signed in
  if (token && payload && (await isSessionLive(token, payload))) {
    req.user = payload;
    req.sessionToken = token;
  }
  next();
}

/**
 * Strict auth middleware.
 * Returns 401 if no valid session is present.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  next();
}
