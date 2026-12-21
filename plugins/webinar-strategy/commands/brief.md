---
description: Review a Virtual Event Strategy export, or fill gaps in one, against the studio's readiness checks
argument-hint: "<path to an exported session or backup JSON>"
---

Review an event brief. In these steps `session.mjs` is `${CLAUDE_PLUGIN_ROOT}/tools/session.mjs` (if that wasn't filled in, it is `tools/session.mjs` in the webinar-strategy plugin's folder). The studio keeps its data in the browser, so you work in a session file the user loads with **Import…** in the studio sidebar. This is planning only: publish, send, book or call nothing.

1. Use the file `$ARGUMENTS` names. If none, ask the user to export the session from the studio (Export tab →
   Session JSON) and give the path.
2. Run `session.mjs check <file>`. If it does not import, report the errors and stop.
3. Report readiness (passed of total, blockers) and each open check with what to fill in. Review the copy with the
   webinar-strategy skill: AIDA, outcomes, and no join or waiting-room links in public copy.
4. If the user wants the gaps filled, write the changes to a copy of the file (never overwrite their export), run
   `check` again, and give the path to import.
