---
description: Run content-engine QA on a post: head frontmatter, evidence, links, voice and the closing call to action
argument-hint: "<path to post>"
---

Run `node "${CLAUDE_PLUGIN_ROOT}/tools/ce.mjs" qa "$ARGUMENTS"` from the project folder and report the result.
Blocking findings must be fixed in the post itself. Advisories are suggestions: show them, never rewrite copy to satisfy them.
Don't claim the post passed unless the command exits 0.
