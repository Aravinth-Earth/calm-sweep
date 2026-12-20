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
- `js/` — the game's own modules (including the pure level curve in `js/difficulty.js`)
- `scripts/build-version.mjs` — writes `js/version.js` from `VERSION` + git metadata at deploy time
- `scripts/build-sfx.py` — synthesises the one-shot sound samples in `assets/sfx/` (numpy + ffmpeg); re-run after changing a sound
- `assets/` — shared tokens, base, themes, accessibility, shell, icons
- `test/` — Playwright playtests (Python), run against a local server

## Run locally

```bash
python3 -m http.server 8102
# http://127.0.0.1:8102/
```

## Tests

```bash
node --test test/difficulty.test.mjs
```

The Playwright suite drives the game at `http://127.0.0.1:8102/`, so start the
server first (`pip install playwright && playwright install chromium`).

## Deploy

Cloudflare Workers static assets. `wrangler.jsonc` sets the asset directory and
the custom domain, so a merge to `main` deploys automatically through Workers
Builds; `npx wrangler deploy` does the same by hand.

Live: https://calm.332321.xyz

---

## License

Copyright (C) 2026 Aravinth Shanmugam ([@Aravinth-Earth](https://github.com/Aravinth-Earth))

This program is free software: you can redistribute it and/or modify it under the
terms of the GNU Affero General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE. See the GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License along
with this program. If not, see <https://www.gnu.org/licenses/>.

Full text: [LICENSE](LICENSE).
