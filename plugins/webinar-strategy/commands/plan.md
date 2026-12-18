---
description: Plan a virtual event from a topic and date, writing a full session (brief, AIDA copy, schedule, RSVP form, tier, tasks) to import into the studio
argument-hint: "<webinar topic> [date and time with time zone] [audience]"
---

Plan a virtual event from chat. In these steps `session.mjs` is `${CLAUDE_PLUGIN_ROOT}/tools/session.mjs` (if that wasn't filled in, it is `tools/session.mjs` in the webinar-strategy plugin's folder). The studio keeps its data in the browser, so you work in a session file the user loads with **Import…** in the studio sidebar. This is planning only: publish, send, book or call nothing.

1. Take the topic, date and audience from `$ARGUMENTS`; ask for what is missing. The time zone must be an IANA name
   (for example America/New_York).
2. Write a blank session: `node "${CLAUDE_PLUGIN_ROOT}/tools/session.mjs" new "<internal name>" --out <file>`, in the
   user's output folder or the current folder.
3. Fill it with the webinar-strategy skill: slug, public title, AIDA copy, short description and outcomes, date, time,
   zone and duration, the RSVP fields, the tier with the reason, and task owners and due dates where known. Leave join
   and waiting-room links empty unless the user gives them. Keep the file's structure; change values only.
4. Run `session.mjs check <file>` and fix what you can. List the open blockers the user must decide (hosts, platform,
   links).
5. Give the file path and tell the user to open the studio (`/webinar-strategy:open`) and use **Import…**. Say the file
   is a private handoff: it can hold internal notes and links.
