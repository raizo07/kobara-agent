#!/usr/bin/env node
/**
 * render.mjs — deterministic frame capture + mux.
 *
 *   node render.mjs                         full film, 1920x1080 @ 30fps
 *   node render.mjs --from 0 --to 10        a slice (for checking)
 *   node render.mjs --scale 960             half-res test
 *   node render.mjs --silent                skip audio mux
 *
 * Drives Chrome over CDP: every frame is window.seek(t) on the same page, so
 * the result is a pure function of t. Frames are piped to ffmpeg as JPEG.
 */
import { spawn } from "node:child_process";
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import { once } from "node:events";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ROOT = new URL(".", import.meta.url).pathname;
const PORT = 9333;

const args = process.argv.slice(2);
const arg = (k, d) => {
  const i = args.indexOf("--" + k);
  return i >= 0 ? Number(args[i + 1]) : d;
};
const flag = (k) => args.includes("--" + k);

const FPS = arg("fps", 30);
const SCALE = arg("scale", 1);
const FROM = arg("from", 0);
const TO = arg("to", 120);
const OUT = (() => {
  const i = args.indexOf("--out");
  return i >= 0 ? args[i + 1] : `${ROOT}out/kobara${SCALE !== 1 ? "_" + SCALE : ""}.mp4`;
})();
const SILENT = flag("silent");
const SCORE = `${ROOT}out/score.wav`;

mkdirSync(`${ROOT}out`, { recursive: true });

/* ── chrome ─────────────────────────────────────────────── */
const profile = `/tmp/kobara-render-${process.pid}`;
const chrome = spawn(CHROME, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--allow-file-access-from-files",
  "--disable-crash-reporter", "--disable-breakpad", "--no-first-run",
  "--no-default-browser-check", "--hide-scrollbars", "--mute-audio",
  `--user-data-dir=${profile}`, "--window-size=1920,1080",
  `--remote-debugging-port=${PORT}`, "about:blank",
], { stdio: "ignore" });

async function waitPort() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("chrome did not expose CDP");
}
await waitPort();

const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await once(ws, "open");

let id = 0;
const pend = new Map();
ws.addEventListener("message", (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pend.has(msg.id)) { pend.get(msg.id)(msg); pend.delete(msg.id); }
});
const send = (method, params = {}) => new Promise((res, rej) => {
  const mid = ++id;
  pend.set(mid, (m) => (m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result)));
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const evalJS = async (expression, awaitPromise = false) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " " + JSON.stringify(r.exceptionDetails.exception?.description || ""));
  return r.result.value;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: `file://${ROOT}film.html` });
await evalJS("window.READY", true);
await evalJS("window.FRAME_OK === true");

/* ── ffmpeg (silent master) ─────────────────────────────── */
const silent = (() => { const i = args.indexOf("--out"); return i >= 0 ? args[i + 1] : `${ROOT}out/_silent.mp4`; })();
const ff = spawn("ffmpeg", [
  "-y", "-loglevel", "error",
  "-f", "image2pipe", "-framerate", String(FPS), "-i", "-",
  "-vf", `scale=${Math.round(1920 * SCALE)}:-2:flags=lanczos,format=yuv420p`,
  "-c:v", "libx264", "-preset", "veryfast", "-crf", SCALE === 1 ? "18" : "23",
  "-pix_fmt", "yuv420p", "-movflags", "+faststart", silent,
], { stdio: ["pipe", "inherit", "inherit"] });

const total = Math.round((TO - FROM) * FPS);
let written = 0;
const t0 = Date.now();
for (let i = 0; i < total; i++) {
  const t = FROM + i / FPS;
  const dataUrl = await evalJS(`window.seek(${t.toFixed(5)});document.getElementById("stage").toDataURL("image/jpeg",0.94)`);
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const buf = Buffer.from(b64, "base64");
  if (!ff.stdin.write(buf)) await once(ff.stdin, "drain");
  written++;
  if (written % 60 === 0 || written === total) {
    const el = (Date.now() - t0) / 1000;
    const rate = written / el;
    process.stdout.write(`\r  ${written}/${total} frames  ${rate.toFixed(1)} fps  eta ${Math.round((total - written) / rate)}s      `);
  }
}
ff.stdin.end();
await once(ff, "exit");
console.log(`\n  silent master: ${silent}`);

/* ── mux + loudness ─────────────────────────────────────── */
if (!SILENT) {
  if (!existsSync(SCORE)) {
    console.error("  no out/score.wav — leaving the silent master as the deliverable");
    writeFileSync(`${ROOT}out/RENDER_NOTES.txt`, "score.wav missing at mux time\n");
    process.exit(0);
  }
  const mux = spawn("ffmpeg", [
    "-y", "-loglevel", "error",
    "-i", silent, "-i", SCORE,
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy",
    "-af", "loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st=119:d=1",
    "-c:a", "aac", "-b:a", "256k", "-ar", "48000",
    "-shortest", "-movflags", "+faststart", OUT,
  ], { stdio: "inherit" });
  await once(mux, "exit");
  console.log(`  muxed: ${OUT}`);
}

ws.close();
chrome.kill("SIGKILL");
process.exit(0);
