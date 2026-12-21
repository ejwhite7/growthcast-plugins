---
description: Make the article artwork, listing thumbnail and social card for a post in the project's brand kit
argument-hint: "<path to post>"
---

Make the deterministic art for the post at `$ARGUMENTS`. It is drawn from the title and slug in the project's brand kit,
so the same post always gives the same image.

1. Check the kit: `node "${CLAUDE_PLUGIN_ROOT}/tools/brandkit.mjs" check`. If it reports a missing attestation, stop and say so.
   The owner attests that they may use the logo and fonts (`brandkit.mjs attest --by "Name"`). Never run `attest` on your own judgment.
2. Run `node "${CLAUDE_PLUGIN_ROOT}/tools/art.mjs" generate "$ARGUMENTS"`. It writes `<slug>-artwork.png` (1200x675),
   `<slug>-thumbnail.png` (600x338) and `<slug>-social.png` (1200x630) under the site's art folder, records them in
   `.content-engine/images/<slug>.manifest.json`, and sets `image`, `artwork` and `thumbnail` in the frontmatter.
3. It needs `sharp` or `rsvg-convert`. If neither is found, report the error as written and stop. Don't install packages unasked.
4. Look at the social card (read the PNG) and tell the user what you see. Run `/content-engine:qa` on the post.

The post changed, so any earlier approval no longer applies.
