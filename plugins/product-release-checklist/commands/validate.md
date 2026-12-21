---
description: Check a launch for schema errors, missing pieces and its go/no-go readiness verdict
argument-hint: "[launch id or name]"
---

Check a launch. In these steps `studio.mjs` is `${CLAUDE_PLUGIN_ROOT}/tools/studio.mjs` (if that wasn't filled in, it is `tools/studio.mjs` in the product-release-checklist plugin's folder).

1. Find it with `studio.mjs list`: the one `$ARGUMENTS` names, otherwise the one with the nearest upcoming T-0; if
   several are plausible, ask which.
2. Run `studio.mjs validate <id>` and report the readiness verdict, then the `error` checks and the warnings, each
   with its fix.
3. For a full red-team review, point to `/product-release-checklist:launch-readiness`.
