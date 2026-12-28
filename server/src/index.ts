import { getJwtSecret, isProduction } from './config.js';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { optionalAuth, requireCsrfHeader } from './middleware/auth.js';
import authRouter from './routes/auth/index.js';
import scoresRouter from './routes/scores.js';
import puzzlesRouter from './routes/puzzles.js';
import notColorBlindRouter from './routes/notColorBlind.js';
import { initDb, checkDbHealth, closeDb, isUsingMemoryStore } from './db.js';
import { createReadiness } from './ready.js';
import { redisStatus } from './redis.js';

const app = express();
const PORT = Number(process.env.PORT ?? 3001);

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

// Refuse to run a public deployment on a throwaway secret or a throwaway database
getJwtSecret();
if (isProduction && isUsingMemoryStore) {
  throw new Error('DATABASE_URL must be set in production.');
}

// The client address comes from the platform's proxy header (one hop on Vercel)
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? (process.env.VERCEL ? 1 : 0)));
app.disable('x-powered-by');

// Same-origin requests need no CORS. Listed origins only; localhost is added outside production.
const allowedOrigins = (process.env.CORS_ORIGIN ?? (isProduction ? '' : 'http://localhost:5173,http://127.0.0.1:5173'))
  .split(',')
  .map((o) => o.trim());
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

app.use(cors({
  origin: (origin, callback) => {
    callback(null, !!origin && (allowedOrigins.includes(origin) || (!isProduction && LOCAL_ORIGIN.test(origin))));
  },
  credentials: true,
}));

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
  // cors adds it only when it echoes an origin; any cache must vary on it either way
  res.vary('Origin');
  next();
});

// Only the profile update may carry an inline picture
const reviver = (_key: string, value: unknown) => {
  if (typeof value === 'string' && value.includes('\0')) throw new SyntaxError('NUL byte in input');
  return value;
};
const largeJson = express.json({ limit: '8mb', reviver });
const smallJson = express.json({ limit: '32kb', reviver });
app.use((req: Request, res: Response, next: NextFunction) =>
  (/\/auth\/profile\/?$/i.test(req.path) ? largeJson : smallJson)(req, res, next),
);

// A NUL byte cannot be stored and is never legitimate input
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.originalUrl.includes('%00')) {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }
  next();
});

// A long-running server listens at once and prepares the schema behind it. A Vercel instance can be
// suspended once no request is in flight, so there the work starts in, and is awaited by, a request
const serverless = !!process.env.VERCEL;
const ensureReady = createReadiness(initDb, { background: !serverless });
if (!serverless) void ensureReady();

// Everything but the health and status pages needs the schema, the session check included
const WITHOUT_SCHEMA = new Set(['/', '/api', '/health', '/api/health']);
app.use(async (req: Request, res: Response, next: NextFunction) => {
  if (WITHOUT_SCHEMA.has(req.path.replace(/(?<=.)\/$/, '').toLowerCase()) || (await ensureReady())) {
    next();
    return;
  }
  res.set('Retry-After', '5').status(503).json({ error: 'The service is not ready yet. Try again shortly.' });
});

app.use(requireCsrfHeader);
// Decode the session when present (but never block unauthenticated requests globally)
app.use(optionalAuth);

// ---------------------------------------------------------------------------
// Health check and root inspection
// ---------------------------------------------------------------------------

// `connected` is whether the database answers now; `initialized` is whether the schema is in place
// A database that never answers must not hold the probe open
const within = <T>(work: Promise<T>, fallback: T) =>
  Promise.race([work, new Promise<T>((resolve) => { setTimeout(resolve, 2000, fallback).unref(); })]);

const healthCheckHandler = async (_req: Request, res: Response) => {
  const [initialized, dbHealth, redis] = await Promise.all([
    // On Vercel, answering early would leave the bootstrap with no request to keep it running
    serverless ? ensureReady() : within(ensureReady(), false),
    within(checkDbHealth(), { ok: false, type: 'supabase-postgresql', latencyMs: 2000 }),
    redisStatus(),
  ]);
  const ok = initialized && dbHealth.ok;

  res.status(ok ? 200 : 503).json({
    status: ok ? 'ok' : 'degraded',
    database: {
      type: dbHealth.type,
      connected: dbHealth.ok,
      initialized,
      latencyMs: dbHealth.latencyMs,
    },
    // Optional service: its state never changes `status`
    redis,
    timestamp: new Date().toISOString(),
  });
};

// Health check mounted on both /api/health and /health for container/Vercel probes
app.get(['/api/health', '/health'], healthCheckHandler);

// Top-level status endpoint
app.get(['/api', '/'], (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'synapse-api' });
});

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

// Primary /api routing (used by client and Vercel /api/(.*) rewrites)
app.use('/api/auth', authRouter);
app.use('/api/scores', scoresRouter);
app.use('/api/not-color-blind', notColorBlindRouter);
app.use('/api/puzzles', puzzlesRouter);

// Fallback routing in case incoming requests arrive with /api prefix stripped
app.use('/auth', authRouter);
app.use('/scores', scoresRouter);
app.use('/not-color-blind', notColorBlindRouter);
app.use('/puzzles', puzzlesRouter);

// ---------------------------------------------------------------------------
// 404 catch-all
// ---------------------------------------------------------------------------
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found.' });
});

// ---------------------------------------------------------------------------
// Global error handler
// ---------------------------------------------------------------------------
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  // Never the error object: a body parser's carries the request body, passwords included
  if (status === 500) console.error('Unhandled server error:', err?.stack);
  else console.warn(`Request refused: ${status} ${err.type ?? ''}`);
  res.status(status).json({
    error: status === 413 ? 'Request is too large.' : status < 500 ? 'Invalid request.' : 'Something went wrong. Try again.',
  });
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
const server = app.listen(PORT, () => {
  console.log(`Synapse API on port ${PORT}`);
});

// Finish requests in flight, then release database connections
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    server.close(() => closeDb().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}

export default app;
