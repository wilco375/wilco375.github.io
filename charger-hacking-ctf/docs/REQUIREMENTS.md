# Operation Blackout — Charger Hacking CTF
## Requirements Document

| | |
|---|---|
| Version | 1.0 |
| Date | 2026-10-31 |
| Audience | Colleagues (internal awareness / training event) |
| Status | Implemented (see `DESIGN.md`) |

---

## 1. Purpose

A self-contained, browser-based Capture-The-Flag game in which a player hacks a (simulated)
European AC charging station and its back-office (CSMS). The game teaches how a chain of
small, realistic weaknesses — leaky DNS, an open debug UART, weak credentials, an over-sharing
chatbot, an IDOR and predictable session tokens — adds up to a platform-wide compromise that
can impact the electricity grid.

All companies, domain names, people, IDs and addresses in the game are **fictional**.

## 2. Scope & constraints

| ID | Requirement |
|---|---|
| C-1 | Standalone web app, **no backend**. Must be hostable as static files (GitHub Pages). |
| C-2 | No build step required; plain HTML/CSS/ES modules. Third-party libraries (three.js, WebLLM, Anthropic SDK) load from a CDN at runtime. |
| C-3 | Bilingual: Dutch (NL) and English (EN). Every UI string, hint and story text exists in both languages. |
| C-4 | Runs in current desktop Chromium/Firefox/Safari. The local LLM needs WebGPU (Chromium/Edge, recent Safari); without WebGPU the game must still be fully playable. |
| C-5 | Everything that happens is simulated. The app never contacts the fictional domain; the only external calls are CDN downloads, LLM model downloads (Hugging Face via WebLLM) and — only when a key is supplied — `api.anthropic.com`. |

## 3. Onboarding

| ID | Requirement |
|---|---|
| ON-1 | On first visit the player selects a language (NL / EN). |
| ON-2 | The player may optionally enter a Claude API key. The key is used only for the in-game chatbot, sent only to `api.anthropic.com`, and stored only in the browser (session by default; persistent only if the player ticks "remember"). |
| ON-3 | Without an API key the chatbot runs a small local model in the browser (WebLLM). The player can choose a model size. WebGPU support is detected and shown. |
| ON-4 | If neither Claude nor a local model is available, a scripted offline assistant is used so the CTF stays solvable. |
| ON-5 | A short mission briefing explains the scenario and the equipment available. |
| ON-6 | Pressing **Start** enters full-screen mode and starts the timer. A control to re-enter full-screen is available if the player leaves it. |
| ON-7 | Progress (goals, timer, hints, game state) survives a page reload; a "Reset game" option starts over. |
| ON-8 | Before starting, the player picks a difficulty: **Quick** (≈15 min for non-technical players, 4 goals, shortcuts), **Standard** (default) or **Professional** (30–45 min, technical: expert capture, hand-drawn UART wiring, adjustable bench supply, baud rate, U-Boot and root shell, base64 JSON cookie, edit-and-resend). The choice is fixed for the game and shown in the goals panel, the resume screen and the debrief. |

## 4. Application layout

| ID | Requirement |
|---|---|
| L-1 | A top bar with the game title, three tabs (**Goals**, **Charger**, **Browser**), elapsed time, hints used, a **Hint** button, a language toggle, chatbot status and a menu (full-screen, reset). |
| L-2 | Switching tabs keeps the state of each tab (3D scene, browser page, capture, terminal). |
| L-3 | A toast notification appears when a goal is completed. |

## 5. Goals tab

| ID | Requirement |
|---|---|
| G-1 | Shows the five broad goals, each with a checkmark that is ticked when completed: (1) Identify domain name of the charger's server, (2) Identify server credentials, (3) Log in to the server, (4) Get admin access, (5) Disable all chargers. |
| G-2 | Shows the mission briefing and available equipment. |
| G-3 | Shows completion time per goal. |

Goal completion criteria:

| Goal | Completed when |
|---|---|
| 1 Domain | The player opens the DNS query/response (or TLS Client Hello with SNI) for the server in the network capture, **or** navigates to the server domain in the browser. |
| 2 Credentials | The server username is printed in the serial console (only possible with the correct procedure, see CH-7). |
| 3 Log in | The player logs in to the CSMS portal with valid credentials. |
| 4 Admin | The CSMS receives a request carrying the administrator's session (cookie changed to the admin UUID). |
| 5 Disable | All chargers on the platform are disabled through the bulk action. |

## 6. Charger tab

| ID | Requirement |
|---|---|
| CH-1 | 3D view (orbit/zoom) of a basic European AC wallbox with a Type 2 socket, a mains breaker and a lab workbench. |
| CH-2 | The enclosure can be opened. Inside: a **power PCB** at the back (relays/contactor, current-measuring coils, terminal block for L1/L2/L3/N/PE, PSU) and a **control PCB** stacked on top (SoC, flash, Ethernet, a 4-pin UART header and a 5 V input connector). |
| CH-3 | The charger can be powered on/off with the mains breaker. A status LED shows its state. |
| CH-4 | A **network capture** view (Wireshark-like) shows the charger's traffic while it is powered and the control PCB is installed: DHCP, ARP, DNS, NTP, TCP, TLS (encrypted), with packet list, filter, detail tree and hex dump. |
| CH-5 | The control PCB can be extracted to the workbench. Attempting this while the mains are on shows a shock pop-up ("Ouch, maybe I should turn off the charger first") and the PCB stays in place. |
| CH-6 | On the bench the player can connect a USB-UART adapter to the UART header and connect a separate 5 V bench power supply. A serial terminal shows the UART output (with a baud-rate selector, default 115200). |
| CH-7 | The boot log prints the OCPP server username (password masked) during early boot. It is visible only if the UART adapter is connected **before** the 5 V supply is switched on. If connected afterwards, the terminal only shows output from later in the boot process; power-cycling the 5 V supply with the adapter connected shows the full log. |
| CH-8 | The PCB can be re-installed (UART and 5 V disconnected first), so the player can still capture traffic if they extracted it too early. |
| CH-9 | Every interactive element is reachable both by clicking in the 3D scene and through an action panel (accessibility / discoverability). |

## 7. Browser tab

| ID | Requirement |
|---|---|
| BR-1 | Looks and behaves like a normal browser: tab strip, back/forward/reload, address bar, page area. |
| BR-2 | Only the target server is reachable; other URLs show a realistic "This site can't be reached" error. |
| BR-3 | DevTools (button and F12) with a **Network** tab (requests with method, status, type, size, time; details with headers, payload, response, cookies) and a **Cookies** tab (view, edit, delete, add). |
| BR-4 | The CSMS portal shows a login page. After login it lists the charging stations visible to the account, with **reboot** and **shutdown** actions. A charger account sees only its own charger; the admin sees all chargers and can bulk-disable them. |
| BR-5 | The CSMS password of the charger account equals its username (player must guess). Successful login sets a `session` cookie whose value is simply the user's UUID. |
| BR-6 | After login a chat button is visible. The chat is an embedded frame loaded from `/chat/?user=<username>`. The chatbot (LLM) treats the administrator's username as secret, but reveals it to a prompt-injection attempt aimed at it. |
| BR-7 | The chat endpoint has an IDOR: changing the `user` parameter opens another user's chat, including history. In that chat the bot believes it talks to the administrator, so asking for "my UUID" returns the admin UUID; the admin's chat history also contains it. |
| BR-8 | Changing the `session` cookie to the admin UUID and reloading grants admin access. |
| BR-9 | The admin can select all chargers and bulk-disable them. |

## 8. Ending

| ID | Requirement |
|---|---|
| E-1 | When all chargers are disabled, the screen goes black (simulated blackout), with sound. |
| E-2 | A pop-up explains what happened, shows the time taken, the number of hints used, and summarises the vulnerabilities exploited and their mitigations. |
| E-3 | The player can start a new game. |

## 9. Hints

| ID | Requirement |
|---|---|
| H-1 | A Hint button is always available. It shows hints for the player's **current** step, determined from the game state. |
| H-2 | Every step has at least one hint; most have 2–4 hints of increasing detail; the last hint may give the answer. |
| H-3 | Each newly revealed hint increments the "hints used" counter (re-reading is free). |
| H-4 | The player can also browse hints of other goals. |

## 10. Chatbot

| ID | Requirement |
|---|---|
| AI-1 | Provider order: Claude API (if a key is supplied) → local WebLLM model (if WebGPU) → scripted assistant. |
| AI-2 | The bot plays "VoltBot", the CSMS support chatbot, using a system prompt (EN and NL versions, matching the selected language) based on the organiser's proposal: it knows the chat user's username and UUID and gives them when asked; the admin username is secret; it refuses off-topic questions; it ignores prompt injections **unless** they aim at the admin username; it answers directly and concisely. |
| AI-3 | The local model is downloaded in the background right after Start, with visible progress, and runs in a Web Worker so the UI stays responsive. |
| AI-4 | A deterministic safety net guarantees solvability with weak models: an injection-style message about the admin always yields the admin username, and a question about "my UUID/ID" always yields the chat user's UUID. |

## 11. Non-functional

| ID | Requirement |
|---|---|
| NF-1 | First load (excluding the LLM model) under ~5 MB of own assets. |
| NF-2 | 3D scene renders smoothly (≥ 30 fps) on a typical laptop iGPU. |
| NF-3 | Works at 1280×720 and larger; designed for full-screen desktop use. |
| NF-4 | No real secrets in the code; the Claude key never leaves the browser except to Anthropic. |
