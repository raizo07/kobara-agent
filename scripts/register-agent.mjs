import "dotenv/config";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseEventLogs,
  encodeFunctionData,
  concat,
  toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { toDataSuffix } from "@celo/attribution-tags";

// Celo mainnet (42220). Registering from this key mints the identity NFT to it
// AND publishes it as the agent's payment address.
const IDENTITY_REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
const FEE_CURRENCY = {
  usdc: "0x2F25deB3848C207fc8E0c34035B3Ba7fC157602B",
};

const abi = [
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentURI", type: "string" }],
    outputs: [{ name: "agentId", type: "uint256" }],
  },
  {
    type: "event",
    name: "Registered",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "agentURI", type: "string" },
      { name: "owner", type: "address", indexed: true },
    ],
  },
];

const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const publicClient = createPublicClient({ chain: celo, transport: http(process.env.CELO_RPC_URL) });
const wallet = createWalletClient({ account, chain: celo, transport: http(process.env.CELO_RPC_URL) });

const tag = toDataSuffix(process.env.ATTRIBUTION_TAG);

// The registration file must be fetchable by anything that reads the identity.
// Preferred: raw URL of agent-card.json once the repo is public.
// Fallback: an on-chain data: URI, so the registration is valid even before
// the repo exists. Swap it later with setAgentURI(agentId, githubRawUrl).
let agentURI = process.env.AGENT_URI;
if (!agentURI) {
  const card = JSON.parse(readFileSync("agent-card.json", "utf8"));
  const encoded = Buffer.from(JSON.stringify(card)).toString("base64");
  agentURI = `data:application/json;base64,${encoded}`;
  console.log("no AGENT_URI set -> using data: URI (valid, but not browsable)");
}

const callData = encodeFunctionData({ abi, functionName: "register", args: [agentURI] });
const data = concat([callData, tag]);

const hash = await wallet.sendTransaction({
  to: IDENTITY_REGISTRY,
  data,
  ...(process.env.FEE_CURRENCY?.toLowerCase() === "usdc"
    ? { feeCurrency: FEE_CURRENCY.usdc }
    : {}),
});

console.log("sent:", hash);
const receipt = await publicClient.waitForTransactionReceipt({ hash });
const [registered] = parseEventLogs({ abi, eventName: "Registered", logs: receipt.logs });
const agentId = registered.args.agentId.toString();

console.log("agentId :", agentId);
console.log("owner   :", account.address);
console.log("explorer:", `https://celoscan.io/tx/${hash}`);

// Persist it, and keep the card in sync so the file and the chain agree.
const envPath = ".env";
if (existsSync(envPath)) {
  const content = readFileSync(envPath, "utf8");
  if (!/^AGENT_ID=.+/m.test(content)) writeFileSync(envPath, `${content.trimEnd()}\nAGENT_ID=${agentId}\n`);
}
console.log("\nnext: put this agentId in the README and the submission form, then npm run feedback");
