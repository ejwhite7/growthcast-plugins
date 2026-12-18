---
description: Write the CPA Map action list for an account, a one-page memo of what to cut, scale and turn back on, grouped by campaign
argument-hint: "[account name or id]"
---

Write the action list for a CPA Map account. In these steps the cpa-map tools folder is `${CLAUDE_PLUGIN_ROOT}/tools` (if that wasn't filled in, it is `tools/` in the cpa-map plugin's folder).

1. Pick the account as in `/cpa-map:summary`.
2. Run `cpamap.mjs summary <id> --top 40` and `cpamap.mjs export <id> --no-pdf`; the export writes a generated
   `plan.md` to start from.
3. Follow the cpa-map skill's **Write the action list** steps and save the memo as `plan-claude.md` next to the export.
4. Show the memo in chat (or its path and a five-line summary if it is long). Do not change any ad account: the memo is
   for the buyer to act on.
