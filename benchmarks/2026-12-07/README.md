# Benchmarks and evaluations, 7 December 2026

Measurements behind `saias-pro` 2.0: Qwen4 35B A3B UD-IQ4_XS on the official llama.cpp b13045
(CUDA 12.4), which replaces Inkling 2 Mini (`saias-pro` 1.0).

## Setup

| Item | Value |
| --- | --- |
| CPU | Intel Core i9-14900KF, 32 threads |
| RAM | 48 GB |
| GPU | NVIDIA GeForce RTX 4070, 12 GB VRAM |
| OS | Windows 11 (win32-x64) |
| Model | Qwen4 35B A3B UD-IQ4_XS, two GGUF shards (32 GB) and an F16 vision projector |
| Runtime | llama.cpp b13045 (official), CUDA 12.4 |

Two kinds of runs:

- **Model alone**: `llama-server` started by hand on the model, before the catalog entry existed
  (`model` is `qwen4-35b-a3b` in the files). Context 147,456 for the evaluation.
- **Installed profile**: the `saias-pro` 2.0 profile installed from catalog 2026.12.07 and started by
  SAIAS, with the 200,000-token context that Hermes requires.

## Speed (`saias bench`)

| Run | File | Load time | Prompt 512 | Prompt 4,096 | Prompt 16,384 | Generation |
| --- | --- | --- | --- | --- | --- | --- |
| Model alone | `bench-qwen4.json` | not measured | 184.1 tok/s | 499.8 tok/s | 589.2 tok/s | 43.2 tok/s |
| Installed profile, 200k context | `bench-pro-200k.json` | 6.7 s | 164.5 tok/s | 485.5 tok/s | 535.9 tok/s | 37.2 tok/s |

For comparison, `saias-pro` 1.0 (Inkling 2 Mini) processed prompts at about 3 tokens/s on the same PC
and could not finish the benchmark (see `../2026-12-04/README.md`).

## Quality (`saias eval`, reasoning effort `low`)

| Run | File | Tools | Code | Context | Instruct | Overall |
| --- | --- | --- | --- | --- | --- | --- |
| Model alone, 147,456 context | `eval-qwen4.json` | 8/8 | 6/6 | 7/8 | 3/3 | 96% |
| Installed profile, 200k context | `eval-installed-pro.json` | 8/8 | 6/6 | not run | 3/3 | 100% |
| Installed profile, 200k context | `eval-installed-pro-context.json` | | | 3/3 | | 100% |

The installed-profile context run covers finding a fact in 16k tokens, combining two facts in 64k
tokens, and finding a fact in 128k tokens.

The one failure is `context.combine-4k` with the model alone: it reported 14:20 instead of the
expected time. `eval-qwen4-combine-4k-high.json` repeats that task with reasoning effort `high` and
32,768 tokens of context: it still fails, with the same answer (14:20).

## Vision

`vision-qwen4.json`: the model reads a test image with a number and three colour names. Expected
`4827 | bleu | vert | orange`, answer `4827 | BLEU | VERT | ORANGE`, counted as a pass (the check
ignores case).
