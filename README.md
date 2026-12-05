<div align="center">

# ⚡ KH Cloud

**Enterprise-Grade, Open-Source Self-Hosted Cloud Platform**  
*A complete self-hosted alternative to Vercel, Supabase, Railway, and Netlify.*

[![CI & Build Verification](https://github.com/SoleSet/KH-cloud/actions/workflows/ci.yml/badge.svg)](https://github.com/SoleSet/KH-cloud/actions/workflows/ci.yml)
[![Docker GHCR Backend](https://img.shields.io/badge/GHCR-Backend_Image-blue?logo=docker&logoColor=white)](https://github.com/SoleSet/KH-cloud/pkgs/container/kh-cloud-backend)
[![Docker GHCR Frontend](https://img.shields.io/badge/GHCR-Frontend_Image-blue?logo=docker&logoColor=white)](https://github.com/SoleSet/KH-cloud/pkgs/container/kh-cloud-frontend)
[![Latest Release](https://img.shields.io/github/v/release/SoleSet/KH-cloud?color=emerald&logo=github)](https://github.com/SoleSet/KH-cloud/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D22.0.0-brightgreen?logo=node.js)](https://nodejs.org)
[![Next.js 16](https://img.shields.io/badge/Next.js-16.5-black?logo=next.js)](https://nextjs.org)
[![NestJS](https://img.shields.io/badge/NestJS-11.x-red?logo=nestjs)](https://nestjs.com)

<p align="center">
  <a href="#-quickstart-1-command-installation">Quickstart</a> •
  <a href="#-system-architecture">Architecture</a> •
  <a href="#-features--capabilities">Features</a> •
  <a href="#-self-hosting-guide">Deployment Guide</a> •
  <a href="#-updating--maintenance">Upgrades</a> •
  <a href="#-environment-configuration">Configuration</a>
</p>

</div>

---

## 📌 Overview

**KH Cloud** is a modern, full-stack cloud platform designed for developers, teams, and organizations who want the developer experience of **Vercel**, the database & storage capabilities of **Supabase**, and the infrastructure flexibility of **Railway**—hosted entirely on their own infrastructure with **zero vendor lock-in**.

Deploy full-stack applications with automatic GitOps CI/CD, managed databases (PostgreSQL, MySQL, Redis, MongoDB), S3-compatible object storage, sandboxed V8 edge functions, built-in transactional email, a tenant-isolated NVIDIA NIM AI Deploy Assistant, and multi-tier DDoS protection under your own custom domains with zero vendor lock-in.

---

## ⚡ Quickstart: 1-Command Installation

Deploy a complete, production-ready KH Cloud cluster on any Ubuntu/Debian VPS in under 3 minutes:

```bash
curl -fsSL https://raw.githubusercontent.com/SoleSet/KH-cloud/main/install.sh | bash
```

> **What the installer automates:**
> 1. Detects OS and installs Docker Engine & Docker Compose (if missing).
> 2. Prompts for your root domain (`yourdomain.com`) and Let's Encrypt email.
> 3. Generates cryptographically secure API keys and database credentials.
> 4. Sets up persistent storage directories and permissions under `/var/lib/kh-cloud/`.
> 5. Pulls pre-built multi-arch images from GitHub Container Registry (`ghcr.io`).
> 6. Configures Traefik v3 edge routing with automated TLS/SSL certificate issuance.

---

## 🔄 Updating & Maintenance

To update an existing installation to the latest release with **zero downtime and zero data loss**:

```bash
curl -fsSL https://raw.githubusercontent.com/SoleSet/KH-cloud/main/update.sh | bash
```

*All persistent volumes (`/var/lib/kh-cloud/`), databases, storage files, and `.env` configuration remain completely intact across updates.*

---

## 🗺️ System Architecture

```mermaid
flowchart TD
    Client["Client / Developer Browser"] -->|"HTTPS (Port 443)"| Traefik["Traefik v3 Edge Router & SSL Engine"]
    
    subgraph CorePlatform["Core Platform Services"]
        Traefik -->|"cloud.yourdomain.com"| Frontend["Next.js 16 Control Plane"]
        Traefik -->|"api.yourdomain.com"| Backend["NestJS 11 Cloud API Engine"]
        Traefik -->|"storage.yourdomain.com"| StorageCtrl["Object Storage Gateway"]
        Traefik -->|"auth.yourdomain.com"| Frontend
        Traefik -->|"admin.yourdomain.com"| Frontend
        Traefik -->|"Unmatched Subdomains (Priority 1)"| Custom404["Branded 404 Fallback Page"]
        Backend -->|"Internal TCP"| Redis[("Redis Rate Limiter & Cache")]
        Backend -->|"Internal SQLite/Prisma"| DB[("System State Database")]
        Backend -->|"Internal :9000"| MinIO[("MinIO S3 Storage Cluster")]
        Backend -->|"OpenAI-Compatible API"| NimAI["NVIDIA NIM AI Assistant"]
    end

    subgraph ManagedServices["Managed Cloud Workloads"]
        Backend -->|"Docker Engine Socket"| Containers["Deployed User Web Apps"]
        Backend -->|"Managed Containers"| ManagedDatabases["PostgreSQL / MySQL / Redis / MongoDB"]
        Backend -->|"In-Process V8 Sandbox"| EdgeFunctions["Edge Functions Runtime"]
    end

    GitHub["GitHub Webhooks"] -->|"GitOps Push Events"| Backend
```

---

## 🚀 Features & Capabilities

### 1. 🌐 Web App Hosting & Automated GitOps CI/CD
- **Native GitHub App Integration**: Selectively grant repository permissions without exposing account-wide tokens.
- **Automated Docker BuildKit Pipeline**: Push commits to your default branch to trigger automated container builds with isolated port allocation and zero-downtime rolling updates.
- **Automatic SSL & Custom 404 Fallback**: Automated Let's Encrypt TLS certificate generation and renewal for all apex domains and custom subdomains, plus a Traefik catch-all router (`frontend-catchall`) serving a branded 404 page for non-existent or stopped project subdomains.
- **Secure Environment Injection**: Build-time `.env` synthesis for static client apps (Next.js, Vite, React) and runtime Docker `--env-file` isolation with instant one-click redeploy triggers.

### 2. 🗃️ Managed Databases (PostgreSQL, MySQL, Redis, MongoDB)
- **One-Click Provisioning**: Spin up isolated PostgreSQL (`5432`), MySQL (`3306`), Redis (`6379`), and MongoDB 7 (`27017`) instances with auto-synced credentials.
- **Interactive 2D Table Editor**: Spreadsheet-like data grid featuring sticky headers, column sorting, pagination, and inline CRUD record mutations.
- **Embedded SQL Console**: Execute raw SQL queries with formatted tabular result sets and execution timing.
- **HTTP REST Query Engine**: Securely perform database operations via RESTful endpoints authenticated by Team API keys (`kh_service_...` or `kh_anon_...`).
- **SDK Connection Snippets**: Ready-to-use boilerplate for Prisma ORM, SQLAlchemy, Node.js (`pg`, `mysql2`, `ioredis`), and Python (`requests`).

### 3. 📦 Universal S3-Compatible Object Storage
- **Universal File Support**: Upload, organize, and stream PDFs, images (JPG, PNG, WebP, SVG), video (MP4, WebM), audio (MP3, WAV), documents, and ZIP archives.
- **Integrated Previews**: In-dashboard PDF reader, HTML5 media player, and lossless image zoom viewer.
- **Deterministic URL Routing**:
  ```
  https://storage.yourdomain.com/:teamId/:bucketName/:objectKey
  ```
- **Standard S3 Protocol Compatibility**: Works out-of-the-box with AWS SDK v3, `boto3`, MinIO Client (`mc`), and standard HTTP clients.

### 4. ⚡ Serverless Edge Functions
- **Zero-Latency Compute**: Sub-millisecond cold starts powered by an isolated Node.js VM context.
- **Pre-Bound Global Utilities**: Sandbox environment includes `req`, `env`, `storage` (S3 helpers), `db` (query runner), and `fetch`.
- **Flexible Invocations**: Call edge functions publicly or restrict access via Team API keys.

### 5. 👥 Multi-Tenant Team System, RBAC & Admin Approval
- **Admin-Approved Access & Anti-Fake Signup**: Every new email/OAuth account requires explicit admin approval (`isApproved`) before logging in, deploying, or creating resources, with disposable/fake email domain blocking and email format validation.
- **Isolated Team Namespaces**: Multi-tenant architecture prevents naming collisions across teams.
- **Role-Based Access Control (RBAC)**: Enforces `OWNER`, `ADMIN`, `DEVELOPER`, and `VIEWER` permission hierarchies.
- **Team Invitations**: Manage team growth with secure email invites and role pre-assignment.
- **Scoped API Tokens**: Granular `anon` (client-safe) and `service_role` (elevated admin) tokens.

### 6. 🛡️ Two-Tier DDoS Protection & Hardened Security
- **Edge Layer Protection**: Traefik network rate-limiting intercepts and throttles traffic before it reaches application processes.
- **Application Layer Sliding-Window**: Redis-backed token bucket algorithm in NestJS handles granular route rate-limiting.
- **Intelligent Auto-Ban Engine**: Automatically isolates abusive IP addresses with configurable TTL durations.
- **Defense-in-Depth Hardening**: Path-traversal guards on `StorageService` and `rootDirectory`, HTTP security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Strict-Transport-Security`, `Referrer-Policy`, `x-powered-by` disabled), and clean CORS rejection.
### 7. 🛡️ Automated Disaster Recovery & Encrypted Remote Backups
- **AES-256-CBC PBKDF2 Encryption**: Complete snapshots bundling SQLite DB, MinIO object storage files, SSL certificates (`acme.json`), and platform configuration (`.env`).
- **Automated Remote Sync**: Daily or on-demand push to a **Private GitHub Backup Repository** (via GitHub Releases API) or **Remote S3 / Cloudflare R2 / AWS S3**.
- **1-Command VPS Restore**: Restore your entire cloud onto a brand-new VPS with zero data loss in under 3 minutes:
  ```bash
  curl -fsSL https://raw.githubusercontent.com/SoleSet/KH-cloud/main/restore.sh | bash
  ```

### 8. ✉️ Built-In Transactional Mail Delivery System (Resend/SendGrid Alternative)
- **Unlimited Email Sending**: Send transactional emails directly from your hosted web apps, background workers, or external services without third-party fees.
- **Custom Sending Domains**: Add your domains with automatic 2048-bit RSA DKIM keypair generation, live DNS verification (SPF, DKIM, DMARC, MX), and one-click copyable DNS records.
- **Drop-in Resend-Compatible REST API**: Full compatibility with `POST /api/v1/emails` and `POST /api/mail/send` using `Authorization: Bearer kh_mail_live_...`.
- **Embedded RFC-Compliant SMTP Server**: Standard SMTP submission on port `2525` and `587` with Mail API Key authentication.
- **Full Delivery Outbox & Logs**: Comprehensive delivery tracking, search, status filtering (`SENT`, `QUEUED`, `FAILED`), and test email modal.

> [!IMPORTANT]
> **Hosting & Port 25 Network Requirement**:  
> Delivering emails directly from your server to external recipient inboxes (such as Google `@gmail.com`, Microsoft `@outlook.com`, and Yahoo) strictly requires **outbound TCP Port 25** to be unblocked on your VPS by your hosting provider.
> 
> * **If your VPS provider allows outbound Port 25**: You can send unlimited emails directly to all external inboxes with zero third-party dependencies.
> * **If your VPS provider blocks Port 25** (e.g. HidenCloud, Hetzner, AWS, DigitalOcean default anti-spam policies): Direct outbound delivery to external inboxes will be blocked by your host's network router. In this case, you must request an unblock from your host or configure an upstream relay (`UPSTREAM_SMTP_HOST`) over open alternative ports like `2525` or `2587`.

### 9. 🤖 AI Deploy Assistant (NVIDIA NIM)
- **Context-Aware & Expandable Chat Drawer**: Floating AI assistant across the dashboard with GitHub-flavored Markdown rendering, quick-action prompts per tab, and an expandable view.
- **AI Repo Auto-Analyze & Faster-Deploy Optimizer**: Directly inside the Create Project wizard, inspects the user's GitHub repository to auto-fill framework, port, install/build/start commands, and suggest optimizations (`.dockerignore`, `npm ci`, `npx prisma generate`, Next.js `standalone`).
- **Full Platform Toolset**: Can list/inspect projects, create & deploy websites, update project env vars, attach custom domains, provision PostgreSQL/MySQL/Redis/MongoDB databases, create S3 buckets, create & invoke Edge Functions, and configure Mail domains.
- **Strict Tenant Isolation & Guardrails**: Enforces `JwtAuthGuard`, `RbacService`, and `PlanLimitsService` on every tool call so each user can only access their own workspace, asks clarifying questions when details are missing, and blocks prompt-injection/malicious requests.

---

## 🧪 Testing, CI & Automated Dependency Updates

- **Backend Unit Tests (Jest)**:
  ```bash
  cd backend && npx prisma generate && npm test
  ```
  Covers **10 test suites (89 tests)** across Auth/Login/Approval/RBAC, Projects/Deploy/Webhooks, Databases (PostgreSQL/MySQL/Redis/MongoDB), Edge Functions, S3 Storage, Mail, Plan Limits, DDoS Guard, Credential Rotation, Networking/Proxy drivers, and AI Assistant isolation & guardrails.
- **Automated CI & Dependabot**: GitHub Actions (`.github/workflows/ci.yml`) runs Jest unit tests, NestJS/Next.js builds, and Docker image verification on every PR and push, while `.github/dependabot.yml` manages grouped weekly dependency updates.

---

## 🚑 Disaster Recovery & Migration Guide

If your VPS ever crashes, is destroyed, or you wish to migrate to a new hosting provider, KH Cloud makes restoration effortless.

### Option 1: 1-Command Restore on a Fresh VPS
On your replacement Ubuntu/Debian server:
```bash
curl -fsSL https://raw.githubusercontent.com/SoleSet/KH-cloud/main/restore.sh | bash
```
The wizard will:
1. Automatically install Docker & Compose.
2. Fetch your encrypted snapshot from your **Private GitHub Repo**, **Cloudflare R2/S3**, or a local file.
3. Prompt for your `BACKUP_ENCRYPTION_KEY` to decrypt the snapshot.
4. Restore all databases, MinIO files, SSL certificates, and `.env`.
5. Pull pre-built GHCR images and launch the cluster!

### Option 2: CLI On-Demand Snapshot
To create an encrypted snapshot from the command line on your active server:
```bash
./backup.sh
```

---

## ⚙️ Environment Configuration Reference

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `BASE_DOMAIN` | Root domain for routing and SSL certificates | `yourdomain.com` |
| `ACME_EMAIL` | Email address registered with Let's Encrypt | `admin@yourdomain.com` |
| `ADMIN_API_KEY` | Secret bearer token for admin API endpoints | *(Generate strong random string)* |
| `BACKUP_ENCRYPTION_KEY` | Master AES-256 key for encrypting backup snapshots | *(Generate strong 32-byte string)* |
| `BACKUP_GITHUB_REPO` | Optional: Private GitHub backup target repo | `your-username/my-khcloud-backups` |
| `BACKUP_GITHUB_TOKEN` | Optional: GitHub Personal Access Token (PAT) | `ghp_...` |
| `BACKUP_S3_ENDPOINT` | Optional: Cloudflare R2 or AWS S3 endpoint URL | `https://<id>.r2.cloudflarestorage.com` |
| `BACKUP_S3_BUCKET` | Optional: Remote S3 backup bucket name | `my-khcloud-backups` |
| `MINIO_ROOT_USER` | S3 storage administrator username | `khcloudroot` |
| `MINIO_ROOT_PASSWORD` | S3 storage administrator password | *(Generate strong random string)* |
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID for dashboard authentication | `*.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET`| Google OAuth Client Secret | `GOCSPX-...` |
| `GITHUB_APP_ID` | GitHub App ID for GitOps deployments | `123456` |
| `GITHUB_APP_PRIVATE_KEY`| GitHub App PEM private key (newlines as `\n`) | `"-----BEGIN RSA...-----"` |
| `GITHUB_APP_WEBHOOK_SECRET` | Secret for verifying GitHub webhook HMAC signatures | `your_webhook_secret` |
| `DDOS_GLOBAL_LIMIT` | Global requests per minute before rate-limiting | `200` |
| `DDOS_API_LIMIT` | API requests per minute before rate-limiting | `60` |
| `DDOS_BAN_THRESHOLD` | Violations before IP auto-ban is enforced | `5` |
| `DDOS_BAN_TTL_SECONDS` | Duration in seconds for temporary IP bans | `3600` |
| `MONGO_USER` | MongoDB root username | `khclouduser` |
| `MONGO_PASSWORD` | MongoDB root password | *(Generate strong random string)* |
| `NVIDIA_NIM_API_KEY` | NVIDIA NIM API key for AI Deploy Assistant | `nvapi-...` |
| `NVIDIA_NIM_BASE_URL` | NVIDIA NIM OpenAI-compatible base URL | `https://integrate.api.nvidia.com/v1` |
| `NVIDIA_NIM_MODEL` | Model used by the AI Deploy Assistant | `meta/llama-3.1-70b-instruct` |

---

## 🌐 Platform Endpoints Reference

Once deployed with your `BASE_DOMAIN`, the following endpoints are automatically routed with SSL certificates:

| Endpoint | Subdomain | Purpose |
| :--- | :--- | :--- |
| **Control Plane** | `https://cloud.yourdomain.com` | Next.js 16 Web Dashboard & Project Workspace |
| **Auth Hub** | `https://auth.yourdomain.com` | Dedicated OAuth Gateway & Session Router |
| **Backend API** | `https://api.yourdomain.com` | NestJS REST API & GitHub Webhook Receiver |
| **Object Storage** | `https://storage.yourdomain.com` | S3 Gateway & Media Streaming CDN |
| **Mail Service (SMTP)**| `mail.yourdomain.com` (Port 2525 / 587) | Inbound/Outbound SMTP Mail Server & REST Delivery API |
| **Admin Console** | `https://admin.yourdomain.com` | Platform Administration, Logs, & Security Metrics |
| **User Deployments**| `https://<project-slug>.yourdomain.com` | Deployed user web applications |

---

## 📄 License & Community

- **License**: Released under the [MIT License](LICENSE).
- **Code of Conduct**: See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- **Contributing**: See [CONTRIBUTING.md](CONTRIBUTING.md) and our [Pull Request](.github/PULL_REQUEST_TEMPLATE.md) / [Issue](.github/ISSUE_TEMPLATE/config.yml) templates.
- **Security Policy**: Report vulnerabilities privately via [SECURITY.md](SECURITY.md).
- **Accessibility**: See [ACCESSIBILITY.md](ACCESSIBILITY.md).
- **Repository**: [https://github.com/SoleSet/KH-cloud](https://github.com/SoleSet/KH-cloud)
