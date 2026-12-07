#!/usr/bin/env python3
"""Kobara — 120 s film. Writes timeline.json + timeline.js.

48 bars at 96 BPM. Scenes start and end on bar lines; every event sits on the
beat/eighth/sixteenth/thirty-second grid so picture and score cannot drift.
"""
import json
from pathlib import Path

BPM = 96
BEAT = 60 / BPM          # 0.625
BAR = 4 * BEAT           # 2.5
BARS = 48
DURATION = BARS * BAR    # 120
FPS = 30

events = []
scenes = []


def at(bar, beat=0):
    return round(bar * BAR + beat * BEAT, 6)


def ev(kind, t, **kw):
    e = {"kind": kind, "t": round(t, 6)}
    e.update({k: v for k, v in kw.items() if v is not None})
    events.append(e)


def scene(sid, kind, t0, t1, cues=None, props=None):
    scenes.append({
        "id": sid, "t0": round(t0, 6), "t1": round(t1, 6),
        "kind": kind, "cues": cues or {}, "props": props or {},
    })


def wipe(t_cut):
    """SCENE CHANGE: sweep starts 0.30 before the cut, 0.55 s, 380->3400 rising."""
    ev("sweep", t_cut - 0.30, dur=0.55, lo=380, hi=3400, up=True, gain=0.24)


def slam(t, w=0.5, gain=0.22, pan=0.0):
    ev("slam", t, w=w, gain=gain, pan=pan)


# ─────────────────────────────────────────────────────────────────────────────
# 1 · TITLE  bars 0–3
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(0), at(3)
scene("title", "title", s, e,
      cues={"chapter": s, "promote": s + 1.25 * BEAT, "line0": at(1), "line1": at(1, 1),
            "mascot": at(2)},
      props={
          "chapter": "KOBARA",
          "heading": "KOBARA",
          "sub": "The market run, done by an agent you can audit.",
          "meta": "Celo mainnet  ·  ERC-8004 agent #10337",
      })
ev("kick", s, level=0.6)
ev("stamp", s, scale=1.3, pitch=0.8, gain=0.5)
slam(at(1), 0.5, 0.22)
ev("typekey", at(1), level=0.8, gain=0.1)
slam(at(1, 1), 0.45, 0.18)
ev("typekey", at(1, 1), level=0.7, gain=0.09)
# mascot entrance, starts 0.15 before its beat so it lands on it
ev("sweep", at(2) - 0.10, dur=0.4, lo=200, hi=1400, up=True, gain=0.2, pan=0.2)
ev("bloop", at(2), f0=420, f1=760, dur=0.09, gain=0.12, pan=0.3)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 2 · THE PROBLEM  bars 3–7   (redacting data)
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(3), at(7)
rows = [("Indomie, 5 cartons", "₦92,500"), ("Eggs, 2 crates", "₦8,400"),
        ("Rice, 50 kg", "₦62,000"), ("Total", "₦162,900")]
row_t = [at(4) + i * BEAT / 2 for i in range(len(rows))]
scene("problem", "problem", s, e,
      cues={"heading": s, "line0": at(5), "rows": row_t, "redactOut": e - 1.6},
      props={"heading": "The shelf is the working capital.",
             "lines": ["₦162,900 of stock, and no receipt for any of it."],
             "rows": [{"k": k, "v": v} for k, v in rows],
             "redactAt": [round(t, 6) for t in row_t]})
slam(s, 0.55, 0.24)
for i, t in enumerate(row_t):
    slam(t, 0.6, 0.30, pan=-0.3 + 0.08 * i)
slam(at(5), 0.5, 0.2)
slam(at(6), 0.5, 0.2)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 3 · TERMINAL  bars 7–11
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(7), at(11)
cmd = "node scripts/quote.mjs --pair USDt/cNGN"
type_start = at(8)
step = BEAT / 12
type_times = [type_start + i * step for i in range(len(cmd))]
out = [("quote  →  1 USDt = 1,469.76 cNGN", at(9, 2)),
       ("job    →  ₦162,900 = $110.83 USDt", at(10)),
       ("rail   →  Textile FX · eip155:42220", at(10, 2))]
scene("terminal", "terminal", s, e,
      cues={"heading": s, "window": at(8) - 0.15, "typeStart": type_start,
            "outs": [t for _, t in out]},
      props={"heading": "It starts with a quote.",
             "cmd": cmd,
             "typeTimes": [round(t, 6) for t in type_times],
             "out": [{"text": t_, "t": round(t, 6)} for t_, t in out],
             "window": {"x": 800, "y": 210, "w": 1040, "h": 620}})
slam(s, 0.55, 0.22)
ev("sweep", at(8) - 0.12, dur=0.32, lo=400, hi=2600, up=True, gain=0.2, pan=0.25)
for i, t in enumerate(type_times):
    ev("typekey", t, level=0.75 + 0.25 * ((i * 37) % 100) / 100, gain=0.1)
for _, t in out:
    ev("bloop", t, f0=1500, f1=1200, dur=0.03, gain=0.1, pan=0.2)
    ev("typekey", t, level=0.5, gain=0.06)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 4 · SHEET + CAMERA + STAMP  bars 11–16
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(11), at(16)
push_t = at(13)
stamp_t = at(14)
scene("sheet", "sheet", s, e,
      cues={"heading": s, "sheet": at(12) - 0.15, "push": push_t, "stamp": stamp_t,
            "out": e - 1.0},
      props={"heading": "Then it shows its work.",
             "image": "assets/identity.png",
             "box": {"x": 120, "y": 250, "w": 760},
             "stamp": {"text": "VERIFIED", "ok": True, "t": round(stamp_t, 6)},
             "lines": ["ownerOf(10337) · reads live from chain"]})
slam(s, 0.55, 0.22)
ev("sweep", at(12) - 0.05, dur=0.25, lo=3000, hi=500, up=False, gain=0.16, pan=0.25)
ev("sweep", push_t - 0.15, dur=0.3, lo=300, hi=1800, up=True, gain=0.1)
ev("stamp", stamp_t, scale=1.6, pitch=1.0, gain=0.55)
ev("kick", stamp_t, level=0.45)
slam(at(15), 0.5, 0.2)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 5 · THE GATE  bars 16–20   (key, refusal, verification)
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(16), at(20)
key1, jig, stamp_r = at(17), at(18), at(18, 2)
key2, stamp_g = at(19), at(19, 2)
scene("gate", "gate", s, e,
      cues={"heading": s, "key1": key1, "jiggle": jig, "stampRefuse": stamp_r,
            "key2": key2, "stampVerify": stamp_g, "line": at(19, 3)},
      props={"heading": "Who gets wholesale prices.",
             "refusal": {"key": round(key1, 6), "jiggle": round(jig, 6),
                         "stamp": round(stamp_r, 6), "text": "NOT VERIFIED"},
             "verify": {"key": round(key2, 6), "stamp": round(stamp_g, 6), "text": "VERIFIED"},
             "lines": ["hasHumanProof  ∧  isProofFresh"]})
slam(s, 0.55, 0.22)
ev("sweep", key1 - 0.10, dur=0.3, lo=600, hi=2000, up=True, gain=0.18)
ev("bell", key1 + 0.15, midi=57, ratio=4.1, index=0.7, decay=0.5, gain=0.16)
ev("stamp", jig, scale=0.7, pitch=0.6, gain=0.3)
ev("stamp", jig + BEAT / 16, scale=0.7, pitch=0.6, gain=0.3)
ev("stamp", stamp_r, scale=1.6, pitch=0.85, gain=0.55)
ev("kick", stamp_r, level=0.45)
ev("sweep", key2 - 0.10, dur=0.3, lo=600, hi=2000, up=True, gain=0.18)
ev("stamp", stamp_g, scale=1.6, pitch=1.0, gain=0.55)
ev("kick", stamp_g, level=0.5)
slam(at(19, 3), 0.4, 0.16)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 6 · RECEIPT  bars 20–25
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(20), at(25)
fed = ["KOBARA — JOB 001", "agent      #10337", "items      3",
       "total      ₦162,900", "fx         1,469.76 / USDt",
       "pay        $110.83 USDt"]
feed_t = [at(21) + i * BEAT for i in range(len(fed))]
tear = at(23)
scene("receipt", "receipt", s, e,
      cues={"heading": s, "feed": feed_t, "tear": tear},
      props={"heading": "The job, printed.", "lines": fed,
             "feed": [round(t, 6) for t in feed_t], "tear": round(tear, 6)})
slam(s, 0.55, 0.22)
for i, t in enumerate(feed_t):
    ev("printer", t - 0.12, len=0.12 if i % 2 else 0.22, gain=0.14)
ev("tear", tear, gain=0.16)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 7 · SLIPS  bars 25–29
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(25), at(29)
slip_t = [at(26) + i * BEAT / 2 for i in range(3)]
scene("slips", "slips", s, e,
      cues={"heading": s, "slips": slip_t},
      props={"heading": "What the vendor signs.",
             "slips": [{"text": "cap ₦250,000 / day", "t": round(slip_t[0], 6)},
                       {"text": "allowlist · 3 contracts", "t": round(slip_t[1], 6)},
                       {"text": "expiry · 24 hours", "t": round(slip_t[2], 6)}]})
slam(s, 0.55, 0.22)
for i, t in enumerate(slip_t):
    ev("bell", t, midi=76 + i, ratio=2, index=0.4, decay=0.18, gain=0.12, pan=-0.2 + 0.2 * i)
    ev("click", t, lo=2000, hi=5000, decay=0.04, gain=0.1)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 8 · BARS LIFTING  bars 29–32
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(29), at(32)
lift_t = [at(30) + i * BEAT / 2 for i in range(4)]
scene("lifting", "lifting", s, e,
      cues={"heading": s, "rows": lift_t},
      props={"heading": "Every transaction, tagged.",
             "rows": [{"text": "celo_2117b3780a21", "t": round(lift_t[0], 6)},
                      {"text": "0xceeb…3890  ·  register", "t": round(lift_t[1], 6)},
                      {"text": "erc-8004  ·  identity", "t": round(lift_t[2], 6)},
                      {"text": "42220  ·  mainnet", "t": round(lift_t[3], 6)}]})
slam(s, 0.55, 0.22)
for t in lift_t:
    ev("sweep", t - 0.12, dur=0.18, lo=900, hi=4200, up=True, gain=0.12, pan=0.15)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 9 · PHONE  bars 32–36
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(32), at(36)
phone_t, scan_t, tick_t, hand_t = at(33) - 0.12, at(34), at(34, 2), at(35)
scene("phone", "phone", s, e,
      cues={"heading": s, "phone": phone_t, "scan": scan_t, "tick": tick_t, "hand": hand_t},
      props={"heading": "From their phone.",
             "url": "raizo07.github.io/kobara-agent",
             "phone": round(phone_t, 6), "scan": round(scan_t, 6),
             "tick": round(tick_t, 6), "hand": round(hand_t, 6)})
slam(s, 0.55, 0.22)
ev("sweep", phone_t - 0.12, dur=0.32, lo=400, hi=2600, up=True, gain=0.18)
ev("sweep", scan_t, dur=0.45, lo=1200, hi=5200, up=True, gain=0.18)
ev("bell", tick_t, midi=81, ratio=2, index=0.6, decay=0.4, gain=0.16)
ev("bell", tick_t + BEAT / 8, midi=86, ratio=2, index=0.6, decay=0.45, gain=0.14)
ev("bloop", hand_t, f0=900, f1=1400, dur=0.05, gain=0.12)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 10 · ASSETS  bars 36–40  (pop-in tiles + counter/dots)
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(36), at(40)
tiles = ["USDt", "cNGN", "USDC", "USA₮"]
tile_t = [at(37) + i * BEAT / 4 for i in range(len(tiles))]
count_start, count_end = at(38), at(39, 2)
scene("assets", "assets", s, e,
      cues={"heading": s, "tiles": tile_t, "count": [count_start, count_end]},
      props={"heading": "Local money, settled onchain.",
             "tiles": [{"text": t_, "t": round(tile_t[i], 6)} for i, t_ in enumerate(tiles)],
             "line": "10 stablecoins settle over the same facilitator",
             "count": {"from": 0, "to": 10, "start": round(count_start, 6), "end": round(count_end, 6)}})
slam(s, 0.55, 0.22)
for i, t in enumerate(tile_t):
    ev("bell", t, midi=[74, 76, 78, 81][i], ratio=2, index=0.7, decay=0.35, gain=0.14,
       pan=-0.5 + 0.33 * i)
n_ticks = 28
for j in range(n_ticks):
    x = j / (n_ticks - 1)
    t = count_start + (count_end - count_start) * (1 - (1 - x) ** 1.8)
    ev("tick", t, level=0.6, gain=0.07, pan=-0.2 + 0.4 * x)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 11 · NAME REVEAL  bars 40–44
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(40), at(44)
reveal = at(41)
scene("reveal", "reveal", s, e,
      cues={"bars": s, "rise": s - 1.25, "reveal": reveal},
      props={"word": "KOBARA", "barT": round(s, 6), "revealT": round(reveal, 6)})
ev("riser", s - 2 * BEAT, dur=2 * BEAT, gain=0.3)
for i in range(3):
    ev("slam", s + i * BEAT / 16, w=0.4, gain=0.2)
ev("kick", reveal, level=0.5)
ev("chord", reveal, midis=[62, 66, 69, 73, 78], ratio=1, index=0.8, decay=1.0, gain=0.3)
wipe(e)

# ─────────────────────────────────────────────────────────────────────────────
# 12 · END CARD  bars 44–48
# ─────────────────────────────────────────────────────────────────────────────
s, e = at(44), at(48)
lines = [("github.com/raizo07/kobara-agent", at(45)),
         ("raizo07.github.io/kobara-agent", at(45, 2)),
         ("agent #10337  ·  celo_2117b3780a21", at(46))]
scene("end", "end", s, e,
      cues={"heading": s, "lines": [t for _, t in lines]},
      props={"heading": "Kobara", "lines": [{"text": t_, "t": round(t, 6)} for t_, t in lines]})
slam(s, 0.6, 0.24)
for _, t in lines:
    slam(t, 0.45, 0.18)
    ev("typekey", t, level=0.6, gain=0.06)
ev("bloop", at(47), f0=700, f1=1100, dur=0.07, gain=0.1)

# ─────────────────────────────────────────────────────────────────────────────
events.sort(key=lambda x: x["t"])
faces = {"bpm": BPM, "beat": BEAT, "bar": BAR, "bars": BARS,
         "duration": DURATION, "fps": FPS, "scenes": scenes, "events": events}
Path("timeline.json").write_text(json.dumps(faces, indent=1) + "\n")
Path("timeline.js").write_text("window.TIMELINE=" + json.dumps(faces, separators=(",", ":")) + ";\n")
print(f"scenes {len(scenes)}  events {len(events)}  duration {DURATION}s")
for sc in scenes:
    print(f"  {sc['id']:9s} {sc['t0']:6.2f} → {sc['t1']:6.2f}  ({sc['kind']})")
print("first event", events[0], "\nlast event", events[-1])
