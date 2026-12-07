import "dotenv/config";
import { createPublicClient, http } from "viem";
import { celo } from "viem/chains";
import { verifyTx } from "@celo/attribution-tags";

/**
 * Prove the tag is really on a transaction. Run this on the tx hashes you list
 * in the README before submitting — judges check, and a broken tag is silent.
 *
 *   node scripts/verify-tx.mjs 0xabc... 0xdef...
 */
const client = createPublicClient({ chain: celo, transport: http(process.env.CELO_RPC_URL) });
const hashes = process.argv.slice(2);
if (hashes.length === 0) {
  console.error("usage: node scripts/verify-tx.mjs <txHash...>");
  process.exit(1);
}

let bad = 0;
for (const hash of hashes) {
  const result = await verifyTx({ client, hash });
  const ok = result?.codes?.includes(process.env.ATTRIBUTION_TAG);
  if (!ok) bad++;
  console.log(`${ok ? "OK  " : "MISS"} ${hash}  ${result ? JSON.stringify(result.codes) : "no tag"}`);
}
process.exit(bad === 0 ? 0 : 1);
