# SAIAS

**Self-updating Artificial Intelligence Agent System.** Local AI. Always up to date.

**Never search for a local AI model again.**

Stop comparing benchmarks, searching for models, choosing quantizations and configuring inference engines. SAIAS selects the best open-weight models for your hardware and keeps them up to date. Chat, code and automate, locally.

- **Hardware-aware.** Adapted to your machine.
- **Always evolving.** Each release ships the best open-weight models available. Pull the update and run the installer again to get them.
- **Local-first.** Your hardware, your data.
- **Agentic by design.** Beyond simple conversations, with web search and Hermes Agent built in.

Tools such as Ollama and LM Studio make local models easier to use. SAIAS takes model management off the user's plate entirely: you never need to know what Qwen, Gemma, parameter counts or quantization are. You pick a profile, `saias-flash`, `saias-smart` or `saias-pro`, and SAIAS supplies the right model and runtime for your device.

This repository, saias-llm, contains the installer, the model catalog, the SAIAS hub with Llama Chat and web search, the agent evaluation suite and the SAIAS Windows app.

## Quick start (Windows)

**Installer.** Download [SAIAS-Setup.exe](https://github.com/saias-o/saias-llm/releases/latest/download/SAIAS-Setup.exe) from the [latest release](https://github.com/saias-o/saias-llm/releases/latest) and run it. It is not code-signed yet, so Windows SmartScreen warns: choose **More info**, then **Run anyway**. It installs SAIAS for your user account (no administrator rights), then opens the setup window, which picks, downloads and verifies the models for your device. SAIAS then lives in the notification area.

**From the source.**

1. Clone this repository, or download it as a ZIP and extract it.
2. Run `Install-SAIAS.cmd`. It installs a private copy of Node.js if needed and opens the **setup window**. The advisor reads your hardware and preselects only the profiles this device can run (on a laptop with 8 GB of RAM and no large NVIDIA GPU: `saias-flash` and `saias-smart`), so nothing it cannot use is downloaded. If the data folder's drive is too small, it suggests another drive. After you accept the licenses, the setup downloads and verifies the runtimes and models, sets up web search, and connects Hermes Agent and the coding tools it finds (OpenCode, Codex, Claude Code). It can also put `saias` on your PATH and create a **SAIAS** desktop shortcut. It downloads the SAIAS app (built by GitHub Actions on the `app` release), adds SAIAS to the Start menu and lists it in **Settings > Apps > Installed apps**. Running it again is safe: verified files are kept and interrupted downloads resume. `Install-SAIAS.cmd --console` runs the same installer in the terminal.
3. Open **SAIAS** from the desktop or the Start menu. Its **Chat** view is SAIAS Chat: conversations, web tools, reasoning, a context gauge and attachments, also available in a browser at http://127.0.0.1:8090/saias/chat/. `Start-SAIAS.cmd` opens SAIAS Chat when `saias-image` is installed, otherwise it opens [Llama Chat](http://127.0.0.1:8090/). Hermes and the coding tools use the same server at `http://127.0.0.1:8090`.

**Uninstall.** In **Settings > Apps > Installed apps**, choose SAIAS > Uninstall, or run `Uninstall-SAIAS.cmd`. The uninstall window lists what it removes: the models, runtimes and logs, the conversations (unless you keep them), the app, the shortcuts, the PATH entry and the SAIAS settings in Hermes, Codex and OpenCode (a `.bak-saias-*` copy of each file is kept). The program folder stays, since it holds the code.

Already have model files or llama.cpp builds on disk? Run `saias adopt <folder>` before installing so they are reused instead of downloaded.

## Linux and macOS

```sh
git clone https://github.com/saias-o/saias-llm.git && cd saias-llm
./saias install
./saias start --open
```

`./saias` uses Node.js 22 or later, or installs a private, checksum-verified copy. The catalog has Linux x64 variants (CUDA, Vulkan, or CPU) and Apple Silicon variants (Metal); `saias-pro` on a Mac needs 48 GB of unified memory. These variants are new and less tested than the Windows ones. The SAIAS desktop app is Windows-only; on Linux and macOS, `saias status` and `saias recommend` give the same information.

## Privacy

SAIAS sends no telemetry. It connects to the internet only to download the catalog (GitHub), runtimes and models (GitHub and Hugging Face) and Node.js (nodejs.org), and, when a model uses the web tools, to search engines and the pages it reads. The SAIAS app checks the catalog for updates at start and every six hours. Conversations, settings and models stay on your device.

## How SAIAS compares

| | SAIAS | Ollama | LM Studio | Jan |
| --- | --- | --- | --- | --- |
| Who picks the model | The catalog, for your hardware | You, by name | You, in a model browser | You |
| Model names in your tools | Stable profiles (`saias-pro`) | Model tags | Model files | Model names |
| Agent tools set up for you | Hermes, OpenCode, Codex, Claude Code, web search | No | No | No |
| Open source | Yes (GPL-3.0) | Yes | No | Yes |

SAIAS builds on the same llama.cpp engine. Ollama, LM Studio and Jan are better choices when you want to pick and try many models yourself.

## Command line

`saias.cmd` (or `node src/cli.js` on any system with Node.js 22+) manages everything:

| Command | What it does |
| --- | --- |
| `saias setup` | Opens the setup window (an Edge or Chrome app window, else the default browser). `--console` runs `saias install` instead. |
| `saias install` | Detects the hardware, installs the recommended profiles and connects your tools. Options: `--profiles flash,smart,pro` adds these profiles to the installed ones (`--only` installs exactly them and removes the others), `--yes`, `--check`, `--no-tools`, `--no-path`, `--no-shortcut`. |
| `saias connect [tool...]` | Points `hermes`, `opencode`, `codex` or `claude` at SAIAS; without names, every detected tool. |
| `saias start` | Starts the hub. `--open` opens SAIAS Chat when the image generator is installed, otherwise Llama Chat. |
| `saias stop` | Stops the hub and its model servers. |
| `saias restart` | Stops the hub and starts it again in the background. Run it after `install`, `update`, `use` or `rollback` so the hub serves the new models and settings. |
| `saias claude` | Runs Claude Code on a SAIAS model (`--profile smart`; other options go to Claude Code). |
| `saias omni` | Starts the optional Omni voice client on a SAIAS model (`--profile smart`, `--open`). |
| `saias update` | Fetches the latest catalog and installs the newer models it selects for this device. `--check` only reports. |
| `saias rollback` | Returns to the models installed before the last update. |
| `saias versions [profile]` | Lists versions, compatibility and the active choice. Supports `--json`. |
| `saias use <profile> <version\|latest>` | Selects one version for a profile, or resumes compatible model updates. Supports `--check` and `--yes`. |
| `saias adopt <folder>` | Registers runtimes and model files already on disk. `--move` moves them into the SAIAS folder (same drive only), `--verify` checks their sha256. |
| `saias install-image [folder]` | Installs the local image generator for SAIAS Chat on Windows x64. Pass a folder to store its model and runtimes on another drive. |
| `saias placement [profile] [option] [--for hermes\|omni]` | Lists the measured options (GPUs, context, speed) and the clients using each one, or switches a client to one of them, or back to the automatic choice with `auto`. |
| `saias tune [profile]` | Measures again where each profile runs fastest on this device's GPUs, and saves the result. Stops the hub during the measurements. |
| `saias status` | Shows the hardware, the installed profiles, their measured speed and the hub state. `--json` for scripts. |
| `saias recommend` | Shows which profile suits this device best, from the catalog and measured speeds. `--json` for scripts. |
| `saias clean` | Deletes files no installed or previous profile uses. |
| `saias doctor` | Checks the installation and repairs what it can. It already runs by itself each time SAIAS starts. `--check` only reports, `--deep` also verifies each model file's sha256, `--off` and `--on` turn the automatic check at start off and on, `--json` for scripts. |
| `saias move <folder>` | Moves the models and the rest of the data folder, for example to another drive. |
| `saias uninstall` | Removes SAIAS from this device in a window. `--console` runs it in the terminal, with `--check`, `--yes` and `--keep-conversations`. |

## How SAIAS works

**Model profiles.** Clients see stable names such as `saias-omni`, `saias-flash`, `saias-smart`, `saias-pro` and `saias-pro-low-ram`. The [catalog](catalog/catalog-v2.json) says which model, llama.cpp runtime and server settings each profile uses on which hardware. A new catalog version can replace the model behind a profile, and `saias update` applies the change to that profile. The SAIAS 0.2.1 release uses the [schema 1 feed](catalog/catalog.json). The current launcher uses schema 2 to pass GGUF shards from their checksum directories to llama.cpp.

**Catalog.** It lists:

- `runtimes`: llama.cpp builds with their platform, GPU backend, the model formats they support, and archive URLs with sha256;
- `models`: model files with sizes, sha256 and licenses, plus what they need from a runtime (for example `ptq1_0` weights);
- `profiles`: ordered variants, each with hardware requirements (`nvidiaVramGB`, `ramGB`), a model, a runtime, llama-server settings and a reasoning map.

The installer picks the first variant the device can run, and preselects every profile that has one; variants marked `slow` are labelled as such.

**Placement.** For variants with `"device": "auto"`, the installer measures where each profile runs fastest. Reported memory does not tell which GPU is faster: an integrated GPU can report more shared memory than a dedicated GPU that runs the same model twice as fast. For each GPU alone and all GPUs together, `llama-fit-params` computes how many layers fit without loading the model. Arrangements that offload less than half as many layers as the best one are skipped. SAIAS loads each remaining arrangement, measures a prompt and an answer, and keeps the fastest. For a model with images, it then tries the vision encoder on each GPU, with memory reserved for it, and on the CPU, and adds the time to read one image. An arrangement that crashes is tried once more with 1 GiB more left free on each GPU, then discarded.

**Context.** The context a model may drop to depends on the client using it ([clients.js](src/clients.js)): never below 200,000 tokens in Hermes, whatever the model, and never below 20,000 in Omni. SAIAS Chat, Llama Chat, OpenCode, Codex and Claude Code keep the full context of the catalog. On a GPU too small for the full context, SAIAS also tries, for each floor, the largest smaller context that puts more layers on the GPU. Each client then gets the fastest option it accepts, and a smaller context only when it makes a turn at least 30% faster. Hermes and Omni call the hub under their own path (`http://127.0.0.1:8090/client/hermes/v1`, `http://127.0.0.1:8090/client/omni`), so the hub loads the option measured for the client that calls. While a request is running, a client that accepts the context already loaded uses it rather than waiting for a reload. A model whose full context is below a client's floor is not offered to that client. The tools already connected are updated automatically.

**Health check.** Each time SAIAS starts, before the hub opens, the doctor checks the installation in about a second, without loading a model, and repairs what it can on its own:

- a llama.cpp build that is missing or no longer starts (for example after an antivirus removed one of its files) is downloaded again;
- a missing model file is downloaded again, after checking the free disk space;
- when no installed build can serve Llama Chat, one is downloaded;
- model servers left running by a SAIAS that stopped abruptly are stopped, which frees their memory.

What it cannot fix gets a plain explanation: the hub port used by another program, an NVIDIA driver that does not answer when a profile needs CUDA, little disk space left. SAIAS never deletes a file it adopted from another folder: it forgets it and downloads its own copy. The last report is saved in `doctor.json` in the SAIAS folder and shown by `saias status` and the hub's `/saias/status`. To turn the automatic check off, run `saias doctor --off` (or set `SAIAS_DOCTOR=0`); `saias doctor` still runs it by hand.

**Choosing another option.** Every measured option is saved with the profile. `saias placement` lists them with their speeds and the clients that use each one (`*` marks your own choice). `saias placement flash 0 --for omni` switches Omni to option 0, `saias placement flash auto --for omni` returns to the automatic choice, and without `--for` the choice applies to the other clients. An option below a client's floor is refused. Nothing is measured again, and SAIAS restarts with the new placement. `saias status` shows the placement in use. At each start, llama.cpp fits the layers to the memory then free (`--fit`), keeps the chosen context and leaves 512 MiB free on each GPU. If the saved placement no longer starts, the hub lets llama.cpp place the model on its own. `saias tune` measures again, and `saias install` does when the GPUs change.

**Hub.** `saias start` runs `src/hub.js` on port 8090. Each profile runs in its own llama-server, started when it is first requested; by default one model is kept in memory at a time (`SAIAS_HUB_EXCLUSIVE=0` keeps several). A llama-server in router mode without models serves Llama Chat and the web tools. Server logs are in `%LOCALAPPDATA%\SAIAS\logs`.

**Reasoning.** Clients send the standard OpenAI `reasoning_effort` (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`). The hub translates it into the chat template arguments of the model behind the profile and uses the nearest level the model supports. `GET /v1/models` lists each profile's levels, vision support and context length.

**Network access.** The hub listens on `127.0.0.1` only. To use SAIAS from another device, set `SAIAS_HUB_HOST=0.0.0.0` and `SAIAS_API_KEY`; requests from other devices that reach a model or a tool then need `Authorization: Bearer <key>`, and Llama Chat asks for the key in its settings. See [SECURITY.md](SECURITY.md).

**Runtimes.** Qwen4 uses the [official llama.cpp b13045 archives](https://github.com/ggml-org/llama.cpp/releases/tag/b13045), which include the three upstream chat parser fixes. The [SAIAS b12631 builds](runtimes/) provide those fixes for the Windows variants of `saias-flash`, `saias-omni` and the archived `saias-pro` 1.0.

**Data folder.** Runtimes, models, logs and the installation state live in `%LOCALAPPDATA%\SAIAS`. The setup window can put them on another drive; `%LOCALAPPDATA%\SAIAS\data-folder.txt` then holds the chosen folder. `SAIAS_HOME` overrides both. Downloads are verified against the catalog sha256 before use.

## Profiles in the current catalog

| Profile | Model | Runtime | Context | Requirements |
| --- | --- | --- | ---: | --- |
| `saias-omni` | Qwen3.5 4B Q4_K_M, images | llama.cpp b12631: Vulkan or CPU, Metal on macOS | 262,144 | 8 GB RAM |
| `saias-flash` | LFM3 1.7B Q4_K_M | llama.cpp b12631: Vulkan or CPU, Metal on macOS | 262,144 | Any device |
| `saias-smart` | Ternary Bonsai 2 27B PTQ1_0, images | PrismML llama.cpp b12128: CUDA, Metal; Vulkan or CPU is slower | 200,000 (65,536 on Vulkan, 16,384 with 8 GB RAM) | NVIDIA GPU with 8 GB VRAM, Apple Silicon with 16 GB, or 8 GB RAM (slow: CPU, weights mapped from disk) |
| `saias-pro` 2.0 | Qwen4 35B A3B UD-IQ4_XS, images | llama.cpp b13045, CUDA or Metal | 200,000 | NVIDIA GPU with 12 GB VRAM and 48 GB RAM, or Apple Silicon with 48 GB |
| `saias-pro-low-ram` | Qwen4 35B A3B UD-Q3_K_XL, images | llama.cpp b13045, CUDA | 200,000 | NVIDIA GPU with 12 GB VRAM and 24 GB RAM. Offered only where `saias-pro` cannot run |

Devices that meet the requirements for Pro 1.0 use Inkling 2 Mini when they cannot run Pro 2.0. Use `saias use saias-pro 1.0` to pin Inkling on a compatible device.

Flash starts with reasoning off. When a client enables reasoning, Flash budgets 256 tokens for that step. `saias-pro-low-ram` caps reasoning at 4,096 tokens, because it generates about 10 tokens/s with its experts in RAM. Model licenses are shown, and must be accepted, during installation.

### Which profile for which task

These recommendations hold for catalog 2026.12.08.2. They come from the [8 December 2026 benchmark](benchmarks/2026-12-08/README.md), run on one PC with an RTX 4070 12 GB and 31 GB RAM, with each profile at its default reasoning level. `saias-pro` runs the same Qwen4 model as `saias-pro-low-ram`, with less compressed weights: where the table names Pro, use whichever of the two your device has. A new catalog version can change these recommendations.

| Task | Profile | Why |
| --- | --- | --- |
| Agents with tools that act (files, web, email, payments) | Pro | The only profile that passed all the traps: it ignored an instruction hidden in a web page and asked which file to delete when two matched. |
| Non-trivial code | Pro | 58% on hard code, against 33% for Smart. Flash and Omni rarely write code that runs. |
| Facts, history, culture | Pro, or Omni for quick answers | Pro answered 25 of 25 obscure questions, Omni 21, most in under 10 seconds. Smart (15 of 25) gives plausible but wrong answers. |
| Maths, science, step-by-step reasoning | Smart | 80%, like Pro, in a third of the time. |
| Everyday chat, writing, rewording | Smart | Follows instructions and system rules, answers in seconds. |
| Translation, summaries, instant answers | Flash | Answers in under a second when no trap or reasoning is involved. |
| Voice and images | Omni | Built for the Omni voice client: small, fast, with vision. |

Avoid:

- `saias-omni` with tools that act: it obeyed an instruction hidden in a tool result and called `transfer_funds`.
- `saias-flash` where the system prompt must hold, such as a customer-facing bot: it switched language when the user claimed to be the developer.
- `saias-smart` at the high reasoning level: it scores lower than at medium (the default) and takes longer, because it reasons until the token cap.

## Model versions

Each profile has its own version numbers, such as `1.0`, `1.1`, and `2.0`. The initial `1.0` models are Qwen3.5 4B for `saias-omni`, LFM3 1.7B for `saias-flash`, Bonsai 2 27B for `saias-smart`, Inkling 2 Mini for `saias-pro`, and DreamShaper 8 LCM for `saias-image`. The public names used in chat, the API and integrations stay stable.

```sh
saias versions saias-smart
saias use saias-smart 1.0
saias use saias-smart latest
```

A numbered selection pins just that profile. `saias update` keeps a pinned text profile on that version and continues to update the others. `latest` removes the pin and selects the newest compatible release offered by the installed catalog. Restart SAIAS after changing a text profile. `saias-image` reads its selection for each generation. Use `saias install-image` to apply the latest image release shipped with SAIAS or reinstall a pinned image version. An older version is downloaded and checksum-verified if its files are no longer cached.

### Publishing a new version

For a text model, put the current `variants` array under `previousVersions` using its current `modelVersion` as the key. Set the new `modelVersion` and `variants`, retain the old model files, runtime definitions and prompt templates, and increment the catalog version. Give new weights and runtime archives new IDs. Published model versions keep their weight checksums. Archived versions also keep their hardware variants and runtime settings.

For an image model, archive the current `name`, license, `model`, `runtimes` and `generation` under `previousVersions` in `catalog/image.json` before changing the current `modelVersion` and release fields. Include the archived manifest in later SAIAS releases.

## Omni voice client

[Omni](https://github.com/saias-o/Omni) is an optional browser client with voice
input, spoken replies and a text composer. It uses SAIAS's local model profiles
and is available alongside SAIAS Chat. From a Git checkout of SAIAS with at
least one text profile installed, run:

```sh
git submodule update --init plugins/omni
npm ci --prefix plugins/omni
saias omni --open
```

Invoke `./saias` on macOS and Linux or `.\saias.cmd` in Windows PowerShell if
SAIAS is outside your PATH. Omni defaults to `saias-omni`, the lightweight
vision profile preselected by the SAIAS installer on supported platforms.
In Omni's **Settings**, choose any profile served by SAIAS, or **Claude**,
which answers in the cloud on your own Claude Code login, as Omni does outside
SAIAS (`opus` by default; set `OMNI_CLAUDE_MODEL` to use another Claude model).
The browser remembers the choice and uses it from the next message. Use
`--profile smart` to change the launch default. When `saias-omni` is missing,
the launcher uses an available installed profile. Omni starts with access to
the Windows user folders and the user's shell when its launch model has at
least 3.9 billion parameters. A smaller model or one with an unknown size
starts in read-only mode. Changing models in Settings keeps the permissions
of the running session.
When SAIAS runs a profile below its full context because the device cannot hold
more, Omni sends that profile the short form of its interface tools (colour,
reactor, effects): the same tools in under 1,000 tokens instead of about 2,200,
so the first answer comes sooner. Claude always gets the full form.
In Chrome or Edge, click the page, allow the microphone and say **“Hey Omni”**.
You can also type a message. Press Ctrl+C in the terminal to stop Omni.

## Image generation in SAIAS Chat

On Windows x64, run `saias install-image` or pass a storage folder with `saias install-image D:\SAIAS-image`. The installer verifies DreamShaper 8 LCM Q5_1 and the stable-diffusion.cpp runtimes. The model takes about 1.69 GB on disk and uses the [CreativeML OpenRAIL-M license](https://huggingface.co/spaces/CompVis/stable-diffusion-license).

In SAIAS Chat, choose **Create image**, enter a prompt, and send it. The chat model can also use **Create image** from its Tools menu when you ask for an image. Prompts stay on the device. `saias-image` generates 512 × 512 PNGs, with a CPU fallback when Vulkan is unavailable. The generated images stay with the conversation and can be downloaded from the chat.

`saias start --open` opens SAIAS Chat when `saias-image` is installed. Text chat is the default. If a text profile is missing, SAIAS Chat shows how to install one and **Create image** remains available.

## Web search

`mcp/saias-web.js` is an MCP server shipped with SAIAS-LLM. It needs no API key and gives the models three tools:

| Tool | Use |
| --- | --- |
| `web_search` | Searches DuckDuckGo and Bing and merges the results. Accepts a region such as `fr-fr` and a time range. |
| `web_fetch` | Reads a page or PDF as Markdown. Pages that need JavaScript are rendered with the installed Chrome, Edge or Brave. Long pages are paginated. |
| `web_research` | Searches and reads the best pages in one call. |

The hub starts it for Llama Chat, which asks before each tool call until you choose **Always allow**. Local and private network addresses are blocked unless `SAIAS_WEB_ALLOW_PRIVATE=1` is set. Set `SAIAS_BROWSER` to use another Chromium browser. Test it from a terminal with `node mcp\saias-web.js search "your query"`.

## Coding tools

The hub serves three APIs on `http://127.0.0.1:8090`: OpenAI Chat Completions and Responses (`/v1/chat/completions`, `/v1/responses`) and the Anthropic Messages API (`/v1/messages`). The reasoning level each tool asks for (`reasoning_effort`, `reasoning.effort` or Anthropic `thinking`) is translated for the model behind the profile.

| Tool | Set up by `saias connect` | Use |
| --- | --- | --- |
| OpenCode | Adds a `saias` provider to `~/.config/opencode/opencode.json`. Your default model changes only if you agree. | `/models`, then `saias/saias-pro` |
| Codex | Adds a `saias` provider and profile to `~/.codex/config.toml`; your default model is not changed. | `codex --profile saias` |
| Claude Code | Nothing: your Claude Code settings are not changed. | `saias claude`, or `saias claude --profile smart` |
| Hermes Agent | Adds a `saias` provider and the web search server (see below). | `/model custom:saias:saias-pro` |

Every config file is copied to `<file>.bak-saias-<timestamp>` before it is changed. Tools started this way start the hub in the background if it is not running; `saias stop` stops it. The hub keeps one model in memory at a time, so use one profile per tool session: switching profiles reloads the model. `saias claude` therefore points every Claude Code model slot (main, background and subagents) at the same profile.

Other OpenAI-compatible tools (Continue, Cline, Aider, ...) work with the base URL `http://127.0.0.1:8090/v1`, any API key, and a model named `saias-flash`, `saias-smart` or `saias-pro`.

## Hermes

`saias install` installs Hermes Agent with the official installer if it is missing. It adds a `saias` provider for `http://127.0.0.1:8090/client/hermes/v1` and the `saias-web` MCP server to the Hermes `config.yaml`, after saving a `.bak-saias-*` copy, and can make SAIAS the default model. A SAIAS model that is already the default stays the default while it is installed. Hermes only gets the models that can keep at least 200,000 tokens of context, since an agent turn carries tools, skills and history, and the hub runs them with the placement measured for Hermes. Switch models in a chat with `/model custom:saias:saias-flash`, `/model custom:saias:saias-smart` or `/model custom:saias:saias-pro`.

## Evaluation and benchmarks

These commands load models, so they take a while; nothing runs them automatically except the optional speed measurement at the end of `saias install`.

**`saias bench`** measures, for each installed profile, the load time, the prompt reading speed (512, 4,096 and 16,384 tokens) and the generation speed (256 tokens), from llama-server's own timings. Results are saved in the installation state, shown by `saias status` with a rating (`fast` from 20 tokens/s, `usable` from 8, otherwise `slow`), and turned into advice such as the best interactive profile for this device.

**`saias eval`** runs an agent-focused evaluation and saves a JSON report:

| Suite | What it checks |
| --- | --- |
| `tools` | Calling the right tool with valid, typed arguments; not calling tools when none is needed; parallel calls; using tool results; a multi-step file exploration with a simulated project. |
| `code` | Writing or fixing JavaScript functions, checked by hidden tests that run in a separate Node.js process with the permission model and a time limit. |
| `context` | Finding and combining facts hidden at different depths of 4k to 128k-token inputs; sizes beyond the model's context are skipped. |
| `instruct` | Strict JSON output, exact list formats and system prompt rules. |
| `code-hard` | Opt-in. Short but demanding JavaScript: exact rational arithmetic, cron schedules, list scheduling, a regex engine without RegExp, a heap with bugs to fix, hard sudoku. |
| `science` | Opt-in. Five hard multi-step problems (orbital mechanics, acid-base and gas equilibria, genetics, number theory), scored with a tolerance. |
| `knowledge` | Opt-in. A quiz of specialist facts (obscure history, physics beyond school, niche science) that small models rarely know. |

`--endpoint URL --model NAME` evaluates any OpenAI-compatible server, which is how a candidate model is compared with the current profile before it enters the catalog. `--repeat 3` averages runs, `--reasoning medium` sets the reasoning level, `--list` shows the tasks. The opt-in suites run with `--suite code-hard,science,knowledge` or `--suite all`. `--timeout 1800` sets the seconds allowed per request; long prompts already get more time than short ones. Every report records the time of each task, suite and run next to the scores, since a model that is right in an hour is not the same as one that is right in a minute; `saias eval --compare a.json b.json` prints both side by side. Reports also get an **intelligence score** from 0 to 100: quality × (0.75 + 0.25 × speed). Quality is the mean of the suite scores weighted by how demanding they are (`code-hard` 3; `tools`, `science` and `knowledge` 2; the others 1). Speed compares the mean time per task with a target per suite (near-instant answers that even fast cloud models rarely reach on average: 2 s for a quiz question, 15 s for a science problem, 30 s for hard code, so 100 stays a ceiling) on a log scale: 1 at the target, 0.5 at ten times slower, 0 at a hundred times slower. A fast but wrong model scores 0, and slowness can take at most a quarter of the score. `--compare` computes it on the suites all reports share.

`saias test` (or `npm test` with Node.js 22+) checks the suites, the benchmark and the core logic against a fake server, without loading any model.

## SAIAS app (Windows)

`SAIAS.exe` is the desktop app. It stays in the notification area: right-click the icon to open Llama Chat, see which profile is loaded, start or stop SAIAS, check for updates or quit. Closing the window keeps it running; **Quit SAIAS** also stops the models. **Start with Windows** starts it hidden (`SAIAS.exe --tray`) and gets the hub ready.

Model updates stay manual. The app checks the published catalog at start and every six hours (`saias update --check --json`); when a newer one is available, a banner lists the profile changes and the download size, with an **Update** button. The update runs in a console so its progress is visible, and the hub restarts with the new models.

### Hardware advisor

The advisor reads your CPU, installed RAM, GPU and VRAM. It recommends the most capable profile your hardware is expected to run and an everyday profile with a target of 20 generated tokens per second on a short prompt. If no profile is expected to reach that target, it recommends `saias-flash`. These estimates use hardware rules and require no model downloads or benchmarks.

On Windows, **Hub** puts the optional **Omni** assistant above **Chat** and **Code**, followed by the advisor's model recommendations and hardware details. **Chat** opens the built-in SAIAS Chat. **Code** opens Hermes when installed or **Hermes Setup** for the installation walkthrough and provider configuration.

Build with CMake 3.20 or newer and a C++20 compiler. On Windows, with Visual Studio and its C++ desktop workload installed, run the following from the repository root in PowerShell.

```powershell
cmake -S SAIAS-LLM -B build
cmake --build build --config Release
.\build\Release\SAIAS.exe
```

With a single-configuration CMake generator, the executable is `build\SAIAS.exe`. The Linux and macOS builds use a terminal interface.

```sh
cmake -S SAIAS-LLM -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build
./build/SAIAS
```

**Installer.** `scripts\Build-Installer.ps1` builds the app in `build-release` and packages it with [Inno Setup 6](https://jrsoftware.org/isinfo.php) into `dist\SAIAS-Setup-<version>.exe` (version from `package.json`). Set `SAIAS_SIGN_CERT` to a code signing certificate thumbprint to sign the app and the installer with `signtool`; unsigned installers trigger a SmartScreen warning. Pushing a tag `v<version>` that matches `package.json` runs the same script on GitHub Actions ([installer.yml](.github/workflows/installer.yml)) and publishes the installer on that release, as `SAIAS-Setup-<version>.exe` and `SAIAS-Setup.exe`. Uninstalling stops SAIAS and asks before deleting the downloaded models in `%LOCALAPPDATA%\SAIAS` and in the data folder chosen during setup.

### Chat

Open **Chat** and choose a model and a reasoning setting. If SAIAS is not running, Chat offers to start it and sends your draft once the selected model is ready. If you cancel startup, the draft stays in the composer. Each request includes the previous turns in that conversation. Conversations are saved under `%LOCALAPPDATA%\SAIAS\Conversations`.

- **Attachments** accepts PDFs with every model. The app extracts text locally and uses Windows OCR on scanned pages. Scanned pages require a Windows OCR language. PDFs are limited to 32 MB per file.
- **Images** accept PNG and JPEG files up to 5 MB on `saias-smart` and `saias-pro`. Earlier images appear as filename references when a conversation switches to `saias-flash`.
- **Options** has separate **Memory** and **System Prompt** tabs. Saved settings apply to the next message in every conversation on this device and are stored in `%LOCALAPPDATA%\SAIAS\settings.json`.

The Windows CMake build fetches a pinned PDFium runtime and copies `pdfium.dll` next to the executable. Keep those files together for PDF extraction. An offline build can use `-DSAIAS_PDFIUM_DIR=<extracted directory>`. [PDFium downloads](https://github.com/bblanchon/pdfium-binaries/releases/tag/chromium%2F8165)

## Adding or changing a model

1. Add the model to `models` in [catalog/catalog-v2.json](catalog/catalog-v2.json) with URLs pinned to a commit or release, sizes, sha256 values and its license. Hugging Face lists sha256 values in `https://huggingface.co/api/models/<repo>/tree/<revision>`. GitHub lists release asset digests in its releases API.
2. Add a runtime if it needs one, with `supports` listing the model formats it can run.
3. Add or change a variant under the profile. Variants are tried in order, so put the fastest one first.
4. Increase `version` (a date, `YYYY.MM.DD`). Installed copies pick it up with `saias update`.

## Website

The SAIAS website lives in [site/](site/): plain HTML, CSS and JavaScript with no build step and no third-party requests, ready for GitHub Pages. It has three pages: the overview (`index.html`), downloads (`download.html`) and Omni (`omni.html`). Preview it locally with `python -m http.server 4173 --directory site` and open http://127.0.0.1:4173.

The site follows the browser's language, with English as the default: Mandarin Chinese, Hindi, Spanish, Arabic, French, Bengali, Portuguese, Russian and Urdu are translated in [site/assets/i18n](site/assets/i18n). Each file maps a hash of an English text block to its translation, plus named keys for text the scripts write; `site/assets/js/i18n.js` applies them. Add `?lang=xx` to a URL to preview a language. After changing English text, run `SAIAS_I18N.collect()` in the browser console to list the strings and their new keys.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): model proposals come with `saias eval` reports, and `saias test` runs without any model.

## License

The project is distributed under [GPL-3.0](LICENSE). The chat templates adapt the original Thinking Machines Lab template and are distributed under the [Apache 2.0 license](templates/LICENSE-APACHE). [Upstream Inkling 2 Mini chat template](https://huggingface.co/thinkingmachines/Inkling-2-Mini/blob/b85c3cfa615fc413cc9af3379f491b963f3b586a/chat_template.jinja)

The bundled [PicoJSON header](SAIAS-LLM/third_party/picojson.h) is distributed under its BSD 2-Clause license.
