# Contributing to KH-Cloud

Thank you for your interest in contributing to **KH-Cloud**!

## Getting Started

1. Fork the repository and create a feature branch from `main` (e.g., `feat/my-feature` or `fix/my-fix`).
2. Install dependencies:
   - Backend: `cd backend && npm ci && npx prisma generate`
   - Frontend: `cd frontend && npm ci`
3. Make your changes and add unit tests where applicable.

## Running Checks Before Opening a PR

- Backend tests & build:
  ```bash
  cd backend && npm test && npm run build
  ```
- Frontend build:
  ```bash
  cd frontend && npm run build
  ```

## Pull Request Guidelines

- Keep PRs focused on a single feature or bug fix.
- Follow existing TypeScript/NestJS/Next.js conventions and preserve multi-tenant RBAC isolation.
- Fill out the Pull Request template completely when submitting.
