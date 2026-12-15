# Infrastructure

The services this app runs on, what each costs, and how an agent connects to it.
Secrets live in `.env.local` (git-ignored); every key in use is listed, empty, in
`.env.example`. Add a key to both files when its service is set up.

> **Status (decided 2026-12-13, not yet built):** Vercel and Supabase are being
> replaced. On 2026-12-14 the app server moved from Fly.io to Railway, so the
> app and the database share one platform, one bill and a private network. The code still runs on them today; see `todo.md` →
> "Move off Vercel and Supabase".

## Target load

One 70-day age: **1,000 rulers** (humans and 100 bots), each making
**~40 attacks and spy ops a day**:

- 40,000 attacks and spy ops a day, plus builds and training.
- About 0.5 commands a second on average, 5–10 at peak.
- The world in memory is a few MB.
- Battle and spy logs are kept 3 days: about 120k rows, ~1 GB at full size.

The single-writer world service holds the world in memory and runs the tick on
its own timer. There is no cron.

## Architecture

```
player ──► Cloudflare (DNS, SSL, proxy, Turnstile)
              │
              ▼
        Railway project (Hobby, US West)
        ├─ app service: one container
        │   ├─ Next.js app (pages, API, Better Auth)
        │   ├─ world service (single writer, world in RAM)
        │   └─ bot server (100 AI rulers, 20 on an LLM)
        │        └─ volume: snapshot.json, commands.jsonl
        │   (the bots keep their memory in Postgres, schema `bots`)
        │
        │   private network (postgres.railway.internal)
        ▼
        Postgres service (world snapshot, logs, accounts, auth tables)
```

Outside services: OpenRouter (bot LLM), Brevo (sign-in code email),
healthchecks.io (alerting), Discord (community), Porkbun (domain registrar).

## Budget

List prices as of 2026-12. Check each pricing page before signing up.

| Service | Role | Plan | Per month | 70-day age |
|---|---|---|---|---|
| Porkbun | domain registrar | — | ($10/year) | $10 |
| Cloudflare | DNS, SSL, proxy, DDoS protection, Turnstile | Free | $0 | $0 |
| Railway | app service (Next.js, world service, bots) + Postgres | Hobby ($5, includes $5 of usage), billed on RAM/CPU actually used | ~$20–30 | ~$47–70 |
| Better Auth | sign-in (Google, Discord, email code, guests) | open-source library in the app | $0 | $0 |
| OpenRouter | bot LLM calls, 20 LLM bots | credit limit on the key | ≤ $20 | ≤ $47 |
| Brevo | sign-in code email | Free (300/day) | $0 | $0 |
| healthchecks.io | alerts when the tick stops | Free (20 checks) | $0 | $0 |
| Discord | beta community and bug reports | Free server | $0 | $0 |
| **Total** | | | **~$40–50** | **~$105–130** |

Railway usage rates (roughly $10 per GB of RAM a month, $20 per vCPU a month,
plus volume storage) are from memory: confirm them on railway.com/pricing.
The worst case, with the app using 4 GB and the full LLM cap, is about
$60/month, or $140 for the age.

Alternatives looked at on 2026-12-14:

- **Fly.io for the app** (the plan of 2026-12-13): one shared-cpu-2x machine,
  ~$15–18/month at 2 GB. About the same cost, but two platforms, and the app
  would reach Postgres over the public internet.
- **Fly Managed Postgres**: Basic (shared-2x, 1 GB) is $38/month plus $0.28/GB
  storage, about $31/month more than Railway. It includes high availability,
  backups and pooling. A $4 development plan exists (2026-11-23); its limits
  were not checked.

## Connecting, service by service

Each entry has an **Auto** line, which an agent can run, and a **Manual** line,
for a person: accounts, payment, and OAuth consent screens can't be automated.

### Railway — the app server and Postgres

- One Railway project, Hobby plan, US West region, with two services:
  - **app**: one container built from a Dockerfile (with a `.dockerignore`,
    so `.env.local` never goes into the image), running Next.js, the world
    service and the bots under a process manager. A volume is mounted for
    `snapshot.json` and `commands.jsonl`; after a crash the restart policy
    brings it back and the world service recovers from them. Config in
    `railway.json` (replaces `worldService/fly.toml` and `bots/fly.toml`).
  - **Postgres**: the one-click template, at most 5 GB of volume on Hobby.
- The bot server keeps its memory (characters, sessions, digests, lessons,
  ledger, appointments, spend) in the same Postgres, in its own `bots`
  schema, instead of a SQLite file (decided 2026-12-14). It is backed up with
  the rest, and the volume holds only the world service's files.
- The app reaches Postgres over the private network
  (`DATABASE_URL` referencing `${{Postgres.DATABASE_URL}}`).
- A service with a volume has a few seconds of downtime on each deploy.
  That is accepted: there is one writer anyway.
- Migrations live in `supabase/migrations/`; they move to a neutral folder
  with the Supabase-only parts (`auth.users`, `auth.uid()` RLS) removed.
- Check whether Hobby includes Postgres backups. If not, run a nightly
  `pg_dump` from the app service to the volume or to outside storage.
- The custom domain is added on the app service; Cloudflare proxies to it.
- **Auto:** the `railway` CLI: `railway link`, `railway up`,
  `railway variables --set`, `railway logs`, `railway ssh`, and
  `psql "$DATABASE_URL"` for migrations.
- **Manual:** create the account, choose Hobby, create the project and add
  the Postgres template.
- Variables to set on the app service: `DATABASE_URL`, `BETTER_AUTH_SECRET`,
  `BETTER_AUTH_URL`, the Google and Discord OAuth client ids and secrets,
  `ADMIN_PASSWORD`, `WORLD_SERVICE_SECRET`, `BREVO_API_KEY`,
  `TURNSTILE_SECRET_KEY`, `HEARTBEAT_PING_URL`, and for the bots
  `OPENROUTER_API_KEY`, `BOT_PRIMARY_MODEL`, `BOT_CHEAP_MODEL`,
  `WOE_OPERATOR_KEY` and `BOT_ADMIN_SECRET`.

### Better Auth — sign-in

- An open-source library in the Next.js app. It stores users and sessions in
  our Postgres; there is no outside service.
- Sign-in methods: Google and Discord (social), email codes (the `emailOTP`
  plugin, 6 digits, sent through Brevo), and guests (the `anonymous` plugin).
- When a guest saves their kingdom, `onLinkAccount({ anonymousUser, newUser })`
  moves the empire to the new account. Prove that this also fires on social and
  email-code sign-in before relying on it.
- Secrets: `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.
- **Manual:** create the Google OAuth app (Google Cloud console) and the
  Discord app (Discord developer portal). The redirect URL is
  `https://<domain>/api/auth/callback/{google,discord}`.

### Porkbun — domain

- **Auto:** the Porkbun API can set nameservers and DNS records.
- **Manual:** create the account, buy the domain, turn on API access for it,
  and point its nameservers to Cloudflare.

### Cloudflare — DNS, SSL, Turnstile

- On the Free plan: DNS, the proxy and CDN, universal SSL, a free origin
  certificate for the Railway app, DDoS protection, Turnstile, and email
  forwarding. None of this needs the domain to be bought at Cloudflare.
- Turnstile is a mostly invisible bot check on guest founding. The widget uses
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; the server checks the token with
  `TURNSTILE_SECRET_KEY`.
- **Auto:** the Cloudflare MCP server or API, for DNS records (including
  Brevo's SPF and DKIM), SSL mode and Turnstile widgets.
- **Manual:** create the account and add the site.

### OpenRouter — bot models

- 20 of the 100 bots run on an LLM; the rest run on rules. The key has a hard
  credit limit of $20 a month.
- **Auto:** the HTTP API, for calls and usage.
- **Manual:** create the key and set the limit.
- Secrets (bots): `OPENROUTER_API_KEY`, `BOT_PRIMARY_MODEL` and
  `BOT_CHEAP_MODEL`.

### Brevo — email

- Sends only the sign-in codes. Free tier: 300 a day.
- **Auto:** the REST API, for sending and checking delivery. The domain's DNS
  records go in through Cloudflare.
- **Manual:** create the account, generate the API key, verify the sending
  domain.
- Secret: `BREVO_API_KEY`.

### healthchecks.io — alerting

- Emails you when the world service's tick stops checking in. Free: 20 checks.
- **Auto:** the REST API, to create and update checks.
- **Manual:** create the account and the API key.
- Secret: `HEARTBEAT_PING_URL`. The check uses a 10-minute period and
  25 minutes of grace.

### Discord — community

- A free server for the beta and bug reports.
- **Auto:** post announcements through a webhook URL.
- **Manual:** create the server and the invite link.

### PixelLab — artwork (development only)

Generates the game's pixel art (buildings, units, siege engines, clan works,
damage states, icons) into `public/art/`. It is not used at runtime.

- Site: https://www.pixellab.ai · MCP docs: https://www.pixellab.ai/mcp
- Secret: `PIXELLAB_API_TOKEN`. Only the MCP server uses it; the app never does.
- **Auto:**
  ```sh
  source <(grep PIXELLAB_API_TOKEN .env.local) && \
  claude mcp add pixellab https://api.pixellab.ai/mcp -t http \
    -H "Authorization: Bearer $PIXELLAB_API_TOKEN"
  ```
- **Manual:** sign in, copy the API token into `.env.local`, run the command
  above, and restart Claude Code. The tools appear as `mcp__pixellab__*`.
- Check: `claude mcp list` shows `pixellab ✓ connected`.
- Working rules:
  - Building and clan sprites are 1-direction 192×192 objects. Make variants
    with `create_object_state` on the source (`list_objects(search=…)`), never
    by re-uploading a PNG.
  - Damage art is `<stage>-hurt.png` / `<stage>-wreck.png`. Chain the wreck off
    the hurt state.
  - At most 8 jobs at once. Use `wait_for_jobs`, then `curl` the
    `rotations/unknown.png` URL.
  - Restart the dev server after adding sprites.
  - `npx tsx scripts/artAudit.ts` lists any that are missing.

### Later

| Service | When | Keys |
|---|---|---|
| Stripe | when Charter sales open | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (MCP: `https://mcp.stripe.com`) |
| Contact address | the Terms page | `NEXT_PUBLIC_CONTACT_EMAIL` |

## Railway service settings (Development, 2026-12-14)

Set on each service through the API (Railway retired railway.json):

| Service | Build | Start | Before deploy | Health check | Notes |
|---|---|---|---|---|---|
| web | `pnpm build` | `pnpm exec next start -H :: -p 3000` | `pnpm db:migrate` | `/api/health` | domain `dev.warofempires.xyz` |
| world | none | `pnpm world-service` | `pnpm db:migrate` | `/health` | 1 replica, volume at `/data` |
| bots | none | `pnpm bots` | — | — | 1 replica; memory saved to Postgres |
| Postgres | template | | | | private only |

Private addresses: `web.railway.internal:3000`, `world.railway.internal:4000`,
`bots.railway.internal:8790`. Deploy from this machine with
`railway up --service <name>` until the GitHub app is installed.
