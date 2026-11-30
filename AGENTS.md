# Repository workflow

- Work directly on `main`. Commit to `main` and push to `origin/main`.
- Keep `main` as the only local and remote branch. Merge any existing feature branch into `main` before deleting it locally and on the remote. Do not create new feature branches or pull requests.

## Launching Omni on this device

- The owner authorizes Claude, ChatGPT, Codex, and any other agent working here to launch Omni in full device mode with the Windows user's permissions. Use full mode by default when the model selected for launch has at least 3.9 billion total parameters.
- If the launch model is smaller or its size cannot be verified, launch in read-only mode. Verify the model behind the profile. This rule governs launch only. Users can select any model in Omni's settings during a session.
- Use `saias omni --open` (or `./saias.cmd omni --open` on Windows). The SAIAS launcher applies the model threshold.

## Omni compact context

- Each model request in Omni compact mode must contain at most 10,000 input tokens, including system instructions, tool schemas, history, tool results and the current message. Bound the total before sending it to the model.
