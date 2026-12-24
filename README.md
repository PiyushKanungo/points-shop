# Piyush's Points Shop

[![CI](https://github.com/PiyushKanungo/points-shop/actions/workflows/ci.yml/badge.svg)](https://github.com/PiyushKanungo/points-shop/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

**Live: [points.piyushkanungo.com](https://points.piyushkanungo.com)**

A small, real shop where the currency is points instead of money. Visitors earn points by
interacting with me (signing up, leaving feedback, saying hi on LinkedIn) and spend them on things
I deliver myself: an SFCC question answered by email, a resume review, a career chat or a mock
interview.

It's a portfolio project built the way a headless Salesforce Commerce Cloud storefront is: a
Next.js front end on Vercel, and Salesforce (Apex, Flows, Agentforce) as the commerce back end,
connected only through a REST API.

![The shop's home page: the heading "Real SFCC help, paid for in points." over a route that places each offering at its points price](docs/images/home.png)

## What a visitor can do

1. **Sign in with a link, no password.** The first sign-in creates a wallet with 50 points.
2. **Earn points** with one-off tasks (feedback, a message, LinkedIn), by referring friends, and
   by reviewing a delivered order. Each task has a per-person limit.
3. **Spend points** at checkout. The cart can hold several offerings; the order is placed only if
   the wallet can pay for all of them.
4. **Add the details** each order needs on its own page: the question, a resume PDF (stored as a
   private Salesforce file), or a requested time.
5. **Get emails** as the order moves from _Awaiting Details_ to _In Progress_ to _Delivered_ (or
   _Cancelled_, with the points refunded).
6. **Ask the concierge**, an Agentforce agent. Guests can ask about the shop and about me;
   signed-in visitors can also check their balance and place an order in the chat.

Behind the scenes, I run the shop from a Salesforce app: list views of open orders, a Lightning web
component on each wallet showing its ledger, and permission-gated point adjustments.

## Architecture

```mermaid
flowchart TB
  visitor([Visitor's browser])

  subgraph vercel["Vercel"]
    pages["Next.js pages<br/>App Router, Tailwind"]
    api["Next.js API routes<br/>session cookie, cart cookie,<br/>origin check, rate limits"]
  end

  subgraph sf["Salesforce"]
    rest["Apex REST<br/>ShopApi /shop/v1"]
    services["Apex services<br/>Checkout, Ledger, Earn,<br/>Order, Wallet"]
    data[("Custom objects<br/>Wallet, Points Ledger,<br/>Shop Order, ...")]
    flows["Record-triggered Flows<br/>order delivered / cancelled"]
    agent["Agentforce concierge<br/>+ Apex actions"]
    lwc["Back office<br/>walletLedger LWC"]
  end

  email["Email<br/>Gmail, Resend or Salesforce"]

  visitor --> pages
  visitor --> api
  api -- "OAuth client credentials" --> rest
  rest --> services --> data
  rest --> agent --> services
  data --> flows -- "webhook: order changed" --> api
  lwc --> services
  api --> email
```

- **The browser never talks to Salesforce.** The Next.js server holds the only credentials and
  calls Apex REST as a dedicated integration user.
- **Salesforce owns the rules.** Prices, balances, task limits and order states are enforced in
  Apex and validation rules, so a bug or a crafted request in the storefront can't break them.
- **Flows call back to the storefront.** When an order is delivered or cancelled, a Flow queues
  an Apex job that pings the storefront, which then claims the notice once and emails the visitor.

### A checkout, step by step

```mermaid
sequenceDiagram
  actor V as Visitor
  participant N as Next.js server
  participant A as ShopApi (Apex REST)
  participant C as CheckoutService
  participant L as LedgerService

  V->>N: Check out with points
  N->>N: wallet from the signed session cookie,<br/>offerings and checkout key from the cart cookie
  N->>A: POST wallets/:walletId/checkout
  A->>C: checkout(walletId, checkoutKey, slugs)
  C->>C: lock the wallet (SELECT ... FOR UPDATE)
  alt the same checkout key was already used
    C-->>A: the orders placed the first time
  else new checkout
    C->>C: price the offerings, check the balance
    C->>C: insert one Shop Order per offering
    C->>L: post a Redeem entry per order
    L->>L: the validation rule refuses a negative balance
    C-->>A: the new orders and balance
  end
  A-->>N: orders, balance
  N-->>V: confirmation page, then emails to the visitor and to me
```

### How it maps to Salesforce Commerce Cloud

The shop deliberately mirrors the shape of a headless SFCC build, so each part has a counterpart:

| In this project | In Salesforce B2C Commerce |
| --- | --- |
| Offerings priced in points (`Service__c`) | Catalog products and a price book |
| Wallet with an append-only points ledger | Loyalty balance or gift certificate history |
| Earn tasks with per-person limits | Promotions with customer groups and usage limits |
| Cart cookie → `POST /checkout` → orders | SCAPI Shopper Baskets → Shopper Orders |
| Awaiting Details → In Progress → Delivered | Order status lifecycle |
| Salesforce app list views and Flows | Business Manager order management and order emails |
| Agentforce concierge scoped to one wallet | Shopper Agent for storefronts |
| Apex REST called by a Next.js server | SCAPI called by PWA Kit or Storefront Next |

### Data model

| Object | Holds |
| --- | --- |
| `Wallet__c` | One per visitor email. The balance is a roll-up of the ledger. |
| `Points_Ledger__c` | Append-only, signed points entries, each with a unique idempotency key. |
| `Service__c` | The offerings: price in points, fulfilment type, delivery promise. |
| `Shop_Order__c` | One order per offering bought, with its status and what the visitor sent. |
| `Earn_Task__c` | The ways to earn: points, verification type, per-wallet limit. |
| `Task_Completion__c` | One row per counted completion, so limits hold. |
| `Rate_Limit__c` | Short-lived counters under hashed keys (sign-in emails, chat questions). |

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
- Sign-in links are single-use, state-changing routes check the request origin, bots are filtered
  with Vercel BotID, and sign-in emails are rate-limited.
- Every concierge question is an Agentforce request, so the chat has a daily allowance: 5
  questions for a guest, 20 for a signed-in visitor, and 200 for the whole shop, so no one person
  can use it up for everyone else. The chat shows each visitor how many they have left.

## Tech stack

| Part | Built with |
| --- | --- |
| Storefront | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS v4, Zod |
| Back end | Salesforce Developer Edition: Apex, Apex REST, record-triggered Flows, Agentforce, Lightning web components |
| Integration | OAuth 2.0 client credentials through an External Client App |
| Hosting and email | Vercel (with BotID), Gmail SMTP, Resend or Salesforce email |
| Testing | Vitest, Playwright, Apex tests, Jest for LWC, Salesforce Code Analyzer |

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

The storefront deploys to Vercel from `main` (root directory `storefront`); see
[docs/setup-vercel.md](docs/setup-vercel.md) for its settings.

## Repository layout

| Path | What it holds |
| --- | --- |
| `storefront/` | The Next.js storefront and its API routes |
| `salesforce/` | Salesforce DX project: objects, Apex, Flows, the Agentforce agent, the back-office LWC, tests and seed data |
| `docs/prd.md` | Product requirements |
| `docs/designs/points-shop-v1.md` | The design doc: data model, API contract, security and trade-offs |
| `docs/designs/review/` | How the design was reviewed, stage by stage, before any code was written |
| `docs/setup-org.md`, `docs/setup-vercel.md` | Setting up the Salesforce org and the Vercel project |
| `docs/spike-agentforce.md` | The first Agentforce experiment and what it showed |

## API

`/services/apexrest/shop/v1/...`, called only by the storefront server. Endpoints, JSON shapes and
error codes are in section 4 of the [design](docs/designs/points-shop-v1.md#4-api-contract-apex-rest-servicesapexrestshopv1).

<details>
<summary>Project history</summary>

1. Salesforce foundation: objects, ledger, triggers, seed data, and an Agentforce spike
2. Earn and checkout: service classes and the REST API (25 November 2026)
3. Storefront, deployed to Vercel against the org
4. Fulfilment: order details, private resume upload, on-site booking, order Flows
5. Agentforce concierge, from the storefront chat through Apex, later opened to guests
6. Launch: production deployment with bot protection and email limits
7. Back office: the `walletLedger` Lightning web component (19 December 2026)
8. Redesign, CI, a Code Analyzer clean-up and a live end-to-end test (19 December 2026)

</details>
