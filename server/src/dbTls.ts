import { X509Certificate } from 'node:crypto';
import type { PoolConfig } from 'pg';

/**
 * How the database connection is secured. The server certificate and host name are verified unless
 * DATABASE_SSL says otherwise in so many words. Supabase signs with its own root certificate, so
 * DATABASE_CA must hold it: see `certificates`.
 */
export function connectionSecurity(env: NodeJS.ProcessEnv, production: boolean): Pick<PoolConfig, 'connectionString' | 'ssl'> {
  const connectionString = withoutSslParams(env.DATABASE_URL ?? '');
  if (env.DATABASE_SSL === 'false') {
    // Nothing sits between a process and its own loopback interface
    if (production && !/@(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(connectionString)) {
      throw new Error('DATABASE_SSL=false is not allowed in production.');
    }
    return { connectionString, ssl: false };
  }
  if (env.DATABASE_SSL === 'no-verify') {
    console.warn('DATABASE_SSL=no-verify: the database server is NOT verified.');
    return { connectionString, ssl: { rejectUnauthorized: false } };
  }
  const ca = env.DATABASE_CA?.trim() ? certificates(env.DATABASE_CA) : undefined;
  return { connectionString, ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } };
}

const CERTIFICATE = /-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----/g;

/**
 * One or more PEM certificates, rebuilt with proper line breaks. For settings that take one line, the
 * breaks may be written as literal "\n", turned into spaces, or missing. Anything else is refused, and
 * the value is never put in the message.
 */
function certificates(value: string): string {
  const text = value.replace(/\\r|\\n/g, '\n');
  const pems = [...text.matchAll(CERTIFICATE)].map(([, body]) => {
    const lines = body.replace(/\s/g, '').match(/.{1,64}/g) ?? [];
    return `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----\n`;
  });
  const invalid = new Error('DATABASE_CA is not a valid PEM certificate.');
  if (!pems.length || text.replace(CERTIFICATE, '').trim()) throw invalid;
  try {
    for (const pem of pems) new X509Certificate(pem);
  } catch {
    throw invalid;
  }
  return pems.join('');
}

/** `pg` lets `sslmode` and friends in the URL replace the `ssl` option, so they are removed. */
function withoutSslParams(value: string): string {
  const [base, ...query] = value.split('?');
  if (!query.length) return value;
  const kept = query.join('?').split('&').filter((part) => !/^(ssl|uselibpqcompat)/i.test(part));
  return kept.length ? `${base}?${kept.join('&')}` : base;
}
