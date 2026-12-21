---
description: Start a new post. Collect a target keyword, headline and secondary keywords (or research them with DataForSEO), pull Search Console data, crawl the site, take custom data and quotes, then write the brief and draft
argument-hint: "[target keyword]"
---

Start a new content-engine post. Work through these steps in order and say which one you are on. Every tool path below is
relative to `${CLAUDE_PLUGIN_ROOT}`.

## 1. Project

If `.content-engine/config.json` doesn't exist, ask for the site URL and blog folder, then run
`node "${CLAUDE_PLUGIN_ROOT}/tools/ce.mjs" init <site> --blog-dir <folder>`.

## 2. What the user already knows

Ask in one message for the **target keyword**, a **proposed headline** (60 characters or fewer, no colon) and
**secondary keywords**. `$ARGUMENTS` may already hold the keyword. The user may skip any of these. Don't invent search
volumes, difficulty or rankings.

## 3. Keyword research, only for what was skipped

If the keyword, headline or secondary keywords are missing, offer to research them with the user's own DataForSEO account.

- Check for credentials: `node "${CLAUDE_PLUGIN_ROOT}/tools/auth.mjs" status`.
- If there are none, tell the user to open **their own terminal** and run
  `node "${CLAUDE_PLUGIN_ROOT}/tools/auth.mjs" set`. It asks for the DataForSEO **API login and API password** from
  app.dataforseo.com/api-access (not the account password), and stores the password in the macOS Keychain. Never ask the
  user to paste the password into this chat, and never put it on a command line. Without a Keychain, they can set
  `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD` instead.
- Say what you are about to spend: one request returns up to 50 suggestions and typically costs about a cent or two. Run
  it only after the user agrees: `node "${CLAUDE_PLUGIN_ROOT}/tools/research.mjs" keywords "<seed>" --limit 50`.
  Report the `cost_usd` it returns.
- Present the top suggestions with volume, difficulty and intent, recommend one target and a few secondaries, and let the
  user choose or change them. If they have no DataForSEO account, skip to step 4: their Search Console queries are the
  free fallback.

## 4. Search Console, through Composio

1. Load the Composio tools with ToolSearch if they are deferred. Call `COMPOSIO_SEARCH_TOOLS` for "query Google Search
   Console search analytics", with `known_fields` naming the toolkit `google_search_console`.
2. If it reports no active connection, call `COMPOSIO_MANAGE_CONNECTIONS` for `google_search_console`, show the link as
   a markdown link, and wait for the user to finish. More than one account may be connected: ask which one.
3. Call `GOOGLE_SEARCH_CONSOLE_LIST_SITES` and pick the property for the site in `config.json`, reusing its `siteUrl`
   string exactly (a domain property looks like `sc-domain:example.com`). If the site isn't there, say so and continue
   without it. Don't list or mention the user's other properties.
4. Call `GOOGLE_SEARCH_CONSOLE_SEARCH_ANALYTICS_QUERY` read-only for the last 90 days ending 3 days ago (the newest data
   is incomplete), `dimensions: ["query"]`, `row_limit: 1000`. Repeat with `["page"]`. A response with no `rows` is valid
   no-data. Save each raw response to `.content-engine/research/raw-query.json` and `raw-page.json`, then run
   `node "${CLAUDE_PLUGIN_ROOT}/tools/research.mjs" gsc-import <file> --dimension query` (and `page`).
5. Never use the sitemap-submit or add-site tools.

## 5. Crawl the user's own site

Tell the user it reads their public pages on that one domain (up to 40, one at a time, following robots.txt), then run
`node "${CLAUDE_PLUGIN_ROOT}/tools/crawl.mjs" --max 40`. It writes `.content-engine/site/pages.json` and `profile.json`.
Read `profile.json` and report in plain terms:

- **Structure:** how many pages, the main sections, how the blog is organized.
- **Tone:** the measured sentence length, contraction and "you" rates, and the excerpts. Describe the voice in a sentence
  and say whether it matches the profile's voice rules. The profile's rules win where they differ.
- **Opportunities:** group them by type (thin pages, missing or long metadata, duplicate titles, orphans, stale pages),
  most useful first. These are suggestions for the user, not changes you make.

The crawl also feeds the internal-link check, so posts can link any page it found.

## 6. Merge into a plan

Run `node "${CLAUDE_PLUGIN_ROOT}/tools/research.mjs" plan --keyword "<keyword>" --headline "<headline>" --secondary "<a, b>"`.
Show the user the headline issues, intent overlap with existing pages (suggest updating that page instead if it
overlaps), the Search Console queries already driving impressions, and the internal link candidates. Resolve any
warning before drafting.

## 7. Custom data and quotes

Ask whether they have anything to add: numbers, customer stories, internal data, quotes. For each quote record the
speaker, their role, and the user's confirmation that they have permission to use it. Never write a quote the user did
not supply, and never present a number without its source.

## 8. Draft

Write the post to the blog folder with the head frontmatter (`title`, `description`, `publishedAt`, `author`, `tags`, and
`draft: true` until approved), one H1 equal to the title, internal links from the plan's candidates, and the profile's
closing call to action as the final paragraph. The PostToolUse hook runs QA on every write: fix what it reports, then use
`/content-engine:qa`. Approval is the user's call; see `/content-engine:approve`.
