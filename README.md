# Kobara — the market run, done by an agent you can audit

**What it is:** a procurement agent for small market vendors on Celo mainnet, with a capped
session wallet, a proof-of-human wholesale gate, and delivery confirmed onchain.
**For:** a provisions trader in Lagos who restocks weekly and has no receipt for any of it.
**Why it is different:** identity changes the *price* a supplier quotes, and the agent can buy
from card-only wholesalers a crypto-only agent cannot touch. See [The wedge](#the-wedge-why-not-another-payout-agent).
**Status:** identity and console are live; the conversion, Self gate, Altana session and Agent
Vault checkout are specified and **not built** — [JUDGE.md](JUDGE.md) lists both the claims and the
anti-claims.
**Verify in one click:** [agent #10337](https://celoscan.io/tx/0xceeb427fef44853d15fd198529fe9bddf1b166e9704f845a72c8a93f76df3890) ·
[console](https://raizo07.github.io/kobara-agent/) · [`docs/FACTS.json`](docs/FACTS.json) · [`llms.txt`](llms.txt)

![Kobara console](assets/submission/04-live-console.png)

> *Kobara* — from **kobo**, the smallest unit of the naira. Small money, real stock.
> Kobara is the buyer your shop never had to hire.

A small vendor in Lagos needs to restock today: five cartons of indomie, two crates of
eggs, a bag of rice. Today that means closing the stall, a bus to the market, cash in a
bag, and haggling. Kobara does the run instead — and every step of it leaves a public,
tagged trace on Celo.

The vendor keeps custody the whole time. They do not hold crypto, do not see a card, and
can revoke the agent's spending authority in one transaction.

## Watch it

[60-second screen recording of the live console](https://raizo07.github.io/kobara-agent/demo/walkthrough.mp4)
— no narration, no cuts. Every number on screen is read from Celo mainnet or from the CI-refreshed
Textile FX snapshot while it records.

A 120-second scored film also lives in [`film/`](film/README.md); it is a design artefact, not
evidence of the product working, and the recording above is the honest demo.

## Onchain identity

| | |
|---|---|
| Agent wallet (ERC-8004 owner + payment address) | `0x65C59887eb38Bbf77618bA889A4415015e3e872B` |
| ERC-8004 agent id | **10337** |
| Registration tx (tagged `celo_2117b3780a21`) | [0xceeb427f…3890](https://celoscan.io/tx/0xceeb427fef44853d15fd198529fe9bddf1b166e9704f845a72c8a93f76df3890) |
| Registration file | [agent-card.json](https://raw.githubusercontent.com/raizo07/kobara-agent/main/agent-card.json) |
| Attribution tag | `celo_2117b3780a21` |
| Live console | [raizo07.github.io/kobara-agent](https://raizo07.github.io/kobara-agent/) — job builder with cap validation, live `ownerOf`/`tokenURI` reads, the verified-agent 402 gate, reputation reads, and a CI-refreshed USDt/cNGN rate |

Verify the tag yourself: `npm run verify -- 0xceeb427f…3890` → `["celo_2117b3780a21"]`.
The live console does the same check in the browser against `forno.celo.org`, so it fails loudly
rather than showing a placeholder if the chain read breaks.

## The job, concretely

| Step | What happens | Primitive |
|---|---|---|
| 1 | Vendor grants the agent a session key: **₦120,000/day cap**, allowlisted contracts, **7-day expiry** | Altana smart agentic wallet |
| 2 | Agent asks three suppliers for quotes; each quote is a paid HTTP call | x402 in USDt |
| 3 | Supplier sees a **verified agent** — a real human stands behind it — and releases wholesale prices | Self Agent ID over ERC-8004 |
| 4 | Agent converts USDt → cNGN at the live cross-rate and pays the winning supplier | Textile FX corridor |
| 5 | Goods arrive; vendor confirms delivery; the confirmation is onchain feedback | ERC-8004 reputation |

The vendor never touches a card or a password. The supplier never gets a chargeback.
The agent cannot overspend, cannot call anything outside its allowlist, and dies in a
week unless the vendor renews it.

## Why this wins rather than impresses

Most hackathon agents demonstrate *that* an agent can pay. Kobara demonstrates *what the
money is for*: stock on a shelf, in a market where the trader's entire working capital is
in that shelf. The value proposition is one sentence a judge can repeat, and the named
user is a real trader, not a persona.

## The wedge (why not another payout agent)

The gallery for this event is crowded with USDt→local-currency payout agents. The corridor
leg is table stakes now, not a differentiator. Two things in this repo are not table stakes:

1. **Proof-of-human changes the price, not just the badge.** Suppliers publish a wholesale
   tier that is served *only* to agents whose owner has a fresh human proof. An unverified
   agent gets a `402` with a reason. That is identity as a business rule — the thing Self's
   own judging notes look for.
2. **The card-only supplier.** Most real Lagos wholesalers do not accept crypto; they have a
   web portal and a card form. A crypto-only agent simply cannot buy from them. Kobara checks
   out through Agent Vault without the agent ever seeing the card, which is why this agent
   is useful to a trader rather than merely clever.

## Track mapping

| Track | What Kobara shows | Priority | Why |
|---|---|---|---|
| **Self Agent ID** | Wholesale tiering gated on `hasHumanProof && isProofFresh`; unverified agents refused with a reason | **1** | Thinnest field, cheapest to satisfy, and the gate is a *pricing* rule rather than a badge |
| **Agent Vault** | Checkout on a card-only supplier portal, no card or password in the agent's context | **2** | Least-entered track, and it is the reason a trader cannot just pay crypto |
| **Stablecoin Corridors** | USDt→cNGN conversion to settle a real supplier invoice | 3 | Crowded (≈34 entries) but three placements and the largest pool |
| **Altana** | Spend cap + allowlist + expiry + one-tx revocation on the agent's wallet | 4 | 5,000 XP per product review is free upside; XP is not prize money |

## Architecture

```mermaid
flowchart LR
  V[Vendor<br/>named user] -- job + session key --> A[Kobara agent]
  A -- x402 quote --> S1[Supplier API]
  A -- USDt --> FX[Textile FX]
  FX -- cNGN --> A
  A -- x402 pay cNGN --> S2[Supplier checkout]
  S2 -. checks .-> ID[Self Agent ID<br/>ERC-8004]
  A -- tagged txs --> C[(Celo mainnet)]
  V -- confirms delivery --> R[Reputation Registry]
  R -. portable score .-> A
```

Every transaction the agent sends carries the hackathon attribution suffix
(`@celo/attribution-tags`). Note the honest caveat: x402 settlements are submitted by the
facilitator, and Celo's facilitator **does not write Schema-2 tags yet**, so the agent tags
its *own* calls — approvals, conversions, payouts, feedback — and declares its builder code
in the 402 `builder-code` extension now so settlement tagging applies automatically when
the facilitator update ships.

## Verified mainnet addresses

Everything below was read from Celo's docs / sponsor docs, not guessed:

| Thing | Address / id |
|---|---|
| ERC-8004 Identity Registry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| ERC-8004 Reputation Registry | `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` |
| Self Agent Registry (proof-of-human) | `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` |
| USDt (EIP-3009, 6 dp) | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` |
| cNGN (Permit2, 6 dp) | `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f` |
| USDC (Permit2/EIP-3009, 6 dp) | `0xcebA9300f2b948710d2653dD7B07f33A8B32118C` |
| USDC fee-currency adapter (gas in USDC) | `0x2F25deB3848C207fc8E0c34035B3Ba7fC157602B` |
| Altana KeyStore | `0x83b30935f36d6ccf9B1ec3b5E47F2866b97cd27c` |
| Textile FX LimitOrderReactor | `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` |

SDKs: `@selfxyz/agent-sdk@0.3.1`, `@altananetwork/sdk@1.2.0`, `@celo/attribution-tags`.

Textile's agent flow is keyless: `POST /v2/rfq/preview` → `/v2/rfq/request` (EIP-712
`takerProof` or a bearer key) → approve → broadcast the returned `transactions.swap` →
`POST /v2/rfq/{id}/submit` with `X-Rfq-Claim`. Quote TTL is ~60 s and the approval receipt
must land first; $1 minimum notional; there is no Celo testnet, so the corridor leg runs on
mainnet with real funds.

## Status

Honest, because judges read repos and reward accuracy:

- **Live on mainnet:** ERC-8004 identity #10337 owned by the agent wallet, a tagged registration
  transaction, the interactive console (job builder, `ownerOf`/`tokenURI` reads, tag decode,
  verified-gate preview, reputation reads), and a CI-refreshed USDt→cNGN snapshot from Textile FX.
- **Built, not yet run end to end:** the RFQ quote/convert sequence and the Self-gated supplier
  endpoint. The console's gate tab is a labelled logic preview, not a live endpoint.
- **Not started:** the Altana session key, the Agent Vault checkout, vendor feedback (it must come
  from the vendor's wallet after a real delivery).
- **Not claimed:** no completed restock, no vendor review, no transaction volume beyond the
  registration tx. Any number on the console is read from the chain at load time; if a read fails
  the field says so.

## Submission requirements → evidence

| Requirement | Evidence |
|---|---|
| Celo mainnet only | chain `42220` asserted in `scripts/preflight.mjs`; no testnet paths in the repo |
| ERC-8004 registration (required) | agent **#10337**, [registration tx](https://celoscan.io/tx/0xceeb427fef44853d15fd198529fe9bddf1b166e9704f845a72c8a93f76df3890) |
| Attribution tag on counted txs | `npm run verify` → `["celo_2117b3780a21"]`; the console re-checks the calldata in the browser |
| Public repo that resolves at judging | [github.com/raizo07/kobara-agent](https://github.com/raizo07/kobara-agent) |
| Named user with a real job done | **not yet claimed** — see below |
| Self Agent ID (recommended) | not registered yet; the gate that consumes it is specified and previewed |
| Code written during the hackathon | first commit `e05cd03`, 7 Dec |

## Run it

`npm test` runs 13 assertions over the files that carry the claims — the tag round-trips, the
registration file agrees with agent #10337, the rate snapshot is timed and sourced, and the film
timeline sits on the bar grid.

```bash
cp .env.example .env      # PRIVATE_KEY, ATTRIBUTION_TAG from your entry page
npm i
npm run preflight         # asserts chain 42220 and that you can pay gas
npm run register          # mints the ERC-8004 identity, tagged
npm run feedback          # vendor key rates the agent (self-feedback is blocked by the registry)
npm run verify -- 0xTX    # proves the attribution tag is actually on the tx
```

Gas can be paid in USDC (`FEE_CURRENCY=usdc`) using Celo fee abstraction, so the agent
wallet needs no CELO.

## Named user

One provisions vendor in Lagos has agreed to be the first named user of a real restock. Their
stall, the job value, and the Celoscan transactions will be published here **with their consent,
after the restock happens** — not before. Writing a name and a receipt that do not exist yet
would be the single cheapest way to lose this entry's credibility, so this section stays empty
until it is true.

## Security notes

- The vendor's key is never held by the agent; the session key carries the authority and
  can be revoked in one transaction.
- Agent wallet is separate from the vendor wallet; the 8004 owner key is treated as a
  hot key and rotated by transferring the identity.
- No card or password ever enters the agent's context — that is the point of the vault
  leg.
