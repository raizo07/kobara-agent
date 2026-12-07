#!/usr/bin/env node
/** Smoke test: the repo's claims, checked against the files that carry them. */
import { readFileSync, existsSync } from "node:fs";
import { toDataSuffix, fromDataSuffix } from "@celo/attribution-tags";
import "dotenv/config";

let pass = 0, fail = 0;
const ok = (name, cond, detail = "") => {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name} ${detail}`); }
};

// 1. attribution tag round-trips
const tag = process.env.ATTRIBUTION_TAG || "celo_2117b3780a21";
const decoded = fromDataSuffix(toDataSuffix(tag));
ok("tag encodes and decodes", decoded?.codes?.[0] === tag, JSON.stringify(decoded));

// 2. registration file agrees with the chain
const card = JSON.parse(readFileSync("agent-card.json", "utf8"));
ok("registration file names agent 10337",
  card.registrations?.[0]?.agentId === 10337, JSON.stringify(card.registrations));
ok("registration registry is Celo mainnet ERC-8004",
  card.registrations?.[0]?.agentRegistry === "eip155:42220:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432");
ok("registration file declares x402 support", card.x402Support === true);

// 3. machine-readable facts match the repo
const facts = JSON.parse(readFileSync("docs/FACTS.json", "utf8"));
ok("facts chainId is Celo mainnet", facts.chainId === 42220);
ok("facts agent id matches registration", facts.agentId === card.registrations[0].agentId);
ok("facts tag matches", facts.attributionTag === tag);
ok("facts does not claim a named-user receipt",
  facts.status.notBuilt.includes("named-user-receipt"));

// 4. rate snapshot is sane and timestamped
const rate = JSON.parse(readFileSync("rates/cngn.json", "utf8"));
ok("rate snapshot has a positive USDt/cNGN rate", rate.rateNgnPerUsdt > 0, String(rate.rateNgnPerUsdt));
ok("rate snapshot is timestamped", !Number.isNaN(Date.parse(rate.fetchedAt)));
ok("rate snapshot names its source", /textile/i.test(rate.source || ""));

// 5. film timeline is on the grid (if the film sources are present)
if (existsSync("film/timeline.json")) {
  const tl = JSON.parse(readFileSync("film/timeline.json", "utf8"));
  const bar = tl.bar;
  ok("every scene starts and ends on a bar line",
    tl.scenes.every((s) => Math.abs(s.t0 / bar - Math.round(s.t0 / bar)) < 1e-9 &&
                        Math.abs(s.t1 / bar - Math.round(s.t1 / bar)) < 1e-9));
  ok("events are time-sorted and inside the film",
    tl.events.every((e, i) => e.t >= 0 && e.t <= tl.duration && (i === 0 || tl.events[i - 1].t <= e.t)));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
