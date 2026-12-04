# Benchmarks and evaluations, 4 December 2026

First measurements of `saias bench` and `saias eval` on real models.

## Setup

| Item | Value |
| --- | --- |
| CPU | Intel Core i9-14900KF, 32 threads |
| RAM | 48 GB |
| GPU | NVIDIA GeForce RTX 4070, 12 GB VRAM |
| OS | Windows 11 (win32-x64) |
| Catalog | 2026.12.04 |

| Profile | Model | Runtime | Backend | Context |
| --- | --- | --- | --- | --- |
| `saias-flash` | LFM3 1.7B Q4_K_M | llama.cpp b12631, SAIAS build (`runtime-b12631-saias1`) | Vulkan, all layers on the RTX 4070 | 262,144 |
| `saias-omni` | Qwen3.5 4B Q4_K_M (vision) | llama.cpp b12631, SAIAS build | Vulkan, all layers on the RTX 4070 | 262,144 |
| `saias-smart` | Ternary Bonsai 2 27B PTQ1_0 | llama.cpp b12128, PrismML fork | CUDA 12.4 | 200,000 |
| `saias-pro` | Inkling 2 Mini UD-Q4_K_XL (26.4 B parameters) | llama.cpp b12631, SAIAS build | CUDA 12 (tensor overrides to CPU, mmap) | 500,000 |

Commands: `saias bench --cold` (the whole bench was run twice, see below), then
`saias eval --profile=<p> --out=<file>` for each profile, one at a time. Raw files in this folder:
`status.json` (`saias status --json` after the bench), `eval-<profile>.json` and `eval-<profile>.log`,
`bench.log` (first bench run), `bench-pro-retry.log` (second run), `eval-pro-run1.log`
(an earlier, complete evaluation of `saias-pro` whose JSON report was lost, see "Notes on the run").

## Speed (`saias bench --cold`)

Values below come from the second bench run, which is the one saved in `status.json`. The first run
(`bench.log`) is in brackets when it differs noticeably.

| Profile | Load time | Prompt 512 | Prompt 4,096 | Prompt 16,384 | Generation |
| --- | --- | --- | --- | --- | --- |
| `saias-flash` | 15.5 s (16.6 s) | 1,741.6 tok/s (1,494.7) | 4,871.8 tok/s (4,740.4) | 5,534.3 tok/s (5,431.2) | 124 tok/s (98.1) |
| `saias-omni` | 58.9 s (46.5 s) | 860 tok/s (897.2) | 2,930 tok/s (2,430.9) | 3,280.8 tok/s (2,211.1) | 68.2 tok/s (85.8) |
| `saias-smart` | 64.1 s (58.9 s) | 285.2 tok/s (784.4) | 935.2 tok/s (895.4) | 1,058 tok/s (1,039.8) | 40.7 tok/s (40.4) |
| `saias-pro` | 137.4 s (149.0 s) | 3.1 tok/s (8.1) | not measured (20.2 in run 1) | not measured | not measured |

`saias-pro` failed the benchmark in both runs: the 512-token prompt took about 3 minutes in the
server's own log (`prompt eval time = 193114 ms / 603 tokens, 3.12 tokens per second`) and the
next request failed with `fetch failed` (client timeout), so no generation speed exists for it.
`saias status` still says "speed not measured yet" for `saias-pro`. Run-to-run variation on the
other three profiles is large (for example `saias-smart` at 512 tokens: 785 then 285 tok/s;
`saias-flash` generation: 98 then 124 tok/s), so these numbers are indicative, not precise.
The ratings given by `saias status` are `fast` for flash, omni and smart. The bench advised
`saias-smart` as the best interactive choice.

## Agent evaluation (`saias eval`, 25 tasks, 1 run each)

| Profile | tools (8) | code (6) | context (8) | instruct (3) | overall |
| --- | --- | --- | --- | --- | --- |
| `saias-smart` | 100% | 100% | 100% | 100% | **100%** |
| `saias-omni` | 88% | 76% | 100% | 100% | **90%** |
| `saias-flash` | 75% | 67% | 63% | 100% | **72%** |
| `saias-pro` | 100% | 83% | 25% | 100% | **72%** |

All `saias-pro` failures are client timeouts (`fetch failed` after about 300 s), not wrong
answers (see below). Its context score therefore measures speed on this PC, not ability.

## Analysis

### Tool calling

- **`saias-pro` calls tools correctly.** All 8 tool tasks pass in every run: single call, choice
  between tools, parallel calls, typed arguments (arrays, dates), enum and number arguments,
  using a tool result in the answer, and a 3-step exploration of a simulated project
  (`list_files` > `read_file` > `list_files`). `tools.no-call` (answers directly when no tool is
  needed) also passes.
- **`saias-smart`** (PrismML build, not patched) passes all 8 tool tasks, the fastest of the
  strong profiles.
- **`saias-omni`** passes 7 of 8; it fails `tools.no-call`: it calls `calculator` for a simple
  question that needs no tool (over-eager tool use, a model behaviour rather than a parser issue).
- **`saias-flash`** (1.7 B) fails `tools.no-call` for the same reason and fails
  `tools.multi-step`: it loops over `list_files`/`read_file` for 8 steps without answering. The
  arguments of the calls it makes are valid and typed.

### Did the patched runtimes fix tool calling for `saias-pro`?

On the tasks in this suite, yes: `saias-pro` runs on `runtime-b12631-saias1` and passes 8 of 8 tool
tasks, with correct parsing of single, parallel and multi-step calls. However, there is **no
before/after measurement**: the official b12631 build was not run tonight, so this shows that the
patched runtime works with Inkling 2 Mini, not that the patches are what makes it work. A
comparison with the official b12631 runtime would settle it. `saias-flash` and `saias-omni` also
run on the patched runtime; their tool failures are about model behaviour, not parsing (the calls
that were made had valid arguments).

### Code and instructions

- `saias-smart` passes all 6 code tasks (hidden unit tests). `saias-pro` passes 5 of 6; the sixth
  (`code.parse-duration`) timed out after 300 s in both complete runs, so it is not a wrong answer.
- `saias-omni` fails `code.lru-cache` (the generated program crashed in Node.js) and passes 4 of 7
  tests of `code.parse-duration`.
- `saias-flash` fails `code.parse-duration` (crash), passes 4/6 of `balanced-brackets` and 2/6 of
  `fix-binary-search`.
- Instructions (strict JSON, exact bullet list, system prompt rule): 100% for all four profiles.

### Long context

- `saias-smart` and `saias-omni` find and combine facts at every size up to 128k tokens (100%).
- `saias-flash` finds the needle at every size but fails `combine` at 16k, 64k and 128k: it answers
  `14:20` (a decoy fact) instead of `14:55`.
- `saias-pro` is inconsistent because of timeouts. In the saved run only `needle-4k` and
  `combine-4k` pass and everything from 16k upwards times out; in the earlier complete run
  (`eval-pro-run1.log`) `needle-4k`, `needle-16k` and `combine-16k` passed, `combine-4k` timed out
  and everything from 64k upwards timed out.
  With about 3 tokens/s of prompt processing, a 16k prompt would take more than an hour, so
  anything beyond a few thousand tokens cannot complete within the evaluation's timeout.

### Why `saias-pro` is so slow here

The log of the server shows `tensor overrides to CPU are used with mmap enabled`, i.e. part of the
26.4 B model is placed in system memory and read through memory mapping. Prompt processing of 3 to
20 tokens/s is far below the other profiles (hundreds to thousands) and is the root of every
failure of this profile. The cause was not investigated further tonight (no measurement of the
layer split or of RAM pressure was taken); the server's own load-mode warning suggests trying
`--load-mode none`.

### Suggestions (not applied, recorded for the maintainers)

1. Investigate the `saias-pro` placement on a 12 GB GPU with 48 GB RAM: try the load mode the
   server recommends, a smaller context than 500,000, and re-run `saias bench`. As it stands,
   `saias-pro` is unusable for interactive work on this PC.
2. Let the benchmark and the evaluation report a profile as "too slow" with a clear message
   instead of `fetch failed`, and use a shorter timeout (or skip remaining tasks) after the first
   timeouts: the pro evaluation spent about 1 hour per run waiting on timeouts.
3. The CLI parses `--flag value` incorrectly: `saias eval --profile pro` fails with
   `Profile "true" is not installed` and `--out file` fails with
   `The "paths[0]" argument must be of type string`; only `--flag=value` works. The README and
   `saias help` document the space form.
4. Compare `saias-pro` on the official b12631 runtime to measure the effect of the three parser
   patches.

## Notes on the run

- Time: 18:30 to 23:15 local time. The 02:00 limit was not reached.
- The first `saias eval` attempts failed to produce reports because of the CLI flag parsing bug
  above (suggestion 3); the output of the very first full `saias-pro` run was kept in
  `eval-pro-run1.log` (tools 100%, code 83%, context 38%, instruct 100%, overall 76%), but its
  JSON report was not written. The final `eval-pro.json` is a second complete run. An even
  earlier attempt (output lost) showed the first tool tasks failing with `fetch failed`, right
  after the benchmark; the cause was not investigated.
- Each evaluation ran once (`--repeat 1`); the small differences between runs (for example the
  `saias-pro` context scores of 38% and 25%) come from timeouts, not from the model.
