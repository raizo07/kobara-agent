#!/usr/bin/env python3
"""
KOBARA — procedural score / audio engine.

Reads timeline.json (the shared plan.py -> film.js -> score.py contract) and renders
every event plus a bar-grid band, then writes out/score.wav.

    python3 score.py

numpy only (+ stdlib wave/json).  48 kHz stereo float internally, 16-bit PCM out.
Deterministic: every noise source is a numpy Generator with a fixed seed.

Sections
    01  config & tiny maths helpers
    02  DSP helpers (bands, envelopes, fades)
    03  the instrument voices (slam, sweep, stamp, ...)
    04  the band (FM e-piano, sub, kick, stamp backbeat, swung hats)
    05  reverb, master mix and wav writer
    06  timeline loading / fallback test grid
    07  main
"""

from __future__ import annotations

import json
import math
import sys
import wave
from pathlib import Path

import numpy as np

# ---------------------------------------------------------------------------
# 01  config & tiny maths helpers
# ---------------------------------------------------------------------------

SR = 48000
TWO_PI = 2.0 * math.pi

# Grid defaults; overwritten from timeline.json in main().
BPM = 96.0
BEAT = 0.625
BAR = 2.5

# The picture: 48 bars at 96 BPM = 120 s.
QUIET_BARS = {0, 1, 2, 44, 45, 46, 47}      # soft kick only
SPARSE_BARS = {3, 4, 5, 6}                  # problem: held chord, soft pulse
DROPOUT_BARS = {16, 17, 18, 19}             # gate / refusal drop-out
REVEAL_BARS = {40, 41, 42, 43}              # full chord + name reveal
CHAPTERS = (7, 16, 25)                      # 4-bar chapters: Em9 F#m7 Gmaj7 A7

BASE = Path(__file__).resolve().parent
OUT_DIR = BASE / "out"
OUT_WAV = OUT_DIR / "score.wav"
TIMELINE_PATH = BASE / "timeline.json"

DEFAULT_GAIN = {
    "slam": 0.22, "sweep": 0.24, "stamp": 0.55, "kick": 0.45, "bell": 0.2,
    "bloop": 0.1, "typekey": 0.1, "printer": 0.14, "riser": 0.3,
    "chord": 0.25, "tear": 0.16, "tick": 0.08, "click": 0.12,
}

# Reverb send amount per SFX kind.
SEND = {
    "slam": 0.30, "sweep": 0.40, "stamp": 0.22, "kick": 0.10, "bell": 0.45,
    "bloop": 0.40, "typekey": 0.30, "printer": 0.18, "riser": 0.40,
    "chord": 0.45, "tear": 0.35, "tick": 0.30, "click": 0.30,
}
BAND_SEND = 0.10
REVERB_WET = 0.55

_NOISE_CALL = 0


def midi_to_hz(m: float) -> float:
    return 440.0 * 2.0 ** ((float(m) - 69.0) / 12.0)


def _t(seconds: float) -> np.ndarray:
    return np.arange(max(1, int(round(seconds * SR))), dtype=np.float64) / SR


def _norm(x: np.ndarray, peak: float = 1.0) -> np.ndarray:
    m = float(np.max(np.abs(x))) if x.size else 0.0
    return x * (peak / m) if m > 0.0 else x


def _noise(n: int) -> np.ndarray:
    """Deterministic white noise; each call advances a fixed call counter."""
    global _NOISE_CALL
    _NOISE_CALL += 1
    rng = np.random.default_rng(0x4B4F4241 + _NOISE_CALL)   # "KOBA"
    return rng.standard_normal(int(max(1, n)))


def _env_ad(t: np.ndarray, attack: float, decay: float) -> np.ndarray:
    """Attack/decay exponential envelope, peak-normalised to 1."""
    a = 1.0 - np.exp(-t / max(attack, 1e-6))
    e = a * np.exp(-t / max(decay, 1e-6))
    m = float(np.max(e))
    return e / m if m > 0.0 else e


def _edge_fade(x: np.ndarray, attack: float = 0.002, release: float = 0.01) -> np.ndarray:
    n = x.size
    a = min(int(attack * SR), n // 2)
    r = min(int(release * SR), n // 2)
    if a > 1:
        x[:a] *= 0.5 - 0.5 * np.cos(np.linspace(0.0, math.pi, a))
    if r > 1:
        x[-r:] *= 0.5 + 0.5 * np.cos(np.linspace(0.0, math.pi, r))
    return x


# ---------------------------------------------------------------------------
# 02  DSP helpers: FFT band filtering (numpy only)
# ---------------------------------------------------------------------------

def _band_mask(f: np.ndarray, lo: float | None, hi: float | None, order: int) -> np.ndarray:
    h = np.ones_like(f)
    if lo is not None and lo > 0.0:
        with np.errstate(divide="ignore", over="ignore"):
            h *= 1.0 / np.sqrt(1.0 + (lo / np.maximum(f, 1e-9)) ** (2 * order))
        h[0] = 0.0
    if hi is not None and hi > 0.0:
        h *= 1.0 / np.sqrt(1.0 + (f / hi) ** (2 * order))
    return h


def fft_filter(x: np.ndarray, lo: float | None = None, hi: float | None = None,
               order: int = 2, pad: float = 0.02) -> np.ndarray:
    """Zero-padded FFT Butterworth-shaped band filter (zero phase)."""
    x = np.asarray(x, dtype=np.float64)
    n = x.size
    if n == 0:
        return x
    need = n + max(64, int(pad * SR))
    nfft = 1 << int(math.ceil(math.log2(max(need, 1024))))
    xf = np.fft.rfft(x, nfft)
    f = np.fft.rfftfreq(nfft, 1.0 / SR)
    return np.fft.irfft(xf * _band_mask(f, lo, hi, order), nfft)[:n]


# ---------------------------------------------------------------------------
# 03  instrument voices  (all return mono float arrays, peak ~1 before gain)
# ---------------------------------------------------------------------------

def slam(w: float) -> np.ndarray:
    """Thud 100 -> 60 Hz x w + noise BP 350-2600, attack .008 / decay .06."""
    w = float(np.clip(w, 0.0, 1.0))
    t = _t(0.8)
    glide = 0.09
    phase = TWO_PI * (60.0 * t + 40.0 * glide * (1.0 - np.exp(-t / glide)))
    thud = np.sin(phase) * _env_ad(t, 0.0015, glide)
    noise = _norm(fft_filter(_noise(t.size), 350.0, 2600.0, order=2))
    crack = noise * _env_ad(t, 0.008, 0.06)
    y = _norm(thud * 0.95 + crack * 0.60)
    return _edge_fade(y) * w


def sweep(dur: float, lo: float, hi: float, up: bool) -> np.ndarray:
    """Noise through 8 log bands; a Gaussian (width .02) glides across them."""
    dur = max(0.08, float(dur))
    lo = max(24.0, min(float(lo), float(hi) - 1.0))
    hi = max(lo * 1.2, float(hi))
    t = _t(dur)
    k = np.clip(t / dur, 0.0, 1.0)
    pos = (k if up else 1.0 - k) * 7.0
    sigma = 0.02 * 7.0

    edges = np.geomspace(lo, hi, 9)
    src = _noise(t.size)
    bands = [_norm(fft_filter(src, edges[i], edges[i + 1], order=3, pad=0.01))
             for i in range(8)]

    weights = np.exp(-0.5 * ((np.arange(8)[:, None] - pos[None, :]) / sigma) ** 2)
    wsum = np.maximum(weights.sum(axis=0), 1e-12)
    sig = np.zeros_like(t)
    for i in range(8):
        sig += bands[i] * weights[i]
    sig /= wsum
    sig *= np.sin(math.pi * k)          # sine-shaped envelope
    return _norm(sig)


def stamp(scale: float = 1.0, pitch: float = 1.0) -> np.ndarray:
    """185 Hz body, 700-2600 crack, 3-6.5k crunch, 68 Hz thump; pitch on tones."""
    scale = float(scale)
    pitch = max(0.25, float(pitch))
    t = _t(0.75)
    body = np.sin(TWO_PI * 185.0 * pitch * t) * _env_ad(t, 0.0015, 0.06)
    thump = np.sin(TWO_PI * 68.0 * pitch * t) * _env_ad(t, 0.003, 0.12)
    crack = _norm(fft_filter(_noise(t.size), 700.0, 2600.0, order=2))
    crack *= _env_ad(t, 0.0012, 0.08)
    crunch = _norm(fft_filter(_noise(t.size), 3000.0, 6500.0, order=2))
    crunch *= _env_ad(t, 0.001, 0.025)
    y = _norm(body * 0.80 + thump * 0.90 + crack * 0.70 + crunch * 0.55)
    return _edge_fade(y) * scale


def typekey(level: float = 1.0) -> np.ndarray:
    """HP 2.5k click (decay .004) + 3150 Hz ping (decay .012)."""
    t = _t(0.2)
    click = _norm(fft_filter(_noise(t.size), 2500.0, None, order=2))
    click *= _env_ad(t, 0.0006, 0.004)
    ping = np.sin(TWO_PI * 3150.0 * t) * _env_ad(t, 0.0006, 0.012)
    y = _norm(click * 0.85 + ping * 0.70)
    return _edge_fade(y) * float(level)


def printer(length: float) -> np.ndarray:
    """tanh(3.5 sin 150 Hz) gated by a 42 Hz square + 4.2-8k whir."""
    length = max(0.05, float(length))
    t = _t(length)
    buz = np.tanh(3.5 * np.sin(TWO_PI * 150.0 * t))

    gate = (np.sin(TWO_PI * 42.0 * t) >= 0.0).astype(np.float64)
    # 2 ms smoothing of the square gate so edges click less.
    taps = max(3, int(0.002 * SR))
    win = np.hanning(taps)
    gate = np.convolve(gate, win / win.sum(), mode="same")

    whir = _norm(fft_filter(_noise(t.size), 4200.0, 8000.0, order=2))

    y = _norm(buz * gate) * 0.90 + whir * 0.35
    y = _norm(y)
    return _edge_fade(y, attack=0.004, release=0.02)


def bell(f: float, decay: float = 1.5, ratio: float = 2.0,
         index: float = 2.0) -> np.ndarray:
    """FM bell; modulation index falls at 0.3 * decay."""
    f = max(20.0, float(f))
    decay = max(0.05, float(decay))
    ratio = max(0.25, float(ratio))
    dur = min(9.0, max(0.3, decay * 3.0))
    t = _t(dur)
    mod_index = float(index) * np.exp(-t / (0.3 * decay))
    y = np.sin(TWO_PI * f * t + mod_index * np.sin(TWO_PI * f * ratio * t))
    y *= (1.0 - np.exp(-t / 0.002)) * np.exp(-t / decay)
    return _edge_fade(_norm(y), attack=0.001, release=0.03)


def bloop(f0: float, f1: float, dur: float) -> np.ndarray:
    """Sine gliding f0 -> f1, amplitude decay .06."""
    f0 = max(20.0, float(f0))
    f1 = max(20.0, float(f1))
    dur = max(0.03, float(dur))
    t = _t(dur)
    if abs(f1 - f0) < 1e-6:
        phase = TWO_PI * f0 * t
    else:
        phase = TWO_PI * f0 * dur / math.log(f1 / f0) * ((f1 / f0) ** (t / dur) - 1.0)
    y = np.sin(phase) * _env_ad(t, 0.002, 0.06)
    return _edge_fade(_norm(y), attack=0.002, release=0.01)


def riser(dur: float) -> np.ndarray:
    """Noise HP 4.5 kHz, amplitude rising as k^3."""
    dur = max(0.1, float(dur))
    t = _t(dur)
    k = t / dur
    y = _norm(fft_filter(_noise(t.size), 4500.0, None, order=2)) * k ** 3
    return _edge_fade(_norm(y), attack=0.01, release=0.015)


def kick(level: float = 1.0) -> np.ndarray:
    """116 -> 46 Hz (tau .045), decay .26, plus a 2 kHz click."""
    t = _t(0.7)
    glide = 0.045
    phase = TWO_PI * (46.0 * t + 70.0 * glide * (1.0 - np.exp(-t / glide)))
    body = np.sin(phase) * _env_ad(t, 0.0012, 0.26)
    click = np.sin(TWO_PI * 2000.0 * t) * _env_ad(t, 0.0003, 0.008)
    y = _norm(body * 0.95 + click * 0.30)
    return _edge_fade(y) * float(level)


def tear() -> np.ndarray:
    """Noise BP 900-6000 x 38 Hz flutter, decay .07."""
    t = _t(0.55)
    n = _norm(fft_filter(_noise(t.size), 900.0, 6000.0, order=2))
    flutter = 0.55 + 0.45 * np.sin(TWO_PI * 38.0 * t)
    y = n * flutter * _env_ad(t, 0.001, 0.07)
    return _edge_fade(_norm(y), attack=0.001, release=0.01)


def tick(level: float = 1.0) -> np.ndarray:
    """Short typekey for counters / dots."""
    t = _t(0.12)
    click = _norm(fft_filter(_noise(t.size), 3000.0, None, order=2))
    click *= _env_ad(t, 0.0004, 0.002)
    ping = np.sin(TWO_PI * 4000.0 * t) * _env_ad(t, 0.0004, 0.006)
    y = _norm(click * 0.8 + ping * 0.6)
    return _edge_fade(y) * float(level)


def click(lo: float = 900.0, hi: float = 6000.0, decay: float = 0.07) -> np.ndarray:
    """Short band-passed noise for pin heads / UI ticks."""
    lo = max(30.0, float(lo))
    hi = max(lo * 1.2, float(hi))
    decay = max(0.002, float(decay))
    t = _t(min(0.8, max(0.05, decay * 6.0)))
    y = _norm(fft_filter(_noise(t.size), lo, hi, order=2)) * _env_ad(t, 0.0006, decay)
    return _edge_fade(_norm(y), attack=0.0005, release=0.01)


# ---------------------------------------------------------------------------
# 04  the band  (generated from the bar grid, not from events)
# ---------------------------------------------------------------------------

# Voicings sit around D3-A4 so the FM e-piano keeps its body in film-mix range.
CH_DMAJ9 = [50, 54, 57, 61, 64]
CH_BM9 = [47, 50, 54, 57, 61]
CH_GMAJ9 = [43, 47, 50, 54, 57]
CH_A7SUS4 = [45, 50, 52, 55]
CH_EM9 = [40, 43, 47, 50, 54]
CH_FSHM7 = [42, 45, 49, 52]
CH_GMAJ7 = [43, 47, 50, 54]
CH_A7 = [45, 49, 52, 55]

MAIN_PROG = [
    (CH_DMAJ9, 38), (CH_BM9, 35), (CH_GMAJ9, 31), (CH_A7SUS4, 33),
]
CHAPTER_PROG = [
    (CH_EM9, 28), (CH_FSHM7, 30), (CH_GMAJ7, 31), (CH_A7, 33),
]


def _section_level(bar: int) -> float:
    """Overall band energy, the film's arc in one table."""
    if bar < 3:
        return 0.80
    if bar < 7:
        return 0.85
    if bar < 16:
        return 1.00
    if bar < 20:
        return 0.62
    if bar < 32:
        return 1.00
    if bar < 40:
        return 1.08
    if bar < 44:
        return 1.18
    return 0.70


def _chord_for_bar(bar: int):
    for start in CHAPTERS:
        if start <= bar < start + 4:
            return CHAPTER_PROG[(bar - start) % 4]
    return MAIN_PROG[bar % 4]


def _ep_note(f: float, dur: float, decay: float, detune: float) -> np.ndarray:
    """FM electric piano note: ratio 1, index 2e^(-t/.32)+.22, faint 7x bell."""
    t = _t(dur)
    fd = f * (1.0 + detune)
    index = 2.0 * np.exp(-t / 0.32) + 0.22
    y = np.sin(TWO_PI * fd * t + index * np.sin(TWO_PI * fd * t))
    y *= (1.0 - np.exp(-t / 0.0015)) * np.exp(-t / decay)
    y += 0.065 * np.sin(TWO_PI * 7.0 * fd * t) * np.exp(-t / (0.45 * decay))
    return y


def _ep_chord(midis, dur: float, decay: float = 1.5):
    """Stereo e-piano chord, detuned +/-0.15 %; returns (L, R) peak-normalised."""
    dur = max(0.05, float(dur))
    left = np.zeros_like(_t(dur))
    right = np.zeros_like(left)
    for m in midis:
        f = midi_to_hz(m)
        left += _ep_note(f, dur, decay, -0.0015)
        right += _ep_note(f, dur, decay, +0.0015)
    # release so held chords don't cut abruptly
    t = _t(dur)
    rel = np.clip((dur - t) / 0.12, 0.0, 1.0)
    gate = 0.5 - 0.5 * np.cos(math.pi * rel)
    gate[t < dur - 0.12] = 1.0
    left *= gate
    right *= gate

    peak = max(float(np.max(np.abs(left))), float(np.max(np.abs(right))))
    if peak > 0.0:
        left /= peak
        right /= peak
    return left, right


def _sub_note(freq: float, dur: float) -> np.ndarray:
    """Sine + .22 second harmonic through tanh(1.3x)."""
    t = _t(dur)
    y = np.sin(TWO_PI * freq * t) + 0.22 * np.sin(TWO_PI * 2.0 * freq * t)
    y = np.tanh(1.3 * y)
    gate = np.clip((dur - t) / 0.07, 0.0, 1.0)
    gate = 0.5 - 0.5 * np.cos(math.pi * gate)
    gate[t < dur - 0.07] = 1.0
    y *= (1.0 - np.exp(-t / 0.004)) * np.exp(-t / 0.70) * gate
    return _norm(y)


def render_band(mix: "Mix", duration: float) -> None:
    nbars = int(math.ceil(duration / BAR - 1e-9))
    for bar in range(nbars):
        t0 = bar * BAR
        if t0 >= duration:
            break
        level = _section_level(bar)
        midis, root = _chord_for_bar(bar)

        if bar in QUIET_BARS:
            # Quiet bars: only a soft kick on each beat.
            for beat in range(4):
                mix.add_mono(kick(1.0), t0 + beat * BEAT,
                             0.30 * level, 0.0, BAND_SEND * 0.5)
            continue

        if bar in DROPOUT_BARS:
            # Gate / refusal: harmony holds, pulse gone.
            mix.add_stereo(*_ep_chord(midis, BAR * 0.98),
                           t0, 0.45 * level, BAND_SEND)
            mix.add_mono(_sub_note(midi_to_hz(root), 1.8),
                         t0, 0.18 * level, -0.05, BAND_SEND * 0.4)
            for beat in (0, 2):
                mix.add_mono(kick(1.0), t0 + beat * BEAT,
                             0.25 * level, 0.0, BAND_SEND * 0.5)
            continue

        if bar in SPARSE_BARS:
            # Problem section: held chord, soft pulse, no hats/stabs.
            mix.add_stereo(*_ep_chord(midis, BAR * 0.98),
                           t0, 0.45 * level, BAND_SEND)
            mix.add_mono(_sub_note(midi_to_hz(root), 1.2),
                         t0, 0.18 * level, -0.05, BAND_SEND * 0.4)
            for beat in range(4):
                mix.add_mono(kick(1.0), t0 + beat * BEAT,
                             0.20 * level, 0.0, BAND_SEND * 0.5)
            continue

        # ---- full arrangement -------------------------------------------------
        stab_gain = 0.55 * level

        if bar in REVEAL_BARS:
            # Full chord at the name reveal (root doubled an octave up).
            full = list(midis) + [midis[0] + 12]
            mix.add_stereo(*_ep_chord(full, BAR * 0.98),
                           t0, 0.50 * level, BAND_SEND)

        # Stabs on beat 1 and the and-of-2.
        for beat, g in ((0.0, 1.0), (1.5, 0.9)):
            mix.add_stereo(*_ep_chord(midis, 2.8, 1.5),
                           t0 + beat * BEAT, stab_gain * g, BAND_SEND * 0.7)

        # Octave-up stab on the and-of-4, every other bar.
        if bar % 2 == 0:
            mix.add_stereo(*_ep_chord([m + 12 for m in midis], 2.0, 1.3),
                           t0 + 3.5 * BEAT, stab_gain * 0.8, BAND_SEND)

        # Sub bass: 1, 2, and-of-2 (light), 3 (fifth), 4.
        mix.add_mono(_sub_note(midi_to_hz(root), 0.55),
                     t0 + 0.0 * BEAT, 0.20 * level, -0.05, BAND_SEND * 0.4)
        mix.add_mono(_sub_note(midi_to_hz(root), 0.45),
                     t0 + 1.0 * BEAT, 0.13 * level, -0.05, BAND_SEND * 0.4)
        mix.add_mono(_sub_note(midi_to_hz(root), 0.28),
                     t0 + 1.5 * BEAT, 0.08 * level, -0.05, BAND_SEND * 0.4)
        mix.add_mono(_sub_note(midi_to_hz(root + 7), 0.45),
                     t0 + 2.0 * BEAT, 0.17 * level, -0.05, BAND_SEND * 0.4)
        mix.add_mono(_sub_note(midi_to_hz(root), 0.45),
                     t0 + 3.0 * BEAT, 0.13 * level, -0.05, BAND_SEND * 0.4)

        # Kick every beat; 1 and 3 louder so the tracker locks.
        for beat in range(4):
            g = 0.50 if beat in (0, 2) else 0.30
            mix.add_mono(kick(1.0), t0 + beat * BEAT, g * level, 0.0, BAND_SEND * 0.5)

        # Stamp on 2 and 4.
        for beat, pitch, pan in ((1, 1.00, 0.12), (3, 0.92, -0.12)):
            mix.add_mono(stamp(1.0, pitch), t0 + beat * BEAT,
                         0.45 * level, pan, BAND_SEND * 1.4)

        # Typekey hats on eighths, offbeats swung by .06 of a beat.
        for k in range(8):
            eighth = k * 0.5 + (0.06 if k % 2 else 0.0)
            pan = 0.35 if k % 2 else -0.25
            mix.add_mono(typekey(0.8), t0 + eighth * BEAT,
                         0.28 * level, pan, BAND_SEND * 1.4)


# ---------------------------------------------------------------------------
# 05  reverb, master mix, wav writer
# ---------------------------------------------------------------------------

class Mix:
    def __init__(self, n: int):
        self.n = int(n)
        self.L = np.zeros(self.n, dtype=np.float64)
        self.R = np.zeros(self.n, dtype=np.float64)
        self.send = np.zeros(self.n, dtype=np.float64)

    def add_mono(self, sig: np.ndarray, t: float, gain: float = 1.0,
                 pan: float = 0.0, send: float = 0.0) -> None:
        if gain == 0.0 or sig is None or len(sig) == 0:
            return
        i = int(round(float(t) * SR))
        if i >= self.n:
            return
        s = np.asarray(sig, dtype=np.float64)
        if i < 0:
            s = s[-i:]
            i = 0
        j = min(self.n, i + s.size)
        if j <= i:
            return
        s = s[:j - i] * gain
        th = (float(np.clip(pan, -1.0, 1.0)) + 1.0) * math.pi / 4.0
        self.L[i:j] += s * math.cos(th)
        self.R[i:j] += s * math.sin(th)
        if send:
            self.send[i:j] += s * send

    def add_stereo(self, left: np.ndarray, right: np.ndarray, t: float,
                   gain: float = 1.0, send: float = 0.0) -> None:
        if gain == 0.0:
            return
        i = int(round(float(t) * SR))
        if i >= self.n:
            return
        l = np.asarray(left, dtype=np.float64)
        r = np.asarray(right, dtype=np.float64)
        if i < 0:
            l, r = l[-i:], r[-i:]
            i = 0
        j = min(self.n, i + l.size)
        if j <= i:
            return
        l = l[:j - i] * gain
        r = r[:j - i] * gain
        self.L[i:j] += l
        self.R[i:j] += r
        if send:
            self.send[i:j] += 0.5 * (l + r) * send


def make_ir(seed: int, length: float = 1.3, decay: float = 0.32) -> np.ndarray:
    """Seeded noise reverb IR, exponential decay, low-passed at 6 kHz."""
    n = int(round(length * SR))
    t = np.arange(n, dtype=np.float64) / SR
    ir = np.random.default_rng(seed).standard_normal(n) * np.exp(-t / decay)
    ir = fft_filter(ir, None, 6000.0, order=2)
    ir = _edge_fade(ir, attack=0.001, release=0.02)
    e = float(np.sqrt(np.sum(ir * ir)))
    return ir / e if e > 0.0 else ir


def convolve_ola(x: np.ndarray, h: np.ndarray, block: int = 1 << 15) -> np.ndarray:
    """FFT overlap-add convolution (memory-friendly for 120 s)."""
    n, m = x.size, h.size
    nfft = 1
    while nfft < block + m - 1:
        nfft <<= 1
    H = np.fft.rfft(h, nfft)
    y = np.zeros(n + m - 1, dtype=np.float64)
    for start in range(0, n, block):
        seg = x[start:start + block]
        if seg.size == 0:
            break
        Y = np.fft.irfft(np.fft.rfft(seg, nfft) * H, nfft)
        end = min(start + Y.size, y.size)
        y[start:end] += Y[:end - start]
    return y[:n]


def finalise(mix: Mix, duration: float):
    """Add reverb return, peak-normalise to -6 dBFS, 1 s cosine fade."""
    ir_l = make_ir(0x5EED1)
    ir_r = make_ir(0x5EED2)
    wet_l = convolve_ola(mix.send, ir_l)[:mix.n] * REVERB_WET
    wet_r = convolve_ola(mix.send, ir_r)[:mix.n] * REVERB_WET
    left = mix.L + wet_l
    right = mix.R + wet_r

    peak = max(float(np.max(np.abs(left))), float(np.max(np.abs(right))))
    target = 10.0 ** (-6.0 / 20.0)
    if peak > 0.0:
        left *= target / peak
        right *= target / peak

    n = mix.n
    fade = min(n, int(round(1.0 * SR)))
    if fade > 1:
        k = np.linspace(0.0, 1.0, fade)
        ramp = 0.5 + 0.5 * np.cos(math.pi * k)     # 1 -> 0
        left[-fade:] *= ramp
        right[-fade:] *= ramp
    return left, right


def write_wav(path: Path, left: np.ndarray, right: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    frames = np.empty((left.size, 2), dtype=np.int16)
    frames[:, 0] = np.clip(np.round(left * 32767.0), -32768, 32767).astype(np.int16)
    frames[:, 1] = np.clip(np.round(right * 32767.0), -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(frames.astype("<i2").tobytes())


# ---------------------------------------------------------------------------
# 06  timeline loading / fallback test grid
# ---------------------------------------------------------------------------

def _fallback_timeline() -> dict:
    """12 s self-test grid: a few of every event kind, so score.py runs today."""
    ev = [
        {"kind": "slam", "t": 0.0, "w": 0.9},
        {"kind": "kick", "t": 0.0, "level": 1.0},
        {"kind": "sweep", "t": 1.0, "dur": 0.55, "lo": 300, "hi": 6000, "up": True},
        {"kind": "stamp", "t": 1.25, "scale": 1.0, "pitch": 1.0},
        {"kind": "bell", "t": 2.0, "midi": 76, "ratio": 2.0, "index": 3.0,
         "decay": 1.2, "pan": 0.2},
        {"kind": "bloop", "t": 3.0, "f0": 400, "f1": 900, "dur": 0.22},
        {"kind": "typekey", "t": 4.0, "level": 0.8, "pan": -0.25},
        {"kind": "tear", "t": 4.5},
        {"kind": "printer", "t": 5.0, "len": 1.2},
        {"kind": "chord", "t": 6.0, "midis": [50, 54, 57, 61, 64],
         "ratio": 2.0, "index": 2.5, "decay": 1.4},
        {"kind": "sweep", "t": 7.0, "dur": 0.55, "lo": 350, "hi": 7000, "up": False},
        {"kind": "stamp", "t": 7.5, "scale": 0.8, "pitch": 1.25},
        {"kind": "click", "t": 8.0, "lo": 900, "hi": 6000, "decay": 0.06},
        {"kind": "riser", "t": 8.5, "dur": 2.5},
        {"kind": "tick", "t": 9.0, "level": 1.0, "pan": 0.3},
        {"kind": "bell", "t": 9.5, "midi": 83, "ratio": 3.0, "index": 1.5, "decay": 0.8},
        {"kind": "slam", "t": 10.0, "w": 0.5, "pan": -0.2},
        {"kind": "kick", "t": 10.5, "level": 0.7},
    ]
    return {
        "bpm": 96, "beat": 0.625, "bar": 2.5, "bars": 5, "duration": 12.0,
        "fps": 30, "scenes": [], "events": ev,
    }


def load_timeline() -> tuple[dict, bool]:
    if TIMELINE_PATH.exists():
        with open(TIMELINE_PATH, "r", encoding="utf-8") as fh:
            tl = json.load(fh)
        return tl, True
    return _fallback_timeline(), False


def _render_event(ev: dict, mix: Mix) -> None:
    kind = str(ev.get("kind", ""))
    if kind not in DEFAULT_GAIN:
        print(f"  ! unknown event kind {kind!r} at t={ev.get('t')} (skipped)",
              file=sys.stderr)
        return
    t = float(ev.get("t", 0.0))
    gain = float(ev.get("gain", DEFAULT_GAIN[kind]))
    pan = float(ev.get("pan", 0.0))
    send = SEND.get(kind, 0.2)

    if kind == "slam":
        sig = slam(float(ev.get("w", 0.6)))
    elif kind == "sweep":
        sig = sweep(float(ev.get("dur", 0.55)), float(ev.get("lo", 300.0)),
                    float(ev.get("hi", 6000.0)), bool(ev.get("up", True)))
    elif kind == "stamp":
        sig = stamp(float(ev.get("scale", 1.0)), float(ev.get("pitch", 1.0)))
    elif kind == "kick":
        sig = kick(float(ev.get("level", 1.0)))
    elif kind == "bell":
        if "midi" in ev:
            f = midi_to_hz(ev["midi"])
        else:
            f = float(ev.get("f", 440.0))
        sig = bell(f, float(ev.get("decay", 1.5)), float(ev.get("ratio", 2.0)),
                   float(ev.get("index", 2.0)))
        pan = float(ev.get("pan", 0.0))
    elif kind == "bloop":
        sig = bloop(float(ev.get("f0", 300.0)), float(ev.get("f1", 600.0)),
                    float(ev.get("dur", 0.2)))
    elif kind == "typekey":
        sig = typekey(float(ev.get("level", 1.0)))
    elif kind == "printer":
        sig = printer(float(ev.get("len", 1.0)))
    elif kind == "riser":
        sig = riser(float(ev.get("dur", 2.0)))
    elif kind == "chord":
        midis = ev.get("midis", [])
        if not midis:
            print(f"  ! chord at t={t} has no midis (skipped)", file=sys.stderr)
            return
        ratio = float(ev.get("ratio", 2.0))
        index = float(ev.get("index", 2.0))
        decay = float(ev.get("decay", 1.5))
        sig = np.zeros_like(_t(max(0.3, decay * 3.0)))
        for m in midis:
            sig = sig + bell(midi_to_hz(m), decay, ratio, index)[:sig.size]
        sig = _norm(sig)
    elif kind == "tear":
        sig = tear()
    elif kind == "tick":
        sig = tick(float(ev.get("level", 1.0)))
    elif kind == "click":
        sig = click(float(ev.get("lo", 900.0)), float(ev.get("hi", 6000.0)),
                    float(ev.get("decay", 0.07)))
    else:  # pragma: no cover - guarded above
        return

    mix.add_mono(sig, t, gain, pan, send)


# ---------------------------------------------------------------------------
# 07  main
# ---------------------------------------------------------------------------

def _fmt_seconds_line(counts: list[int], start: int, per: int = 8) -> str:
    parts = [f"{start + i:3d}s:{counts[start + i]:3d}" for i in range(per)]
    return "  " + " ".join(parts)


def main() -> int:
    global BPM, BEAT, BAR

    tl, from_file = load_timeline()
    BPM = float(tl.get("bpm", 96.0))
    BEAT = float(tl.get("beat", 60.0 / BPM))
    BAR = float(tl.get("bar", BEAT * 4.0))

    duration = float(tl.get("duration", 0.0) or 0.0)
    if duration <= 0.0:
        duration = float(tl.get("bars", 48)) * BAR
    duration = max(1.0, duration)
    n = int(round(duration * SR))

    events = [e for e in tl.get("events", []) if isinstance(e, dict)]
    events.sort(key=lambda e: float(e.get("t", 0.0)))

    mix = Mix(n)
    render_band(mix, duration)
    for ev in events:
        _render_event(ev, mix)
    left, right = finalise(mix, duration)
    write_wav(OUT_WAV, left, right)

    # ---- stats -------------------------------------------------------------
    peak = max(float(np.max(np.abs(left))), float(np.max(np.abs(right))))
    rms = float(np.sqrt(0.5 * (np.mean(left * left) + np.mean(right * right))))
    db = lambda v: 20.0 * math.log10(v) if v > 0.0 else -math.inf
    size_mb = OUT_WAV.stat().st_size / (1024.0 * 1024.0)

    counts = [0] * int(math.ceil(duration))
    for ev in events:
        t = float(ev.get("t", -1.0))
        if 0.0 <= t < duration:
            counts[int(math.floor(t))] += 1

    print("KOBARA score")
    print(f"  source   : {'timeline.json' if from_file else 'built-in 12 s test grid (timeline.json missing)'}")
    print(f"  tempo    : {BPM:g} BPM, beat {BEAT:g} s, bar {BAR:g} s")
    print(f"  duration : {duration:.3f} s ({n} frames @ {SR} Hz)")
    print(f"  peak     : {db(peak):.2f} dBFS")
    print(f"  rms      : {db(rms):.2f} dBFS")
    print(f"  wav      : {OUT_WAV} ({size_mb:.2f} MB)")
    print(f"  events   : {len(events)} SFX + bar-grid band")
    print("  per-second event counts:")
    for s in range(0, len(counts), 8):
        print(_fmt_seconds_line(counts, s, min(8, len(counts) - s)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
