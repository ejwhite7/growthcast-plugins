---
description: Explain one ad's place on the CPA Map against the account lines and its format and stage peers, ending with one recommendation
argument-hint: "[ad name or id] [account, if more than one is built]"
---

Explain one ad on the CPA Map. In these steps the cpa-map tools folder is `${CLAUDE_PLUGIN_ROOT}/tools` (if that wasn't filled in, it is `tools/` in the cpa-map plugin's folder).

1. Pick the account as in `/cpa-map:summary`, then find the ad `$ARGUMENTS` names in its `ads.json` (at the path
   `cpamap.mjs path <id>` prints). If several ads match, list them and ask which.
2. Follow the cpa-map skill's **Explain this ad** steps: its position against the lines and against its format and
   stage peers, and its recent trend from BlueAlpha (`last_7d`, `last_30d`) when that matters.
3. End with one recommendation and the number behind it.
