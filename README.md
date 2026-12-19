# Piyush's Points Shop

[![CI](https://github.com/PiyushKanungo/points-shop/actions/workflows/ci.yml/badge.svg)](https://github.com/PiyushKanungo/points-shop/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

A personal shop where visitors earn points by interacting with Piyush, then spend them on real
services he delivers: an SFCC question answered by email, a resume review, a career chat and a
mock interview. No money changes hands.

It is a portfolio project showing a **headless commerce architecture**: a Next.js storefront in
front, and Salesforce (Apex, Flows, Agentforce) as the back end, connected by a REST API.

```text
Browser ──> Next.js on Vercel ──(OAuth client credentials, Apex REST)──> Salesforce Developer Edition
                 │                                                        objects, Apex service classes,
                 └── Email (Gmail, Resend or Salesforce), Vercel BotID     Flows, Agentforce concierge
```

## Repository layout

| Path | What it holds |
| --- | --- |
| `salesforce/` | Salesforce DX project: custom objects, validation rules, Apex service classes, Apex REST API, triggers, a Lightning web component for the back office, tests, seed data |
| `storefront/` | Next.js 16 storefront (App Router, Cache Components, Tailwind v4): catalogue, ways to earn, magic-link sign-in, cart, points checkout, orders |
| `docs/setup-vercel.md` | Resend, Turnstile and Vercel setup for a live deployment |
| `docs/prd.md` | Product requirements |
| `docs/designs/points-shop-v1.md` | The design doc: data model, API contract, security and trade-offs |
| `docs/setup-org.md` | How to create the org, deploy, seed and create the API user |
| `docs/spike-agentforce.md` | The milestone 1 Agentforce test and its results |
| `docs/designs/review/` | How the design was reviewed, stage by stage, before any code was written |

## Status

Live at [points-shop.vercel.app](https://points-shop.vercel.app).

| Milestone | Status |
| --- | --- |
| 1 Salesforce foundation (objects, ledger, triggers, seed data) | Done (Agentforce test results in docs/spike-agentforce.md) |
| 2 Earn and checkout (service classes, REST API) | Done (25 November 2026) |
| 3 Storefront | Done: deployed to Vercel against the Salesforce org |
| 4 Fulfilment (details, private resume upload, on-site booking, Flows) | Done: order status Flows active |
| 5 Agentforce concierge | Done: called from the storefront chat through Apex; visitors can ask about the shop without signing in |
| 6 Launch | Done: deployed to production with bot protection and email limits |
| 7 Back office | Done: `walletLedger` Lightning web component on the Wallet record page (balance, totals, filterable ledger, permission-gated adjustments) (19 December 2026) |

## Quality checks

Every push runs [CI](.github/workflows/ci.yml):

| Part | Checks |
| --- | --- |
| Storefront | Prettier, ESLint, TypeScript, 37 Vitest unit tests, a production build, and a scan of the browser bundle for leaked secrets |
| Salesforce | Prettier (with the Apex plugin), 8 Jest tests for the Lightning web component, and [Salesforce Code Analyzer](salesforce/code-analyzer.yml) (PMD, ESLint and Flow rules; fails on any High or Critical finding) |

The 100 Apex test methods run on deploy (`npm run test` in `salesforce/`), with 95% org-wide
coverage. A Playwright test (`npm run test:e2e`) walks a visitor from sign-in to a placed order.

## Run the storefront locally

No Salesforce org needed: the storefront ships with a stub API.

```bash
cd storefront
npm install
cp .env.example .env.local   # then fill SESSION_SECRET and MAGIC_LINK_SECRET with random 32+ character strings
npm run dev
```

Sign-in emails are written to `storefront/.local-email/` instead of being sent; open the newest
`*-magic-link.json` and follow the link. Checks: `npm run lint`, `npm run typecheck`, `npm test`,
`npm run build:check` (build plus a scan for leaked secrets), `npm run test:e2e` (Playwright).

## Deploy the back end

Follow [docs/setup-org.md](docs/setup-org.md). In short, from `salesforce/`:

```bash
npm install
npm run format:check
sf org login web --alias points-shop --set-default
npm run deploy
sf org assign permset --name Shop_Admin
npm run seed
npm run test
npm run test:lwc   # Jest tests for the Lightning web component
```

## How points stay correct

- Every points change is an entry in `Points_Ledger__c`, written only by `LedgerService`.
- A wallet's balance is a roll-up of its ledger; a validation rule rejects any change that would
  make it negative, so the database itself refuses an overspend.
- Each entry has a unique idempotency key, so a retried checkout or task counts once.
- Checkout locks the wallet before it checks for a repeat, so two identical requests at the same
  moment place one set of orders.
- Ledger entries cannot be edited or deleted one by one.

## Security model

- The browser never talks to Salesforce. The storefront server calls the Apex REST API with OAuth
  client credentials, as a dedicated integration user whose permission set allows only the shop's
  objects.
- The wallet ID in each API path comes from the storefront's signed, HTTP-only session cookie,
  never from anything the visitor sends.
- Apex services run in system mode on purpose and say so in every query and DML statement
  (`WITH SYSTEM_MODE`, `insert as system`), because the API layer above has already decided whose
  data is involved. The back-office component is the exception: it serves Salesforce users, so it
  reads in user mode and checks a custom permission before changing points.
- The concierge's actions accept only a random per-chat key stored on the wallet, so neither a
  visitor nor the model can name another wallet. Guests get no key at all.
- Sign-in links are single-use, state-changing routes check the request origin, and sign-in
  emails are rate-limited.
- Every concierge question is an Agentforce request, so the chat has a daily allowance: 5
  questions for a guest, 20 for a signed-in visitor, and 200 for the whole shop, so no one person
  can use it up for everyone else. The chat shows each visitor how many they have left.

## API

`/services/apexrest/shop/v1/...`, called only by the storefront server. Endpoints, JSON shapes and
error codes are in section 4 of the [design](docs/designs/points-shop-v1.md#4-api-contract-apex-rest-servicesapexrestshopv1).
