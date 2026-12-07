import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

/**
 * Creates the agent's wallet and writes it to a git-ignored .env (mode 600).
 *
 * The key is printed nowhere. It is written to .env so you can import it into
 * MetaMask / Rabby once, then fund the address. Treat it as a hot wallet:
 * it holds a session-limited agent's float, not savings.
 */
const envPath = ".env";
const tag = process.argv[2] || "celo_2117b3780a21";

if (!/^celo_[a-z0-9]{6,}$/.test(tag)) {
  console.error(`tag "${tag}" does not look like a Loops House attribution code (celo_...)`);
  process.exit(1);
}

let key = process.env.PRIVATE_KEY;
let created = false;

if (existsSync(envPath)) {
  const existing = readFileSync(envPath, "utf8");
  const match = existing.match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})$/m);
  if (match && match[1] !== "0x...") {
    key = match[1];
    console.log("existing wallet found in .env — not overwriting");
  }
}

if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
  key = generatePrivateKey();
  created = true;
}

const account = privateKeyToAccount(key);

const env = `# Agent wallet for Kobara. HOT WALLET. Never commit, never reuse for savings.
PRIVATE_KEY=${key}

# Loops House attribution code, issued at enrollment. Required on every tx.
ATTRIBUTION_TAG=${tag}

CELO_RPC_URL=https://forno.celo.org
FEE_CURRENCY=usdc

# set by scripts/register-agent.mjs
AGENT_ID=
`;

writeFileSync(envPath, env, { mode: 0o600 });
chmodSync(envPath, 0o600);

console.log(created ? "created a new agent wallet\n" : "reusing the wallet in .env\n");
console.log("address :", account.address);
console.log("tag     :", tag);
console.log("key file:", `${process.cwd()}/.env  (mode 600, git-ignored)`);
console.log(`
FUND THIS ADDRESS ON CELO MAINNET, then run:  npm run preflight
  - CELO faucet code PM2M4C -> app.faucetdrops.io/faucet/celo-agentic-hackathons-celo-3585
  - USDt faucet code QXO4ND -> app.faucetdrops.io/faucet/celo-agentic-hackathons-usdt-c654
Gas for register + feedback costs well under $0.01 in CELO.

View the key (do not paste it into chat or Discord):
  grep PRIVATE_KEY ${process.cwd()}/.env

Before you push the repo: confirm .gitignore contains .env (it does) and run
  git status --short   ->   .env must NOT appear
`);
