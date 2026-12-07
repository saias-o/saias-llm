# SAIAS runtimes

The catalog points each profile at a llama.cpp build. Qwen4 in `saias-pro` 2.0 uses the official
b13045 binaries, which include all three upstream chat parser fixes. These patches describe how
the earlier SAIAS b12631 Windows builds received the fixes used by profiles such as Inkling 2 Mini (`saias-pro` 1.0).

| Patch | Upstream change |
| --- | --- |
| `0001-chat-token-aware-parsing-29307.patch` | chat: implement token aware parsing (#29307) |
| `0002-chat-lazy-grammar-bare-json-tool-calls-32497.patch` | chat: trigger lazy grammar on bare JSON tool calls (#32497) |
| `0003-chat-improve-inkling-parser-32833.patch` | chat: improve inkling parser/grammar (#32833) |

They apply in this order to the `b12631-mix-acc0843` source, without the `docs/` changes the
source archive does not ship (`git apply --exclude=docs/*`).

## Building

`scripts\Build-Runtime.ps1` reads [build.json](build.json), builds the patched server libraries
for the CPU, and replaces those files in the official CUDA and Vulkan archives listed in the
catalog. Only the server and common libraries change; the GPU backends (`ggml-cuda.dll`,
`ggml-vulkan.dll`) are the official ones. The script writes the archives and their catalog entries
to `dist\runtimes`. It stops if a patch does not apply in full.

## Publishing

The [SAIAS runtimes workflow](../.github/workflows/runtime.yml) runs the same script on GitHub
Actions when `runtimes/` or the script changes, checks that each `llama-server` reports the patched
build, and publishes the archives with `catalog-runtimes.json` on the `runtime-<name>` release.
A published release is never rebuilt: the catalog pins its sha256. To publish a new runtime,
change `name` and `release` in [build.json](build.json), then add the entries of the new release
to `catalog\catalog-v2.json` under new IDs, point the variants at them and increase the catalog
version.

The archived Pro 1.0 and Windows Flash and Omni variants reference `runtime-b12631-saias1`.

The patches come from the llama.cpp project and are distributed under its MIT license.
