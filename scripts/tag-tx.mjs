import "dotenv/config";
import { createPublicClient, createWalletClient, http, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { toDataSuffix } from "@celo/attribution-tags";

const acct = privateKeyToAccount(process.env.PRIVATE_KEY);
const pub = createPublicClient({ chain: celo, transport: http("https://forno.celo.org") });
const wal = createWalletClient({ account: acct, chain: celo, transport: http("https://forno.celo.org") });
const tag = toDataSuffix(process.env.ATTRIBUTION_TAG);
const bal = await pub.getBalance({ address: acct.address });
const gas = await pub.getGasPrice();
console.log("balance", Number(bal) / 1e18, "CELO · gasPrice", Number(gas) / 1e9, "gwei");
const hash = await wal.sendTransaction({ to: acct.address, value: 0n, data: tag });
console.log("sent", hash);
const rc = await pub.waitForTransactionReceipt({ hash });
console.log("status", rc.status, "block", rc.blockNumber);
