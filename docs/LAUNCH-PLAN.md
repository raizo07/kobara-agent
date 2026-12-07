# Launch plan — from submitted skeleton to a scored entry (Dec 7 → Dec 11)

Submitted today: repo + ERC-8004 identity + tagged txs. Three days remain before judging.
Ranked by points per hour, not by ambition.

## Day 1 (today, after submit): make one real job complete

**The single highest-value hour is not code — it is one restock that actually happens.**
Everything else is 25%-class scoring you cannot fake.

1. Ask the vendor for one real job, low value (~₦20–40k), that they would have done this week.
   Get three supplier quotes over WhatsApp.
2. Run the agent by hand (no UI) to pay the winning supplier. Screenshot each step.
3. Record the vendor's confirmation on camera — 20 seconds, their words, no script.
4. Post the confirmation as 8004 feedback from the vendor's own key.

Deliverable: one Celoscan tx set + a 45-second vertical video. That alone clears
"named user with a real job done" on all four tracks.

## Day 2: the two scoring surfaces

**Textile corridor (Track 1).** Implement `POST /v2/rfq/preview` → `/v2/rfq/request` →
`approve` → `broadcast transactions.swap` → `/submit`. Quote TTL is ~60 s, so the approval
receipt must land first. $1 minimum notional. No Celo testnet: this runs on mainnet.
cNGN is `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f` (6 dp).

**Self Agent ID gate (Track 3).** `SelfAgentVerifier.create().network('mainnet')` on the
supplier API. Unverified agent → `402` with a reason (`wholesale prices require a
verified owner`); verified → prices. That turns proof-of-human into a pricing tier, which
is the innovation story. Remember `hasHumanProof && isProofFresh` — `isVerifiedAgent()`
stays true after expiry.

**Altana leash (Track 4).** `grantSession` with spend 0.5 USDt/day, one allowlisted
contract address, 1-hour expiry; demo live revocation and an over-cap refusal. Caps are raw
units, and the relay fee comes out of the cap — leave headroom.

## Day 3: the artifact that gets shortlisted

- README: add the receipts table (tx → what it proves). Judges follow links, not prose.
- 90-second demo video: vendor's problem (10 s) → agent run, screen (40 s) → vendor holding
  stock + onchain receipt (20 s) → leash + revocation (20 s).
- Submission text per track: one sentence on what is live, one on the named user, one tx link.
- Product-review XP: Altana pays 5,000 XP per review, one per team — it is free points.

## What to deliberately not build

- A dashboard. Nobody scores UI polish; the scoring text never mentions it.
- A custom escrow contract. ERC-8004 reputation + session caps already cover the trust story,
  and an untested contract reads as negative execution quality.
- Multi-agent swarms. One agent doing one job well beats five agents doing nothing.

## Risk register

| Risk | Mitigation |
|---|---|
| No cNGN liquidity at 2pm | Convert a small amount ($5) early; keep USDt fallback and show the quote even if the fill is small |
| Proof-of-human needs a passport | Vendor may not have one — the *agent owner* needs it, not the vendor. You are the human behind the agent |
| Post-deadline commits disallowed | Everything scored today is already onchain and in the submitted repo; new work only strengthens the repo, never replaces it |
| Judges read overclaiming as failure | Keep the Status section exactly truthful; list what is not done |
