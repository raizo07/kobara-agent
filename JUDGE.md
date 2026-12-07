# Judge sheet — Kobara

Everything below is checkable in under two minutes. If a claim here is not on chain or not in
the repo, treat the entry as failed on that item.

## One sentence

Kobara lets a Lagos market vendor do a restock run through an agent whose spending is capped,
whose supplier access depends on a verified human owner, and whose delivery is confirmed
onchain.

## Requirement checklist

| Requirement | Status | Evidence |
|---|---|---|
| Celo mainnet only | ✅ | `scripts/preflight.mjs` asserts chain `42220`; no testnet paths in the repo |
| Agent registered on ERC-8004 (required) | ✅ | agent **#10337**, [tx](https://celoscan.io/tx/0xceeb427fef44853d15fd198529fe9bddf1b166e9704f845a72c8a93f76df3890) |
| Registered from the agent's own wallet | ✅ | `ownerOf(10337)` returns the same address that sent the tx |
| Attribution tag on counted activity | ✅ | tag `celo_2117b3780a21` decodes from the calldata; `npm run verify -- <tx>` |
| Public repo resolving at judging | ✅ | [github.com/raizo07/kobara-agent](https://github.com/raizo07/kobara-agent) |
| Named user with a real job done | ❌ **not claimed** | no receipt, no vendor review |
| Self Agent ID (recommended, required for Track 3 in substance) | ❌ **not registered** | the gate is a labelled logic preview, not an endpoint |
| Altana session key | ❌ **not built** | cap/allowlist/expiry are implemented in the job spec, not onchain |
| Agent Vault checkout | ❌ **not built** | |
| Video demo | ✅ | [60 s recording of the live console](https://raizo07.github.io/kobara-agent/demo/walkthrough.mp4) |

## Claims we make

1. The agent identity is real and verifiable on Celo mainnet.
2. The console reads that identity from chain on every load; it does not use fixtures.
3. The FX rate shown is a Textile FX `/v2/rfq/preview` quote, refreshed by CI, with a stale
   marker after 30 minutes.
4. The vendor's limits (cap, allowlist, expiry) are a designed part of the job spec and of the
   product's threat model.

## Claims we do NOT make (read this before scoring)

- No restock has been executed. There is no conversion transaction, no supplier payment, no
  vendor confirmation.
- The verified gate is a decision-rule preview, not a deployed endpoint.
- There is no Altana session onchain, and no Agent Vault checkout.
- No traction numbers: one tagged transaction exists, the registration.
- The name "Kobara" and the vendor relationship are real, but the vendor's identity is withheld
  until they consent to publish it.

## Fastest verification (copy-paste)

```bash
git clone https://github.com/raizo07/kobara-agent && cd kobara-agent
npm i
npx playwright --version >/dev/null 2>&1 || true
# 1. the tag is really on the registration tx
node scripts/verify-tx.mjs 0xceeb427fef44853d15fd198529fe9bddf1b166e9704f845a72c8a93f76df3890
# 2. the registration file matches the chain
curl -s https://raw.githubusercontent.com/raizo07/kobara-agent/main/agent-card.json | head -40
# 3. the console reads ownerOf live
open https://raizo07.github.io/kobara-agent/#identity
```

`verify-tx.mjs` needs `ATTRIBUTION_TAG` in the environment; the value is in the README.

## Why this is worth a placement

The corridor is crowded; the differentiation is that identity changes the **price**, not the badge,
and that the agent can buy from a **card-only** supplier a crypto-only agent cannot touch. Both
are product decisions a sponsor can extend, and both are described in `/README.md` under "The wedge".
