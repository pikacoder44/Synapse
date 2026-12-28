# Deploying Synapse

Vercel runs two services from `vercel.json`: the Vite app and the Express API under `/api`.

## Before the first deploy of this version

1. **`DATABASE_CA` (required).** The API now verifies the database server's certificate. Download the root
   certificate from the Supabase dashboard (Project Settings, Database, SSL Configuration) and set its PEM
   text as `DATABASE_CA` on the `server` service. Without it the API cannot connect and `/api/health`
   answers 503 (the log shows a TLS certificate code). Do not set `DATABASE_SSL=false`;
   `no-verify` exists for emergencies and removes the protection.
2. **Avatar storage (required for uploads).** Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on the
   `server` service, and keep `VITE_SUPABASE_URL` with the same origin. Without them, saving an uploaded
   picture in production answers 503. Never give the service role key a `VITE_` prefix.
3. **`JWT_SECRET`.** Use at least 32 random characters. The length is not enforced. Changing it signs
   everyone out.

## Redis (optional)

Create an Upstash Redis database near `syd1` and set on the `server` service:

| Variable | Value |
| :--- | :--- |
| `UPSTASH_REDIS_REST_URL` | the database's `https://` REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | its REST token |

`KV_REST_API_URL` and `KV_REST_API_TOKEN` also work. Without Redis, rate limits are counted in PostgreSQL
and leaderboards are not cached. `/api/health` reports `redis` as `ok`, `unavailable` or `not_configured`.
For local development, put the same two names in `server/.env`, or leave them unset.

## Caching

| Response | Policy |
| :--- | :--- |
| `/assets/*` with a content hash | one year, immutable |
| `/fonts/*` | 7 days |
| `/silhouettes/*` | 1 hour, then stale-while-revalidate for a day |
| The three leaderboards | Vercel CDN 10 seconds; browsers revalidate. Redis 60 seconds, invalidated on change |
| Every other API response | `no-store` |

## Check on a preview deployment

These depend on Vercel and have not been verified:

1. `curl -I` a hashed asset: `Cache-Control` is immutable.
2. `curl -I` a made-up `/assets/x-AAAAAAAA.js`: note whether the 404 is also marked immutable.
3. `curl -I` a leaderboard twice: the second shows `x-vercel-cache: HIT`.
4. Open a deep link such as `/games/scale-guess` directly. `vercel.json` has no SPA fallback rewrite.
5. `/api/health` shows the database connected, and Redis `ok` if configured.
6. Sign in with Google and with GitHub, upload an avatar, and check that rate limits count each visitor
   separately (the client address comes from Vercel's `X-Forwarded-For`, `TRUST_PROXY` defaults to 1).

## Supabase Storage policies (only after this version is live and an upload has worked)

The browser no longer uploads to Storage, so public write policies on the `avatars` bucket can go. Public
reading stays. Tabs still running the old app cannot upload after this until they reload.

1. In the SQL editor, list the policies and save the output so you can restore them:

```sql
select policyname, cmd, roles, permissive, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by cmd, policyname;
```

2. For each `INSERT`, `UPDATE`, `DELETE` or `ALL` policy that covers the `avatars` bucket (including ones
   with no bucket condition), first make sure it serves no other bucket, then drop it by its exact name:

```sql
drop policy "<policyname from step 1>" on storage.objects;
```

3. Keep the bucket public and set its limits:

```sql
update storage.buckets
set public = true,
    file_size_limit = 1048576,
    allowed_mime_types = array['image/png','image/jpeg','image/webp','image/gif']
where id = 'avatars';
```

4. Confirm that an existing avatar URL loads, a new upload works, and an upload with the publishable key
   is refused.

## Not provided

- Email verification and reset by email. They need an email provider, a sending domain, verified
  addresses and single-use expiring tokens. Accounts recover with a recovery key made in advance, or
  through Google or GitHub.
