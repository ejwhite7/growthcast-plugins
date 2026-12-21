# Changelog

## 0.1.0 (unreleased)

- Scaffold: the content-engine contracts, policies and QA bundled into `tools/engine.mjs` (pinned in `engine.lock.json`),
  with profile ids opened up so any brand profile loads, not only the three built in.
- `tools/ce.mjs`: `init`, `qa`, `hash` and `approve`. Checks head frontmatter, the closing call to action, internal links and the shared policies.
- Hooks: PostToolUse runs QA on a changed post, PreToolUse denies or asks before a publish tool call, Stop blocks while a changed post fails.
- `/content-engine:new` research: DataForSEO keyword suggestions (credentials in the macOS Keychain or environment,
  never in chat), Search Console queries and pages through Composio, a robots-respecting crawl of the user's own site
  with structure, tone and opportunity findings, and a merged plan that flags intent overlap.
- The crawl inventory feeds the internal-link check.
- Images: brand kits (colours, fonts, logo, wordmark) with hash-pinned built-in GrowthCast kit and owner attestation for
  any other; deterministic artwork, thumbnail and social card; Gemini illustration plan, generate and insert with a
  billed-count confirmation; image QA (alt text, missing files, manifest hash, social image shape).
- Publishing: `tools/publish.mjs` with git, WordPress, Ghost, Webflow and beehiiv adapters. Draft by default, live and schedule gated on QA and the exact approved hash, idempotent updates, https-only credential origins, dry run. The PreToolUse hook asks for drafts and denies unapproved live pushes.
- Adapters are tested against mocked HTTP only; none has been run against a live CMS.
