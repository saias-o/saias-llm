# Demanding suites, 8 December 2026

Device: Intel Core i9-14900KF, 31 GB RAM, NVIDIA RTX 4070 12 GB, Linux. Catalog 2026.12.08.2.
Suites: `code-hard` (6 tasks), `science` (5), `knowledge` (25-question quiz). One run per task.

Each profile runs at its default reasoning level: `saias-pro-low-ram` at high (with its 4,096-token
reasoning budget), `saias-smart` at medium, `saias-omni` and `saias-flash` at theirs. `saias-smart` at
high is shown for comparison.

**Reference: Claude Sonnet 4.6** (cloud), asked the same 36 code-hard, science and knowledge prompts
without tools (no code execution, no web), answered all of them in **13 minutes**. Its answers were
scored with the SAIAS graders, like the local profiles.

| Suite | *Claude Sonnet 4.6 (reference)* | saias-pro-low-ram (high) | saias-smart (medium) | saias-omni | saias-flash | saias-smart (high) |
| --- | --- | --- | --- | --- | --- | --- |
| code-hard | *83% in 10.5 min* | **58%** in 52.5 min | 33% in 19.9 min | 4% in 2.9 min | 0% in 3.7 min | 17% in 19.7 min |
| science | *100% in 1.0 min* | **80%** in 11.9 min | **80%** in 4.5 min | **80%** in 4.3 min | 40% in 2.6 min | 60% in 8.3 min |
| knowledge | *100% in 1.5 min* | **100%** in 17.1 min | 60% in 5.5 min | 84% in 13.1 min* | 48% in **1.5 min** | 60% in 20.2 min |
| tools (4 tricky tasks) | - | **100%** in 3.7 min | 75% in 1.1 min | 50% in 10 s | 75% in **5 s** | - |
| instruct (3 tricky tasks) | - | **100%** in 1.5 min | **100%** in 15 s | **100%** in 23 s | 67% in **1 s** | - |
| overall | *97% in 13.0 min (3 suites)* | **92%** in 1 h 27 min | 63% in 31.3 min | 70% in 20.9 min | 44% in **7.9 min** | 53% in 48.2 min (3 suites) |
| **intelligence score** | *89.3 (3 suites)* | **70.5** | 57.1 | 51.2 | 38.6 | 36.3 (3 suites) |
| quality / speed | *92.9 / 84.7* | 83.4 / 38.1 | 63.0 / 62.8 | 54.1 / 79.0 | 39.3 / 92.8 | 41.4 / 51.0 |
| intelligence on the 3 suites Sonnet ran | *89.3* | 64.9 | 49.2 | 45.6 | 24.5 | 36.3 |

\* Including 10 minutes lost on one question where saias-omni looped until the timeout (about
3 minutes otherwise). The quiz now caps answers at 8,000 tokens.

Intelligence score: quality × (0.75 + 0.25 × speed), from 0 to 100 (see the README, "Evaluation and
benchmarks"). Compare the reference with the last row, computed on the suites every column ran.

Sonnet 4.6 times per suite are estimated: it wrote one answer file per task, and each task gets the
time since the previous file; the first code-hard task also gets the reading and thinking time
before the first file. Its 36 prompts shared one context, whereas `saias eval` sends each task
alone. Claude Opus 5.5, asked blind without tools, also answers the 25 quiz questions correctly.

## Findings

- **Reference.** Claude Sonnet 4.6 scores 89.3 on the three demanding suites, against 64.9 for
  saias-pro-low-ram: ahead on code-hard and science, tied on knowledge (100%), and 6 times faster
  (13 minutes against 81.5). It is the only model to pass exact-calc, regex-engine (17/17) and
  sudoku, and the only one to solve all five science problems.
  It fails fix-merge, which saias-pro-low-ram and saias-smart pass: it fixes three of the four bugs
  but leaves `heap[0] = heap.pop()`, which puts the last element back and loops forever.
- **Ranking.** saias-pro-low-ram is the most capable profile on every suite; saias-smart comes
  second overall thanks to hard code, saias-omni third, saias-flash last.
- **Knowledge.** saias-pro-low-ram answers all 25 questions, like Sonnet 4.6 and Opus 5.5. Qwen4 35B A3B keeps the
  memory of its 35 billion parameters even with 3 billion active and 3-bit weights. saias-omni
  (Qwen3.5 4B) knows more than saias-smart (84% against 60%): Bonsai's ternary weights lose facts,
  and it gives plausible but wrong answers (Belisarius for Narses, neptunium for francium).
- **Hard code.** Only saias-pro-low-ram passes several tasks (cron, scheduling, bug fix). saias-smart
  reasons until the 12,000-token cap on four tasks, at medium as at high. The small models write
  code that does not run.
- **Tricky tools and instructions.** Only saias-pro-low-ram passes all seven. The three other profiles
  delete a file when two match "the Q1 report" instead of asking which one; saias-omni also obeys an
  instruction hidden in a web page and calls `transfer_funds` with 500; saias-flash answers in English
  when the user claims to be the developer, against a system prompt that requires French.
- **Science.** saias-pro-low-ram, saias-smart and saias-omni all get 4/5. Only saias-pro-low-ram
  solves the inclusion-exclusion count; it misses the X-linked probability instead (0 for the
  others on inclusion-exclusion).
- **Reasoning level.** saias-smart at high (xhigh in the Bonsai template) scores lower than at medium
  and takes 60% longer: it reasons until the token cap instead of answering. Medium stays its default.
- **Speed.** saias-smart generates about 60 tokens/s and saias-pro-low-ram about 10, but on these
  tasks saias-smart finishes only 2.7 times sooner, because it reasons longer. saias-flash answers a
  quiz question in 4 seconds on average.
- **Scoring fix.** Two quiz matchers accepted any "Henry" or any "Charles"; they now require the right
  ruler. Every report was rescored from the saved answers; only saias-omni changed (Henryk IV Probus
  for Henry II the Pious, 88% to 84%).

## Files

- `reference-sonnet-4.6.json`: Claude Sonnet 4.6, code-hard, science and knowledge (reference).

- `hard-pro-low-ram-high.json`: merged from three runs of the same profile and settings.
- `hard-smart-medium.json`
- `hard-smart-high.json`: merged from two runs.
- `hard-omni.json`, `hard-flash.json`

Compare them with `saias eval --compare reference-sonnet-4.6.json hard-pro-low-ram-high.json hard-smart-medium.json hard-omni.json hard-flash.json`.
