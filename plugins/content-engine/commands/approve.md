---
description: Record a human's approval of the exact current version of a post
argument-hint: "<path to post> <approver name>"
---

Approval is the editor's decision, not yours. Only run this after the user has read the post and named the approver in
this conversation. Then run
`node "${CLAUDE_PLUGIN_ROOT}/tools/ce.mjs" approve <post> --by "<approver name>"`.
It refuses a post with blocking findings and binds the approval to the content hash, so any later edit invalidates it.
