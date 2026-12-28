# Deploying Synapse

Vercel runs two services from `vercel.json`: the Vite app and the Express API under `/api`.

## Before the first deploy of this version

Variables are set in the Vercel project's environment variables, separately for the **Preview** and
**Production** scopes. A value set only for Production is missing on a preview.

1. **`DATABASE_CA` (required).** The API now verifies the database server's certificate. Download the root
   certificate from the Supabase dashboard (Project Settings, Database, SSL Configuration) and set its PEM
   text as `DATABASE_CA`, per scope, matching the database that scope uses. Without it the API cannot connect and `/api/health`
   answers 503 (the log shows a TLS certificate code). Do not set `DATABASE_SSL=false`;
   `no-verify` exists for emergencies and removes the protection.
2. **Avatar storage (required for uploads).** Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`,
   and keep `VITE_SUPABASE_URL` with the same origin. Without them, saving an uploaded
   picture in production answers 503. Never give the service role key a `VITE_` prefix.
3. **`JWT_SECRET` (required, checked at startup).** At least 32 cryptographically random characters, for
   example `openssl rand -hex 32`. In production and on Vercel (previews included) the API refuses to start
   if it is missing, short, patterned or a placeholder. Check the current value before deploying.
   Replacing it signs everyone out. Previews and production must use different values, or a preview session
   for user N is also valid for production user N.
4. **`DATABASE_URL`** stays as it is for Production. Preview needs its own, see below.

Only `VITE_*` values are built into the browser bundle. Never add that prefix to a secret.

## Sign-in providers

No change if they work today. The app origin is `https://synapse-pi-beige.vercel.app` (no trailing slash).

| Provider | Dashboard setting | Variables |
| :--- | :--- | :--- |
| Google | OAuth web client, Authorized JavaScript origins: the app origin | `VITE_GOOGLE_CLIENT_ID` (`app`), `GOOGLE_CLIENT_ID` or the same `VITE_` name (`server`) |
| GitHub | OAuth app, Authorization callback URL: the app origin | `VITE_GITHUB_CLIENT_ID` (`app`), `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (`server`) |

## Preview isolation (decide before the first preview)

A preview is a separate deployment, not separate data. **If Preview has the Production `DATABASE_URL` or
Supabase project, do not deploy it.** It would:

- change the production schema on its first request (`initDb`), before production has this release;
- put test accounts and scores on the production leaderboards;
- let a password change there end production sessions;
- count sign-in attempts against production limits (the database counters carry no environment name);
- write and delete objects in the production avatar bucket.

A separate database is not enough on its own. With a shared Supabase project, replacing a picture in a
preview checks references in the preview database only and can delete a file production still shows.

| Preview-scope variable | Value |
| :--- | :--- |
| `DATABASE_URL`, `DATABASE_CA` | a separate database (a second Supabase project) and its root certificate |
| `SUPABASE_URL`, `VITE_SUPABASE_URL` | that second project |
| `SUPABASE_SERVICE_ROLE_KEY` | that second project's key |
| `JWT_SECRET` | its own random value |
| `VITE_GOOGLE_CLIENT_ID`, `VITE_GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `GOOGLE_CLIENT_ID` / `GITHUB_CLIENT_ID` if set anywhere (the server prefers them) | see below |
| Redis variables (`UPSTASH_REDIS_REST_*`, `KV_REST_API_*`) | optional; leave unset, or use a second database |
| `VITE_API_BASE_URL`, `VITE_API_URL` | unset. A Production value would point the preview at the production API |
| `CLIENT_ID`, `CLIENT_SECRET` | unset (older names the GitHub sign-in still reads) |
| `SEED_SECRET` | unset, or its own value |

- Check that no variable is shared by both scopes ("All Environments") unless it is meant to be.
- Leave `CORS_ORIGIN` unset unless a browser on another origin must call the API.
- Integrations (Supabase, Upstash, KV) can add their variables to every environment. Check each name.
- In the second Supabase project, create its own public `avatars` bucket (limits in the last section).
- Google: create a second OAuth web client for Preview, with the preview origin (the stable branch URL)
  as its Authorized JavaScript origin, and set its id in Preview only. Do not add preview origins to the
  Production client. The code has a built-in fallback client id, so an unset variable is not an error:
  the preview would silently use that client.
- GitHub: an OAuth app allows one callback URL, so use a second app whose callback is the preview
  origin, and its id and secret in Preview only.

## Preview checklist

1. Set the Preview-scope variables above. Do not change Production variables or Storage policies.
2. Deploy the preview.
3. With Deployment Protection on, plain `curl` gets a login page or 401. Use `vercel curl`.
4. Run the checks below, then the avatar checks.

## Production order

1. Set the Production variables. Do not change Storage policies yet.
2. Count the leaderboard rows that will stop being listed (no account to check visibility against; they
   stay in the database):

```sql
select count(*) from not_color_blind_scores where app_user_id is null;
select count(*) from human_benchmark_scores s where not exists (select 1 from users u where u.id::text = s.user_id);
```

3. Deploy, then check `/api/health`, sign-in and an avatar.
4. Only then change the Storage policies.

## Sessions: rollout and rollback

**Rollout.** Nobody is signed out. Sessions from the previous release stay valid until they expire
(`JWT_EXPIRES_IN`, default 7 days), unless a password change or reset ends them. Keep `JWT_SECRET` if it
already passes the check above.

**Rollback.** The previous release ignores `users.session_version`. It rejects sessions issued by this
release, so users who signed in since the rollout must sign in again. It still accepts sessions issued
before the rollout, including ones that a password change or reset has since ended, until they expire.
If less than `JWT_EXPIRES_IN` has passed since the rollout, run:

```sql
select count(*) from users where session_version > 0;
```

If it is not 0, set a new random `JWT_SECRET` together with the rollback. This signs everyone out.

The previous release also lists players with hidden history again, and uploads avatars from the browser:
if the Storage write policies are already dropped, restore the saved ones or uploads fail.

**Rolling forward again.** Ended sessions stay rejected. An account that changed its password, and signs in
while the old release is live, must sign in once more afterwards.

## Sign-in limits

Per 15 minutes: 10 attempts per address and name, 60 per address. Browsers that have never signed in to
the account share 30 per name, of which one IPv6 /48 gets at most 10, and a /48 gets 300 in all. A browser
that has signed in before has its own 10; one still signed in from the previous release gets this on its
next visit, until that session would have ended. An attacker with 3 or more IPv4 addresses or IPv6 /48s can still block password sign-in from new and signed-out
browsers. Google, GitHub and a recovery key still work.

A browser that has signed in before is counted apart from the address limits above (10 per browser, 30 per
address and account), so someone sharing its address cannot lock it out. It has no per-address total: one
address holding cookies for many of its own accounts can make the server check more passwords. It remembers one account: signing in to a second one forgets the first.

Accepted limits of this design: windows are fixed, so up to twice the number can pass around a boundary;
a password account with an email has one allowance under each name; the per-address limits can double
while Redis comes and goes (the per-account ones cannot); and there is no site-wide cap, because one
attacker could fill it and block everybody.

## Redis (optional)

Create an Upstash Redis database near `syd1` and set:

| Variable | Value |
| :--- | :--- |
| `UPSTASH_REDIS_REST_URL` | the database's `https://` REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | its REST token |

`KV_REST_API_URL` and `KV_REST_API_TOKEN` also work. Without Redis, rate limits are counted in PostgreSQL
and leaderboards are not cached. `/api/health` reports `redis` as `ok`, `unavailable` or `not_configured`.
For local development, put the same two names in `server/.env`, or leave them unset.

## Project avatar in the Vercel dashboard

`vercel.json` cannot set it. Vercel stores the favicon it finds after a deployment once, so a later logo change
does not replace it. In the dashboard: the project, **Settings**, **General**, project avatar, upload
`public/assets/brand/icon-512.png` (JPG, PNG, SVG or ICO, at most 1 MB).

## Caching

| Response | Policy |
| :--- | :--- |
| `/assets/*` with a content hash | 1 hour (see below) |
| HTML, deep links, `favicon.ico`, `manifest.webmanifest` | revalidated every time |
| `favicon.svg`, `icons.svg`, `/assets/banners/*` | 1 day |
| `/fonts/*` | 7 days |
| `/silhouettes/*` | 1 hour, then stale-while-revalidate for a day |
| The three leaderboards | `no-store`. Redis 60 seconds on the server, invalidated on change |
| Every other API response | `no-store` |

Vercel applies `headers` by path, so a missing hashed file may get the same header as a real one. That is
why hashed assets are not marked immutable. If preview check 2 shows the 404 is not cached, one year
`immutable` can be restored in `vercel.json`.

Players with hidden history are left off the leaderboards at once: nothing outside the server holds a copy,
and rows cached in Redis are filtered again on every read. The setting can only be changed in the database.

## Check on a preview deployment

These depend on Vercel and have not been verified. `vercel.json` gives the `app` service a fallback to
`index.html` for every path outside `/api`, `/assets`, `/fonts` and `/silhouettes`.

1. `curl -I` a real hashed asset: 200, JavaScript, `max-age=3600`.
2. `curl -I <preview>/assets/x-AAAAAAAA.js`: 404, not HTML. Note its `Cache-Control`. Do the same for a
   made-up file under `/fonts/`, `/silhouettes/` and `/assets/banners/`, which have longer lifetimes.
3. `curl -I <preview>/games/scale-guess`, `/profile/1`, `/user/name`: 200, `text/html`,
   `max-age=0, must-revalidate`.
4. `curl -I` a font, a silhouette and `/favicon.svg`: correct type and lifetime.
5. `curl -i <preview>/api/auth/me`: JSON 401, `no-store`. `/api/nothing`: JSON 404, not HTML.
   `/API/auth/me`: if it answers from the API, it must say `no-store` too.
6. `curl -I` a leaderboard twice: `no-store` both times, and no `x-vercel-cache: HIT`.
7. `/api/health` shows the database connected, and Redis `ok` if configured.
8. Sign in with Google and with GitHub. Check that rate limits count each visitor separately (the client
   address comes from `X-Forwarded-For`, `TRUST_PROXY` defaults to 1).

## Check avatars (preview, then production)

1. Upload a picture: it shows, and its URL is `<project>/storage/v1/object/public/avatars/<your id>-<digits>.<ext>`.
2. Replace it: the new one shows and the old URL stops loading (the Storage CDN may hold it briefly).
3. Remove it: the profile shows no picture and the object is gone from the bucket.
4. A file over 1 MB after resizing, or a non-image, is refused.
5. A second account cannot set the first account's picture URL as its own.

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
