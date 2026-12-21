# Content Engine by GrowthCast

Policy-governed blog content for Claude Code. Posts are checked against GrowthCast's editorial, evidence and search
policies, and publishing needs a human's approval of the exact version.

Status: 0.1.0, unreleased. QA, approval, hooks and research work. Images, CMS publishing and user brand kits are next. See CHANGELOG.

Install: `/plugin install content-engine --marketplace ejwhite7/growthcast-plugins`

## Use

```text
node tools/ce.mjs init https://example.com --blog-dir src/content/blog
node tools/ce.mjs qa src/content/blog/my-post.md
node tools/ce.mjs approve src/content/blog/my-post.md --by "Editor Name"
```

## Research

`/content-engine:new` walks a post from keyword to draft:

| Step | Tool | Notes |
|---|---|---|
| Keywords the user skipped | `tools/research.mjs keywords` | The user's own DataForSEO account. Set it up in your own terminal with `tools/auth.mjs set` (API login and API password, kept in the macOS Keychain). Costs about a cent or two a request; Claude says so first. |
| Real queries and pages | Composio `google_search_console` | Read-only. Claude fetches rows, `research.mjs gsc-import` normalizes them. |
| Site structure, tone, opportunities | `tools/crawl.mjs` | The configured domain only, up to 40 pages, robots.txt honoured, one request at a time. Writes `.content-engine/site/`. |
| Merge | `tools/research.mjs plan` | Headline check, intent overlap with existing pages, link candidates. |

## Images

| Command | What it does |
| --- | --- |
| `/content-engine:art <post>` | Artwork (1200x675), thumbnail (600x338) and social card (1200x630) drawn from the title in your brand kit. Needs `sharp` or `rsvg-convert`. |
| `/content-engine:images <post>` | Plans, generates and inserts Gemini illustrations. Billed to your Google account; you confirm the count first. |
| `/content-engine:brand` | Checks the brand kit and explains how to add yours. |

Brand kit: `.content-engine/brand/kit.json` with five colours, two fonts, an SVG logo and a wordmark. The built-in GrowthCast
kit is pinned to its documented file hashes. Any other kit needs the owner's attestation, and changing a file voids it.
Set the Google key in your own terminal with `node tools/auth.mjs set google`.

## Publishing

`/content-engine:publish <post> [draft|live|schedule]` pushes to the CMS in `config.cms.adapter`. Drafts need no approval.
Live and schedule need QA to pass and the owner's approval of the exact content hash; any edit voids it. Re-running updates the
same item (state in `.content-engine/publish/`). `--dry-run` shows what would be sent.

| Adapter | Modes | Credential (`auth.mjs set <adapter>`) | Notes |
| --- | --- | --- | --- |
| `git` | draft, live | none | Sets `draft`, commits post and images. Pushes only with `--push`. |
| `wordpress` | draft, live, schedule | `user:application-password` | Uploads media, creates tags. `cms.wordpress.site`. |
| `ghost` | draft, live, schedule | `id:secret` Admin API key | Uploads images. `cms.ghost.url`. |
| `webflow` | draft, live | CMS:write token | Field slugs from `cms.webflow.fields`. No scheduling. |
| `beehiiv` | live, schedule | API key | No drafts or edits through the API, may email subscribers, needs `--emails-subscribers`. Endpoint availability depends on plan. |

Credentials are sent only to the https origin set in config. Set them in your own terminal, never in chat.

## Hooks

| Event | What it does |
|---|---|
| PostToolUse (Write, Edit) | Runs QA on a changed post and feeds blocking findings back to Claude |
| PreToolUse (publish tools) | Denies a post with no approval for its current hash; asks the user to confirm otherwise |
| Stop | Blocks ending the turn while a changed post has blocking findings |

## Engine

`tools/engine.mjs` is the content-engine package bundled at the commit in `engine.lock.json`, with profile ids opened
so any profile loads. Rebuild with `npm run build:engine -- --src <content-engine checkout>`; it builds from a committed ref, never the working tree.

```text
npm test
```
