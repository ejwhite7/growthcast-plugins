---
description: Show every launch with its date, tier, progress and what is overdue or due this week
argument-hint: "[launch id or name, optional]"
---

Report launch status. In these steps `studio.mjs` is `${CLAUDE_PLUGIN_ROOT}/tools/studio.mjs` (if that wasn't filled in, it is `tools/studio.mjs` in the product-release-checklist plugin's folder).

1. Run `studio.mjs list`. If there are no launches, offer `/product-release-checklist:new`.
2. With no argument, show one table across launches: name, T-0, tier, % done, overdue tasks, tasks due in the next 7
   days. Flag T1 or T2 launches less than two weeks apart. Read each launch's file (`studio.mjs path <id>`) for task
   dates and states.
3. With a launch named in `$ARGUMENTS`, show that launch only: phase, % done, overdue and upcoming tasks with owners,
   and the readiness verdict from `studio.mjs validate <id>`.
4. Today's date decides overdue. Do not change any launch.
