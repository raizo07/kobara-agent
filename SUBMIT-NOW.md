# SUBMIT IN THE NEXT 20 MINUTES — exact order

You are enrolled, the clock is at 09:00 GMT. Do these in order and stop when you hit time.
Skipping an item costs a track; the order below is chosen so the cheapest must-haves land first.

| # | Action | Why | Time |
|---|--------|-----|------|
| 1 | Push this folder to a **public** GitHub repo | "Public repo at registration that still resolves at judging" | 3 min |
| 2 | `cp .env.example .env` + paste `PRIVATE_KEY`, `ATTRIBUTION_TAG` | Everything below needs them | 1 min |
| 3 | `npm i` (if it fails with `EPERM ~/.npm/_cacache`, run `npm i --cache /tmp/oja-npm`) | viem + attribution SDK | 1 min |
| 4 | `npm run preflight` | proves chain 42220 + gas token balance | 1 min |
| 5 | Make `agent-card.json` public (repo raw URL) **or** use the `data:` fallback | 8004 `agentURI` must be fetchable | 1 min |
| 6 | `npm run register` | mints the ERC-8004 identity, **tagged** | 2 min |
| 7 | Copy the printed `agentId` into README + submit form | 8004 is *required* for every entry | 1 min |
| 8 | `echo "AGENT_ID=..."  >> .env` then `npm run feedback` | Second tagged tx + a reputation entry | 2 min |
| 9 | Paste repo URL into the Loops House entry, one track at a time | You can enter all four | 3 min |
| 10 | Post the demo frame on X, tag @Celo @CeloDevs | Discoverability for shortlisting | 2 min |

## If you have no CELO on mainnet

Gas can be paid in **USDC** instead — the script sets `feeCurrency` to the USDC adapter
(`0x2F25deB3848C207fc8E0c34035B3Ba7fC157602B`) when `FEE_CURRENCY=usdc`.
You need ~$0.05 of USDC on Celo mainnet. Without either CELO or USDC nothing can be sent,
and that is the one blocker no amount of code fixes — bridge $2 first.

## What NOT to do in the next 20 minutes

- Do not write the Altana session-key contract. It is a day of work and judges will read
  an untested contract as negative execution quality.
- Do not record a fake demo. "Named user + real job done" is 25% of every track and fake
  receipts are the fastest way to lose all four.
- Do not claim x402 settlements are tagged. They are not yet (facilitator Schema-2 pending).
  Claiming it is a one-line rebuttal from any judge.

## Honest state of this entry at submit time

Live: ERC-8004 identity, tagged onchain activity, a named user story, a working repo.
Not live yet: the Textile FX conversion leg, the Altana session key, the supplier checkout.
README says exactly that, in a section called *Status*. Judges reward an accurate status
section and punish a repo that overclaims; the honest list is also your build queue.
