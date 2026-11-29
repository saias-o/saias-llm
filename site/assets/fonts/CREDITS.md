# Font credits

These are the same files Omni ships in `plugins/omni/public/fonts`, so the
website and Omni share one typographic voice. Both faces are licensed
**SIL Open Font License 1.1**, which allows use, embedding and redistribution
as long as the files are not sold on their own and the licence travels with
them.

| Family | Weights | Designer | Used for on the site |
|---|---|---|---|
| **Chakra Petch** | 300, 400, 600 | Cadson Demak | Labels, numbers, Omni headings |
| **JetBrains Mono** | 300–400 (variable) | JetBrains | Code, commands, anything read as data |

The files are the woff2 that Google Fonts serves, in the `latin` and
`latin-ext` subsets only. The `@font-face` rules at the top of
`site/assets/css/site.css` keep the `unicode-range` each came with, so a
browser downloads only the subset a glyph needs, and nothing is fetched from
Google at run time. Body text uses the system font.

To replace one, put the woff2 in this folder and point its rule in
`site/assets/css/site.css` at the new filename.
