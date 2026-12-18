---
description: List the ad accounts built in the CPA Map, with each one's data window and its cut, scale and turn-back-on counts
---

List the CPA Map accounts. In these steps the cpa-map tools folder is `${CLAUDE_PLUGIN_ROOT}/tools` (if that wasn't filled in, it is `tools/` in the cpa-map plugin's folder).

1. Run `node "${CLAUDE_PLUGIN_ROOT}/tools/cpamap.mjs" accounts`. If it prints `[]`, say no account is built yet and
   offer `/cpa-map:open <account>` to pull one through BlueAlpha. Stop.
2. For each account, run `cpamap.mjs summary <id> --top 0` and show one table: account, platform (Meta or Google
   Ads), data window, ads, live ads, cut, scale, watch, turn back on.
3. Point to `/cpa-map:summary <account>` for the detail on one of them.
