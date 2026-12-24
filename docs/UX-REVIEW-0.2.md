# Input Plugin v0.2.0 UI/UX Review (Common Inputs)

> Historical note: this review was written before the repository history was reset to a single initial commit; commit hashes mentioned below refer to the pre-reset history.

- Review date: 2026-12-23 (Asia/Shanghai)
- Review target: `dsh-voice@0.2.0`, running on DSH `0.3.0-rc.4`
- Review method: read-only review + read-only verification; **did not modify plugin code, did not install/update the profile, did not restart dsh-web, did not touch `dsh-tasks-plugin`**
- Review scope: the newly added "Common Inputs" view/editor/copy-insert/sort/delete, the "Common input usage" block in the statistics view, the title and i18n, and their integration with existing statistics and privacy definitions

**One-line conclusion:** Feature-complete, with the main flow and insert API basically correct, and `npm test` **46/46** passing; but there are two blocking issues—**the primary button in dark theme is almost unreadable (H1)** and **unsaved editor content is silently lost when leaving the panel/refreshing (H2)**. There are also two low-cost must-fix items, the zero-usage empty state and privacy wording (M1/M2). After these four are fixed the whole thing is deliverable; the rest are medium/low-priority experience optimizations.

---

## 1. Scope and evidence limits

### Read

- `lib/client.js`: new view, SnippetsView, editor, writer, UsageChart, view switching, CSS, Chinese/English dictionaries
- `lib/index.js`, `lib/snippets.js`: `/api/dsh.voice/snippets`, JSON store, `dataFile`, seed/validation/sorting/use counts
- `lib/config.js`: `dataFile` configuration item
- `lib/core.js`: session statistics definitions (confirming no mixing of input text with the new feature)
- `README.md`: new features, privacy boundaries, data definitions, and known limitations
- `test/client.render.test.mjs` (10 jsdom+React rendering tests), `test/snippets.test.mjs`, `test/host.test.mjs`
- `docs/UX-REVIEW.md` (old v0.1 review, used to compare the H1/H2/M1–M5 fixes)
- `locale/zh.json`, `locale/en.json`, `package.json`, `bin/dsh-voice.js`, `client.test.mjs` (spot-checked)
- Read-only host source: the draft interface contract in `dsh-client-ui-conversation`, the main panel slot in `dsh-client-ui-layout`, the `mainView` retention mechanism in `dsh-client-ui-workspace`, theme tokens in `dsh-client-ui-theme`, and the primary button style in `dsh-client-ui-primitives`

### Verification performed

1. `npm test`: **all 46 tests passed**, including 10 rendering tests (new title/default view/lazy-loaded statistics, copy, create/update/delete/sort, insert success, insert fallback to copy, load-failure retry, scan warning, refresh progress).
2. i18n key check: `ZH` and `EN` each have **140** keys, and the key sets are identical.
3. Read-only CLI (2026-12-23 04:54, Asia/Shanghai): scanned 90 logs, today 23 entries (text 23 / voice 0 / other 0), voice duration 0; common input usage today/7 days/30 days/cumulative all 0.
4. jsdom rendering probe (mock data): constructed a statistics payload with `commonInputs.usage.total = 0` and an all-zero 7-day trend; after entering the statistics view, confirmed that "Common input usage" rendered **7 bars** and did **not** show "No usage records yet".
5. Host token check: the `--dsw-alias-*` variables used by the plugin are all defined in the host's `design-platform.css`; also computed the dark primary button foreground/background contrast from host token values (see H1).
6. Host API check: `requestDraftInitialization(binding, options)` returns `applied | preserved | blocked`; `useSessions`'s `retainedBy.mainView` selection matches the host's `DocumentTitle`; the main panel renders only the currently selected entry by `entryKey`.

### Evidence limits

- As of the review there are **no screenshots, browser control, or real visual evidence from a running GUI**; this review did not open, log in to, or operate the Web GUI.
- jsdom verifies only component structure and copy/attributes, does not compute layout, and cannot replace real-browser acceptance of pixels, contrast, dark theme, narrow panels/right sidebar, and scrolling behavior.
- The dark-theme primary button conclusion comes from **plugin CSS + host token definitions**, not visual inspection; however, the token values can be computed directly, so confidence is high (see H1).
- No live accessibility-tree inspection; ARIA/keyboard conclusions come from source code.
- Narrow-panel/right-sidebar conclusions come from container queries and CSS rules and are static inference.

### One environment fact that differs from the task description (for coordination)

The task description said "the profile still has the old 0.1.0 copy". Read-only checks found:

- `$HOME/.dsh/profiles/web/node_modules/dsh-voice/package.json` is already **0.2.0**, `lib/client.js` contains `view.snippets` and `panel.title` is "Inputs"; the two files have **the same inode (hard link)** as the repository files.
- That copy's `lib/client.js` mtime is **2026-12-23 04:52:32**; the `dsh-web` process started at **2026-12-23 04:27:36**, earlier than the final client file modification.
- I did not perform installation/restart and have no browser evidence, so **I cannot confirm which version the running dsh-web actually loaded, nor whether the new view already appears in the UI**.
- `docs/INSTALL-HANDOFF.md` still says "29 tests" and "not yet installed", inconsistent with this repository's README's 46 tests and the current profile directory state; update it before handoff. That document is not part of this UI feature review and is recorded only as coordination information.

---

## 2. Findings (by priority)

### Priority summary table

| ID | Priority | Delivery judgment | Problem |
| --- | --- | --- | --- |
| H1 | High | **Must fix** | Dark-theme primary button: near-white background + hard-coded white text, text almost invisible; affects "New common input" and "Save" |
| H2 | High | **Must fix** | Unsaved editor content is silently lost when leaving the "Inputs" panel/refreshing the page; when editing a card below, the editor is at the top and does not scroll or focus |
| M1 | Medium | **Must fix** | Zero common input usage shows no empty state and renders a blank 7/30-day bar chart; `snippets.usageEmpty` is effectively unreachable |
| M2 | Medium | **Must fix** | "Not written to session logs" is absolute; after inserting and sending, the text becomes session input, so the privacy statement is inaccurate |
| M3 | Medium | Recommended fix | Copy/insert/save toasts sit at the bottom of a long list and are often out of view on first paint; copy failure also gives no visible feedback |
| M4 | Medium | Recommended fix | Insert fallback lumps different causes such as "input box locked by submission" into "no input box found to insert into" and discards `reason` |
| M5 | Medium | Recommended fix | The "use" definition (copy/insert counts, not equal to send), the trend interval following the statistics period, and Top listing only the first 6 and only current templates are not explained in the UI |
| M6 | Medium | Recommended fix | Tag count/length and similar checks exist only on the server, and the Chinese UI shows raw English errors; no form length hints |
| M7 | Medium | Recommended fix | Refresh and write operations race; cards remain actionable during refreshing; `busy` shows write operations as "Refreshing…" too |
| M8 | Medium | Recommended fix | Retry does not recover by itself when the data file is corrupt; a snippets route 404 (host/client version mismatch) shows only a generic error with no recovery guidance |
| L1 | Low | Optional | Focus/keyboard/ARIA: opening the editor, confirming deletion, and closing lose focus; view switching uses `group/aria-pressed` rather than tab semantics; scrollable content is not keyboard-focusable |
| L2 | Low | Optional | Discoverability details: the sidebar/panel icon is still a bar chart while the default is Common Inputs; the subtitle places "Voice input" alongside the two views |
| L3 | Low | Optional | Time/format: "Last used" renders in the browser's local timezone with no year; English plurals are not handled; `Intl` uses the default locale |
| L4 | Low | Optional | Long storage paths may overflow the footer horizontally; 11px tertiary text is small; the top bar and view switch are not sticky (static judgment) |
| L5 | Low | Optional | `dsh.client.inject` does not explicitly declare `ui-session`/`ui-conversation`; runtime has guards and falls back to copy, but the dependency declaration is incomplete |
| L6 | Low | Optional | Reopening the panel always returns to Common Inputs; Common Inputs has no auto-refresh; no search/import-export/drag-and-drop (README lists these as limitations) |

### High priority (must fix)

#### H1: Dark-theme primary button has white text on a near-white background, text almost unreadable

**Location:** `lib/client.js:573-576`; host tokens: `dsh-client-ui-theme/src/styles/design-platform.css:361,373,415` (dark), `206,218,260` (light); host primary button implementation: `dsh-client-ui-primitives/src/client/Button.module.css:36-38,46-48`.

**Symptom:** The newly added primary button style is:

```css
.dsin-btn-primary {
  border-color: var(--dsw-alias-brand-primary, #4d6bfe);
  background: var(--dsw-alias-brand-primary, #4d6bfe);
  color: #fff;
}
```

It is used for "New common input" (`lib/client.js:1628`) and the editor's "Save" (`lib/client.js:1599`).

**Why it breaks in dark theme:** The host dark theme defines `--dsw-alias-brand-primary` as `--dsw-static-neutral-bluish-50`, i.e. **rgb(249,250,251)** (near-white); the host's own primary button uses `--dsw-alias-button-primary-fill` + `--dsw-alias-label-primary-foreground`, where the latter is `--dsw-static-neutral-bluish-1000` (near-black) in dark theme. With the plugin's hard-coded `color:#fff`, dark theme becomes "white text on a near-white background"; the contrast computed from tokens is about **1.05:1**, making the text unreadable.

**Impact:** In dark theme the two primary actions, New and Save, are unreadable; light theme is normal (light `brand-primary` is near-black, so white text works). This is the "hard-coded color risk is low" item from the v0.1 review's L2 materializing on the new primary button, and it should be upgraded to must-fix.

**Recommendation:**

```css
.dsin-btn-primary {
  border-color: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #4d6bfe));
  background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #4d6bfe));
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
.dsin-btn-primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #4d6bfe)));
  color: var(--dsw-alias-label-primary-foreground, #fff);
}
```

Remove `filter: brightness(.94)` and use the host button hover token; after installation, do a visual acceptance in dark theme. jsdom tests alone are not enough.

#### H2: Unsaved editor content is silently lost when leaving the panel/refreshing, and the editor may be out of view while editing

**Location:** editor state and save: `lib/client.js:1323-1344,1385-1406,1552-1607`; view container: `lib/client.js:1646-1698`; the DSH main panel renders only the current entry: `dsh-client-ui-layout/src/client/AppFrame.tsx:58-63`, `dsh-client-ui-renderer/src/client/scoped-slots.tsx:1493-1502`.

**Symptom:**

- Switching between "Common Inputs" and "Input Statistics" **is safe**: both views remain in the DOM, toggling only `hidden`, and the `editor` state is preserved (`lib/client.js:1694-1697`). The page-header "Refresh" also does not close the editor.
- However, when clicking another main panel in the sidebar, DSH's `main` keyed slot renders only the current entry; this plugin's `Panel` is unmounted, and the `editor` and unsaved name/content/tags in `SnippetsView` are all lost. Browser refresh/close behaves the same.
- "Cancel" also discards current changes directly with no dirty prompt.
- `beginEdit` only sets `editor` to the top form (`lib/client.js:1372-1377`); the editor renders below the toolbar and above the list (`1552-1637`). When the user edits a card near the bottom of the list, the page does not scroll to the editor and does not move focus into the name input; meanwhile all cards' edit/copy/insert buttons are disabled because of `editorOpen`, so users may think "the click did nothing".

**Impact:** For an editor that can hold up to 20,000 characters, this is a user-perceivable data-loss risk; when editing a lower template, users may also fail to notice that the editor is open.

**Recommendation (combinable):**

1. In `SnippetsView`, sync the `editor` draft to `sessionStorage` (keyed by plugin/panel) and restore it when the panel remounts; or lift the draft to a module-level store. Show an "Unsaved draft restored" notice on restore.
2. Add dirty protection when reading/closing the panel and before browser refresh (at least `beforeunload`; integrate host navigation interception if available). `cancelEditor` should confirm when dirty or offer "Discard changes".
3. After `beginEdit`/`beginCreate`, scroll to the editor and focus the name input; return focus to the trigger button after closing.
4. Add tests for draft retention across view switching (should pass), and for restoring/prompting on loss after panel unmount.

### Medium priority

#### M1: Zero usage has no empty state and renders a blank bar chart (`usageEmpty` unreachable)

**Location:** `lib/client.js:1232-1252`; empty-state keys: `lib/client.js:81,224`; the store trend is always zero-filled: `lib/snippets.js:287-296`.

**Symptom:** The frontend uses `commonSeries.length > 0` to decide whether there is usage, but the Host's `summary()` returns zero-filled 7/30-day arrays whether or not there is usage (`snippets.js:290-293`). Therefore `snippets.usageEmpty` is never reachable with normal data; on first use with 0 cumulative uses, the statistics view shows "Common input usage" + "0 today · 0 in the last 7 days · 0 in the last 30 days · 0 cumulative" + **an all-zero empty bar chart**.

**Evidence:** This review's jsdom probe (`usage.total = 0`, all-zero 7 days) confirmed: `.dsin-chart[aria-label*="Common inputs"]` renders 7 `.dsin-bar-col` elements, and the page text does not contain "No usage records yet".

**Recommendation:** Use `commonUsage.total === 0` (or `!commonSeries.some(day => day.count > 0)`) to detect the empty state; keep the cumulative numbers above and replace the chart with `snippets.usageEmpty`. For more granularity, show "No usage records in this range" when total usage > 0 but the current range is 0. Add a rendering test.

#### M2: The "not written to session logs" privacy copy is false after insert-and-send

**Location:** `lib/client.js:76-77,1641-1643`; `README.md:10,196`; insert flow: `lib/client.js:1452-1475`.

**Symptom:** The Common Inputs view footer says:

> Stored locally: {path}; not written to session logs.

README also says "stored in a local plugin JSON file, not written to session logs". That sentence holds for "the data file itself is not in session logs", but after the user clicks "Insert" → sends, the pasted text is an ordinary `user/message` and **does enter session logs normally**. The current wording is easily read as "common input content will never appear in session logs". `snippets.privacyNote`'s "session input text is not stored by statistics" is accurate, but does not remove the ambiguity of the previous sentence.

**Recommendation:**

- Change the footer to something like: "Templates are stored in a local JSON file ({path}); after inserting and sending, they enter the session record as ordinary user input. The statistics endpoint does not store or return template content."
- Update the README privacy boundary to distinguish "the template file itself" from "the session message after sending as user input".
- This is a copy fix and does not change existing storage/statistics behavior.

#### M3: Copy/insert/save toasts are at the bottom of the list and often out of view on first paint

**Location:** `lib/client.js:1638-1640`; toast styles `lib/client.js:599`; 6 built-in templates: `lib/snippets.js:27-64`.

**Symptom:** `toast` renders after `dsin-snippet-list` and before the footer, as a normal flow element, not sticky/fixed. The cards for the default 6 built-in templates typically total more than one screen in height; when the user clicks "Copy" on the first card on screen, the toast appears at the bottom of the list, outside the viewport. The card's "Used N times" updates, but that is a weak signal; if `recordUse` fails or copy fails, the toast is the only error feedback and the user cannot see it. Save/delete toasts are the same.

**Recommendation:** Make feedback fixed at the top/bottom of the panel (`position: sticky` or fixed, handling positioning under the right sidebar/small panels), or show inline status near the acted-on card; keep `role=status`/`role=alert` for screen readers. Copy failure must be reliably visible. Add a visual acceptance check with a long list.

#### M4: Insert fallback messages do not distinguish causes and discard the official API's `reason`

**Location:** `lib/client.js:788-816` (writer), `lib/client.js:1452-1475` (call and fallback), `lib/client.js:72,215` (copy); official contract: `dsh-client-ui-conversation/src/client/contract/input.ts:248-269`, `facade.ts:357-374`.

**Symptom:** `insertDraft` returns `{ ok:false, reason:'no-session' | 'unavailable' | 'no-binding' | 'blocked' | 'preserved' }` (exceptions also fall into the generic catch), but `handleInsert` does not read `reason`; whenever not `ok` it calls `handleCopy(item, true)` and shows "No input box found to insert into; copied to clipboard". Yet a common reason for the official API not returning `applied` is `blocked` (the session is submitting or destroyed), where the input box actually exists. README even already states "falls back when the input box is locked by submission", but the UI still says "no input box found".

**Recommendation:** Show different messages per `reason`: no session/no retained binding/API unavailable → "No input box found for the current session; copied"; `blocked` → "The current session is submitting; cannot insert right now; copied"; `preserved` → "Current draft preserved; content copied"; exception → with a short reason. Add tests for `requestDraftInitialization` returning `blocked`, throwing, and `sessions.binding` returning undefined, asserting that use is counted only once.

#### M5: The "use" definition, trend period, and Top name scope are not explained in the UI

**Location:** counting logic `lib/client.js:1437-1475`; block copy `lib/client.js:78-83,220-225`; trend period `lib/client.js:1002,1193-1205,1232`; Top `lib/client.js:1253-1259`; Host Top/delete keeps history: `lib/snippets.js:276-296`; README definitions `README.md:24,160,362`.

**Symptom:**

1. "Use" in "Common input usage" = **each successful copy or successful insert counts 1**, including fallback copy after failed insert; **it is not the same as sending**, nor does it include manually typing template content. The block title/subtitle only says "independent category, not affected by input type filtering", without saying this.
2. The block's trend date range reuses the statistics view's `period` state (driven by the "Last 7 days/Last 30 days" control in the "Input trend" panel above), but the block itself has no period control or label, and sits after "By hour", so users easily assume a fixed range or no relation to the control above.
3. `top.slice(0, 6)` shows only the first 6; Top includes only templates that still exist (`snippets.js:276-286`), while "Cumulative" includes historical counts of deleted templates. After the user deletes all templates, the list shows "0 entries" but "Used today / Cumulative" can still be non-zero, with no explanation in the UI.
4. Each Top item is "Used N times cumulative", while the trend/today/7-day/30-day in the same block are per-period; viewed side by side they are easily misread as the same period.

**Recommendation:**

- State in the block subtitle or tooltip: "A successful copy or insert counts 1; counts even if not sent; manual typing does not count".
- Show the current period next to the block title (e.g. "Last 7 days") or put a 7/30-day switch inside the block to avoid hidden linkage.
- Make the Top title explicit: "Most used cumulatively (top 6, current templates only)", or show all; when deleting a template, note that its historical counts remain in the cumulative total.
- When all templates are deleted, do not show only "0 entries · Used N times today" without explaining the source.

#### M6: Tag validation is server-only, English errors leak through; insufficient helper information

**Location:** client validates only name/content: `lib/client.js:1385-1391`; tag input has no `maxLength`: `lib/client.js:1581-1592`; error display `lib/client.js:1399-1402`; server validation and English messages: `lib/snippets.js:94-137`.

**Symptom:** More than 10 tags, a single tag over 30 characters, or content over 20,000 is rejected by the server on save, and the Chinese UI ultimately shows "Save failed: tag is too long (max 30 characters)" / "too many tags (max 10)". Name/content have only `maxLength`, no character count or near-limit hint; an empty tag field clears normally. Form errors appear only as one line at the top and are not tied to a specific field (`aria-invalid` is absent too).

**Recommendation:** Have the client reuse the same rules as the Host (split on Chinese/English commas, trim, dedupe, max 10, each ≤30) and show localized errors before saving; map common server error codes to localized text while keeping the original error as detail; add `maxLength`/counting or hints for name/content; set `aria-invalid` on error fields and focus the first error field. Add tag boundary tests and English UI copy tests.

#### M7: Refresh and write operations race, cards remain actionable during refresh, refresh-button copy is polluted by writes

**Location:** `lib/client.js:704-770` (load/mutate), `lib/client.js:1360` (`canEdit`), `lib/client.js:1653-1655` (`busy`).

**Symptom:**

- `useSnippets`'s `load()` discards stale responses by request id, but `mutate()` neither increments `request` nor cancels/ignores the in-flight GET. This order can occur: user clicks page-header refresh (GET in flight) → copies/saves on a card (POST completes, state updates) → the older GET returns and overwrites the state, so the UI reverts to old data (server data is correct, but local display is inconsistent until the next refresh).
- During refresh, `canEdit = !editorOpen && !mutating` is still true; card copy/insert/edit/sort/delete are all enabled; concurrent writes and reads are theoretically possible.
- For the snippets view, the page-header `busy` includes `mutating`. So while saving/deleting/copying, the header button shows "Refreshing…" and spins, which is inaccurate (it is not a refresh).
- These are narrow-window races; they rarely trigger with fast local requests, but tests should cover them.

**Recommendation:** At the start of `mutate`, increment the request sequence or discard the current in-flight GET; disable list writes during refresh (or disable the refresh button entry); make the header button's busy reflect only real loading/refreshing, with writes using a separate disabled/progress state, and do not show "Saving" as "Refreshing". Add race tests with a delayed fetch.

#### M8: Error states for a corrupt file and 404 lack an actionable recovery path

**Location:** initial error and retry: `lib/client.js:1346-1356`; statistics block error: `lib/client.js:1247-1249`; server errors: `lib/snippets.js:333-342`, `lib/index.js:184-224`.

**Symptom:**

- When the data-file JSON is corrupt or the version is unsupported, the snippets route returns 500, and the UI shows "Load failed: snippet data is not valid JSON: /path" + "Retry". Until the user fixes/removes the file, retry keeps failing; the UI does not explain "this is a data-file problem; fix or move the file".
- If an old Host is running (no `/api/dsh.voice/snippets`), the new client gets 404. Since the default view is Common Inputs, the whole panel lands on a generic "Load failed: HTTP 404" + retry, and the user cannot see the still-working Input Statistics, nor get a "update/restart the host" hint.
- In the statistics view, `commonInputs.error` shows only the error text with no nearby recovery/explanation action (only the page-header refresh).

**Recommendation:** Distinguish copy by `code` (`corrupt`/`storage`) and HTTP status; for corruption, show the file path, advice (fix the JSON, or back up and move the file away; do not delete important data directly), and "Retry after fixing"; for 404/405, mention a version mismatch and suggest updating/restarting DSH, and if necessary provide a degraded "Open Input Statistics" entry. Add rendering tests for corrupt files and 404.

### Low priority (optional optimizations)

#### L1: Focus, keyboard, and ARIA

- Opening the editor does not move focus into the first field, and focus is not returned; after confirming deletion the original button is replaced and focus falls back to body; cancel/save closing the editor also loses focus (`lib/client.js:1365-1377,1494-1506`).
- View switching uses buttons with `role="group"` + `aria-pressed` (`Segmented`); the semantics work but are closer to tabs; if full keyboard left/right switching is desired, `tablist/tab` or radio semantics are recommended.
- Card content is clipped to 180px with `overflow:auto` but is not focusable, so keyboard users cannot scroll to read very long content; adding `tabIndex=0` with an accessible name would help.
- Charts have only `role=img` plus summary/peak; exact per-day values are mouse-hover only; README already records this limitation, so keep it or consider a data table.

#### L2: Discoverability and information architecture

- The sidebar and panel icon are still a bar chart while the default view is Common Inputs; consider a mixed icon or a clearer "Common Inputs" marker.
- The title "Inputs" is wide enough but generic; the subtitle "Common inputs + Voice input + Input statistics" puts "Voice input" alongside the two views, while voice input is actually a type filter inside the statistics view; real voice is currently 0. Consider a subtitle that directly explains the relationship between the two views, such as "Save common inputs · View text/voice input statistics".
- Defaulting to Common Inputs is reasonable; if the user last stayed on Statistics, reopening returns to Common Inputs—whether to remember this can be a later option (L6).

#### L3: Time, number, and text formats

- The card's "Last used" uses `formatDateTime` (`lib/client.js:362-367,1485-1487`), which is `MM-DD HH:mm` in the browser's local timezone without a year; "Used today" and others bucket by the Host-configured `timeZone`. If the configured timezone differs from the browser timezone, the day boundary may be inconsistent. Use the same timezone as statistics and show the year across year boundaries.
- `Intl.NumberFormat` uses the default locale, not the plugin UI language; English copy has no plural handling ("1 snippets", "1 uses"). Small localization polish.

#### L4: Narrow widths/long content and visual details (static judgment)

- The storage path in `.dsin-footer` has no `overflow-wrap:anywhere` (`lib/client.js:562,1641-1643`), so a very long `$DSH_HOME` path may push the footer into horizontal scrolling.
- Multiple 11px tertiary text blocks and small `aria` titles need visual acceptance for readability in narrow panels and dark theme.
- The header/view switch is not sticky; with a long Common Inputs list, switching views or clicking "New" requires scrolling back to the top. Optional polish.
- The old review's L2 hard-coded color risk is covered by this review's H1; all other button and chart colors use host tokens.

#### L5: Client dependency declarations (not a defect, optional)

`package.json`'s `dsh.client.inject` does not explicitly list `@deepseek-ai/dsh-client-ui-session` and `@deepseek-ai/dsh-client-ui-conversation`, but the client uses them through `useSessions` and `ctx.get('conversation')`. The current code guards at runtime on all paths: when missing, it falls back to copy and does not crash. If explicit dependency order is desired for "insert", declare these two client inject edges; otherwise document in README that this is an optional capability. Do not block the plugin from loading in minimal combinations because of the declaration.

#### L6: Future enhancements

- Reopening the panel always returns to Common Inputs (remembering view/last edit is a separate discussion).
- The Common Inputs view has no auto-refresh; multi-tab/cross-window changes update only on manual refresh or reopen. To match the statistics view, reuse periodic refresh or listen for visibility.
- No search/filter, import/export, or drag-and-drop sorting; README known limitations, can iterate later.

---

## 3. Suggested change order

### Before delivery (blocking or low-cost must-fix)

1. **H1**: Use `--dsw-alias-button-primary-fill` / `--dsw-alias-button-primary-hover` + `--dsw-alias-label-primary-foreground`, remove bare `#fff` and `filter`; visually accept "New" and "Save" in dark theme.
2. **H2**: Restore editor drafts across unmount (sessionStorage or module-level) and add dirty/`beforeunload` protection; scroll and focus on editor open; confirm cancel when dirty. Fix "editing a lower card cannot see the editor".
3. **M1**: Use `snippets.usageEmpty` when usage is zero; add a rendering test.
4. **M2**: Fix the footer and README privacy wording to distinguish "template file" from "user input after sending".

### First iteration

5. **M4** Distinguish insert-failure causes and surface `reason` in the message (especially `blocked`).
6. **M3** Make toast feedback fixed/sticky and visible in the viewport, or inline status; copy failure must be visible.
7. **M5** Add UI notes for "use = copy/insert, not send", "trend period", and "Top: first 6/current templates only/cumulative includes deleted".
8. **M6** Client-side tag validation + error localization + field-level errors.
9. **M7** Fix refresh/write races and refresh-button semantics; add delayed-request tests.
10. **M8** Recoverable error states for corrupt files/version mismatch.

### Acceptance method

- After installing to a test profile, check at least the following in the real Web GUI:
  - contrast of "New common input" and "Save" in light/dark themes;
  - cell wrapping, button wrapping, and editor visibility at 375/768/1024/1280 widths and with the right sidebar open;
  - toast visibility for copy/save/delete with a long list of 6 built-in + 22 custom templates;
  - draft behavior when switching away from the sidebar and back, refreshing the page, and cancel/save in the editor;
  - `blocked` fallback when clicking "Insert" while the input box is submitting;
  - keyboard Tab order, editor open/close focus, delete-confirmation focus;
  - error states for corrupt data files and old Host 404.

---

## 4. Test gaps (most worth adding)

1. **Insert returns `blocked` / `preserved` / throws**: assert messages distinguish causes, use count is triggered only once, and copy fallback still happens. Existing tests cover only "no session/no input" and `applied`.
2. **Zero-usage empty state**: with `commonInputs.usage.total = 0` and an all-zero trend, assert "No usage records yet" is shown and no empty bar chart is rendered (currently fails).
3. **Editor state restoration**: draft preserved across view switching (should pass); restore or confirm behavior when switching away via the sidebar and back/refreshing.
4. **Paste/tag boundaries**: empty name/content, more than 10 tags, tags over 30 characters, Chinese-comma separation; assert localized errors, no POST, and field-level hints.
5. **Refresh race**: delay GET, complete a copy/update during it, then resolve the old GET; assert the UI keeps the new state (currently fails); write buttons disabled during refreshing.
6. **Double click/concurrency**: quickly double-click save or insert; assert only one POST and one count; other actions disabled during `mutating`.
7. **Error states and recovery**: corrupt JSON → 500 copy and path hint; `/api/dsh.voice/snippets` 404 → version/restart hint, or degrade to the statistics view.
8. **Delete confirmation**: cancel keeps the card; after deleting the last entry, empty state and summary (including today's use/cumulative for deleted templates) are consistent; confirmation-button focus.
9. **Top list boundary**: with 7+ used templates only the first 6 show (if kept); after deletion Top omits it but cumulative still counts; assert no content is returned.
10. **English UI rendering**: at least assert new view, empty state, insert fallback, and tag errors under `en` (currently only key sets are checked, not rendering).
11. **i18n/format**: "last used" across year boundaries and when the timezone differs from the phone's local timezone (if testable); number formatting.
12. **Visual/accessibility (non-jsdom)**: dark theme, narrow panels, right sidebar, toast visibility, and focus behavior still need real-browser acceptance and cannot be replaced by unit tests.

---

## 5. Passed checks

### Compared with the v0.1 review

- **H1 (v0.1 trend tooltip definition) fixed**: `TrendChart` uses filtered count/chars/tokens/duration by `type`; rendering tests cover all/text/voice and voice duration.
- **H2 (v0.1 narrow-screen labels and breakpoints) fixed**: uses `@container` panel container queries, x-axis labels moved out of bar columns, 5 evenly spaced labels for 30 days, and 0/6/12/18/23 for 24 hours.
- **M1–M5 confirmed in code**: input metrics and today's sessions grouping and scope copy, default voice summary card, manual refresh no longer sends `refresh=1`, scan warning and retry, footer diagnostics collapse, and refreshing state.
- **L2**'s hard-coded color risk reappeared with the new primary button and was upgraded to this review's **H1**.

### New feature main flow

- **Insert API used correctly**: `ctx.get('conversation').input.requestDraftInitialization(binding, { prompt, whenDraftExists:'append' })`, with `binding` obtained from `ctx.get('sessions').binding(sessionId)`; consistent with the existing usage in host `dsh-client-ui-user-questions`. The official return values are `applied | preserved | blocked`; the plugin treats only `applied` as success and falls back to copy otherwise—the direction is correct (copy issues in M4).
- **Current session selection is correct**: `useSessions` picks sessions with `retainedBy.mainView > 0`, consistent with the host `DocumentTitle` selection; the main view is retained by `dsh-client-ui-workspace`'s `navigation.ts:574`, so even when the current main panel is not a conversation, opening "Inputs" still finds the target session.
- **Returns to the conversation after insert**: `layout.selectPanel(null)` is the correct use of the host API; the `client.render` test verifies it is called once and returns to the conversation on `applied`.
- **Lazy loading and view retention**: the statistics view requests `/api/dsh.voice` only when switching to "Input Statistics"; the two views stay mounted via `hidden`, so filters/period/editor state are not lost; switching back to statistics refetches, so common input usage data is not noticeably stale.
- **Default view**: Common Inputs by default, prioritizing the new feature; view-switch copy and `aria-label` are explicit.

### i18n and data

- Chinese/English dictionaries have **140/140 identical keys**; new title, subtitle, view, empty state, errors, confirmations, hints, and aria copy all go through `tt()`; only server error strings are not localized (M6).
- The statistics endpoint's `commonInputs` contains only `count/usage/trend/top/storagePath`; `top` contains only id/name/useCount/lastUsedAt, not content; Host tests assert there is no template content in the payload. Inserted text does not enter the `commonInputs` summary (only use counts); after inserting and sending, it enters session statistics count/character/token aggregation as ordinary user input, but statistics still does not store content.
- The definition that session statistics do not store content is unchanged by this feature; `lib/core.js` fields are the same as the old version.

### Storage and error paths

- The JSON store seeds 6 built-in templates when missing for the first time; an existing file (including `items: []`) is not refilled; writes use a temp file + rename, directory `0700`/file `0600`; write queue is serial; corrupt/unsupported versions do not overwrite the original file. Tests cover this fully.
- The statistics endpoint still returns statistics with an error when reading commonInputs fails; snippets route errors carry status codes. `emptyCommonInputs` fields match UI consumption.
- The `dataFile` default path matches README; `$DSH_HOME`/`~/` expansion and the `seed:false` CLI behavior are tested.

### Visuals and performance

- Colors all use host `--dsw-alias-*` (with fallbacks), and the used aliases are defined in the host theme; fonts use host `--dsw-font-family` / `--ds-font-family-code` (also with fallbacks); no chart/UI libraries imported. Apart from H1's bare `#fff`, no other hard-coded foreground colors found. CSS classes consistently use the `dsin-` prefix, styles are removed on unmount; `prefers-reduced-motion` is handled.
- Responsive uses container queries + narrow-viewport fallback; the structure of type filtering, trend, hourly distribution, workspace/model, and Common input usage panels is consistent with the old statistics.
- Statistics still keeps text/voice/other, and "Voice 0" is visible when real logs have 0 voice; this round's CLI/tests confirmed no regression.
- Apart from H1's primary button, no new high-contrast token risk found; H1's contrast problem is certain (1.05:1).

### Automated verification results

- `npm test`: **46/46 passed**.
- Read-only CLI: 90 logs, today 23 entries (text 23 / voice 0 / other 0), cumulative common input usage 0.
- i18n keys: ZH/EN 140 each, identical.
- Zero-usage rendering probe: confirmed M1 (7 empty bars, no empty-state copy).

---

## 6. Conclusion

**Implementation completeness is fairly high; main flow, insert API, storage, and privacy calculations all passed code and test checks; but 46/46 jsdom tests cannot be treated as deliverable visual acceptance.**

- **Blocking (must fix): H1, H2.** H1 makes "New common input" and "Save" unreadable in dark theme; H2 silently loses unsaved edits when switching the sidebar/refreshing, and has a usability issue where "editing a lower card cannot see the editor".
- **Low-cost must-fix: M1, M2.** M1 is an empty-state logic error visible on first use; M2 is inaccurate wording for a core privacy promise.
- **After fixing the four items above, overall deliverable.** M3–M8 are user-perceivable feedback/definition/race/validation improvements, recommended for the first iteration; L1–L6 are optional optimizations.
- **Final acceptance still needs a real browser**: dark theme, narrow panels/right sidebar, toast visibility, editor focus, and data protection when leaving the panel; jsdom cannot prove these. After installation, visually confirm per the Section 3 acceptance checklist, and note that the local `patchReload: startup` requires restarting dsh-web after updating to complete acceptance; until then, do not assume the running UI is updated just because the version in the profile directory changed.

**One-line conclusion:** **Deliver after fixing H1, H2, M1, M2; everything else does not block.**

---

## Implementer follow-up (2026-12-23)

The following records only the changes made after the review and does not change the original review conclusions above.

- **H1 fixed**: `.dsin-btn-primary` now uses host `--dsw-alias-button-primary-fill` / `--dsw-alias-button-primary-hover` and `--dsw-alias-label-primary-foreground`, removing hard-coded white text and `filter: brightness()`; added static token assertions.
- **H2 fixed**: editor drafts are written to the current tab's `sessionStorage` and restored after panel unmount/refresh (with an "Unsaved draft restored" notice); opening the editor scrolls and focuses the name input; added a `beforeunload` prompt; canceling a dirty editor requires confirmation; added jsdom tests covering draft restoration across unmount and dirty cancel.
- **M1 fixed**: `usage.total === 0` shows "No usage records yet"; total usage > 0 but current period 0 shows "No usage records in this range"; added a rendering test confirming empty bar charts are no longer rendered.
- **M2 fixed**: footer and README distinguish "the template file itself is not in session logs" from "after inserting and sending, it becomes an ordinary user message and enters the session record".
- **M3 fixed**: toast changed to visible `position: sticky`; error toast uses `role="alert"`.
- **M4 fixed**: insert fallback shows different messages for `blocked` / `preserved` / unavailable / exception causes; `handleCopy` accepts a localized key and parameters; added a `blocked` path test (counts use once, does not return to the conversation).
- **M5 fixed**: the usage block adds a period control (shared with the input trend), the Top title "Most used cumulatively (top 6, current templates only)", and a visible note "a successful copy/insert counts 1 (even if not sent); cumulative includes deleted templates; Top lists current templates only".
- **M6 fixed**: the client validates tag count/length with the same rules as the Host and localizes errors; validates name/content length before saving; form adds length hints, `aria-invalid`, and focusing the first error field; server errors are mapped to localized copy by message.
- **M7 fixed**: `mutate` increments the request sequence so in-flight GETs cannot overwrite write results; card writes are disabled during refresh; header button shows "Refreshing…" only during real loading/refreshing, while writes only disable/show a separate state; added a test that copy is disabled during refresh.
- **M8 fixed**: the client parses non-2xx response bodies and appends the HTTP status; `404` notes a possible old Host and keeps the "Input Statistics" degraded entry; corrupt/unsupported versions advise backing up and fixing/moving the data file; added rendering tests for 404 and corrupt data.
- **L4 partial**: footer adds `overflow-wrap:anywhere`, so long storage paths no longer force horizontal overflow.
- **Not yet addressed (low priority)**: L1 full focus return/chart keyboard-accessible data table; L2 icon/subtitle information-architecture adjustment (subtitle retained per user request); L3 "Last used" in local browser timezone and English plurals; L5 explicit `dsh.client.inject` declaration; L6 view memory, Common Inputs auto-refresh, search/import-export/drag-and-drop.
- **Tests**: `npm test` currently **55/55** passing (46/46 when this file was reviewed; 9 tests were added later). Real-browser acceptance of dark theme, narrow panels/right sidebar, toast visibility, focus, and data protection when leaving the panel is still needed.
- **Deployment addendum (2026-12-23 09:23)**: the running dsh-web with the old Host was repaired by filling in the profile's `lib/snippets.js` + HMR `plugin_manager set_plugin` hot-recomposition, without restarting dsh-web; `/api/dsh.voice/snippets` went from 404 to 200, and the 6 built-in templates were written to the local JSON. A browser page refresh is sufficient.
