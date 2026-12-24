> Note: this file reviews v0.1.0 (the title was still "Input Statistics"). v0.2.0 added common inputs and renamed the title to "Inputs"; its review and follow-up fixes are in [UX-REVIEW-0.2.md](./UX-REVIEW-0.2.md).

# Input Statistics Plugin UI/UX Review

> Historical note: this review was written before the repository history was reset to a single initial commit; commit hashes mentioned below refer to the pre-reset history.

- Review date: 2026-12-23 (Asia/Shanghai)
- Review target: `dsh-voice@0.1.0`, running on DSH `0.3.0-rc.4`
- Review method: review and read-only verification only; did not install the plugin, modify plugin code, or restart dsh-web

**One-line conclusion:** Overall deliverable. The sidebar entry, privacy wording, main flow, and visual theme are basically acceptable; however, the trend chart's filtering scope contains a data-display error that must be fixed (H1), and the coordinate labels and breakpoint behavior on narrow screens/narrow panels also need fixing (H2). The remaining issues do not block delivery and can be optimized later.

## Review scope and evidence limits

### Read

- `lib/client.js`: panel component, CSS, Chinese/English dictionaries
- `lib/core.js`: statistics definitions, private fields, and payload
- `README.md`: features, definitions, and limitations
- `test/client.render.test.mjs`: jsdom + React real rendering tests
- Supporting checks: `lib/index.js`, `package.json`, `cordis.patch.yml`, `locale/*.json`, `icon.svg`, `test/client.test.mjs`
- Read-only host checks: theme variable definitions in `dsh-client-ui-theme`, column width/sidebar behavior in `dsh-client-ui-layout`, and panel list and pin behavior in `dsh-client-ui-sidebar`

### Verification performed

1. `npm test`: **all 26 tests passed**, including jsdom-rendered today's numbers, voice=0, type switching, voice duration/transcription metrics, 30-day trend, refresh, and error retry.
2. Read-only CLI: at 04:11 on 2026-12-23 it scanned local logs and confirmed today **14 entries (text 14 / voice 0 / other 0)**, **6 active sessions**, voice duration 0; the last 30 days had 179 entries and 42 active sessions.
3. jsdom rendering probe: constructed 1 text + 1 voice entry and confirmed the trend tooltip and card text in the real DOM (see H1).
4. Host source checks: all `--dsw-*` color/font variables used by the plugin are defined in the host's `design-platform.css` / `base.css`; existing sidebar panels have orders 0/10/20, and this plugin's order is 21.

### Evidence limits

- As of the review, the local web profile **did not have the plugin installed**, and there were no running GUI, screenshot, or browser-control evidence.
- jsdom verifies only component rendering and copy/attributes; it does not compute CSS layout and cannot replace real-browser pixel, contrast, dark-theme, or responsive acceptance.
- Narrow-screen/narrow-panel conclusions come from static inference from CSS rules and column-width constants, marked in the text as "static calculation"; no browser measurement was performed.
- No live accessibility-tree inspection; ARIA/keyboard conclusions come from source code.
- This review did not see the panel's real visual rendering in the host, so "looks like a host page" is only a code-level judgment.

## Findings (by priority)

### Priority summary table

| ID | Priority | Delivery judgment | Problem |
| --- | --- | --- | --- |
| H1 | High | **Must fix** | The trend tooltip still shows all types' count/chars/tokens for the day under a type filter, contradicting the current filtered values |
| H2 | High | **Must fix** (if narrow screens/narrow panels are in acceptance scope) | The coordinate labels of the 30-day/hourly chart are clipped by column width at narrow widths; breakpoints follow the viewport rather than the panel width |
| M1 | Medium | Recommended fix | The scope of type filtering and the active-session/active-duration definitions are still only explained in small print and on hover |
| M2 | Medium | Recommended fix | The default "All" view has no voice metric card; "Voice 0" only appears in a small badge on the type switch |
| M3 | Medium | Recommended fix | Manual refresh sends `refresh=1`, while the Host only recognizes `force=1`, so the refresh semantics do not actually take effect |
| M4 | Medium | Recommended fix | When scanning fails or the log root is missing, the UI still shows zero data, with only a small footer/empty-state hint |
| M5 | Medium | Recommended fix (feedback polish) | The footer diagnostic information is technical, the privacy note is repeated, and manual refresh lacks visible "Refreshing" feedback |
| L1 | Low | Optional | Chart per-day/per-hour values are available only on mouse hover; tab semantics and the page title's accessibility handling are not standard enough |
| L2 | Low | Optional | A few visual details do not use host tokens (hard-coded shadow, heading font weight); impact in dark theme is minor |
| L3 | Low | Optional | Edge cases such as relative API paths, timezone display, and empty-state copy could be tightened further |

### High priority (must fix)

#### H1: Trend tooltip shows all-type data under type filtering and duplicates the current metric

**Location:** `lib/client.js:489-498` (tooltip fields), `lib/client.js:701-710` (bar-height values)

Bar heights are computed by `valueOf` for the current `type` and `metric`, but the `TrendChart` tooltip always uses:

```js
count: formatNumber(day.count),
chars: formatNumber(day.chars),
tokens: formatNumber(day.tokens),
voice: formatNumber(voice),
```

These are **all-type** values for the day and are not filtered by `type`. Actual jsdom rendering evidence (1 text + 1 voice entry):

- After switching to "Voice", the cards show: `Today's voice inputs 1`, `Transcribed characters today 4`, `Transcribed tokens today 3`
- The tooltip on the day's bar, however, is:
  `2026-12-23 · 1 · 2 entries · 14 chars · ~6 tokens · 1 voice entry`
  where `2 entries / 14 chars / ~6 tokens` cover all types; only the leading `1` and the trailing "1 voice entry" are voice-scoped.
- The default "All" view tooltip also duplicates the current metric:
  `2026-12-23 · 2 · 2 entries · 14 chars · ~6 tokens · 1 voice entry`
  `2` and `2 entries` are duplicated; switching to "Chars" or "Tokens" duplicates as well.

**Impact:** The trend chart is the only place to see daily detail. After a user filters "Voice"/"Text", unlabeled "all types" numbers in the tooltip directly contradict the filter, which is a data-credibility problem. The current rendering tests only assert the voice-duration tooltip value and peak; they do not cover count/chars/tokens under filtering, so the tests did not catch this bug.

**Recommendation:**

1. Pass the current `type` to `TrendChart`, and compute the tooltip's count/chars/tokens/duration from `day.byType[type]`; only use all-type fields such as `day.count` when `type === 'all'`.
2. Show only fields relevant to the current metric in the tooltip, or explicitly label fields of different scopes as "all types"; do not show both `value` and a duplicate of the same metric.
3. Add tooltip assertions for `type=text`, `type=voice`, and `metric=chars/tokens/duration`.

#### H2: Coordinate labels are clipped on narrow screens/narrow panels, and breakpoints use the viewport rather than panel width

**Location:** `lib/client.js:300` (`container-type:inline-size` declared), `lib/client.js:367-373` (only `@media (max-width:860px)`), `lib/client.js:343-350` (labels clipped inside bar columns)

**Evidence:**

- The root element already sets `container-type:inline-size`, but the entire CSS has no `@container` query; the two-column panel and padding switches are bound only to `@media (max-width:860px)`, i.e. **browser viewport** width.
- The host layout allows the sidebar to occupy 264–420px; with the right sidebar open, the main panel can be squeezed to `CENTER_MIN = 400px` (see host `dsh-client-ui-layout/src/client/columns.ts`). The viewport may still be wider than 860px, so `.dsin-panels` keeps two columns and the trend chart keeps squeezing 30 bars.
- `.dsin-bar-label` is a child of `.dsin-bar-col`; the column width is split among 30 flex children, and the label itself has `overflow:hidden`. Static width calculation:
  - At a 375px viewport with a drawer-style sidebar, page content is about 339px and the trend panel's inner width is about 307px; in the 30-day view each bar is about **8px**, while a date label like `12-23` needs about 25px at 10px font size.
  - At an 800px viewport (the host automatically collapses the sidebar), each bar in the 30-day view is about **20px**, and monthly date labels are still clipped.
  - The 24-hour chart at 375px also has only about 9px per bar, and labels like `00/06/12` are at the clipping edge.
  - With the right sidebar open and the main panel at 400px while the viewport is >860px, the workspace/model two columns remain side by side, and each column's available content width is very narrow.

**Impact:** When the user switches to "Last 30 days" or views "By hour", x-axis date/hour labels may be reduced to half a character, so trends and times cannot be matched; on touch screens there is no hover-tooltip fallback (see L1).

**Recommendation:**

1. Change responsive rules to container queries (the root already has the prerequisite), e.g. `@container (max-width:860px)` applying to descendants `.dsin-page`, `.dsin-panels`, `.dsin-bar-label`, etc.; or use `ResizeObserver` to switch to a single column based on the panel's actual width.
2. Separate x-axis labels from the bar columns: use a separate label row positioned by coordinate, or render only 3–5 evenly distributed labels; on narrow screens, let dense charts scroll horizontally while keeping a minimum width. Do not let date text be clipped by a single bar's width.
3. In the browser, verify at least these widths: 375px, 768px, 1024px, 1280px + right sidebar open, and check labels in the 30-day view and 24-hour chart.

### Medium priority (recommended fix, not blocking)

#### M1: The scope of type filtering and the active-duration definition are not clear enough

**Location:** `lib/client.js:55-58` (title hints), `lib/client.js:60` (`stat.globalScope`), `lib/client.js:680-697` (session cards), `lib/client.js:792,799` (workspace/model subtitles)

**Current state:**

- "Active sessions" and "Session active duration" always use `today.activeSessions` / `today.activeMs`, and do not change with the input type filter; the card footnote is only 11.5px "All types".
- Current real data has 6 active sessions today and 0 voice entries. After switching to "Voice", the screen shows **"Today's voice inputs 0" and "Active sessions 6" side by side**; although the footnote says "All types", this combination is easily read as a contradiction.
- When switching to "Voice", the "Session active duration" card disappears entirely (`if (type !== 'voice')`), making the card list change irregularly; users may think it is a data-loading problem.
- "Session active duration" is actually the span from the first to the last event of the day, including waiting and tool execution; it is an upper bound rather than pure input time (README already states this). The UI places the explanation only in the `title` attribute, which touch and keyboard users cannot see.
- Workspace/model are always counted over the last 30 days and all input types, labeled in the panel title and subtitle; this is clearer than "Active sessions", but still small tertiary text under the main heading.

**Recommendation:**

1. Split "Today's input metrics" (affected by type filter) and "Today's session metrics" (all types) into two clearly titled visual groups, or put a persistently visible scope note next to the filter. This is less likely to be misread than an "All types" card footnote.
2. Keep "Active sessions/active duration" visible in the "Voice" view, in a "Sessions" group that does not change with the filter; if the product does not want to show them, at least keep a placeholder/explanation so cards do not suddenly disappear.
3. Rename "Session active duration" to something more direct, or add a visible subtitle such as "Session active span (including waiting/tools; upper bound)", instead of relying only on a hover title.
4. Add a fixed scope line above workspace/model: "Fixed: last 30 days · all input types", with a visual hierarchy higher than the subtitle in the flat layout.

#### M2: "Voice=0" is not sufficiently "visible at a glance" in the default view

**Location:** `lib/client.js:577-582` (today's counts in type options), `lib/client.js:635-697` (today cards)

**Current state:** The "All" view's today cards contain only 5 cards: entries, characters, tokens, active sessions, session active duration; there is no voice card. "Voice 0" appears only in a 10.5px small badge on the type switch, and the complete zeros for today's voice inputs, voice duration, and transcription characters/tokens are visible only after switching to "Voice".

**Impact:** The current real logs indeed have no voice events. If a user only wants to confirm "does voice capability exist, is it currently 0", they must actively look for and click the type switch in the panel that opens by default; this satisfies "show 0" but not "visible at a glance".

**Recommendation:**

1. Add a "Today's voice inputs" card to the "All" view, with the count as value and a footnote "Duration 0s · 0 transcribed chars"; when voice exists, the footnote shows the actual duration/transcription volume. The card grid is already `auto-fit`, so adding one card will not break the layout.
2. Or put a compact "Voice 0 entries · 0s" summary chip to the right of the type switch, with the 0 using normal body-text contrast instead of a 10.5px small badge.
3. The rendering test should assert the visible voice-0 text in the "All" view, not just the count of the "Voice" tab.

#### M3: Manual refresh parameter is inconsistent with the Host

**Location:** `lib/client.js:403-405`, `lib/index.js:142-144`, `test/client.render.test.mjs:207`

**Current state:** Client manual refresh sends `api/dsh.voice?refresh=1`, while the Host only reads `force=1`. Therefore `refresh=1` is ignored and the refresh request still goes through normal cache validation; the existing client test also asserts `refresh=1`, fixing the wrong contract in place.

**Impact:** It does not immediately cause "new logs not visible": the cache is validated by `size + mtimeMs`, so a normal refresh can find new/changed files. But the intent of "force re-read all logs" does not take effect; if a troubleshooting entry is added later or users expect refresh to bypass the cache, there will be a perception gap.

**Recommendation:** Clarify the meaning of "refresh" and choose one:

- If the button should only refresh data: remove the `force` parameter and `refresh=1`, and update the tests; a normal request is sufficient.
- If the button should force a re-read: change the client to send `?force=1`, and consider naming "force rescan" and normal "refresh" separately to avoid misuse.

#### M4: Scan failure/missing log root is shown as zero data

**Location:** `lib/index.js:103-114` (scan exceptions still build an `ok:true` payload), `lib/client.js:815-817` (only shows `data.error` in the footer), `lib/core.js:786-790` (missing directory directly returns an empty list), `lib/client.js:831-833` (empty-month hint)

**Current state:**

- After the Host catches a top-level scan exception, it still returns `ok: true`, empty aggregates, and an `error` field; because `payload.ok` is true, the client enters the normal data state, shows a red line only in the footer, and simultaneously shows all-zero cards and "No user input records in the last 30 days".
- When `sessionsRoot` does not exist, the `readdir` failure in `discoverSessionLogs` is swallowed, ultimately returning `files: 0` with no `error`. The UI shows "0 logs" and an empty state, but does not tell the user "the path may be misconfigured".

**Impact:** The core value of a statistics panel is trustworthy numbers. Showing a set of seemingly real zeros when configuration is wrong or scanning fails easily makes users think "there really is no input". Currently only fetch failure has a complete loading-failure/retry state; scan failure has no corresponding blocking or guidance.

**Recommendation:**

1. Promote `payload.error` to a warning banner or blocking state at the top of the panel, at least showing "Scan failed; numbers may be incomplete" with retry; do not simultaneously show "no input records".
2. When the session root does not exist/is unreadable, the Host should return an explicit warning/error rather than silently returning an empty list; the UI should hint at checking `sessionsRoot`.
3. Add client rendering tests for the scan-failure path.

#### M5: Footer diagnostics are technical, privacy copy is duplicated, and refreshing feedback is insufficient

**Location:** `lib/client.js:30-35` (privacy/auto-refresh/scan copy), `lib/client.js:802-820` (footer), `lib/client.js:611-613` (refresh button)

**Current state and impact:**

- The footer carries the privacy statement, auto-refresh interval, update time, number of logs, number read, number cached, number of skipped subagents, and number of failures. For ordinary users, "read this time / cached / skipped subagents" is diagnostic information and information-dense; moreover, "7 skipped subagents" and "89 logs" have an inclusion relationship, so adding them directly yields a result greater than the total number of logs, which is easy to misread.
- The privacy note appears twice, in the subtitle and the footer; "only aggregates entry counts, character counts, and token estimates" also fails to cover session duration, workspace, model, and session count, which is a slightly inaccurate statement.
- During manual refresh, only the button is disabled (`busy`), with no "Refreshing…" or spinner; user feedback is weak.
- Auto-refresh, update time, loading, fetch errors, and retry are all already present and do not grab attention on first paint; this part is acceptable.

**Recommendation:**

1. Move scan/cache/read diagnostics into `<details>` or a "Scan details" collapsible section; keep only "privacy + auto-refresh every 30 seconds + updated HH:MM" in the footer.
2. If numbers are kept, make the relationships explicit, e.g. "89 logs in total, of which 7 subagents were skipped; 1 read this time, 89 cached".
3. While refreshing, add `aria-busy` and visible "Refreshing…"/spinner to the button (respect reduced-motion).
4. Rewrite the privacy copy to cover the actual aggregation dimensions, e.g. "Only aggregates counts, characters, duration, and session/workspace/model metadata; does not store or display input text; cache resides in memory only".

### Low priority (optional optimizations)

#### L1: Chart details are mouse-hover only; ARIA semantics are not standard enough

- `TrendChart` / `HourlyChart` put per-day/per-hour values in each bar column's `title` attribute; bar columns are not focusable; the chart as a whole is `role="img"`, so internal bar columns are invisible to assistive technology (`lib/client.js:478-508`, `lib/client.js:514-535`).
- Touch screens have no hover, and keyboard users cannot read the exact value of any day; currently only the summary and peak are visible as text.
- `Segmented` uses `role="tablist"` / `role="tab"` + `aria-selected`, but has no roving tabindex, arrow-key handling, or `aria-controls`; for this kind of filter, `role="group"` + `aria-pressed` or standardized tab behavior would be more robust (`lib/client.js:448-461`).
- The page title is a `div` rather than `<h1>`/`<h2>` (`lib/client.js:605`); the initial loading state has `role="status"`, but the error state does not declare `role="alert"`.

**Recommendation:** Provide focusable bars (`button`/`tabIndex`) or a visually hidden data table; add keyboard/ARIA semantics. Priority is lower than the data-definition issues, but there is real accessibility benefit.

#### L2: A few visual details do not use host theme tokens, but dark-theme risk is low

- The active tab's shadow uses hard-coded `rgba(0,0,0,.08)` (`lib/client.js:322`), which is almost invisible in dark theme; consider using a host elevation/shadow variable or removing the shadow and distinguishing with border/background.
- Title font size is 21px and weight 650; comparable host page titles are usually 20px and weight 500 (as seen in the host Plugin Manager page style); card radius 14px and border 1px also differ slightly from the host's commonly lighter line width/radius. Overall it still clearly looks like a host page; this is polish.
- All color and font variables checked: `--dsw-alias-bg-base`, `--dsw-alias-bg-layer-1/2`, `--dsw-alias-label-*`, `--dsw-alias-border-l1/l2`, `--dsw-alias-brand-primary`, `--dsw-alias-state-error-primary`, `--dsw-font-family` are all defined in the host theme/base CSS; this plugin does not import host Client packages such as `@deepseek-ai/dsh-client-ui-primitives`, and the tests verify this.

#### L3: Edge cases and copy details

- The API uses the relative path `api/dsh.voice` (`lib/client.js:403`); the host page currently works at the root path, but if the page path becomes a subpath in the future it will resolve incorrectly. Change to the absolute path `/api/dsh.voice`, exactly matching the Host-registered `/api/dsh.voice`.
- The payload already includes `timeZone`, but the UI does not show it; if the Host timezone differs from the browser timezone, "Today" and "Updated at" may belong to different timezones. Show the timezone in the footer, or state the statistics timezone.
- The empty-month hint appears only when `data.month.count === 0`, which is confusing when sharing the empty state with "scan failed" (see M4); additionally, when the empty state appears, an empty chart remains below. Consider replacing the charts with a clearer completed empty page once no data is confirmed.
- The refresh button and the "Retry" in the error state coexist on an initial-screen error; the functions duplicate but do not harm comprehension, and can be kept.

## Suggested changes

Ordered by recommended implementation sequence:

| Order | Change | Finding | Minimum verification |
| --- | --- | --- | --- |
| 1 | `TrendChart` receives `type`; the tooltip uses filtered count/chars/tokens/duration and avoids duplicating the current metric | H1 | Assert text/voice tooltip counts, chars, and tokens separately in client.render; cover metric=count/chars/tokens/duration |
| 2 | Switch responsive rules to `@container` or ResizeObserver; decouple chart axis labels from bar width and keep narrow widths readable | H2 | Real-browser check at 375/768/1024/1280px and with the right sidebar open; 30-day and 24-hour labels are not clipped |
| 3 | Split "input metrics (filtered)" and "session metrics (all types)"; keep active duration visible with a visible definition note | M1 | After switching to voice: voice inputs 0, active sessions still visible and marked all-types, active duration no longer disappears |
| 4 | Add a voice-0 metric card/chip to the default view | M2 | "Voice 0 entries, 0s" is visible in the "All" view; add test assertions |
| 5 | Unify refresh parameter semantics and sync tests | M3 | Manual refresh request parameters match what the Host reads |
| 6 | Promote scan errors/missing log root to visible warnings with retry | M4 | Simulate Host returning `{ok:true,error}` or an empty log root; assert warning instead of "no records" |
| 7 | Collapse footer diagnostics, tighten privacy copy, add refreshing feedback | M5 | Visual and aria-busy checks |
| 8 | Chart accessibility, tab semantics, page title | L1 | Keyboard-only Tab/Enter can read details; check the accessibility tree |
| 9 | Shadow/title weight/API absolute path/timezone display | L2, L3 | Dark-theme visual and edge-case checks |

### Tests to add

- The current 26 tests all pass, but `test/client.render.test.mjs` covers only "voice duration tooltip value" and "30-day bar count"; it does not cover:
  - whether tooltip counts/chars/tokens after type filtering match the filter;
  - visibility of voice 0 in the default "All" view;
  - the contract between manual refresh parameters and the Host;
  - the UI presentation of scan error `{ok:true, error}`;
  - layout at narrow screens/container widths (such tests need a real browser or at least CSS rule review; jsdom cannot verify them).
- The existing `test/client.render.test.mjs:207` asserts `refresh=1` and should be corrected together with the final M3 semantics.

## Passed checks

- **Discoverability:** The sidebar is named "Input Statistics" with a bar-chart icon; host panel orders are 0 (plugins), 10 (automated tasks), 20 (code review), and this plugin 21, and the host has no unpinned items by default, so the entry is visible; the title/subtitle directly explain the purpose and privacy.
- **Main flow:** Today cards are at the top; the input-type switch carries today's counts; 7/30-day trend and metric switching, hourly distribution, and the workspace/model section hierarchy are reasonable; voice shows count, duration, and transcription chars/tokens once selected. The filter links today cards, trend, and hourly; workspace/model are clearly labeled as last 30 days and all types.
- **Feedback:** Initial loading has "Reading session logs…" and a skeleton; fetch errors have a dedicated error state and "Retry"; auto-refresh interval, update time, footer errors, and scan-failure count are all presented; auto-refresh pauses when the tab is hidden.
- **Privacy:** The API and cache do not include input text; README/core/schema all state this; the UI declares it in both the subtitle and footer; workspace/model show only path basename and provider/model, not content.
- **Visuals and dependencies:** Color/font theme variables are all host tokens (defined, with light-theme fallbacks; only the active tab shadow has one hard-coded rgba, see L2); no heavy chart/UI libraries and no host Client packages; CSS classes all use the `dsin-` prefix and styles are removed on unmount; the root container is `height:100%` + `overflow:auto`, matching the host's `mainPanel` flex container; no double-scrolling issue found.
- **Lightweight:** Runtime depends only on `@deepseek-ai/schemastery`; frontend depends only on host-injected React; charts are plain DOM + CSS.

## Conclusion

**Overall deliverable.** The current implementation satisfies the main goals of "Chinese UI, today's metrics, type switching, 7/30-day trend, hourly, workspace/model, voice=0 visible, no storing/displaying input text, no heavy frontend dependencies", and the tests cover the core rendering paths.

At minimum, **H1 (trend tooltip definition error)** should be completed before delivery; if "narrow screen/narrow panel usability" is included in acceptance (the local DSH default layout supports squeezing the main panel with the right sidebar), **H2 should also be a must-fix**: otherwise the 30-day trend's date labels and the hourly chart's hour labels may be clipped at common widths, and the two-column panel will not switch with container width.

M1–M5 are clear experience improvements and do not block installation, but M1 (filter scope/active duration) and M2 (voice 0 in the default view) are directly relevant to user goals and are recommended for the first iteration. L1–L3 are optional optimizations.

**Final acceptance gap:** The local web profile is not yet installed, and light/dark themes, narrow screens, right sidebar open, real keyboard focus, and scrolling behavior have not been checked in the running DSH Web GUI; after installation, a manual visual acceptance at the widths listed for H2 is still needed, and jsdom tests cannot be treated as visual acceptance.

---

## Implementer follow-up (2026-12-23)

The following records only the changes made after the review and does not change the original review conclusions above.

- **H1 fixed**: The `TrendChart` tooltip filters by the current `type` and splits copy for `all/text/voice/other`; rendering tests cover all/text/voice views and the voice-duration metric.
- **H2 fixed**: Responsive rules switched to `@container` panel container breakpoints (retaining the narrow-viewport `@media` fallback); x-axis labels moved out of bar columns, the 30-day view shows only 5 evenly spaced labels, and the 24-hour view shows only 0/6/12/18/23; tests assert the axis-label structure and that bars no longer contain labels.
- **M1 fixed**: Split into "Input metrics" and "Today's sessions" groups; active sessions/active duration remain visible in the voice view; group titles state their scope.
- **M2 fixed**: The default "All" view adds a voice summary card showing 0s / 0 transcribed chars.
- **M3 fixed**: Client manual refresh changed to a normal `/api/dsh.voice` request and no longer sends `refresh=1`; `force=1` is only used as API/CLI manual forced re-read.
- **M4 fixed**: Missing/unreadable `sessionsRoot` enters `payload.error` via `scan.rootError`; scan/read failures show a warning and retry at the top of the panel; errors no longer simultaneously claim "no input records in the last 30 days".
- **M5 fixed**: The footer keeps only auto-refresh/update time/cache notes; scan diagnostics collapse into `details`; privacy copy is tightened and no longer repeated in the footer; the refresh button adds `aria-busy` and visible "Refreshing…" feedback (respecting reduced-motion).
- **L1 partial**: Segmented control changed to `group`/`aria-pressed`; page title changed to `h2`; initial error state adds `role=alert`. The keyboard-accessible data table for per-day chart details is not implemented and is documented in README's known limitations.
- **L2 partial**: Active tab shadow changed to a theme token mix; no further visual polish.
- **L3 partial**: API path changed to absolute `/api/dsh.voice`; the toolbar shows the statistics timezone; empty-month and scan-error states no longer mix.
- **Tests**: 29/29 passing. Manual visual acceptance of narrow screens, dark theme, and the right sidebar open in a real browser after installation is still needed.
