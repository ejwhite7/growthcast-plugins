# Changelog

## 0.6.3 — 2026-12-18

- **The strip above the chart says what its marks are.** It read "off the chart ↑ (no leads, or above $1,834)" even
  when every mark was an ad with no leads, so they looked cut off. It now counts each kind: "↑ no leads yet: 12 ads,
  placed by spend" and "CPA above $1,834: 2 ads", in campaigns or ad sets at those levels.

## 0.6.2 — 2026-12-18

- **Fit to data and Show all keep everything in view.** The spend axis now spans every item on the chart, including
  ads with no conversions (the marks in the strip above it), so none is left "outside this view". Show all no longer
  drops ads under the $100 default left edge, and with Y log on it starts at the lowest CPA instead of near $1.

## 0.6.1 — 2026-12-18

- **Fit to data fits the dots.** Fit to data and Show all now use the dots on the chart: campaigns or ad sets at those
  levels, ads at the ad level (they used the matching ads, so a campaign view could zoom away from its campaigns).
  Spend comes from dots with a CPA, so an ad with no conversions and a few cents of spend no longer pulls the axis
  down to $1, and the y-axis fits the lowest and highest dot with a margin instead of always starting at $0.

## 0.6.0 — 2026-12-18

- New commands that run the studio's Ask Claude requests from chat: `/cpa-map:accounts`, `/cpa-map:summary`,
  `/cpa-map:plan`, `/cpa-map:readout`, `/cpa-map:brief-creative`, `/cpa-map:check-tags` and `/cpa-map:explain`.
- The studio moves to port 4740, so it no longer clashes with Virtual Event Strategy on 4731. Data in `~/.cpa-map/` is
  unaffected.
- Directory listing: `icon` and `documentationUrl` in plugin.json, and a README section on what the plugin runs and sends.

## 0.5.0 — 2026-12-18

- **Two lines that close in on target.** The flat kill (1.5× target) and scale (0.7× target) lines are replaced by
  curves: above the cut line you're 90% sure an ad never reaches target, under the scale line as sure it beats it. They
  are exact Poisson bounds against the target, so they start wide (one sale swings a CPA) and tighten as spend and sales
  grow. `settings.confidence` (default 0.9) sets how sure; `killMult` and `scaleMult` are gone, and the half-AOV rule is
  folded in (zero sales become a cut past target × ln 10).
- **Calls.** Cut above the cut line, the moment it crosses; scale under the scale line 5–15% at a time (was 20%), once an
  ad has `minScaleConversions` sales (default 2); keep spending and watch in between. Kill and Hold now read Cut and
  Watch; the stored action keys are unchanged.
- **Spend after the cut.** Each cut ad carries `overspend`, what it spent after crossing the cut line at today's CPA.
  The chart draws it as a red bar, and the readout, slides, inspector and CSV total it.
- The chart shades the cut and scale zones. The inspector shows each ad's lines at its spend and how sure each call is.
  The CSV adds `sure_misses_target`, `sure_beats_target` and `spend_after_cut`.

## 0.4.2 — 2026-10-29

- Google Ads: pick which conversion actions count. Settings lists every conversion action on the account with its
  category and total; tick the ones that should feed purchases, sign-ups, carts, checkouts and leads (for example only
  the "(PH click ID)" actions), or type a phrase and Tick. Nothing ticked means every action. Each ad now keeps its
  conversions per action (`ad.actions`), and the readout's inspector shows how many actions are counted.

## 0.4.1 — 2026-10-29

- Google Ads: conversion-category rows in camelCase (only `adGroupAd`, `metrics`, `segments`) were not recognised as
  rows, so purchases, sign-ups, leads and carts stayed at zero on hosted pulls and CPA fell back to the primary
  conversions. Secondary conversion actions count through `all_conversions`, as intended.

## 0.4.0 — 2026-10-29

- **Live means delivering.** An ad is live only when it spent in the live window and nothing above it is paused.
  Meta pulls now fetch every ad's status with its ad set's and campaign's (`ads.json` locally; the Graph API through
  Composio on the portal); Google pulls add `ad_group.status`. Ads in a paused campaign or ad set are not live, so
  they become revive candidates instead of kills and holds, and their reason says what is paused.
- **Drill-down.** The map opens at the campaign level: one dot and one row per campaign, graded on its totals with
  its ads' calls counted. Open a campaign to see its ad sets (ad groups), an ad set to see its ads. Breadcrumbs and a
  Campaigns / Ad sets / Ads switch sit above the chart; the playbook steps work at the ad level. `?level=` deep-links.

## 0.3.1 — 2026-10-29

- Chart controls: Fit to data (snap both axes to the matching ads), Show all (zoom out until every matching ad is on),
  + / − zoom, a log Y axis, Reset, drag a box to zoom, and ⌘/ctrl + wheel. The strip reports how many matching ads sit
  outside the view. `?zoom=xmin,xmax,ymin,ymax[,log]` deep-links a view.

## 0.3.0 — 2026-10-29

- Campaign, ad set (ad group) and ad filters are multi-select, with a type-to-find box in each; deep links take
  comma-separated ids. Ads are a new filter.
- Goals by stage: each of TOF / MOF / BOF can be graded on CPA or the secondary conversion and given its own target;
  kill and scale lines multiply it. The chart draws the stage's lines when one stage is filtered; the readout names them.
- Campaign stages: a table in Settings shows each campaign's tagged stage and lets you set it; per-ad overrides still win.
- The target can be a fixed CPA instead of a % under the account CPA.
- `?settings` opens the Settings drawer from a link.

## 0.2.3 — 2026-10-29

- Web mode: DELETE calls (disconnect a platform, dismiss a request) carry the JSON content type the portal proxy requires.

## 0.2.2 — 2026-10-29

- Google Ads: GAQL rows in camelCase (the REST JSON Composio returns) are read the same as snake_case rows. Before, hosted pulls through Composio built every ad with zero spend.

## 0.2.1 — 2026-10-29

- Web mode: when a connection can't list its ad accounts (for example a Meta system-user token without `ads_read`), the picker shows the platform's refusal and lets staff enter an account id directly.

## 0.2.0 — 2026-10-27
- GrowthCast studio: planner-style top bar, filter rail, inspector; Manrope and DM Mono; light and dark.
- Google Ads accounts (`gads_<customer id>`) next to Meta (`act_<id>`): GAQL pulls through BlueAlpha, ad types as formats, conversion categories as buckets.
- Filter by campaign and ad set (ad group), hide ads outside the filters, find box.
- Actions and Readout views; Export menu: HTML report, GrowthCast slides, slides PDF, report PDF, action plan and account readout (Markdown), actions CSV.
- Ask Claude: action memo, account readout, creative brief, tag check, explain an ad, refresh.

## 0.1.0 — 2026-10-27
- First build: Meta only, scatter with the four lines, kill / scale / revive calls, CSV.
