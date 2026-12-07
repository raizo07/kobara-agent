import { writeFileSync, mkdirSync } from "node:fs";

/**
 * Fetch a live Textile FX preview quote (USDt -> cNGN) and cache it as JSON.
 * The browser cannot call api.textilecredit.com directly (no CORS), so CI
 * refreshes this snapshot and the console reads the committed file. The
 * timestamp is shown in the UI — a stale rate must be visible as stale.
 */
const SELL = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e"; // USDt, 6 dp
const BUY = "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f";  // cNGN, 6 dp
const ONE_USDT = 1_000_000n;

const res = await fetch("https://api.textilecredit.com/v2/rfq/preview", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ chainId: 42220, sellToken: SELL, buyToken: BUY, sellAmount: ONE_USDT.toString() }),
  signal: AbortSignal.timeout(20000),
});
if (!res.ok) throw new Error(`textile preview HTTP ${res.status}`);
const { data } = await res.json();

const cngn = Number(data.buyAmount) / 1e6;
const usdt = Number(data.takerPays || data.sellAmount) / 1e6;
const snapshot = {
  source: "textile-fx:preview",
  pair: "USDt/cNGN",
  network: "eip155:42220",
  fetchedAt: new Date().toISOString(),
  sellAmount: usdt,
  buyAmount: cngn,
  rateNgnPerUsdt: Number((cngn / usdt).toFixed(4)),
  feeAmount: data.feeAmount,
  availableSellAmountUsdt: Number(data.availableSellAmount) / 1e6,
};

mkdirSync("rates", { recursive: true });
writeFileSync("rates/cngn.json", JSON.stringify(snapshot, null, 2) + "\n");
console.log(JSON.stringify(snapshot, null, 2));
