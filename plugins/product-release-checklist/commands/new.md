---
description: Start a product launch from chat, running the kickoff intake and scoring its tier, without opening the studio
argument-hint: "<feature name> [launch date yyyy-mm-dd] [notes, PRD path or link]"
---

Start a launch. In these steps `studio.mjs` is `${CLAUDE_PLUGIN_ROOT}/tools/studio.mjs` (if that wasn't filled in, it is `tools/studio.mjs` in the product-release-checklist plugin's folder).

1. Take the feature name and T-0 date from `$ARGUMENTS`. Ask for whatever is missing; the date is required.
2. Create it: `node "${CLAUDE_PLUGIN_ROOT}/tools/studio.mjs" new "<name>" --t0 <yyyy-mm-dd>`.
3. Run the launch-kickoff skill's intake on the new launch, using any notes, PRD path or link in `$ARGUMENTS`, and
   score the tier.
4. Report the tier and why, the T-0 date, and the first tasks due. Offer `/product-release-checklist:open` to work it
   in the studio, or `/product-release-checklist:launch-messaging` as the next step.
