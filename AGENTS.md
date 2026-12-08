# Repository workflow

- Work directly on `main`. Commit to `main` and push to `origin/main`.
- Keep `main` as the only local and remote branch. Merge any existing feature branch into `main` before deleting it locally and on the remote. Do not create new feature branches or pull requests.

## Launching Omni on this device

- The owner authorizes Claude, ChatGPT, Codex, and any other agent working here to launch Omni in full device mode with the Windows user's permissions. Use full mode by default when the model selected for launch has at least 3.9 billion total parameters.
- If the launch model is smaller or its size cannot be verified, launch in read-only mode. Verify the model behind the profile. This rule governs launch only. Users can select any model in Omni's settings during a session.
- Use `saias omni --open` (or `./saias.cmd omni --open` on Windows). The SAIAS launcher applies the model threshold.

## Omni compact context

- Each model request in Omni compact mode must contain at most 10,000 input tokens, including system instructions, tool schemas, history, tool results and the current message. Bound the total before sending it to the model.

## Working on SAIAS

- Run the tests with `./saias test` (`saias.cmd test` on Windows). It needs no model and uses the Node.js 22+ that SAIAS installs; the system `node` may be older.
- `saias install --profiles a,b` adds profiles to the installed ones; `--only` replaces the selection. Use `--check` first to see what would be downloaded.
- After `install`, `update`, `use` or `rollback`, run `saias restart`: a running hub keeps serving the previous models until then.
- `saias eval` and `saias bench` load models and can take hours on slow devices. Run them in the background, one at a time: the hub serves one model at a time.
