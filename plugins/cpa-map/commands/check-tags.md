---
description: Check the format and funnel-stage tags the CPA Map read from ad names, and fix wrong ones in the account settings
argument-hint: "[account name or id]"
---

Check the CPA Map tags for an account. In these steps the cpa-map tools folder is `${CLAUDE_PLUGIN_ROOT}/tools` (if that wasn't filled in, it is `tools/` in the cpa-map plugin's folder).

1. Pick the account as in `/cpa-map:summary`.
2. Follow the cpa-map skill's **Check the tags** steps for every ad on the map: decide `format`, `stage` and
   `oneOff` from the names and write the changes as `overrides` in `settings.json`. Keep the JSON valid and leave
   other keys alone. Leave an ad `unknown` when its name says nothing.
3. Report how many tags changed and which calls moved as a result. The open studio reloads by itself.
