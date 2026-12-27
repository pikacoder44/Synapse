import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

const DEV_SECRET = 'synapse-development-only-jwt-secret';

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && !secret.startsWith('your-')) return secret;
  if (isProduction) throw new Error('JWT_SECRET must be set in production.');
  return DEV_SECRET;
}
