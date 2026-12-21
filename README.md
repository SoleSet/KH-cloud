<img src="frontend/public/logo.png" alt="KH Cloud" width="72" />

# KH Cloud

Self-hosted PaaS and cloud control panel for deploying Dockerized web apps, managed databases, S3-compatible object storage, V8 edge functions, and transactional email on your own VPS.

[![CI & Build Verification](https://github.com/SoleSet/KH-cloud/actions/workflows/ci.yml/badge.svg)](https://github.com/SoleSet/KH-cloud/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/SoleSet/KH-cloud)](https://github.com/SoleSet/KH-cloud/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Quickstart

Install on an Ubuntu or Debian VPS:

```bash
curl -fsSL https://raw.githubusercontent.com/SoleSet/KH-cloud/main/install.sh | bash
```

The installer checks for Docker Engine and Docker Compose, prompts for your root domain (`BASE_DOMAIN`) and Let's Encrypt email (`ACME_EMAIL`), generates secrets, initializes `/var/lib/kh-cloud/`, pulls the GHCR images, and starts Traefik v3 with automatic TLS.

To upgrade an existing installation without touching `/var/lib/kh-cloud/` or `.env`:

```bash
curl -fsSL https://raw.githubusercontent.com/SoleSet/KH-cloud/main/update.sh | bash
```

## DNS Setup

Point your domain's DNS records to your VPS public IPv4 address (`<VPS_IP>`) before running `install.sh` so Traefik can issue Let's Encrypt TLS certificates immediately.

### 1. Core Platform & App Subdomains

| Type | Name / Host | Value | Purpose |
| :--- | :--- | :--- | :--- |
| `A` | `@` | `<VPS_IP>` | Root domain (`yourdomain.com`) |
| `A` | `*` | `<VPS_IP>` | Wildcard for `cloud`, `api`, `auth`, `storage`, `admin`, and `<project-slug>.yourdomain.com` |

If your DNS provider does not support wildcard `*` records, create individual `A` records pointing to `<VPS_IP>` for `cloud`, `api`, `auth`, `storage`, `admin`, and `mail`.

> **Using Cloudflare?** Keep `mail` (and `*` if using Let's Encrypt HTTP-01 for arbitrary user subdomains) set to **DNS only (grey cloud)**. If you proxy `cloud`, `api`, `auth`, `storage`, or `admin` through Cloudflare, set SSL/TLS mode to **Full (strict)**.

### 2. Custom Domains for Deployed Apps

To attach a custom domain (e.g. `app.example.com`) to any deployed project:
1. Add an `A` record for `app.example.com` → `<VPS_IP>` (or a `CNAME` → `<project-slug>.yourdomain.com`).
2. Add the domain in **Project → Settings → Domains** (or ask the AI Deploy Assistant to attach it). Traefik will automatically provision a Let's Encrypt certificate.

### 3. Transactional Mail DNS Records (Optional)

If you use the built-in Mail Service on a sending domain (e.g. `yourdomain.com`):

| Type | Name / Host | Value | Notes |
| :--- | :--- | :--- | :--- |
| `A` | `mail` | `<VPS_IP>` | Mail server hostname (`mail.yourdomain.com`) |
| `MX` | `@` | `mail.yourdomain.com` (Priority `10`) | Inbound mail routing |
| `TXT` | `@` | `v=spf1 a mx ip4:<VPS_IP> ~all` | SPF authorization |
| `TXT` | `kh._domainkey` | *(Generated in Dashboard → Mail Service)* | 2048-bit RSA DKIM public key |
| `TXT` | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@yourdomain.com` | DMARC policy |

For best inbox placement on Gmail/Outlook, also ask your VPS provider to set a **PTR (reverse DNS)** record on `<VPS_IP>` pointing to `mail.yourdomain.com`.

## Architecture

```mermaid
flowchart TD
    Client["Client Browser"] -->|"HTTPS (443)"| Traefik["Traefik v3 Edge Router"]

    subgraph Core["Core Platform"]
        Traefik -->|"cloud. / auth. / admin."| Frontend["Next.js 16 Control Plane & AI Chat Drawer"]
        Traefik -->|"api.yourdomain.com"| Backend["NestJS 11 API (RBAC, DDoSGuard, Mail, AI)"]
        Traefik -->|"storage.yourdomain.com"| StorageCtrl["Object Storage Gateway"]
        Traefik -->|"Unmatched Subdomains (Priority 1)"| Custom404["Custom 404 Fallback Page"]
        Backend -->|"TCP"| Redis[("Redis Cache & Rate Limiter")]
        Backend -->|"Prisma"| DB[("SQLite State DB")]
        Backend -->|"9000"| MinIO[("MinIO S3 Cluster")]
        Backend -->|"AiService (Tenant-Isolated + Guardrails)"| NimAI["NVIDIA NIM (Chat & Repo Auto-Analyzer)"]
    end

    subgraph Workloads["Managed Workloads & Databases"]
        Backend -->|"Docker BuildKit"| Containers["User App Containers"]
        Backend -->|"isolated-vm"| EdgeFunctions["V8 Edge Functions"]
        Backend -->|"Docker Socket"| Pg["PostgreSQL 16"]
        Backend -->|"Docker Socket"| My["MySQL 8"]
        Backend -->|"Docker Socket"| Rd["Redis 7"]
        Backend -->|"Docker Socket"| Mg["MongoDB 7"]
    end

    GitHub["GitHub App & Webhooks"] -->|"GitOps Push & Repo Inspection"| Backend
```

## Core Services

- **GitOps App Hosting**: GitHub App integration, Docker BuildKit builds, isolated port allocation, automatic Let's Encrypt TLS, custom domains, build/runtime `.env` injection, and a Traefik `frontend-catchall` router that serves a custom 404 page for unknown or stopped subdomains.
  <details>
  <summary>Full details: GitOps pipeline, SSL, custom domains &amp; 404 fallback</summary>

  - **Selective GitHub App Access**: Grant access only to chosen repositories without exposing personal account-wide tokens.
  - **BuildKit & Port Isolation**: Each deployment builds in Docker BuildKit with an isolated host port and zero-downtime Traefik route swap.
  - **Build vs. Runtime Env Vars**: Synthesizes `.env` at build time for static/SSR frameworks (Next.js, Vite, React) and passes `--env-file` at runtime with one-click redeploy.
  - **Custom Domains & Catch-All 404**: Automatic Let's Encrypt TLS for apex domains and subdomains; unmatched or stopped project subdomains fall through to `frontend-catchall` (priority `1`) and render a branded 404 page.

  </details>

- **Managed Databases**: One-click PostgreSQL (`5432`), MySQL (`3306`), Redis (`6379`), and MongoDB 7 (`27017`) containers with an in-browser table editor, SQL console, HTTP REST query API (`kh_service_` / `kh_anon_` keys), and connection snippets.
  <details>
  <summary>Full details: Database engines, studio &amp; REST query API</summary>

  - **4 Engines**: PostgreSQL (`5432`), MySQL (`3306`), Redis (`6379`), and MongoDB 7 (`27017`) with auto-synced credentials.
  - **2D Table Editor**: Spreadsheet-style grid with sticky headers, sorting, pagination, and inline CRUD mutations.
  - **SQL Console**: Execute raw SQL queries directly from the dashboard with tabular output and execution timing.
  - **HTTP REST Query Engine & SDKs**: Query over HTTPS using Team API keys (`kh_service_...` or `kh_anon_...`), plus copy-ready snippets for Prisma, SQLAlchemy, `pg`, `mysql2`, `ioredis`, `mongoose`, and `requests`.

  </details>

- **S3 Object Storage**: MinIO-backed buckets with AWS SDK v3 / `boto3` / `mc` compatibility, in-dashboard media/PDF previews, and deterministic URLs (`https://storage.yourdomain.com/:teamId/:bucketName/:objectKey`).
  <details>
  <summary>Full details: Storage previews &amp; S3 compatibility</summary>

  - **Universal File Support**: Store and stream PDFs, images (JPG, PNG, WebP, SVG), video (MP4, WebM), audio (MP3, WAV), documents, and ZIP archives.
  - **Built-in Previews**: In-dashboard PDF viewer, HTML5 audio/video player, and image zoom viewer.
  - **Standard S3 Protocol**: Works with `@aws-sdk/client-s3`, `boto3`, MinIO Client (`mc`), and presigned URLs.

  </details>

- **Edge Functions**: Executed in an isolated Node.js V8 context (`isolated-vm`) with `req`, `env`, `storage`, `db`, and `fetch` bindings, callable publicly or with Team API keys.
  <details>
  <summary>Full details: V8 sandbox runtime &amp; bindings</summary>

  - **In-Process Isolation**: Runs user functions inside `isolated-vm` with low cold-start overhead and memory/timeout bounds.
  - **Pre-Bound Helpers**: Functions receive `req` (headers, query, body), `env` (team secrets), `storage` (S3 helpers), `db` (query runner), and `fetch`.
  - **Access Control**: Toggle functions between public endpoints and Team API key-authenticated endpoints.

  </details>

- **Auth, Teams & RBAC**: Email/password and Google/GitHub OAuth with disposable-email blocking, mandatory admin approval (`isApproved`) for new accounts, isolated team namespaces, `OWNER` / `ADMIN` / `DEVELOPER` / `VIEWER` roles, and scoped API tokens.
  <details>
  <summary>Full details: Signup protection, RBAC &amp; API tokens</summary>

  - **Admin Approval Gate**: Every new email or OAuth registration starts with `isApproved: false` and cannot log in, deploy, or provision resources until approved by an admin.
  - **Anti-Fake Signup**: Blocks known disposable/temporary email domains and validates email format at registration.
  - **Team Isolation & Roles**: Separate namespaces per team with `OWNER`, `ADMIN`, `DEVELOPER`, and `VIEWER` permissions, email invitations, and scoped `anon` / `service_role` tokens.

  </details>

- **Security & Rate Limiting**: Traefik edge rate-limiting plus a Redis-backed sliding-window guard in NestJS with automatic IP bans, path-traversal checks on `StorageService` and `rootDirectory`, security headers, and strict CORS.
  <details>
  <summary>Full details: Two-tier DDoS protection &amp; hardening</summary>

  - **Edge + App Rate Limiting**: Traefik throttles traffic at the edge; `DDoSGuard` enforces Redis-backed per-route sliding windows (`DDOS_GLOBAL_LIMIT`, `DDOS_API_LIMIT`).
  - **Auto-Ban Engine**: Repeated violations (`DDOS_BAN_THRESHOLD`) automatically ban abusive IPs for `DDOS_BAN_TTL_SECONDS`.
  - **App Hardening**: Path-traversal guards on `StorageService` and project `rootDirectory`, `X-Frame-Options`, `X-Content-Type-Options`, `Strict-Transport-Security`, `Referrer-Policy`, `x-powered-by` disabled, and explicit CORS origin checks.

  </details>

- **Transactional Mail**: Built-in SMTP server (ports `25` / `587`), Resend-compatible REST API (`POST /api/v1/emails`, `POST /api/mail/send`), 2048-bit RSA DKIM key generation, DNS verification (SPF, DKIM, DMARC, MX), and delivery logs.
  <details>
  <summary>Full details: Custom domains, DKIM &amp; REST/SMTP API</summary>

  - **Custom Sending Domains**: Generates 2048-bit RSA DKIM keys and verifies SPF, DKIM, DMARC, and MX records live.
  - **Resend-Compatible REST API**: Send via `POST /api/v1/emails` or `POST /api/mail/send` with `Authorization: Bearer kh_mail_live_...`.
  - **SMTP & Outbox**: Embedded SMTP submission on ports `25`/`587` with Mail API key auth, searchable delivery logs (`SENT`, `QUEUED`, `FAILED`), and a built-in test email sender.

  </details>

- **AI Deploy Assistant (NVIDIA NIM)**: Workspace-scoped chat drawer and Create Project repo analyzer that inspects repositories to suggest build/start commands, provisions databases/S3 buckets/edge functions/custom domains via tool calls, and enforces `JwtAuthGuard`, `RbacService`, `PlanLimitsService`, and prompt-injection checks.
  <details>
  <summary>Full details: Repo analysis, tool calls &amp; tenant isolation</summary>

  - **Repo Auto-Analyzer**: Inside the Create Project wizard, inspects your GitHub repository to auto-fill framework, target port, and install/build/start commands, and recommends build optimizations (`.dockerignore`, `npm ci`, `npx prisma generate`, Next.js `standalone`).
  - **Platform Toolset**: Can list/inspect projects, create and deploy apps, update env vars, attach custom domains, provision PostgreSQL/MySQL/Redis/MongoDB, create S3 buckets, create/invoke Edge Functions, and set up Mail domains.
  - **Tenant Isolation & Guardrails**: Every tool execution goes through `JwtAuthGuard`, `RbacService`, and `PlanLimitsService`, asks clarifying questions when required parameters are missing, and rejects prompt-injection or out-of-scope requests.

  </details>

> [!IMPORTANT]
> **Port 25 requirement for direct email delivery**
> Sending mail directly to external providers (Gmail, Outlook, Yahoo) requires outbound TCP port `25` to be open on your VPS. If your host blocks port `25` by default (common on Hetzner, AWS, DigitalOcean, HidenCloud), request an unblock or configure `UPSTREAM_SMTP_HOST` over port `2525` or `2587`.

## Local Development

Requirements: Node.js `>= 22`, npm, and Docker (for container builds/managed DBs).

```bash
# Backend (NestJS 11 + Prisma)
cd backend
npm ci
npx prisma generate
npm run start:dev

# Frontend (Next.js 16)
cd frontend
npm ci
npm run dev
```

Run the backend test suite (`10` suites, `89` tests):

```bash
cd backend
npx prisma generate
npm test
```

CI (`.github/workflows/ci.yml`) runs Jest, `nest build`, `next build`, and Docker image builds on every pull request and push to `main`. Weekly grouped dependency updates are configured in `.github/dependabot.yml`.

## Backup & Restore

### Per-Team Cloud Backups (Zero VPS Storage)

Every workspace can connect its own free external storage in **Backups & Recovery** so user backups never consume VPS disk space:

- **Google Drive (15 GB Free):** OAuth (`drive.file` scope) uploads encrypted `.khbak` snapshots to a `KH-Cloud-Backups` folder in the user's Drive. *(Add `https://<your-api-domain>/api/backups/google-drive/callback` as an Authorized Redirect URI in Google Cloud Console and enable the Google Drive API.)*
- **GitHub Private Repo Releases (Free):** Uploads encrypted snapshots as Release assets inside a connected private repository.
- **BYO Cloudflare R2 / Backblaze B2 / S3 (10 GB Free):** Streams encrypted snapshots directly to any S3-compatible bucket.

Each snapshot bundles **Projects & Env Vars**, live **Database dumps** (PostgreSQL, MySQL, MongoDB, Redis), and **S3/MinIO files** compressed at `gzip` level 9 and encrypted with **AES-256-GCM** in memory. Scheduled daily backups run in a staggered queue with configurable **7 / 14 / 30-day** auto-delete retention, and **Selective Restore** lets users restore any individual project, database, bucket, or file.

## Configuration

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `BASE_DOMAIN` | Root domain for routing and TLS | `yourdomain.com` |
| `ACME_EMAIL` | Let's Encrypt registration email | `admin@yourdomain.com` |
| `ADMIN_API_KEY` | Bearer token for admin endpoints | Random secret |
| `BACKUP_ENCRYPTION_KEY` | AES-256 key for backup archives | 32-byte random string |
| `BACKUP_GITHUB_REPO` | Private GitHub repo for backups (optional) | `username/khcloud-backups` |
| `BACKUP_GITHUB_TOKEN` | GitHub PAT for backup repo (optional) | `ghp_...` |
| `BACKUP_S3_ENDPOINT` | R2 or S3 endpoint for backups (optional) | `https://<id>.r2.cloudflarestorage.com` |
| `BACKUP_S3_BUCKET` | Remote S3 backup bucket (optional) | `khcloud-backups` |
| `MINIO_ROOT_USER` | MinIO root username | `khcloudroot` |
| `MINIO_ROOT_PASSWORD` | MinIO root password | Random secret |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID | `*.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret | `GOCSPX-...` |
| `GITHUB_APP_ID` | GitHub App ID for GitOps | `123456` |
| `GITHUB_APP_PRIVATE_KEY` | GitHub App PEM key (`\n`-escaped) | `"-----BEGIN RSA...-----"` |
| `GITHUB_APP_WEBHOOK_SECRET` | Webhook HMAC verification secret | Random secret |
| `DDOS_GLOBAL_LIMIT` | Global requests/minute limit | `200` |
| `DDOS_API_LIMIT` | API requests/minute limit | `60` |
| `DDOS_BAN_THRESHOLD` | Violations before auto-ban | `5` |
| `DDOS_BAN_TTL_SECONDS` | Auto-ban duration in seconds | `3600` |
| `MONGO_USER` | MongoDB root username | `khclouduser` |
| `MONGO_PASSWORD` | MongoDB root password | Random secret |
| `NVIDIA_NIM_API_KEY` | NVIDIA NIM API key for AI assistant | `nvapi-...` |
| `NVIDIA_NIM_BASE_URL` | OpenAI-compatible NIM base URL | `https://integrate.api.nvidia.com/v1` |
| `NVIDIA_NIM_MODEL` | Model ID for AI assistant | `nvidia/nemotron-3.5-super-vl-120b-a12b` |

## OAuth & GitHub App Setup

Replace `yourdomain.com` with your `BASE_DOMAIN` (or `http://localhost:3000` / `http://localhost:3001` for local dev).

### 1. Google OAuth (User Sign-In & Google Drive Backups)

1. Open [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → Library** and enable **Google Drive API**.
2. Go to **APIs & Services → OAuth consent screen**:
   - Add scopes: `userinfo.email`, `userinfo.profile`, and `https://www.googleapis.com/auth/drive.file` *(per-file access to `KH-Cloud-Backups` folder only)*.
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID (Web application)**:
   - **Authorized JavaScript origins:**
     - `https://auth.yourdomain.com`
     - `https://cloud.yourdomain.com`
   - **Authorized redirect URIs:**
     - `https://auth.yourdomain.com/auth/callback/google` *(User Sign-In)*
     - `https://cloud.yourdomain.com/auth/callback/google` *(Dashboard Linking)*
     - `https://api.yourdomain.com/api/backups/google-drive/callback` *(Google Drive Backups)*
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.

### 2. GitHub OAuth App (User Sign-In)

1. Open **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**:
   - **Homepage URL:** `https://cloud.yourdomain.com`
   - **Authorization callback URL:** `https://auth.yourdomain.com/auth/callback/github` *(also add `https://cloud.yourdomain.com/auth/callback/github` if linking from dashboard)*
2. Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `.env`.

### 3. GitHub App (GitOps, Branches, Dockerfile Detection, Issues & Release Backups)

1. Open **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**:
   - **Homepage URL:** `https://cloud.yourdomain.com`
   - **Callback / Setup URL:** `https://cloud.yourdomain.com` *(check **Redirect on update**)*
   - **Webhook URL:** `https://api.yourdomain.com/api/github/webhook`
   - **Webhook Secret:** Set a random string and put it in `GITHUB_APP_WEBHOOK_SECRET`.
2. Under **Permissions & events → Repository permissions**:
   - **Contents:** `Read and write` *(Read for cloning, branch listing, and Dockerfile detection; Write for GitHub Release backups)*
   - **Issues:** `Read and write` *(Allows KH Cloud & AI Deploy Assistant to open GitHub issues on branches)*
   - **Metadata:** `Read-only` *(Required)*
3. Under **Subscribe to events**, check **Push**.
4. Generate a **Private Key** (`.pem`), escape newlines as `\n`, and set `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, and `GITHUB_APP_WEBHOOK_SECRET` in `.env`.

## Endpoints

| Service | Address | Purpose |
| :--- | :--- | :--- |
| Control Plane | `https://cloud.yourdomain.com` | Next.js 16 dashboard |
| Auth Hub | `https://auth.yourdomain.com` | OAuth gateway & session router |
| Backend API | `https://api.yourdomain.com` | NestJS REST API & GitHub webhooks |
| Object Storage | `https://storage.yourdomain.com` | S3 gateway & media serving |
| Mail (SMTP) | `mail.yourdomain.com` (`2525` / `587`) | SMTP server & mail API |
| Admin Console | `https://admin.yourdomain.com` | Platform administration & logs |
| User Apps | `https://<project-slug>.yourdomain.com` | Deployed containers |

## Community & License

- [MIT License](LICENSE)
- [Contributing Guide](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security Policy](SECURITY.md)
- [Accessibility](ACCESSIBILITY.md)
