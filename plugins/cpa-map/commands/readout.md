---
description: Write the CPA Map account readout, an audit a client can read covering spend, the lines, format and stage spread, risks and a two-week plan
argument-hint: "[account name or id]"
---

Write the account readout for a CPA Map account. In these steps the cpa-map tools folder is `${CLAUDE_PLUGIN_ROOT}/tools` (if that wasn't filled in, it is `tools/` in the cpa-map plugin's folder).

1. Pick the account as in `/cpa-map:summary`.
2. Run `cpamap.mjs summary <id> --top 40` and `cpamap.mjs export <id>`; the export writes a generated `readout.md`
   and `report.html`.
3. Follow the cpa-map skill's **Write the account readout** steps and save it as `readout-claude.md` next to the export.
4. Give the file paths and offer to publish `report.html` as a private claude.ai Artifact.
