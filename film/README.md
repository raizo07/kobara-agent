# How the film was made

120 s, 1920x1080, 30 fps, 96 BPM, 48 bars. Sound and picture come from one file:

- `plan.py` → `timeline.json` (+ `timeline.js`): 12 scenes, each on a bar line, 163 events on the
  beat / eighth / sixteenth grid.
- `film.js` → `seek(t)`: a pure renderer. Same `t` always draws the same frame.
- `score.py` → `out/score.wav`: FM e-piano band on Dmaj9 / Bm9 / Gmaj9 / A7sus4, sub bass, kick,
  stamped backbeat, swung hats, plus one synth voice per move; seeded noise only.
- `render.mjs` → drives headless Chrome over CDP, pipes 3600 frames to ffmpeg, muxes the score and
  normalises to −14 LUFS.

Fonts are Archivo (OFL) and IBM Plex Mono (OFL). The screenshots are the real console,
captured from the deployed app; nothing in the film is a mock-up.
