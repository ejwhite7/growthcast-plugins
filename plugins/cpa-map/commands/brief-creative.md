---
description: Brief new creative from the CPA Map, comparing the best and worst ads per format and proposing three concepts per format
argument-hint: "[account name or id] [format, optional]"
---

Write a creative brief from a CPA Map account. In these steps the cpa-map tools folder is `${CLAUDE_PLUGIN_ROOT}/tools` (if that wasn't filled in, it is `tools/` in the cpa-map plugin's folder).

1. Pick the account as in `/cpa-map:summary`. If `$ARGUMENTS` names a format (for example video, static, carousel),
   keep to that format.
2. Run `cpamap.mjs summary <id> --top 40` and read `ads.json` at the path `cpamap.mjs path <id>` prints.
3. Follow the cpa-map skill's **Brief new creative** steps: per format, best against worst and what separates them,
   then three concepts worth making, each with the ad it comes from.
4. Show the brief in chat, or save it under the account's export folder if it is long and give the path.
