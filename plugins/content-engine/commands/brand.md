---
description: Check or set up the brand kit (colours, fonts, logo) used for generated images
---

Run `node "${CLAUDE_PLUGIN_ROOT}/tools/brandkit.mjs" check` and report the result.

To set up a kit for a project that isn't GrowthCast, create `.content-engine/brand/kit.json` with `name`, `wordmark`,
`colors` (`paper`, `ink`, `muted`, `accent`, `accent2` as `#rrggbb`), `fonts.display` and `fonts.semibold` (`.ttf` or `.otf`)
and `logo` (an `.svg`). Paths are relative to the brand folder. Ink and muted must reach 4.5:1 contrast on paper.

Rights: the files must be the user's to use. Ask the user to confirm that, and only after they say so run
`brandkit.mjs attest --by "<their name>"`. The attestation records each file's hash, so changing any file voids it.
Never attest on your own judgment, and never use a logo or font whose source you can't name.
