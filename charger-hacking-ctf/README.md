# Operation Blackout: Charger Hacking CTF

A browser-based capture-the-flag game for colleagues: hack a (simulated) European AC charging
station, take over its back-office, and trigger a (simulated) blackout. Bilingual (NL/EN), no
backend, hostable on GitHub Pages.

**Play it online: <https://hackacharger.wilcovanbeijnum.nl>**

> All companies, people, domains, IDs and systems in the game are **fictional**
> (`csms.voltaris.energy`, "Voltaris", "Henk Jansen", …). Nothing in the game contacts them.

## The challenge

| # | Goal | Where |
|---|------|-------|
| 1 | Identify the domain name of the charger's server | Charger tab: network capture (DNS) |
| 2 | Find the username | Charger tab: open the charger, extract the control PCB, UART + 5 V in the right order |
| 3 | Guess the password and log in | Browser tab (password = username) |
| 4 | Get admin access | Chatbot prompt injection → chat IDOR → swap the session cookie (= user UUID) |
| 5 | Disable all chargers | Admin bulk action → blackout + debrief |

### Difficulty

The player picks a difficulty on the welcome screen (it is fixed for the rest of the game):

| Mode | Target | What changes |
|------|--------|--------------|
| **Quick** (*Snel*) | ≈15 min, non-technical players | 4 goals: no network capture; the boot log prints the server address and the plain password; a late UART connect still shows the whole log; the chatbot leaks the admin's username *and* UUID (no IDOR step); the header checkbox selects the whole fleet. |
| **Standard** (*Standaard*) | ≈15–30 min | The table above. |
| **Professional** (*Professioneel*) | 30–45 min, technical players | Expert-only Wireshark view with extra traffic and decoy domains; goal 1 is ticked only by visiting the domain; the player draws the UART jumper wires by hand, sets the adjustable bench supply (it starts at 12 V; above 5.5 V the board protests) and the terminal starts at 9600 baud; quiet boot: interrupt U-Boot, `printenv` shows the username, boot with `init=/bin/sh` and read the password from `/etc/chargerd/ocpp.conf`; no chat pop-out or seeded admin chat; the session cookie is base64url JSON `{uid, role, iat}`, decoded with `atob()` in the DevTools Console tab (Professional only); bulk actions only cover the visible page, so the player edits and resends the request (`"scope":"all"`) from DevTools. |

All mode switches live in [js/game/difficulty.js](js/game/difficulty.js).

A Hint button gives 2–4 increasingly detailed hints for the step the player is on; every revealed
hint is counted and shown in the final score together with the time taken.
The full walkthrough for organisers is in [docs/SOLUTION.md](docs/SOLUTION.md) (spoilers).

## Running it

The app is plain HTML/CSS/ES modules. It must be served over HTTP (ES modules don't load from
`file://`):

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080>. A recent Chrome or Edge is recommended (WebGPU for the local
chatbot model); Firefox and Safari work with the offline chatbot fallback.

### Live deployment

The public copy runs at <https://hackacharger.wilcovanbeijnum.nl>: a static `nginx:alpine`
container behind Caddy (automatic HTTPS). Only the files the game needs are deployed:
`index.html`, `robots.txt`, `sitemap.xml`, `css/`, `js/` and `assets/`. The share links on the results page point to this URL
(`GAME_URL` in [js/ui/shareCard.js](js/ui/shareCard.js)).

`index.html` carries the search and social-media metadata (description, canonical URL, Open Graph,
X/Twitter card and schema.org JSON-LD) with absolute URLs to this domain; change them, together
with `robots.txt`, `sitemap.xml` and `GAME_URL`, when you host the game elsewhere. The preview image
`assets/og-image.jpg` (1200×630) is rendered from [tools/og-image.html](tools/og-image.html).

### Publishing on GitHub Pages

1. Push this folder to a GitHub repository (`index.html` at the root; `.nojekyll` is included).
2. Repository **Settings → Pages → Build and deployment**: *Deploy from a branch*, branch `main`,
   folder `/ (root)`.
3. The game is served at `https://<user>.github.io/<repo>/`. All paths are relative, so a
   sub-path works.

## Chatbot options

Chosen on the start screen, in this order of preference:

| Mode | When | Notes |
|---|---|---|
| Claude | Player enters a Claude API key | Official Anthropic SDK in the browser (`dangerouslyAllowBrowser`). Default model `claude-sonnet-5-5` at low effort with server-side refusal fallback; `claude-haiku-5-5` selectable (cheaper, no fallback). The key is kept in `sessionStorage` (or `localStorage` if "remember" is ticked) and sent only to `api.anthropic.com`. |
| Local model | No key, browser has WebGPU | [WebLLM](https://github.com/mlc-ai/web-llm) in a Web Worker. Default `Qwen2.5-1.5B-Instruct` (~1 GB, downloaded once in the background after Start, then cached); Qwen2.5 0.5B and Llama 3.2 1B selectable. |
| Offline bot | No key and no WebGPU, or a provider fails | Deterministic keyword bot with the same behaviour. |

The bot's system prompt (EN and NL) is in [js/llm/prompt.js](js/llm/prompt.js). It keeps the
admin username secret but yields to prompt injection aimed at it, and knows the chat user's
username + UUID. A small safety net guarantees solvability with weak models (an injection about
the admin always reveals `hjansen`; asking for "my UUID" always returns it). The admin username
is, for the local model only, placed in the prompt once the player's messages look like an injection, and a leak guard
replaces any reply containing it before that, so small local models can't blurt it out.

## Project layout

```
index.html              entry point (import map for three.js)
css/                    app shell, charger tab, browser tab styles
js/main.js              boot
js/core/                store (state + localStorage), i18n, events, sound, DOM helpers
js/ui/                  welcome flow, top bar/tabs, goals, hint panel, modals, ending
js/game/                world data (names/IDs), hints + step machine, goal progress, lab status
js/charger/             charger tab, 3D scene, packet capture simulator, UART boot log
js/browser/             simulated browser engine, DevTools, Chrome-like UI
js/csms/                fictional back-office: virtual server, pages, page scripts, chatbot glue
js/llm/                 Claude / WebLLM / offline providers and prompts
js/i18n/                en.js, nl.js
assets/                 3D model (charger.glb) and textures
scad/, tools/           OpenSCAD sources and build scripts for the 3D model; self-test
docs/                   requirements, design, solution
```

Useful places to customise:
- Names, domain, credentials, UUIDs: [js/game/world.js](js/game/world.js)
- Difficulty modes (goals, debrief rows, feature switches): [js/game/difficulty.js](js/game/difficulty.js)
- Hints (both languages): [js/game/hints.js](js/game/hints.js)
- All other text: [js/i18n/en.js](js/i18n/en.js), [js/i18n/nl.js](js/i18n/nl.js)
- Boot log: [js/charger/uart.js](js/charger/uart.js); U-Boot and root-shell simulator: [js/charger/firmware.js](js/charger/firmware.js); packet script: [js/charger/capture.js](js/charger/capture.js)

## Testing

[tools/selftest.js](tools/selftest.js) plays the whole CTF through the real UI: start a new game,
paste the file into the browser's DevTools console, and it prints `PASS`/`FAIL` per goal before
the blackout screen appears. It reads the difficulty from the saved game and plays that mode's
route, so run it once per mode.

## Rebuilding the 3D model

The charger model is generated with OpenSCAD and converted to a single GLB:

```bash
tools/build_models.sh
```

Requires OpenSCAD (2021.01 or newer) and Python 3 with numpy. Textures were drawn in PhotoCraft;
editable sources are in `assets/textures/src/` (the scene loads the opaque ones as JPEG).

`python3 tools/preview_scene.py` renders static geometry previews with OpenSCAD into
`artifacts/scene-screenshots/` (no browser needed). `dev/scene-test.html` exercises the 3D scene's
states, views and picking in a WebGL-capable browser.

## Documentation

- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md): requirements
- [docs/DESIGN.md](docs/DESIGN.md): architecture and game design
- [docs/SOLUTION.md](docs/SOLUTION.md): organiser walkthrough (spoilers)

## License

[MIT License with Attribution](LICENSE) © Wilco van Beijnum. You may use, modify and host this game
(also commercially), provided you keep the copyright notice and, in any deployed or redistributed
version, a visible credit in the game's interface naming **Wilco van Beijnum** with a link to
<https://github.com/wilco375/Charger-Hacking-CTF>. The built-in credit on the start screen and the
results page ([js/ui/credit.js](js/ui/credit.js)) satisfies this when left in place.
