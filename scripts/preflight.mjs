import "dotenv/config";
import { createPublicClient, createWalletClient, http, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";

const USDC = "0xcebA9300f2b948710d2653dD7B07f33A8B32118C";
const USDT = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e";
const ERC20 = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }];

if (!process.env.PRIVATE_KEY?.startsWith("0x")) {
  console.error("PRIVATE_KEY missing: copy .env.example to .env and paste the agent owner key");
  process.exit(1);
}
const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const client = createPublicClient({ chain: celo, transport: http(process.env.CELO_RPC_URL) });

const chainId = await client.getChainId();
if (chainId !== 42220) {
  console.error(`Chain ${chainId} is not Celo mainnet. Only mainnet counts.`);
  process.exit(1);
}

const celoBal = await client.getBalance({ address: account.address });
const usdc = await client.readContract({ address: USDC, abi: ERC20, functionName: "balanceOf", args: [account.address] });
const usdt = await client.readContract({ address: USDT, abi: ERC20, functionName: "balanceOf", args: [account.address] });

console.log("owner wallet :", account.address);
console.log("chain        :", chainId, "(Celo mainnet)");
console.log("CELO         :", formatUnits(celoBal, 18));
console.log("USDC         :", formatUnits(usdc, 6));
console.log("USDt         :", formatUnits(usdt, 6));
console.log("tag          :", process.env.ATTRIBUTION_TAG || "(MISSING - get it from your entry page)");
console.log("fee currency :", (process.env.FEE_CURRENCY || "celo").toLowerCase());

if (celoBal === 0n && usdc === 0n) {
  console.error("\nNo gas. Bridge ~$2 of USDC to Celo mainnet, or send a little CELO.");
  process.exit(1);
}
if (!process.env.ATTRIBUTION_TAG) process.exit(1);
console.log("\nready. next: npm run register");
