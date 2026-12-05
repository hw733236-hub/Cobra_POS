# Contributing to Cobra POS

Thanks for helping. This document is short on ceremony and long on the few rules
that keep the codebase predictable.

## Before you start

- For anything larger than a small fix, open an issue first and describe the
  problem and the approach. It is cheaper than a rejected pull request.
- Search existing issues and pull requests. Duplicates split the discussion.
- By contributing you agree that your contribution is licensed under the same
  AGPL-3.0-or-later terms as the rest of the project, and that you have the right
  to submit it.

## Scope

This repository is the **free core**. Please do not send patches for commercial
add-ons (coupons, membership and points, multi-store, real payment-gateway
integration, cloud sync, cloud printing) — those live in a separate commercial
codebase.

What belongs here: bug fixes, accessibility and mobile layout fixes, performance,
translations, documentation, tests, and small features that keep a single store
running.

## Ground rules

These are not style preferences, they are invariants of the product:

1. **English UI.** All user-facing text, errors and validation messages are
   English. Server-side and developer-facing messages included — the client shows
   `message` verbatim.
2. **Integer money.** Amounts are integers in the minor unit (`...Fen`). No
   floats, no `parseFloat`, no division for display.
3. **Response envelope.** Every API route is under `/api` and returns
   `{ code, message, data }`, with `code: 0` for success.
4. **Authorization on the server.** Hiding a button is a convenience, not a
   control. Guard the endpoint.
5. **Stock and orders stay transactional.** Stock changes and order creation run
   in a transaction with row locks; offline orders are de-duplicated by
   `client_order_no`.
6. **Offline must degrade, not crash.** Anything the POS needs while offline must
   come from the cached snapshot or fail with a clear message.

## Development setup

See [README.md](README.md) for the full quick start. In short:

```bash
cd server && npm ci && cp .env.example .env   # then edit .env
npx prisma migrate deploy && npm run prisma:seed && npm run start:dev

cd web && npm ci && npm run dev
```

## Tests

A pull request is expected to keep the suite green:

```bash
cd server && npm run test:e2e
cd web    && npm test && npm run type-check
```

- Add or update tests for behaviour you change. A bug fix without a test that
  fails before it and passes after it is usually incomplete.
- Backend tests live in `server/test/*.e2e-spec.ts` and drive the real API against
  a test database.
- Frontend unit tests live beside the code as `*.spec.ts` under
  `src/**/__tests__/`. Prefer testing pure functions (utils, stores, printers,
  offline sync) over mounted components.

## Database changes

- Change `server/prisma/schema.prisma`, then generate a migration with
  `npx prisma migrate dev --name <short_snake_case_name>`.
- Commit the generated SQL. Migrations are append-only: never edit a migration
  that has already been applied somewhere.
- If you add a required column to an existing table, give it a default or make it
  nullable in the same migration so existing installs upgrade without manual
  steps.
- Update `prisma/seed.ts` only if the demo data must reflect the new model.

## Commits and pull requests

- One logical change per commit. Write the message in the imperative mood:
  `Fix refund window check for closed shifts`.
- Keep the diff tight. Do not reformat unrelated files, do not delete unrelated
  code, and do not commit generated output (`dist/`, `coverage/`, `node_modules/`,
  uploads, backups, certificates).
- Never commit secrets. `.env` files are ignored; only `.env.example` is tracked,
  and it must contain placeholders.
- In the pull request description, state what changed, why, how you verified it
  (commands run, screens you checked, desktop and mobile), and any limitation you
  left behind.

## Reporting bugs

Include the release tag or commit, what you expected, what happened, steps to
reproduce, browser and OS, and whether the device was offline. Screenshots help
for layout problems; for anything security related, follow
[SECURITY.md](SECURITY.md) instead of opening an issue.