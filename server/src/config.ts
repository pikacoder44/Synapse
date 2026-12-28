import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

const DEV_SECRET = 'synapse-development-only-jwt-secret';

/** Short, the .env.example placeholder, or visibly patterned. A random 32 characters passes. */
const isWeak = (s: string) =>
  s.trim().length < 32 || s === DEV_SECRET || /your-|change[-_ ]?me|placeholder/i.test(s) ||
  new Set(s).size < 8 || /^(.+?)\1+$/s.test(s);

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (isProduction) {
    // Never the value in the message: it ends up in deployment logs
    if (!secret || isWeak(secret)) throw new Error('JWT_SECRET must be set in production to at least 32 random characters.');
    return secret;
  }
  return secret && !secret.startsWith('your-') ? secret : DEV_SECRET;
}
