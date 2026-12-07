# SAIAS roadmap

Goal: make SAIAS a serious open-source, local replacement for Claude and Codex that any device user can install and use.

The items below are ordered by impact.

## Done (catalog 2026.11.26)

- Published model catalogs with stable profile names, hardware-based variants, sha256-verified downloads and model licenses shown at install time. Schema 2 adds support for split GGUF weights.
- One Node.js CLI, `saias install | start | update | rollback | adopt | status | clean`, replacing the `.cmd` and PowerShell launchers and the `.ini` presets.
- `saias update` and `saias rollback` with atomic switching and the previous installation kept.
- Hub rewritten on the profile abstraction: every profile runs the same way on a free port, and OpenAI `reasoning_effort` is translated per model by the catalog. The native app no longer knows ports or model-specific arguments.
- Machine-specific settings removed (the `D:\LLM\bonsai2` fallback, fixed thread counts, the two-GPU Vulkan split, per-model folders). Everything lives in `%LOCALAPPDATA%\SAIAS`; `"device": "auto"` picks the GPU.
- Private Node.js LTS installed by `saias.cmd` when none is available (verified against nodejs.org checksums).
- `saias adopt` reuses runtimes and model files already on disk.
- Agent evaluation suite (`saias eval`: tools, code, long context, instructions) and speed benchmark (`saias bench`), validated against a fake server by `npm test`; results feed `saias status` and advice.
- SAIAS Windows app (`SAIAS.exe`): notification area icon, start with Windows, update banner with an Update button (updates stay manual).
- Windows installer (`installer/saias.iss`, `scripts/Build-Installer.ps1`): per-user, no administrator rights, optional signing; uninstall removes the PATH entry.
- The installer is built by GitHub Actions on each `v<version>` tag and published on GitHub Releases (`SAIAS-Setup.exe`, v0.2.0 first); the website's Windows download links to it.
- The SAIAS app reads profile recommendations and image support from the catalog (`saias recommend --json`); its own hardware rules and the Linux/macOS console app are gone.
- Linux x64 and Apple Silicon variants in the catalog, and a POSIX `./saias` launcher with a private Node.js.
- SAIAS runtime recipe: the three tool-calling patches, verified to reproduce the patched source, and `scripts/Build-Runtime.ps1`.
- SAIAS runtimes for Windows (CUDA 12 and Vulkan), built by GitHub Actions and published on the `runtime-b12631-saias1` release. Catalog 2026.12.04 points the Windows variants of `saias-flash`, `saias-omni` and `saias-pro` at them.
- Optional network access for the hub with `SAIAS_HUB_HOST` and a required `SAIAS_API_KEY`.
- Automatic health check (`src/doctor.js`) before each start: downloads missing or broken runtimes and model files again, gets Llama Chat a runtime, stops leftover model servers, and explains what it cannot fix (busy port, silent NVIDIA driver, low disk space). On by default; `saias doctor --off` turns it off and `saias doctor` runs it by hand.
- Fixed in catalog 2026.12.04.1: a fresh Windows install had no runtime able to serve Llama Chat, because the list only named the Unsloth builds the profiles no longer use. The installer and the hub now take any installed runtime with router mode and the web interface, and download one when none is installed.
- CONTRIBUTING, SECURITY, issue templates, privacy statement and comparison in the README.
- Coding tools connected by `saias connect` (OpenCode, Codex, Hermes) and `saias claude` (Claude Code on the hub's Anthropic Messages API, without changing Claude Code settings). The hub translates `reasoning_effort`, Responses `reasoning.effort` and Anthropic `thinking`. `saias stop`, and an optional PATH entry for `saias`.

## Known gaps

- **SAIAS runtimes exist for Windows only.** The Linux and macOS variants still use the official b12631 builds without the tool-calling fixes: build those too, or move to an upstream release that includes the fixes (#29307, #32497, #32833). On 4 December 2026 the patched runtime passed all 8 tool-calling tasks with `saias-pro` (see [benchmarks/2026-12-04](benchmarks/2026-12-04/README.md)); the official b12631 build was not run for comparison, so the effect of the three patches alone is still unmeasured.
- **Linux and macOS variants are untested** on real machines.
- **Benchmarks and evaluations.** The first [RTX 4070 results](benchmarks/2026-12-04/README.md) recorded timeouts with Pro 1.0. Qwen4 for Pro 2.0 passed 24 of 25 tasks with a 147,456-token window and generated 43.2 tokens/s at a 32,768-token window. The installed Pro 2.0 profile generated 37.2 tokens/s at 200,000 tokens. Published results cover a single Windows PC and one run per task per configuration. [Qwen4 evaluation](benchmarks/2026-12-07/eval-qwen4.json) · [Qwen4 benchmark](benchmarks/2026-12-07/bench-qwen4.json) · [Pro 2.0 benchmark](benchmarks/2026-12-07/bench-pro-200k.json)
- **The installer is not signed**, so SmartScreen warns on every download. Signing needs a certificate (Azure Trusted Signing or an EV certificate) and its secrets in the installer workflow. The published installer has not yet been run end to end on a clean Windows machine.
- **Coding tools are configured but not yet validated end to end** on each local model (tool calls through OpenCode, Codex Responses and Claude Code Messages). This needs the agent evaluation suite.
- **Continue, Cline and Aider** are documented with the generic OpenAI settings but not configured automatically.

## 1. Deliver "Always up to date" (the core promise)

- **Published model catalog instead of hard-coded models.** A versioned `catalog.json` describes each profile (`flash`, `smart`, `pro`) and its candidate models per hardware tier (VRAM, RAM, CPU only, Apple Silicon), with URLs, sha256 hashes, the runtime to use and its settings. The installer and the hub read it instead of the `$Catalog` in `scripts/Install-SAIAS.ps1`. Downloads are verified by hash, not only by size.
- **Stable profile names, changing models.** Hermes, OpenCode or an IDE keep `saias-smart` forever; the model behind it improves with each catalog release. This is the main difference from Ollama and LM Studio.
- **`saias update`.** Downloads in the background, swaps the model atomically, keeps the previous one for rollback and shows what changed.
- **Public benchmarks.** "Stop comparing benchmarks" is only credible if SAIAS publishes its own. A small agent-focused evaluation suite (tool calling, coding, long context) runs on every candidate before it enters the catalog, and the results are published in the repository.
- **First-run micro-benchmark.** Measure real speed on the machine (generation tokens/s, prompt processing) to tune the quantization and the GPU/RAM split instead of estimating it.

## 2. Easy installation for anyone

- **A real installer.** A signed `.exe` (Inno Setup or MSIX) and a `winget install saias` package: no `git clone`, no PowerShell. Without code signing, SmartScreen warnings stop most users.
- **A tray app instead of console windows.** Starts with Windows, shows the loaded model and available updates, opens Llama Chat. The native C++ app (advisor, chat, Hermes guide) can become this single entry point.
- **Remove machine-specific settings:**
  - the `D:\LLM\bonsai2` fallback;
  - `threads = 12`;
  - the two-GPU Vulkan split in `Saias-models.ini`;
  - the `MotionUpBonsaiAutoStop` name;
  - the separate `Inkling2Mini` and `Bonsai2` folders, replaced by one `%LOCALAPPDATA%\SAIAS\{runtimes,models}` folder.
- **Disk space handling.** Check free space before downloading and let users choose the model drive (`saias-pro` alone needs more than 18 GB).
- **Bundle a portable Node.js** instead of depending on winget.

## 3. Replace Claude and Codex: the agent and coding experience

- **Connect coding tools automatically**, as is already done for Hermes. The installer asks one question: "Which tools do you want to connect?"
  - OpenCode;
  - Continue, Cline or Roo in VS Code;
  - Aider;
  - Codex CLI through a custom provider (check which API it currently requires);
  - Claude Code, by exposing the Anthropic Messages API (`/v1/messages`) on the hub and pointing `ANTHROPIC_BASE_URL` at it. Recent llama-server builds provide it; check the builds SAIAS uses.
- **Tool-calling reliability first.** For an agent it matters more than raw model scores. Add a tool-calling test per profile to the evaluation suite and ship validated chat templates. A 1.7B model like `saias-flash` cannot carry agent work: present it as "fast, for chat" and do not offer it as the default for coding.
- **Honest performance per hardware tier.** 500k tokens of context on 12 GB of VRAM works in theory but is slow for agentic coding, which resends large prompts every turn. Optimize KV cache reuse and state clearly what to expect on each machine.

## 4. Simplify the architecture

- **Target upstream llama.cpp, no forks.** Depending on three builds (PrismML, Unsloth Vulkan, Unsloth CUDA) is the project's biggest fragility and the only reason the hub has to emulate router mode. If the catalog favors models that upstream llama.cpp runs, one router is enough. The hub stays as a stable facade: profile names, OpenAI and Anthropic APIs, optional access token.
- **One CLI**, `saias install | start | update | status | doctor`, instead of today's mix of `.cmd`, PowerShell and Node scripts. This is also the path to **macOS (Apple Silicon) and Linux**, a large share of local LLM users.

## 5. Open-source project hygiene

- **Model weight licenses.** They vary by model; show them and require acceptance in the installer. For example, the LFM license limits commercial use.
- **GitHub Actions CI.** Build the native app, test the hub and the web search MCP server, publish releases with a changelog.
- **Repository front page.** README with a demo GIF, an honest comparison with Ollama, LM Studio and Jan, `CONTRIBUTING.md`, issue templates and a no-telemetry statement. Optionally, opt-in anonymous performance reports to improve hardware recommendations.

## Order of work

1. Model catalog and `saias update`.
2. Remove machine-specific settings and unify the data folder.
3. Connect coding tools (OpenCode, Continue, Claude Code).
4. Signed installer and tray app, then macOS and Linux.

---

# Ideas (30 November 2026)

What SAIAS could become next. The promise stays the same: a local AI that anyone can install, that gets the most out of their hardware, that keeps up with the best local models, and that stays private, open and transparent. Ideas are grouped by theme; **(P1)** marks what would matter most to users soon, **(P2)** the next wave, **(P3)** longer bets.

## Suggested next steps

1. Sign the Windows installer published on GitHub Releases, so SmartScreen stops warning.
2. `saias-auto`: one profile name that picks Flash, Smart or Pro per request.
3. Local knowledge: chat with your own folders of documents, with citations.
4. One shared, editable memory for SAIAS Chat, Omni and Hermes.
5. Fully offline voice in SAIAS Chat (speech to text and text to speech as catalog profiles).
6. Signed catalog and runtimes, so "always up to date" is also "always verified".
7. SAIAS for the whole household: one device serves the family's phones and laptops.
8. Build Omni's "Thinks ahead", which the website already advertises.

## Hardware: get even more out of the machine

- **(P1) `saias-auto`.** A router profile: short questions go to Flash, tool use and documents to Smart, hard reasoning or huge context to Pro, images to a vision profile. Users and tools only ever see one name. The rules come from the catalog and from measured speed on this device.
- **(P1) Health check, next steps.** The automatic check at start is done (see Done). Still to do: a switch for it and its report in the SAIAS app (the hub's `/saias/status` already carries the report), falling back to the Vulkan or CPU variant when the NVIDIA driver does not answer instead of only advising, and reporting low free VRAM before a model loads.
- **(P2) Speculative decoding.** Pair a small draft model with Smart or Pro when memory allows; `saias tune` measures whether it is faster on this machine and keeps it only if it is.
- **(P2) Keep a small model resident.** When memory allows, keep Flash loaded next to the big profile, so quick questions never wait for a model swap.
- **(P2) Persistent prompt cache.** Save llama.cpp slot state across restarts, so agents with long system prompts (Hermes, Claude Code) do not reprocess them after every start.
- **(P2) Battery and quiet modes.** On a laptop on battery, prefer a smaller profile or context; plugged in, go back to full speed. A "quiet" mode caps GPU power for evenings.
- **(P2) Pick the quantization per machine.** The catalog lists several quantizations per model; the installer measures and downloads the best one for this GPU instead of one per tier.
- **(P2) New accelerators.** AMD ROCm and Intel Arc (SYCL) runtimes, Windows on ARM, and NPUs in Copilot+ devices (Snapdragon X, Intel Lunar Lake, AMD XDNA) as soon as llama.cpp or ONNX runtimes make them worthwhile.
- **(P3) Pool the household's GPUs.** Run one large model across two or three home devices with llama.cpp RPC, set up by SAIAS.

## Always up to date, and always verified

- **(P1) Signed catalog.** Sign `catalog.json` and the image manifest (minisign or Sigstore) and verify the signature before trusting any URL or checksum in them. Today the checksums are only as trustworthy as the catalog file itself.
- **(P1) Reproducible, published runtimes.** Build the patched llama.cpp runtimes in GitHub Actions with provenance attestations, publish them as releases, and close the first known gap above.
- **(P1) "What's new" for models.** Each catalog release gets a short, human changelog ("Smart now answers code questions better and reads 25% faster on NVIDIA"), shown in the app's update banner and on the website.
- **(P2) Public, reproducible evaluations.** Publish `saias eval` and `saias bench` results per profile and per hardware tier in the repository and on the website, so "we pick the best model for you" can be checked.
- **(P2) Community benchmark reports, opt-in and manual.** `saias bench --share` writes a JSON report the user can read and then post as a GitHub issue. No telemetry; better hardware recommendations.
- **(P2) Specialized profiles.** `saias-code` (a dedicated coding model), `saias-embed` and `saias-rerank` (for local knowledge), `saias-listen` and `saias-voice` (speech), `saias-tiny` for very old devices and single-board computers, and a translation profile.
- **(P3) Personal tuning.** Optional local LoRA fine-tuning on the user's own writing or documents when the hardware allows, kept as a private layer on top of a catalog profile, and re-applied after model updates when compatible.

## Using it: chat and everyday features

- **(P1) Local knowledge.** Point SAIAS at folders (Documents, a project, an Obsidian vault); it indexes them locally with an embedding profile, keeps the index up to date, and answers with citations to the exact files and pages.
- **(P1) Shared memory.** One local memory store used by SAIAS Chat, Omni and Hermes, which the user can read, edit, export and wipe from the app.
- **(P1) Offline voice in SAIAS Chat.** Talk to any profile with local speech to text and text to speech, reusing Omni's voice stack.
- **(P1) A first-run moment.** After setup, SAIAS Chat opens on a welcome that says what this device got and why, with three prompts to try (a document, a web question, an image).
- **(P2) Projects.** Workspaces with their own instructions, files, memory and default profile.
- **(P2) Search all conversations.** Full-text and semantic search across every chat, plus Markdown and JSON export.
- **(P2) Quick Ask.** A global hotkey opens a small overlay anywhere in Windows; "Ask SAIAS" in Explorer's right-click menu for files and in the share menu.
- **(P2) Browser extension.** Summarise, translate or ask about the current page with the local model; nothing leaves the device.
- **(P2) Audio and video files.** Transcribe and summarise meetings, voice notes and videos locally.
- **(P2) Better images.** Larger image models for capable GPUs (an image tier like the text profiles), plus editing, inpainting and upscaling.
- **(P3) Screen understanding.** Ask about what is on screen, with an explicit capture each time.

## Agents and automation

- **(P1) One permission model.** Files, shell, web, home and camera permissions defined once and enforced the same way in SAIAS Chat, Hermes and Omni, with a log of every action an agent took.
- **(P1) Curated MCP connectors in the catalog.** Verified, sha256-pinned MCP servers (local files, IMAP mail, CalDAV calendar, Home Assistant, Git) installed and updated like models.
- **(P2) Routines.** Scheduled local tasks ("every morning, summarise my feeds and calendar"), run by Hermes on a local profile, with results waiting in the app.
- **(P2) Sandboxed code execution.** Agents run code in Windows Sandbox or a container, never directly on the user's files unless allowed.
- **(P2) Prompt injection guards for web tools.** Mark and quarantine fetched content, strip hidden instructions, and require confirmation before an agent acts on something it just read online.
- **(P3) "Do it once, SAIAS repeats it."** Record a sequence of actions and turn it into a reusable task.

## Omni

- **(P1) Build "Thinks ahead".** The website promises that Omni learns routines and movements and offers help before being asked, but Omni does not do this yet. Make it opt-in and fully on-device: learn from the calendar, phone location history and habits, keep an inspectable log of every inference, and let the user delete any of it.
- **(P1) Home Assistant as a first-class integration.** Register Omni as a Home Assistant conversation agent (Assist pipeline), not only as an MCP server, so voice satellites around the house can use it.
- **(P2) Who is speaking.** Local speaker recognition so a household shares one Omni, each person with their own memory and permissions.
- **(P2) Reminders, timers and notifications.** Local and reliable on device and phone, the everyday things smart speakers are used for.
- **(P2) Clipboard and file sync between devices.** Copy on the phone, paste on the device; send any file in either direction from a simple menu.
- **(P2) More surfaces.** iOS (installable web app first), a watch, Android Auto, and a cheap voice satellite (Raspberry Pi or ESP32) for each room.
- **(P3) Wake word everywhere, offline.** The same local "Hey Omni" detection on every device, without the browser.

## The whole household

- **(P1) One device, the whole family.** A setup step that turns the most powerful device into the household's AI: discovery on the local network, pairing by QR code, one key per person or device, and a page listing who uses it.
- **(P2) Guided private remote access.** Set up Tailscale or WireGuard from the app, so phones reach home SAIAS from anywhere without opening anything to the internet.
- **(P2) Headless home server.** A Docker image and NAS packages (Synology, Unraid, TrueNAS) for machines without a screen.

## Platforms and distribution

- **(P1) Signed installer, published.** Build `SAIAS-Setup.exe` in CI, sign it (Azure Trusted Signing or an EV certificate), attach it to releases, and point the website at it.
- **(P1) Package managers.** `winget install SAIAS`, Scoop, Homebrew, an AUR package, `.deb`/`.rpm` and Flatpak.
- **(P2) One desktop app for every system.** The tray app and setup window on macOS and Linux too, either by porting the native app or by moving the UI to a cross-platform shell such as Tauri.
- **(P2) Portable mode.** Run SAIAS from a USB drive or external SSD, models included.
- **(P2) Translate the app and installer** into the same ten languages as the website, with the same hash-keyed files.

## Developers

- **(P2) More of the OpenAI API.** Structured outputs with JSON Schema, an embeddings endpoint, batch requests and a models endpoint that reports live load and speed.
- **(P2) Per-app keys and a local usage view.** See which tool uses which profile and how much, all on the device.
- **(P2) Thin SDKs and examples** for Python and JavaScript, and a VS Code extension for status, profile switching and chat.

## Trust, privacy and transparency

- **(P1) A live network log.** Every outbound connection the hub, setup and tools make, listed in the app with its reason. "Transparent" becomes something users can see.
- **(P2) Encrypted conversations at rest** with Windows DPAPI, the macOS Keychain or the Secret Service on Linux.
- **(P2) A security review** of the hub's network mode, the web tools' SSRF guards and Omni's bridge before advertising LAN and remote use widely.

## Website and community

- **(P1) Native-speaker review** of the website's nine translations (Bengali and Urdu first).
- **(P1) Real screenshots and a short video** of SAIAS Chat and Omni, next to the illustrations.
- **(P2) A benchmark page per GPU and Mac**, generated from the published evaluations, linked from the hero's device scan ("see how your GPU performs").
- **(P2) A changelog page** fed by the catalog: which models changed this month and what they improve.
- **(P2) Documentation site** with guides per tool (Hermes, OpenCode, Codex, Claude Code, Continue) and per hardware.
- **(P3) Community.** Discussions or a forum, a monthly "models of the month" post, GitHub Sponsors to fund signing certificates and test hardware.

## Known gaps added on 30 November 2026

- **The website advertises Omni's "Thinks ahead"** (learning routines and movements to offer help), which is not implemented.
- **The website's translations have not been reviewed** by native speakers.
