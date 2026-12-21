---
description: Plan, generate and insert Gemini illustrations for a post's sections
argument-hint: "<path to post>"
---

Generated inline illustrations for the post at `$ARGUMENTS`. This path costs money and needs a Google API key.

1. `node "${CLAUDE_PLUGIN_ROOT}/tools/images.mjs" outline "$ARGUMENTS"` lists the headings with their exact section text.
2. Pick the sections where an illustration helps a reader understand something. Fewer is better; most posts need two to four.
   Write `.content-engine/images/<slug>.concepts.json`, one entry per image: `body_locator`, `section_excerpt` (copied exactly),
   `purpose`, `concept` (a concrete scene, not "abstract shapes"), `alt` and `caption`. No charts, dashboards, screenshots,
   interface mockups, metrics, logos or photorealistic people, and no text in the image.
3. `images.mjs plan "$ARGUMENTS" <concepts.json>` validates the concepts with the engine's visual-plan rules. Fix what it rejects.
4. Tell the user how many images will be generated and billed to their Google account, and wait for a yes.
   Then run `images.mjs generate "$ARGUMENTS" --count-ok <n>` with that exact count.
   If there is no key, the user runs `node "${CLAUDE_PLUGIN_ROOT}/tools/auth.mjs" set google` in their own terminal. Never ask for the key in chat.
5. Read each generated PNG and check it against its caption. Regenerate only what is wrong, and say what each regeneration costs.
6. `images.mjs insert "$ARGUMENTS"` places each image and caption under its heading. Run `/content-engine:qa`.

The post changed, so any earlier approval no longer applies.
