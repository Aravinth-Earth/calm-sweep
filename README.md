# Calm Sweep

A calm attention game. Find the target symbol on a grid of tiles, one sweep at a
time. Own theme, own origin.

**Live:** https://calm.332321.xyz (once DNS points here) · Source: this repository

## What it is

Plain HTML, CSS and JavaScript. No build step, no framework, no runtime
dependencies. The repository is the deployable artifact.

- `index.html` — the game
- `privacy.html` — what it stores
- `css/` — the game's own styles
- `js/` — the game's own modules
- `assets/` — shared tokens, base, themes, accessibility, shell, icons
- `test/` — Playwright playtests (Python), run against a local server

## Run locally

```bash
python3 -m http.server 8102
# http://127.0.0.1:8102/
```

## Tests

```bash
pip install playwright && playwright install chromium
python3 test/test_cs_human.py
```

The tests drive the game at `http://127.0.0.1:8102/`, so start the server first.

## Deploy

GitHub Pages from `main`, custom domain in `CNAME` (`calm.332321.xyz`). The DNS
record is a CNAME from `calm` to `aravinth-earth.github.io`.
