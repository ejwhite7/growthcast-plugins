---
description: Push an approved post to the project's CMS (draft by default; live and schedule need the owner's approval of the exact version)
argument-hint: "<path to post> [draft|live|schedule]"
---

Publish the post at the first argument. The mode is the second argument and defaults to `draft`.

1. Confirm `cms.adapter` is set in `.content-engine/config.json`. Adapters: `git` (Astro and similar), `wordpress`, `ghost`, `webflow`, `beehiiv`.
   If a credential is missing, the user runs `node "${CLAUDE_PLUGIN_ROOT}/tools/auth.mjs" set <adapter>` in their own terminal. Never ask for it in chat.
2. Run `/content-engine:qa` on the post first.
3. `node "${CLAUDE_PLUGIN_ROOT}/tools/publish.mjs" <mode> <post> --dry-run` shows what would be sent. Show the user the adapter, mode, time and whether it updates an existing item.
4. **draft** needs no approval. **live** and **schedule** need the owner's approval of this exact content hash: if the gate says there is
   none or the post changed, stop and tell the user. Never run `ce.mjs approve` yourself. Scheduling needs `--at <ISO time>`.
5. Only after the user says yes to that dry run, run the same command without `--dry-run`. beehiiv also needs `--emails-subscribers` because it can email the audience; the git adapter pushes only with `--push`.
6. Report the adapter's result exactly: id, URL and status. Don't say a post is live unless the status says so.

Adapters keep a record in `.content-engine/publish/`, so a rerun updates the same item instead of creating a duplicate.
