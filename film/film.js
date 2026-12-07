/* Kobara — 120 s film. Pure renderer: window.seek(t) draws the frame at t. */
(() => {
const W = 1920, H = 1080;
const PAPER = "#F3F3F0", INK = "#141414", MUTE = "#595954", RULE = "#DAD9D3";
const GREEN = "#0B6B3A", RED = "#B3261E";
const BEAT = 0.625, BAR = 2.5;
const S = window.TIMELINE;
const cv = document.getElementById("stage");
const ctx = cv.getContext("2d");

/* ── math ─────────────────────────────────────────────── */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const prog = (t, s, d) => clamp((t - s) / d);
const out3 = (k) => 1 - Math.pow(1 - k, 3);
const in3 = (k) => k * k * k;
const inout = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const back = (k, s = 1.7) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);
const pulse = (t, c, h) => Math.max(0, 1 - Math.abs(t - c) / h);
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── seeded, spent once while building ─────────────────── */
const RNG = mulberry32(2610);
const SCENE_RND = {};
for (const sc of S.scenes) {
  const n = 24;
  SCENE_RND[sc.id] = Array.from({ length: n }, () => RNG());
}
const BLINKS = (id) => SCENE_RND[id].map((r) => 1.2 + r * 6);

/* ── grain (built once) ───────────────────────────────── */
const grain = document.createElement("canvas");
grain.width = grain.height = 128;
(() => {
  const g = grain.getContext("2d");
  const img = g.createImageData(128, 128);
  const r = mulberry32(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 120 + Math.floor(r() * 80);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
})();
let grainPattern = null;

/* ── text ─────────────────────────────────────────────── */
function fontString(size, o) {
  const fam = o.fam || "Archivo", wt = o.wt || 800;
  return `${wt} ${size}px "${fam}"`;
}
function measure(str, size, o = {}) {
  const sx = o.sx ?? (o.fam === "IBM Plex Mono" ? 1 : 0.72);
  ctx.save();
  ctx.font = fontString(size, o);
  ctx.letterSpacing = `${(o.ls ?? (o.fam === "IBM Plex Mono" ? 0 : -0.012)) * size}px`;
  const w = ctx.measureText(str).width * sx;
  ctx.restore();
  return w;
}
function text(str, x, y, size, o = {}) {
  const fam = o.fam || "Archivo", wt = o.wt || 800;
  const sx = o.sx ?? (fam === "IBM Plex Mono" ? 1 : 0.72);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, 1);
  ctx.font = fontString(size, o);
  ctx.letterSpacing = `${(o.ls ?? (fam === "IBM Plex Mono" ? 0 : -0.012)) * size}px`;
  ctx.fillStyle = o.fill || INK;
  ctx.textAlign = o.align || "left";
  ctx.textBaseline = o.base || "alphabetic";
  ctx.fillText(str, 0, 0);
  ctx.restore();
  return measure(str, size, o);
}
function wrap(str, maxW, size, o = {}) {
  const words = str.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? cur + " " + w : w;
    if (measure(test, size, o) > maxW && cur) { lines.push(cur); cur = w; }
    else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}
function slamText(t, hit, str, x, y, size, o = {}) {
  const k = prog(t, hit, 0.2);
  if (t < hit) return;
  const op = clamp(5 * k), dy = lerp(10, 0, out3(k)), sc = lerp(1.08, 1, back(k));
  const h = size * 0.9;
  const ax = x, ay = y - h * 0.6;
  ctx.save();
  ctx.globalAlpha = op;
  ctx.translate(ax, ay); ctx.scale(sc, sc); ctx.translate(-ax, -ay);
  ctx.translate(0, dy);
  text(str, x, y, size, o);
  ctx.restore();
}
function para(t, hit, str, x, y, size, maxW, o = {}) {
  const lines = wrap(str, maxW, size, o);
  const lh = size * (o.lh || 0.98);
  lines.forEach((ln, i) => slamText(t, hit + i * 0.05, ln, x, y + i * lh, size, o));
  return lines.length * lh;
}

/* redact-out: one black bar per line, grows left, retracts right */
function redacted(t, t0, lines, size, o = {}) {
  const lh = size * (o.lh || 0.98);
  const n = lines.length;
  const hidden = t >= t0 + 0.03 * (n - 1) + 0.11;
  if (!hidden) lines.forEach((ln, i) => text(ln, o.x, o.y + i * lh, size, o));
  lines.forEach((ln, i) => {
    const st = t0 + 0.03 * i;
    const g = out3(prog(t, st, 0.11));
    const r = in3(prog(t, st + 0.19, 0.13));
    const s = g * (1 - r);
    if (s <= 0.001) return;
    const w = measure(ln, size, o) + 20;
    const h = size * 0.72;
    const mid = o.y + i * lh - size * 0.32;
    const bx = o.x - 10, by = mid + size * 0.05 - h / 2;
    ctx.save(); ctx.translate(bx, by); ctx.scale(s, 1);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
    ctx.restore();
  });
}

/* ── panels ───────────────────────────────────────────── */
function sheet(x, y, w, h, rot = 0, scale = 1) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rot); ctx.scale(scale, scale);
  ctx.shadowColor = "rgba(20,20,20,.35)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18;
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 10); ctx.fill();
  ctx.shadowColor = "rgba(20,20,20,.05)"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 2;
  ctx.strokeStyle = RULE; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 10); ctx.stroke();
  ctx.restore();
}
function bar(x, y, w, h, r = 6) {
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}
function stamp(t, hit, x, y, label, ok) {
  const k = prog(t, hit, 0.11);
  if (t < hit) return;
  const sc = lerp(1.9, 1, out3(k));
  const op = clamp(6 * k);
  const size = 88, padX = 34, padT = 18, padB = 20;
  ctx.save();
  ctx.globalAlpha = op; ctx.globalCompositeOperation = "multiply";
  ctx.translate(x, y); ctx.rotate(ok ? -7 * Math.PI / 180 : -5 * Math.PI / 180); ctx.scale(sc, sc);
  ctx.font = fontString(size, {});
  const tw = ctx.measureText(label).width * 0.82;
  const w = tw + padX * 2, h = size + padT + padB;
  ctx.strokeStyle = ok ? GREEN : RED; ctx.lineWidth = 7; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 14); ctx.stroke();
  ctx.fillStyle = ok ? GREEN : RED;
  ctx.textAlign = "center";
  ctx.save(); ctx.translate(0, size * 0.35); ctx.scale(0.82, 1);
  ctx.font = fontString(size, {}); ctx.fillText(label, 0, 0); ctx.restore();
  ctx.restore();
}

/* ── icons ────────────────────────────────────────────── */
function keyGlyph(x, y, size, turn) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.35 + turn * 0.6); ctx.scale(1, Math.max(0.3, 1 - turn * 0.7));
  ctx.strokeStyle = INK; ctx.lineWidth = size * 0.12; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(-size * 0.3, 0, size * 0.18, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-size * 0.12, 0); ctx.lineTo(size * 0.42, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(size * 0.3, 0); ctx.lineTo(size * 0.3, size * 0.16); ctx.stroke();
  ctx.restore();
}
function tickMark(x, y, size, t, hit, colour = GREEN) {
  const k = prog(t, hit, 0.22);
  if (t < hit) return;
  const s = back(k);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = colour; ctx.lineWidth = size * 0.16; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-size * 0.5, 0); ctx.lineTo(-size * 0.1, size * 0.4); ctx.lineTo(size * 0.55, -size * 0.45);
  ctx.stroke();
  ctx.restore();
}

/* ── mascot ───────────────────────────────────────────── */
function mascot(t, x, y, w, h, opts = {}) {
  const eyesOpen = opts.eyes ?? 1;
  const squash = opts.squash ?? 1;
  const tilt = opts.tilt ?? 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(1 / squash, squash);
  // body
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.roundRect(-w / 2, -h, w, h, h * 0.2); ctx.fill();
  // eyes
  const er = h * 0.4 / 2;
  const cy = -h / 2;
  const ex1 = w / 2 - h * 0.3 - er, ex2 = ex1 - er / 0.42;
  for (const ex of [ex1, ex2]) {
    ctx.save();
    ctx.translate(ex, cy); ctx.scale(1, eyesOpen);
    ctx.fillStyle = "#F3F3F0";
    ctx.beginPath(); ctx.arc(0, 0, er, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#000";
    const look = opts.look ?? 0;
    ctx.beginPath(); ctx.arc(er * 0.42 * look, 0, er * 0.46, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
function blinkAmount(t, times, halfWidth = 0.075) {
  let v = 1;
  for (const b of times) v = Math.min(v, 1 - 0.9 * pulse(t, b, halfWidth));
  return v;
}

/* ── scenes ───────────────────────────────────────────── */
const IMAGES = {};
function img(name) { return IMAGES[name]; }

function drawTitle(sc, t) {
  const c = sc.cues, p = sc.props;
  const promote = c.promote, k = inout(prog(t, promote, 0.42));
  if (t < promote) {
    const kk = prog(t, c.chapter, 0.2);
    ctx.save();
    ctx.globalAlpha = clamp(5 * kk);
    const s = lerp(1.08, 1, back(kk));
    ctx.translate(150, 330); ctx.scale(s, s);
    text(p.chapter, 0, 0, 300, { fill: INK, base: "top" });
    ctx.restore();
  } else {
    const x = lerp(150, 160, k), y = lerp(330, 68, k), s = lerp(1, 0.42, k);
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    text(p.chapter, 0, 0, 300, { base: "top" });
    ctx.restore();
  }
  if (t > promote + 0.42) {
    para(t, c.line0, p.sub, 160, 300, 52, 600, { fill: INK, lh: 0.98 });
    slamText(t, c.line0 + 0.3, p.meta, 160, 400, 24, { fam: "IBM Plex Mono", wt: 400, fill: MUTE });
    ctx.fillStyle = RULE; ctx.fillRect(160, 430, 600, 1.5);
  }
}

function drawProblem(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  para(t, c.line0, p.lines[0], 160, 420, 36, 600, { fam: "Archivo", wt: 400, fill: MUTE });
  const x = 800, y = 250, w = 1040, h = 640;
  const kin = out3(prog(t, c.heading + 0.2, 0.42));
  const cy = y + (1 - kin) * 700;
  sheet(x, cy, w, h, 0);
  if (kin < 0.72) return;
  const rowY = 340;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, cy + 4, w - 8, h - 8, 10); ctx.clip();
  p.rows.forEach((r, i) => {
    const yy = rowY + i * 110;
    const rt = p.redactAt[i];
    const hidden = t >= rt + 0.09;
    if (!hidden) {
      text(r.k, x + 70, yy, 30, { fam: "IBM Plex Mono", wt: 400, fill: INK });
      text(r.v, x + w - 70, yy, 30, { fam: "IBM Plex Mono", wt: 500, fill: INK, align: "right" });
    }
    // two bars per row: label + amount
    for (let col = 0; col < 2; col++) {
      const st = rt + col * 0.05;
      const g = out3(prog(t, st, 0.09));
      if (g <= 0) continue;
      const bx = col === 0 ? x + 60 : x + w - 330;
      const bw = col === 0 ? 430 : 260;
      ctx.save();
      ctx.translate(bx, yy - 30);
      ctx.scale(g, 1);
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, bw, 40);
      ctx.restore();
    }
  });
  sheet(x, y, w, h, 0, 1);
}

function drawTerminal(sc, t) {
  const c = sc.cues, p = sc.props, w = p.window;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  const k = out3(prog(t, c.window, 0.45));
  const dx = (1 - k) * 260, dy = (1 - k) * 40, rot = (1 - k) * 2 * Math.PI / 180;
  ctx.save();
  ctx.translate(w.x + w.w / 2 + dx, w.y + w.h / 2 + dy);
  ctx.rotate(rot);
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.roundRect(-w.w / 2, -w.h / 2, w.w, w.h, 12); ctx.fill();
  // title bar
  ctx.fillStyle = "#262626";
  ctx.beginPath(); ctx.roundRect(-w.w / 2, -w.h / 2, w.w, 44, [12, 12, 0, 0]); ctx.fill();
  ["#FF5F57", "#FEBC2E", "#28C840"].forEach((col, i) => {
    ctx.fillStyle = col; ctx.beginPath();
    ctx.arc(-w.w / 2 + 26 + i * 26, -w.h / 2 + 22, 7, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = "#8A8A85";
  ctx.font = '400 20px "IBM Plex Mono"';
  ctx.textAlign = "left";
  ctx.fillText("kobara — zsh", -w.w / 2 + 120, -w.h / 2 + 29);
  // typed command
  const typed = p.typeTimes.filter((x) => x <= t).length;
  const cmdShown = p.cmd.slice(0, typed);
  const mono = (s, x, y, size, fill) => text(s, x, y, size, { fam: "IBM Plex Mono", wt: 400, fill });
  mono("›", -w.w / 2 + 40, -w.h / 2 + 110, 26, "#8BDCB0");
  mono(cmdShown, -w.w / 2 + 78, -w.h / 2 + 110, 26, "#F3F3F0");
  const typing = t > c.typeStart - 0.1 && t < p.typeTimes[p.typeTimes.length - 1] + 0.4;
  const blinkOn = typing ? true : Math.floor(t / (BEAT / 2)) % 2 === 0;
  if (blinkOn) {
    const cw = measure(cmdShown, 26, { fam: "IBM Plex Mono" });
    ctx.fillStyle = "#8BDCB0";
    ctx.fillRect(-w.w / 2 + 78 + cw + 4, -w.h / 2 + 88, 13, 26);
  }
  p.out.forEach((o, i) => {
    const kk = prog(t, o.t, 0.16);
    if (kk <= 0) return;
    ctx.save(); ctx.globalAlpha = kk;
    mono(o.text, -w.w / 2 + 40, -w.h / 2 + 190 + i * 54, 26, "#C9C9C4");
    ctx.restore();
  });
  ctx.restore();
}

function drawSheet(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  slamText(t, c.heading + 0.5, p.lines[0], 160, 420, 26, { fam: "IBM Plex Mono", wt: 400, fill: MUTE });
  const kin = out3(prog(t, c.sheet, 0.42));
  const kout = in3(prog(t, c.out, 0.32));
  const x = 800, w = 1040, h = w * 1000 / 1440;
  const y = 240 + (1 - kin) * 700 + kout * 900;
  const rot = ((1 - kin) * 1.5 * (SCENE_RND[sc.id][3] - 0.5) * 2) * Math.PI / 180 + kout * -5 * Math.PI / 180;
  const jump = pulse(t, c.stamp + 0.03, 0.1);
  ctx.save();
  ctx.translate(x + w / 2 + 5 * jump, y + h / 2 + 3 * jump);
  ctx.rotate(rot);
  ctx.translate(-w / 2, -h / 2);
  ctx.shadowColor = "rgba(20,20,20,.35)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18;
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, 10); ctx.fill();
  ctx.shadowColor = "rgba(20,20,20,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = RULE; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, 10); ctx.stroke();
  const src = img(p.image);
  if (src) {
    const kz = inout(prog(t, c.push - 0.3, 0.6));
    const b = p.box;
    const sw = lerp(src.width, b.w, kz), sh = sw * (h / w);
    const sx = lerp(0, b.x, kz), sy = lerp(0, b.y, kz);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(2, 2, w - 4, h - 4, 9); ctx.clip();
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    ctx.restore();
  }
  ctx.restore();
  if (t >= c.stamp) {
    ctx.save();
    if (jump > 0) ctx.translate(5 * jump, 3 * jump);
    stamp(t, c.stamp, 1500, 720, p.stamp.text, p.stamp.ok);
    ctx.restore();
  }
}

function drawGate(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  const x = 800, y = 250, w = 1040, h = 660;
  sheet(x, y, w, h);
  const mono = (s, xx, yy, size, fill) => text(s, xx, yy, size, { fam: "IBM Plex Mono", wt: 400, fill });
  mono("POST /quote", x + 70, y + 110, 30, INK);
  mono("agent   #10337", x + 70, y + 170, 26, MUTE);
  mono("tier    wholesale?", x + 70, y + 214, 26, MUTE);

  // key 1: refusal
  const k1 = out3(prog(t, c.key1 - 0.5, 0.5));
  const turn1 = inout(prog(t, c.key1 + 0.2, 0.22));
  const jig = t > c.jiggle ? Math.sin(6 * Math.PI * prog(t, c.jiggle, 0.5)) * 10 * (1 - prog(t, c.jiggle, 0.5)) : 0;
  if (t < c.key2 - 0.45) keyGlyph(x + 260 + (1 - k1) * -300 + jig, y + 400, 120, Math.min(turn1, 0.3));
  if (t >= c.stampRefuse && t < c.stampVerify) {
    stamp(t, c.stampRefuse, x + 700, y + 400, p.refusal.text, false);
    mono("120 ms · retail +18%", x + 70, y + 560, 26, RED);
  }
  // key 2: verified
  const k2 = out3(prog(t, c.key2 - 0.5, 0.5));
  keyGlyph(x + 260 + (1 - k2) * -300, y + 400, 120, t > c.key2 ? 1 : 0);
  if (t >= c.stampVerify) {
    stamp(t, c.stampVerify, x + 700, y + 400, p.verify.text, true);
    mono("served · wholesale", x + 70, y + 560, 26, GREEN);
  }
  mono(p.lines[0], 160, 380, 26, MUTE);
}

function drawReceipt(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  const px = 800, pw = 1040, slotY = 780;
  const paperW = pw, pitch = 92;
  const fed = p.feed.filter((x) => x <= t).length;
  const tearK = in3(prog(t, p.tear, 0.42));
  const h = Math.min(48 + fed * pitch + 22, 48 + p.lines.length * pitch + 22);
  const vis = out3(prog(t, c.feed[0] - 0.1, 0.3));
  ctx.save();
  ctx.translate(300 * tearK, -1250 * tearK);
  ctx.rotate(10 * Math.PI / 180 * tearK);
  // paper with zig-zag torn top
  const topY = slotY - h;
  ctx.save();
  ctx.shadowColor = "rgba(20,20,20,.3)"; ctx.shadowBlur = 34; ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  const teeth = 24, tw = paperW / teeth, depth = 12;
  ctx.moveTo(px, topY + depth);
  for (let i = 0; i < teeth; i++) {
    const x0 = px + i * tw;
    ctx.lineTo(x0 + tw / 2, topY);
    ctx.lineTo(x0 + tw, topY + depth);
  }
  ctx.lineTo(px + paperW, slotY);
  ctx.lineTo(px, slotY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = RULE; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(px, slotY); ctx.lineTo(px + paperW, slotY); ctx.stroke();
  // printed lines, on the paper that is feeding out of the slot
  p.lines.forEach((ln, i) => {
    const kk = out3(prog(t, p.feed[i], 0.09));
    if (kk <= 0) return;
    const ly = topY + 64 + i * pitch;
    ctx.save();
    ctx.globalAlpha = kk;
    text(ln, px + 56, ly, 30, { fam: "IBM Plex Mono", wt: i === 0 ? 500 : 400, fill: INK });
    ctx.restore();
  });
  ctx.restore();

  // slot stays put until it drops with the tear
  ctx.save();
  ctx.translate(0, 170 * tearK);
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.roundRect(px - 36, slotY, paperW + 72, 36, 18); ctx.fill();
  ctx.restore();
}

function drawSlips(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  p.slips.forEach((sl, i) => {
    const k = out3(prog(t, sl.t, 0.18));
    if (k <= 0) return;
    const w = 960, h = 170, x = 800 + i * 30, y = 260 + i * 190 + (1 - k) * -80;
    const tilt = (SCENE_RND[sc.id][i] - 0.5) * 5 * Math.PI / 180 * k;
    const sc2 = lerp(1.12, 1, k);
    sheet(x, y, w, h, tilt, sc2);
    text(sl.text, x + 60, y + 100, 40, { fam: "Archivo", wt: 700, fill: INK });
    // pin
    ctx.fillStyle = "#000";
    ctx.beginPath(); ctx.arc(x + w / 2, y + 18, 13, 0, Math.PI * 2); ctx.fill();
  });
}

function drawLifting(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  p.rows.forEach((r, i) => {
    const k = in3(prog(t, r.t, 0.2));
    const y = 300 + i * 130 - 26 * k;
    ctx.save();
    ctx.translate(800, y);
    ctx.scale(1, 1 - k);
    bar(0, 0, 1040, 96, 6);
    text(r.text, 40, 62, 30, { fam: "IBM Plex Mono", wt: 400, fill: PAPER });
    ctx.restore();
  });
}

function phoneFrame(x, y, w, h) {
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 46); ctx.fill();
  ctx.fillStyle = "#F3F3F0";
  ctx.beginPath(); ctx.roundRect(x + 10, y + 10, w - 20, h - 20, 38); ctx.fill();
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.roundRect(x + w / 2 - 50, y + 18, 100, 10, 5); ctx.fill();
}

function drawPhone(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  slamText(t, c.heading + 0.4, "The same URL, on their phone.", 160, 330, 32, { wt: 400, fill: MUTE });
  slamText(t, c.heading + 0.6, p.url, 160, 480, 34, { fam: "IBM Plex Mono", wt: 500, fill: INK });
  const k = out3(prog(t, c.phone + 0.12, 0.5));
  const px = 1300, py = 180 + (1 - k) * 900, pw = 360, ph = 740;
  if (k <= 0) return;
  phoneFrame(px, py, pw, ph);
  const src = img("assets/console.png");
  ctx.save();
  ctx.beginPath(); ctx.roundRect(px + 18, py + 38, pw - 36, ph - 70, 26); ctx.clip();
  if (src) {
    const sw = pw - 36, sh = sw * src.height / src.width;
    const scroll = inout(prog(t, c.scan, 0.55)) * Math.max(0, sh - (ph - 80));
    ctx.drawImage(src, px + 18, py + 38 - scroll, sw, sh);
  }
  ctx.restore();
  // black bar wipe across the screen
  const bw = out3(prog(t, c.scan - 0.1, 0.16)) * (1 - in3(prog(t, c.scan + 0.2, 0.16)));
  if (bw > 0) {
    ctx.fillStyle = "#000";
    ctx.fillRect(px + 18, py + 38, (pw - 36) * bw, ph - 70);
  }
  // scan line
  // address bar, with the real URL and a green "loaded" tick
  const qx = px + 30, qw = pw - 60, qy = py + 96, qh = 54;
  ctx.fillStyle = "#E7E7E2";
  ctx.beginPath(); ctx.roundRect(qx, qy, qw, qh, 27); ctx.fill();
  ctx.fillStyle = RED; ctx.beginPath(); ctx.arc(qx + 24, qy + qh / 2, 6, 0, Math.PI * 2); ctx.fill();
  text("raizo07.github.io", qx + 42, qy + 34, 18, { fam: "IBM Plex Mono", wt: 400, fill: INK });
  const lineX = qx + qw * (0.5 - 0.5 * Math.cos(2 * Math.PI * (t / 0.9)));
  ctx.strokeStyle = "rgba(11,107,58,.55)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(lineX, qy + 6); ctx.lineTo(lineX, qy + qh - 6); ctx.stroke();
  tickMark(qx + qw - 40, qy + qh / 2, 34, t, c.tick);
  // hand-over slip
  const hk = inout(prog(t, c.hand, 0.5));
  if (hk > 0) {
    const ax = lerp(px + pw / 2, 700, hk), ay = lerp(py + 420, 380, hk) - Math.sin(Math.PI * hk) * 120;
    const tilt = lerp(-8, -2, hk) * Math.PI / 180;
    const s2 = lerp(0.8, 1, hk);
    sheet(ax - 110, ay - 34, 220, 68, tilt, s2);
    text("ship it", ax - 62, ay + 8, 26, { wt: 700 });
  }
}

function drawAssets(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 220, 72, 600, { lh: 0.92 });
  slamText(t, c.heading + 0.5, p.line, 160, 380, 30, { wt: 400, fill: MUTE });
  p.tiles.forEach((tile, i) => {
    const k = prog(t, tile.t, 0.22);
    if (k <= 0) return;
    const s = lerp(0.5, 1, back(k, 2));
    const x = 800 + i * 260 + (1 - out3(k)) * -200;
    ctx.save();
    ctx.translate(x + 110, 340); ctx.scale(s, s);
    sheet(-110, 0, 220, 120, 0);
    text(tile.text, -70, 74, 44, { wt: 700 });
    ctx.restore();
  });
  // counter + dots
  const kc = inout(prog(t, p.count.start, p.count.end - p.count.start));
  const n = Math.round(lerp(p.count.from, p.count.to, kc));
  text(String(n), 800, 660, 200, { fam: "Archivo", wt: 800, fill: INK });
  text("stablecoins settle on Celo", 830, 700, 26, { fam: "IBM Plex Mono", wt: 400, fill: MUTE });
  const dotStart = p.count.start + 0.3;
  const kd = prog(t, dotStart, Math.max(0.3, p.count.end - dotStart));
  const shown = Math.round(lerp(p.count.from, p.count.to, inout(kd)));
  for (let i = 0; i < p.count.to; i++) {
    const exist = i < shown;
    if (!exist) continue;
    const gx = 800 + (i % 22) * 30, gy = 760 + Math.floor(i / 22) * 30;
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(gx, gy, 11, 0, Math.PI * 2); ctx.fill();
  }
}

function drawReveal(sc, t) {
  const p = sc.props;
  const size = 220;
  const w = measure(p.word, size) + 40;
  const x = 160, y0 = 300;
  // word underneath
  const wordVisible = t >= p.revealT;
  if (wordVisible) text(p.word, x, y0 + 2 * 104 + 92 - 16, size, { fill: INK });
  for (let i = 0; i < 3; i++) {
    const g = out3(prog(t, p.barT + i * BEAT / 16, 0.24));
    const r = in3(prog(t, p.revealT + i * 0.05, 0.3));
    const s = g * (1 - r);
    if (s <= 0) continue;
    const yy = y0 + i * 104;
    ctx.save();
    ctx.translate(x, yy);
    ctx.scale(s, 1);
    bar(0, 0, w, 92, 8);
    ctx.restore();
  }
  if (t > p.revealT + 0.9) {
    text("Celo mainnet · agent #10337", x, 640, 28, { fam: "IBM Plex Mono", wt: 400, fill: MUTE });
  }
}

function drawEnd(sc, t) {
  const c = sc.cues, p = sc.props;
  para(t, c.heading, p.heading, 160, 300, 132, 900, { lh: 0.9 });
  ctx.fillStyle = RULE; ctx.fillRect(160, 360, 620, 1.5);
  p.lines.forEach((l, i) => slamText(t, l.t, l.text, 160, 430 + i * 58, 28,
    { fam: "IBM Plex Mono", wt: i === 2 ? 500 : 400, fill: i === 2 ? INK : MUTE }));
  if (t > c.lines[0] + 0.8) text("thank you", 160, 760, 22, { fam: "IBM Plex Mono", wt: 400, fill: MUTE });
}

/* ── wipe + mascot + grain ────────────────────────────── */
function wipeAt(t) {
  for (const sc of S.scenes) {
    const cut = sc.t0;
    if (cut <= 0) continue;
    if (t < cut - 0.5 || t > cut + 0.62) continue;
    for (let i = 0; i < 9; i++) {
      const lag = 0.014 * i + 0.03 * (i % 2);
      const g = out3(prog(t, cut - 0.42 + lag, 0.26));
      const r = in3(prog(t, cut + 0.04 + lag, 0.26));
      const s = g * (1 - r);
      if (s <= 0.001) continue;
      ctx.save();
      ctx.translate(-30, 6 + i * 120);
      ctx.scale(s, 1);
      ctx.fillStyle = "#000";
      ctx.beginPath(); ctx.roundRect(0, 0, W + 60, 108, 8); ctx.fill();
      ctx.restore();
    }
  }
}

function drawMascot(t) {
  const title = S.scenes[0];
  const enter = title.cues.mascot;
  if (t >= enter - 0.15 && t < 9) {
    const k = out3(prog(t, enter - 0.15, 0.42));
    const x = lerp(W + 200, 1600, k);
    const hop = t > enter + 1.6 ? Math.sin(Math.PI * prog(t, enter + 1.6, 0.34)) * 56 : 0;
    const squash = 1 - 0.18 * pulse(t, enter, 0.1);
    const eyes = blinkAmount(t, BLINKS("title"));
    mascot(t, x, 900 - hop, 190, 100, { squash, eyes, look: -0.4 });
    return;
  }
  // peeks over the receipt
  const rec = S.scenes.find((s) => s.id === "receipt");
  if (t > rec.cues.tear - 0.4 && t < rec.cues.tear + 2.4) {
    const k = out3(prog(t, rec.cues.tear - 0.4, 0.35));
    const y = 720 - 40 * k;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, y); ctx.clip();
    mascot(t, 1500, y, 150, 80, { eyes: blinkAmount(t, BLINKS("receipt")), look: -0.8 });
    ctx.restore();
  }
  // end card hop + wink
  const end = S.scenes.find((s) => s.id === "end");
  if (t > end.cues.heading + 1.2) {
    const hop = Math.sin(Math.PI * prog(t, end.cues.heading + 1.2, 0.34)) * 56;
    const wink = pulse(t, end.cues.heading + 2.6, 0.16);
    mascot(t, 1500, 820 - hop, 210, 110, {
      eyes: blinkAmount(t, [end.cues.heading + 2.6], 0.16),
      squash: 1 - 0.18 * pulse(t, end.cues.heading + 1.2, 0.1),
    });
  }
}

/* ── frame ────────────────────────────────────────────── */
function sceneAt(t) {
  let cur = S.scenes[0];
  for (const sc of S.scenes) if (t >= sc.t0) cur = sc;
  return cur;
}
function drawScene(sc, t) {
  switch (sc.kind) {
    case "title": drawTitle(sc, t); break;
    case "problem": drawProblem(sc, t); break;
    case "terminal": drawTerminal(sc, t); break;
    case "sheet": drawSheet(sc, t); break;
    case "gate": drawGate(sc, t); break;
    case "receipt": drawReceipt(sc, t); break;
    case "slips": drawSlips(sc, t); break;
    case "lifting": drawLifting(sc, t); break;
    case "phone": drawPhone(sc, t); break;
    case "assets": drawAssets(sc, t); break;
    case "reveal": drawReveal(sc, t); break;
    case "end": drawEnd(sc, t); break;
  }
}
function seek(t) {
  t = clamp(t, 0, S.duration);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  if (!grainPattern) grainPattern = ctx.createPattern(grain, "repeat");
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = grainPattern; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  drawScene(sceneAt(t), t);
  drawMascot(t);
  wipeAt(t);
  return t;
}

/* ── boot: fonts + images, then expose seek ───────────── */
window.READY = (async () => {
  await document.fonts.load('800 100px Archivo');
  await document.fonts.load('400 24px "IBM Plex Mono"');
  await document.fonts.load('500 24px "IBM Plex Mono"');
  await document.fonts.ready;
  const names = ["assets/console.png", "assets/identity.png", "assets/gate.png", "assets/proof.png", "assets/logo.png"];
  await Promise.all(names.map((n) => new Promise((res) => {
    const im = new Image();
    im.onload = () => { IMAGES[n] = im; res(); };
    im.onerror = () => res();
    im.src = n;
  })));
  seek(0);
  return true;
})();
window.seek = seek;
window.S = S;
})();
