import "dotenv/config";
import { createPublicClient, createWalletClient, http, encodeFunctionData, concat, zeroHash } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { toDataSuffix } from "@celo/attribution-tags";

// Celo mainnet (42220) Reputation Registry
const REPUTATION_REGISTRY = "0x8004BAa17C55a88189AE136b182e5fdA19dE9b63";

const abi = [
  {
    type: "function",
    name: "giveFeedback",
    stateMutability: "nonpayable",
    outputs: [],
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "value", type: "int128" },
      { name: "valueDecimals", type: "uint8" },
      { name: "tag1", type: "string" },
      { name: "tag2", type: "string" },
      { name: "endpoint", type: "string" },
      { name: "feedbackURI", type: "string" },
      { name: "feedbackHash", type: "bytes32" },
    ],
  },
];

// IMPORTANT: the registry reverts with "Self-feedback not allowed" if the
// owner of the identity rates it. This must be the *vendor's* key — the named
// user confirming the job was actually done.
const key = process.env.FEEDBACK_KEY;
if (!key) throw new Error("FEEDBACK_KEY (the vendor's wallet) is required, not the agent owner's key");

const account = privateKeyToAccount(key);
const publicClient = createPublicClient({ chain: celo, transport: http(process.env.CELO_RPC_URL) });
const wallet = createWalletClient({ account, chain: celo, transport: http(process.env.CELO_RPC_URL) });

const agentId = BigInt(process.env.AGENT_ID);
const tag = toDataSuffix(process.env.ATTRIBUTION_TAG);

const callData = encodeFunctionData({
  abi,
  functionName: "giveFeedback",
  // 92/100 "starred" — the vendor grading the market run, not a vanity metric
  args: [agentId, 92n, 0, "starred", "restock", "https://kobara.africa", "", zeroHash],
});

const hash = await wallet.sendTransaction({
  to: REPUTATION_REGISTRY,
  data: concat([callData, tag]),
});
console.log("sent:", hash);
await publicClient.waitForTransactionReceipt({ hash });
console.log("feedback recorded for agent", agentId.toString(), "by", account.address);
