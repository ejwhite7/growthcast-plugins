---
description: Summarise one CPA Map account in chat: the account CPA, the target, the cut and scale lines and the ads to cut, scale and turn back on
argument-hint: "[account name, act_<id> or gads_<customer id>] [--top n]"
---

Summarise a CPA Map account without opening the studio. In these steps the cpa-map tools folder is `${CLAUDE_PLUGIN_ROOT}/tools` (if that wasn't filled in, it is `tools/` in the cpa-map plugin's folder).

1. Pick the account: the one `$ARGUMENTS` names, otherwise the only built one (`cpamap.mjs accounts`). If several
   are built and none was named, ask which. If none is built, offer `/cpa-map:open`.
2. Run `node "${CLAUDE_PLUGIN_ROOT}/tools/cpamap.mjs" summary <id>` (pass `--top <n>` if the user gave one).
3. Report the account CPA and the target, how sure the cut and scale lines are set to be, the counts per call, and the top cuts, scale candidates and paused
   winners, each with the number behind the call. Name the data window and say the figures are platform-attributed.
4. End with the next useful command: `/cpa-map:plan` for the action memo, `/cpa-map:open` to work the map.
