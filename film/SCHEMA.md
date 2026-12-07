# timeline.json — shared contract between plan.py, film.js and score.py

Written by `plan.py`. Read by `film.js` (picture) and `score.py` (sound), so every hit in the
picture is a hit in the score.

```json
{
  "bpm": 96, "beat": 0.625, "bar": 2.5, "bars": 48, "duration": 120, "fps": 30,
  "scenes": [
    { "id": "title", "t0": 0.0, "t1": 7.5, "kind": "title",
      "cues": { "heading": 0.0, "line0": 0.625, "obj": 1.25 },
      "props": { "...": "kind-specific" } }
  ],
  "events": [
    { "kind": "slam", "t": 0.0, "w": 0.5, "gain": 0.22, "pan": 0.0 }
  ]
}
```

## Rules

- `at(bar, beat) = bar*2.5 + beat*0.625`; a beat `b` is reached when `b <= t + 0.5/fps`.
- Scenes start and end on bar lines. A wipe cut happens at `t0`; the wipe sweep in the score starts
  `t0 - 0.30` and lasts 0.55 s.
- Events are sorted by `t`. Every event carries `t`; optional `gain` defaults per kind below.

## Event kinds

| kind | params | sound |
|---|---|---|
| `slam` | `t, w` (0..1), `gain`, `pan` | thud 100→60 Hz ×w + noise BP 350–2600 |
| `sweep` | `t, dur, lo, hi, up` (bool), `gain`, `pan` | 8 log bands, Gaussian width 0.02, sine envelope |
| `stamp` | `t, scale, pitch, gain` | 185 Hz body, 700–2600 crack, 3–6.5k crunch, 68 Hz thump |
| `kick` | `t, level` | 116→46 Hz, click |
| `bell` | `t, midi, ratio, index, decay, pan, gain` | FM, index falls at 0.3·decay |
| `bloop` | `t, f0, f1, dur, gain, pan` | sine glide, decay 0.06 |
| `typekey` | `t, level, gain, pan` | HP 2.5k click + 3150 Hz ping |
| `printer` | `t, len, gain` | tanh(3.5·sin 150 Hz) gated by 42 Hz square + 4.2–8k whir |
| `riser` | `t, dur, gain` | noise HP 4.5k, envelope k³ |
| `chord` | `t, midis[], ratio, index, decay, gain` | FM bell chord |
| `tear` | `t, gain` | noise BP 900–6000 × 38 Hz flutter, decay 0.07 |
| `tick` | `t, level, gain, pan` | short typekey, for counters/dots |
| `click` | `t, lo, hi, decay, gain, pan` | noise BP, for pin heads / ticks |

## Score.py contract

- numpy only; 48 kHz stereo, deterministic (seeded noise, mulberry32), writes `out/score.wav`
  (16-bit PCM), peaks at −6 dBFS, 1 s fade at the end, duration exactly `duration` seconds.
- The band (FM e-piano, sub bass, kick, stamp backbeat, swung typekey hats) is generated from the
  bar grid, not from events; events are the SFX layer on top, plus reverb send.
- If `timeline.json` is missing, fall back to a 12 s self-test grid and still write a valid wav.
