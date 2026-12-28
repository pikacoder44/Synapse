import type { PoolConfig } from 'pg';

/**
 * How the database connection is secured. The server certificate and host name are verified unless
 * DATABASE_SSL says otherwise in so many words. Supabase signs with its own root certificate, so
 * DATABASE_CA must hold it (PEM; literal "\n" is accepted for single-line settings).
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
  const ca = env.DATABASE_CA?.replace(/\\n/g, '\n');
  return { connectionString, ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } };
}

/** `pg` lets `sslmode` and friends in the URL replace the `ssl` option, so they are removed. */
function withoutSslParams(value: string): string {
  const [base, ...query] = value.split('?');
  if (!query.length) return value;
  const kept = query.join('?').split('&').filter((part) => !/^(ssl|uselibpqcompat)/i.test(part));
  return kept.length ? `${base}?${kept.join('&')}` : base;
}
