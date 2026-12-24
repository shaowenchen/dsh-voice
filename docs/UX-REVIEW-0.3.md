# Input Plugin v0.3.0 UI/UX Review (Common Inputs Entry Next to the Input Box)

> Historical note: this review was written before the repository history was reset to a single initial commit; commit hashes mentioned below refer to the pre-reset history.

- Review date: 2026-12-23 (Asia/Shanghai)
- Review target: `dsh-voice@0.3.0` (working tree before the repository history reset), running on DSH `0.3.0-rc.4`
- Review method: read-only review + read-only verification; **did not modify plugin code, did not install/update the profile, did not restart dsh-web, did not touch `~/Code/dsh-tasks-plugin`**; only wrote this file
- Review scope: the newly added `conversation.composer.dock` entry (`ComposerQuickInputs`), related CSS/i18n, registration parameters, `dsh.client.inject` changes, and regression risk to the existing Common Inputs panel and statistics view. Does not extend to unimplemented slash commands or other features.

**One-line conclusion:** The new entry points in the right direction, the slot/API contract lines up, the menu does not display template content, and the in-scope main flow and fallback copy are basically usable; however, clicking the entry and template buttons steals input-box focus (H1), and the inline menu in the centered horizontal dock shifts the trigger button and activity/usage sideways while growing the composer taller (H2). The conclusion is therefore **deliver after fixes**, not blocked; fix both H items, handle the first round of M items, and do one real-browser visual acceptance before pushing.

---

## 1. Scope and evidence

### Read

- `lib/client.js`: `ComposerQuickInputs` (1954-2098), composer CSS (721-733), `composer.*` Chinese/English dictionaries (57-69, 230-242), `conversation.composer.dock` registration (2205-2213), `useSnippets` (830-911)
- `test/client.render.test.mjs`: two composer tests for insert success/fallback copy (810-866), plus rendering-test helpers
- `test/client.test.mjs`: registration, id/order/label, i18n key assertions (107-174)
- Reference entry and test notes next to the input box in `package.json`, `.github/workflows/ci.yml`, and `README.md`
- `docs/UX-REVIEW-0.2.md`, `docs/UX-REVIEW.md` (for comparison with existing standards and privacy definitions)
- Read-only host source (`@deepseek-ai/dsh-client-ui-conversation`):
  - `src/client/contract/slots.ts:311-320`: `conversation.composer.dock` definition
  - `src/client/skeleton/InputBar.tsx:197-226,332-352,602-604`: dock rendering, focus restoration, and the in-card `keepFocus` mode
  - `src/client/input/editor/view-binding.ts:178-181`: `keepDraftFocus`
  - `src/client/input/facade.ts:183-190,379-383`: real implementation of `InputActions` and `sessionAcceptsInsertion`
  - `src/client/contract/input.ts:277-293`: `captureInsertion`/`insertText` contract
  - `src/client/skeleton/InputBar.module.css:13-33`, `src/client/skeleton/ConversationRoot.module.css:444-446`: dock layout and root container clipping

### Verification performed

1. `npm run test:ci`: **56/56 passed**; running `test/client.render.test.mjs` + `test/client.test.mjs` separately: **23/23 passed**.
2. `cordis_inspect` (Client / Slots / `listSubTree`, around 2026-12-23 09:45): `conversation.composer.dock` exists, with occupants `activity` (order 0), `usage` (order 1), and `dsh-voice-quick` (order 2, active); the slot's `standardProps` includes `inputActions`.
3. Host implementation check: `insertText(text, span)` returns boolean synchronously, and returns false only when `frozen(phase)`, `disposed`, or `span.draftRev !== this.rev`; `captureInsertion()` returns the current selection plus `draftRev`.
4. Host dock style check: `.dock` is a horizontal flex with `justify-content:center`, with a minimum row height of `22px + font-delta`; the host's own in-card buttons use `onMouseDown={keepFocus}`/`keepDraftFocus` to prevent focus stealing, but the dock is outside the card's `onCardMouseDown` scope.
5. The **200** evidence for Host routes `/api/dsh.voice` and `/api/dsh.voice/snippets` comes from the logged-in session described in the task; a `curl` without session credentials returned **401** this time, and the 200 was not independently replayed.

### Evidence limits

- This environment has **no browser-control/screenshot capability**; this review did not open, operate, or visually inspect the Web GUI; all visual, layout, focus, and dark-theme conclusions come from plugin CSS, host source, and jsdom tests.
- jsdom does not compute layout and does not really move focus; existing tests render `composer.component` directly with fake `inputActions`, so they verify component structure and copy but cannot replace the real Lexical editor, real slot standard props, or browser focus behavior.
- The task description said the composer entry code "may not yet be live via HMR/page refresh". The client Slots read this time already show `dsh-voice-quick` as active, meaning **at least the registration on the connected page has taken effect**; but this does not mean the page has rendered the button, much less that visual/interaction behavior is verified. "Whether it shows at runtime" is not treated as a code defect. Final confirmation still requires a visual check after refresh.
- Dark/light themes were checked only at the token level, with no actual contrast screenshots; narrow screens, right sidebar, embedded views, and touch behavior have no real layout data.

---

## 2. Main flow and state checks

| Stage | Code behavior | Review conclusion |
| --- | --- | --- |
| Entry visibility | dock order 2, button copy "Common inputs", in the official dock below the conversation input box | Visibility and naming basically hold; it follows activity/usage and uses a noun rather than an action label (see L1) |
| Open menu | Clicking the trigger toggles `open`; the menu renders inline below the button | Function works, but expanding changes the entire row's width and height (H2) |
| Loading/empty/error retry | Reuses `useSnippets`'s `loading`, `error`, and `items.length===0` states; the error state has a retry button | States exist; the empty state lacks guidance to add in the main panel, and the error state lacks the main panel's 404/version-mismatch hints (M2, L4) |
| Insert success | `captureInsertion()` → `insertText(item.content, span)`; on success records use, closes the menu, shows "Inserted into the input box" | API call is correct; focus is lost after insert (H1); the success message is blocked by `recordUse`'s network round trip (M1) |
| Insert failure/fallback copy | Calls `copyTextToClipboard` when `inputActions` is missing, `captureInsertion`/`insertText` throws or returns non-true | Fallback logic works; the two rendering tests cover the `insertText` returning false path (810-866) |
| Copy failure | Shows "Copy failed; select the text manually to copy", menu stays open | Copy is not actionable: the menu by design does not show content, so the user has nowhere to "manually select text" (M2) |
| Use counting | Calls `recordUse` once after successful insert or successful fallback copy; copy failure is not counted | No double counting and no false count on copy failure; when `recordUse` fails, the count is silently lost and menu close/message is blocked (M1) |
| Escape/click outside | Wrapper `onKeyDown` handles Escape; when open, registers a `document` `mousedown` listener to close | Works when the mouse moves in/out of the menu; Escape only bubbles when focus is inside the wrapper subtree (especially important to change to a document-level listener when fixing H1) |
| Privacy | The menu renders only `item.name` and `item.tags`; `recordUse` sends only id; no template content logged on the client | No content leakage found into menu/DOM/logs; fallback copying to the clipboard is an explicit user action |

---

## 3. Findings (by priority)

### Priority summary table

| ID | Priority | Problem |
| --- | --- | --- |
| H1 | High | Clicking the trigger/template button steals editor focus; after insert, focus falls to body, interrupting keyboard and continuous-input flows |
| H2 | High | When the inline menu expands in the centered horizontal dock, it shifts the trigger button and activity/usage sideways and grows the composer taller; may clip in narrow containers |
| M1 | Medium | Success feedback and menu close are blocked by the `recordUse` network POST; no timely feedback on slow/failed networks |
| M2 | Medium | The empty state has no entry guidance; the copy-failure copy tells the user to "manually select text", but the menu does not show content |
| M3 | Medium | `id="dsin-composer-list"` and `aria-controls` are hard-coded; multiple composer instances will duplicate them |
| M4 | Medium | Tests cover only insert success and `insertText` returning false, missing key states, focus, and fallback-failure paths |
| M5 | Medium | README's description "if the input box is locked, copy" is broader than `insertText`'s real contract |
| M6 | Medium | The new CI workflow only listens to `master`, while the current working branch is `main` |
| L1 | Low | The entry is acceptable but not optimal discoverability: noun label, no expansion indicator, placed after the statistics readouts |
| L2 | Low | The trigger button's font size/line height do not follow the host dock's secondary font variables, and its height exceeds the host's 22px baseline |
| L3 | Low | Each conversation mount issues an extra GET for snippets; opening the menu does not refresh, so stale data may show |
| L4 | Low | The composer error state has no recovery hint for 404/host version mismatch (the main panel does) |
| L5 | Low | Only names/tags are shown, so duplicate-name templates are hard to tell apart; the menu collapses after one insert, so consecutive inserts require reopening |

### High priority (must fix)

#### H1: Clicking the entry and template buttons steals input-box focus, and it does not return after insert

**Location:** `lib/client.js:2071-2077` (trigger button), `lib/client.js:2051-2061` (template button), `lib/client.js:1993-2027` (insert/close/message). Host comparisons: `dsh-client-ui-conversation/src/client/skeleton/InputBar.tsx:332-352` (in-card buttons use `keepFocus`/`onCardMouseDown` to keep focus), `InputBar.tsx:602-604` (dock is outside the card), `input/editor/view-binding.ts:178-181` (`keepDraftFocus`).

**Reproducible scenario (code-provable; exact browser differences need confirmation):**

1. Use the mouse to click the input box to focus it, then click the "Common inputs" trigger button. The plugin button is an ordinary `<button>` in the dock, outside the host card's `onCardMouseDown`/`keepFocus` protection, so the browser moves focus from the editor to the button.
2. Click a template in the menu. At this point `insertText` can only manipulate the draft through `captureInsertion`/`insertText`; `SessionInputShell.insertText` does not re-focus the editor (`InputBar.tsx:197-226` auto-focus depends only on `locked/sessionId/editor/mobile` and `machineBusy` transitions, not on draft updates).
3. The menu closes, the clicked template button unmounts, and focus falls to `document.body`. The text is inserted, but the user must click the input box again before continuing to type.
4. The keyboard path reproduces more reliably: Tab to the trigger → Enter to open → Tab to an item → Enter to insert; after the item unmounts, focus necessarily leaves the component. Closing with Escape also does not return focus to the trigger or input box.

**Impact:** This is not a pure styling issue. `captureInsertion` depends on the editor selection; losing focus may itself make caret retention inconsistent across browsers/editors (needs browser verification), and even when insert succeeds the user loses the continuous "click once and keep typing" operation. The user's goal is to change the plugin from "leave the conversation and go to the main panel" to "insert directly next to the input box"; H1 adds one refocus step per use, especially noticeable for keyboard users.

**Recommendation:**

- Add `event.preventDefault()` on mouse `onMouseDown` for the trigger and template buttons (equivalent to the host's `keepDraftFocus` effect), so mouse clicks do not steal editor focus; this also reduces the risk of clearing the selection.
- When closing the menu (insert success, Escape, click outside): if the editor does not currently have focus, at least return focus to the trigger; if the host later provides a focus API, prefer returning to the editor. The trigger remains in the DOM after the menu closes, so restoring focus is cheap.
- If adopting "keep editor focus", Escape cannot rely only on the wrapper's `onKeyDown` (the editor is not in the wrapper subtree, so key events will not bubble there). Register a document-level `keydown` listener while `open`, and clean it up on unmount/close.
- Add a minimal structural test that does not need a real browser: trigger/item calls `preventDefault` on `mousedown`; after Escape close, focus at least remains within the component. Final real focus behavior still needs manual browser acceptance.

#### H2: The inline menu stretches the centered dock, the trigger and existing statistic readouts jump together, and narrow containers may clip

**Location:** `lib/client.js:721-733` (CSS), `lib/client.js:2064-2097` (wrapper and menu structure). Host comparisons: `dsh-client-ui-conversation/src/client/skeleton/InputBar.module.css:13-33`, `ConversationRoot.module.css:444-446`.

**Symptom:**

- The host `.dock` is `display:flex; justify-content:center; align-items:center; gap:12px`.
- When closed, `.dsin-composer`'s width is about the trigger button's width (about 88px); when open, the menu `width:min(340px,80vw)` becomes the wrapper's largest content width, so the wrapper suddenly becomes about 340px. Because the row is still centered, the trigger itself moves left by about `(340 - 88) / 2 ≈ 126px`, and activity/usage on the same row move left too; the mouse is still at its original position while the click target has already jumped away.
- The menu and the 2.6-second success message are both inside the wrapper, so inline expansion grows the composer overall; the host dock was meant to reserve a fixed 22px row height for statistic readouts, and the plugin trigger itself is about `12px×1.4 + 8px padding + 2px border ≈ 27px`, already exceeding that baseline, with larger changes while the menu/message is shown.
- In narrow containers (e.g. the conversation area squeezed by the sidebar, embedded views, or side-by-side views), `width:min(340px,80vw)` uses **viewport** units rather than conversation container width; if 340px exceeds the dock's available width, the menu may extend outside the root container, and the host `.root[data-phase='active']` is `overflow:hidden` (`ConversationRoot.module.css:444-446`), so the excess is clipped. The menu itself has `max-height:280px; overflow:auto`, so vertically it mainly grows rather than scrolling the viewport; the real risk is horizontal and in narrower/shorter viewports.

**Impact:** This is a visual jump on every menu open, not just on extremely narrow screens. Users see "click button → button and statistic numbers shift left as a whole → input box pushed up → menu appears elsewhere". The host source explicitly treats the dock row height as a stable readout row, and this entry violates that constraint.

**Recommendation:**

- Prefer a floating layer/popover anchored to the trigger: reuse the slot standard prop `useDocumentPortal` to render the menu into `document.body` (host slot docs also explicitly say fixed overlays must use a portal because the composer container clips them), or follow the host's recommended Menu convention; this avoids displacement and is unaffected by `overflow:hidden`.
- If inline expansion is kept, at least decouple the menu from centered row-width calculation (e.g. fix the wrapper to the trigger width and absolutely position the menu with a z-index; or make menu width follow the container rather than `80vw`), and add container queries for the menu/message position and max height. Note the host clips fixed/absolute elements at the root too, so a portal is needed or the container `overflow` must be confirmed to allow it.
- The trigger height should return to the host dock's 22px readout-row convention, or explicitly be allowed to grow and be documented in README; otherwise every open/close changes the composer height.
- This item needs browser screenshots in light/dark, 320-400px viewports, with the right sidebar open and narrow conversation areas; currently only the source-level layout mechanism can be confirmed.

### Medium priority (recommended for the first round)

#### M1: Success feedback and menu close are blocked by the use-count POST

**Location:** `lib/client.js:2005-2013`, `lib/client.js:2020-2026`, `lib/client.js:878-902` (`mutate`'s `setMutating` and fetch).

**Reproduce:** Delay `POST /api/dsh.voice/snippets` (`op:'use'`) by 3 seconds, or make it fail. The insert/copy has actually succeeded, but the menu stays open, the template item is locked by `disabled: mutating`, and the success message waits for the network response; on failure there is no "use count not written" notice. There is no timeout when the network hangs, so the menu may remain unchanged for a long time.

**Recommendation:** Close the menu and show the message immediately after insert/copy success; make `recordUse` a background fire-and-forget (keeping catch to swallow errors) so it does not determine main-flow feedback; if the product needs visible "count failed" information, use a non-blocking low-priority notice. At minimum, keep "success" feedback and "counting" as two independent steps. Add a slow-network/failed-network rendering test.

#### M2: Empty-state and copy-failure copy both lead users to a dead end

**Location:** `lib/client.js:2043-2044` (empty state shows only "No common inputs yet"), `lib/client.js:65` (empty-state copy), `lib/client.js:2015-2018` + `lib/client.js:69` (copy-failure message).

**Symptom:**

- New users open the menu and see "No common inputs yet", with no entry telling them where to add any. The main panel's empty state has hint text and a new-entry action; the composer's does not.
- The menu by design shows only name/tags (`2058-2060`), not `item.content`. Yet on copy failure it says "Copy failed; select the text manually to copy"—the user cannot see any selectable text in the current menu and must leave the conversation to find the template in the "Inputs" main panel.

**Recommendation:** Add a hint like `composer.emptyHint` (e.g. "Add or manage templates in the Inputs panel in the left sidebar"), preferably with an action that closes the current view and opens the main panel (if the plugin can navigate via existing `ctx` capabilities; if navigation is unavailable, at least give clear instructions). Change `composer.copyFailed` to actionable copy pointing to the main panel, e.g. "Copy failed; open the template in the Inputs panel and copy it there". Do not put content back into the composer menu for this message.

#### M3: Hard-coded menu id will duplicate with multiple composer instances

**Location:** `lib/client.js:2075` (`aria-controls:'dsin-composer-list'`), `lib/client.js:2080` (`id:'dsin-composer-list'`).

**Risk:** If multiple composers appear on the same page (embedded views, side-by-side/multi-session views, future multiple InputBar occurrences), the two menus share the same id, making `aria-controls` ambiguous; when closed, `aria-controls` also points to a node that does not exist. The main visual currently usually has only one composer, so this is medium priority for now.

**Recommendation:** Generate the menu id with React `useId()` and bind `aria-controls` to `id`; or output `aria-controls` only when `open`. Also confirm whether `role=group` + ordinary button disclosure semantics are sufficient (currently reasonable; no need to switch to menu/menuitem and add arrow-key handling just for this).

#### M4: The two new rendering tests still miss key paths and bypass real slot props

**Location:** `test/client.render.test.mjs:810-866`; `test/client.test.mjs:157-172`.

Currently covered:

- Insert success: `captureInsertion` called once, `insertText` receives content and span, exactly one `op:'use'`, success message, menu closes.
- `insertText` returns false: clipboard path, fallback message, exactly one `op:'use'`, menu closes.

Still missing:

- `inputActions` is `undefined` (a runtime path independent of `insertText` returning false);
- `captureInsertion` or `insertText` throws;
- clipboard write fails (should have no `recordUse` and keep the error message);
- `recordUse` POST fails/delays (M1 regression);
- menu loading, empty state, first-load failure + retry;
- Escape, click outside, focus behavior;
- menu DOM does not contain template content (existing tests do not explicitly assert `SUMMARY_CONTENT` is absent from the container);
- duplicate id/aria-controls with multiple composer instances.

Also, both tests call `React.createElement(composer.component, { inputActions })` directly and do not go through the host's `renderSlot` standard-props injection. They prove the component works, not that the real registration path definitely passes `inputActions` to it (this review confirmed the contract through host `standardProps` and Slots checks, but plugin tests themselves cannot cover it). If the host cannot be introduced into the plugin repository, at least keep a "real page manual smoke test" acceptance item.

#### M5: README's "if the input box is locked, copy" is broader than the real contract

**Location:** `README.md:54-56` ("automatically copy to clipboard when `inputActions` is unavailable, the input box is locked, or insert returns failure"); host contract: `dsh-client-ui-conversation/src/client/contract/input.ts:285-293`, `input/facade.ts:183-190`, `input/facade.ts:379-383`.

`SessionInputShell.actions.insertText` checks only `frozen(snapshot.phase)` (`adjudicating`/`submitting`/`sending`), `disposed`, and `span.draftRev`; it does not check `sessionAcceptsInsertion()` (removed, non-resumable subagents, and `composerBlock`, e.g. a liveshare viewer's read-only composer). Therefore:

- Submit/send-lock scenario: returns false, falls back to copy as documented—correct.
- Scenarios where the composer is only disabled by UI states such as `composerBlock`/removed but the phase is not frozen: insert may still succeed and count instead of copying; the button is also always shown (not hidden/disabled based on lock state).

This does not necessarily require adding host-internal checks in this entry (the plugin cannot get the non-standard `composerBlock` prop), but at least the README wording should change to "fall back to copy on submit/send lock, draft revision change, or `insertText` returning failure", rather than promising to cover all UI locks; if it can be determined within standard props, then decide whether to hide/disable the entry in a disabled composer. This is an edge/document-accuracy issue, not a main-flow failure.

#### M6: CI listens only to `master`, while the current branch is `main`

**Location:** `.github/workflows/ci.yml:4-6` (`branches: [master]`); current `git branch --show-current` is `main`, and locally only `main` exists.

`pull_request` still runs, but checks on pushes to `main` will not trigger; this makes people think CI covers the release path. Change to `main`, or list `[main, master]` (if the remote still keeps the old branch). Also, `test:ci` explicitly excludes `test/install.test.mjs`, which needs the local DSH CLI; README already explains this, and it is an acceptable trade-off; this review only needs confirmation that the exclusion is intentionally retained.

### Low priority (optional)

#### L1: Entry copy and order

order 2 puts the entry after activity/usage, does not replace existing host items, and does not conflict with order 0/1; from an engineering robustness standpoint this is appropriate. The copy "Common inputs" matches the main panel title, with an `IconText` beside it (already `aria-hidden`). However, it is a noun rather than an action, and the closed state has no arrow/hint, so new users may at first see it as a section label. Consider:

- Adding a `title` or `aria-label` "Insert common input into the current input box";
- Adding a small expansion arrow/chevron (if inline expansion is kept);
- If user feedback says it is hard to find, consider moving order earlier than the statistic pills; this would change the host's visual rhythm and is not recommended for the first round.

#### L2: Visual tokens and font sizes

The new CSS uses `--dsw-alias-*` and has no obvious hard-coded colors (fallback values are used when tokens are missing, consistent with the repository's existing style); the error color uses `--dsw-alias-state-error-primary` too. But `font-size:12.5px`, `11.5px` and `line-height:1.4/1.5` do not follow the host's `--dsh-content-font-size-secondary`/`--dsh-content-font-delta-secondary`, and the trigger height does not fall within the dock's 22px baseline (also affecting H2's height). Consider using host secondary font variables for composer-specific styles, and confirm contrast in light/dark themes and enlarged-font settings. Menu titles/tags forced to 11px are also small for readability; no pixel-level verification this time.

#### L3: Data refresh and extra requests

`useSnippets` calls `load()` on component mount (`lib/client.js:870-876`), so each conversation mount issues one GET for `snippets`; opening the menu does not reload. The upside is data is usually available when opening; the cost is extra requests on conversation switches/multiple instances, and after editing templates elsewhere (main panel or another tab), the composer menu may show an old list until the component remounts. Consider a silent refresh on `open` (keep the old list, errors do not affect shown items), or share a cache with the panel.

#### L4: Error recovery on version mismatch

The composer load failure shows only `Load failed: {message}` + Retry; the main panel has a dedicated "version mismatch" hint for 404/old hosts. This reuses the same `useSnippets`, so the composer's error state can get the same recovery advice to reduce repeated retries.

#### L5: Menu content and consecutive inserts

By design only names/tags are shown, keeping content out of the composer; this is a reasonable privacy boundary, but duplicate-name templates can only be distinguished by tags. For future enhancement, show a one-line truncated preview in a hover/focus overlay (still not persistently in the DOM), or show `useCount` on the template object. Also, the menu collapses after each insert, so inserting multiple templates in a row requires reopening; this is a reasonable default for single inserts, but if target users often combine templates, an optional "stay open after insert" behavior could be considered.

---

## 4. Regression and boundary conclusions

- **Main panel/statistics:** the composer uses an independent `useSnippets` instance and does not read/write the panel's local state; the added registration only changes `registrations` from 2 to 3, and all existing panel rendering/statistics tests (23 client tests, 56 CI tests) pass with no mutual impact found.
- **Only new side effect:** each conversation composer mount issues an extra GET for snippets (L3); if the main panel and conversation are mounted at the same time, two different caches may exist.
- **`dsh.client.inject` adds `@deepseek-ai/dsh-client-ui-conversation`:** reasonable, because that package owns the `conversation.composer.dock` slot; the plugin does not import it directly, only declares the client dependency. The cost is binding the whole plugin (including the sidebar main panel) to that package; in a normal Web profile the package necessarily exists, so risk is low. The `package.json` version 0.3.0, `test:ci`, and README test notes are basically consistent; the only obvious inconsistency is the CI branch (M6).
- **No `inputActions`/input box unavailable:** code falls back to clipboard; tests cover only `insertText` returning false, not a complete absence of `inputActions` (M4).
- **Locking:** submit/send phase locking returns false and falls back; other UI `composerBlock` states are not equivalent to `insertText` failure (M5).
- **Network failure:** load failure has retry; `recordUse` failure is silently swallowed but delays closing/message (M1); template content is not sent to the use-count request.
- **Privacy:** only `id`, `name`, `tags`, and list display enter the menu; content is used only for `insertText` or clipboard fallback. No path found that leaks template content via `console`/storage/title.

---

## 5. Test coverage and verification boundaries

### Covered by tests

- Three slot (sidebar/main/composer) registrations, composer id/order/label, style install/release, Chinese/English dictionary key-set consistency: `test/client.test.mjs`.
- Composer item click → `captureInsertion`/`insertText` → one `op:'use'` → success message and menu close; `insertText` false → clipboard → fallback message and one `op:'use'`: `test/client.render.test.mjs:810-866`.
- Existing main-panel copy/insert/edit/sort/delete, statistics, error retry, draft restore, and other regressions: the other 21 client rendering tests and core/snippets/host tests all pass.

### Not covered by automated tests; must be verified in a real browser/manually

- H1's actual focus path: whether the editor loses focus after a mouse click on the trigger, Safari/Chrome button-focus differences, whether typing can continue in the editor after insert, and keyboard Tab/Enter and Escape focus landing points.
- H2's actual visuals: pixel displacement of the trigger and activity/usage before/after opening the menu, composer height change, light/dark themes, 320-400px viewport, right sidebar open, narrow conversation container, horizontal clipping in embedded/side-by-side views, menu scrolling, and whether the bottom is visible.
- Real Lexical editor cursor position: whether `captureInsertion` still preserves the original selection after clicking the button; insertion at the current cursor, selection replacement, undo behavior.
- Real slot standard-props injection: although the Slots check shows `inputActions` is a standard prop and the occupant is active, tests do not go through host `renderSlot`; one real click after refresh is needed.
- Real host API 200 responses, POST behavior on slow/offline networks, and the browser path when clipboard permission is denied (`navigator.clipboard` vs legacy `execCommand`).
- Accessibility tree/screen-reader announcements (`aria-expanded`, `role=status`/`alert`, menu title) and touch click-outside closing.

---

## 6. Acceptance checklist

### H1 (focus)

- [ ] After clicking "Common inputs" with the mouse, the editor still has focus, or at least focus returns to the editor after insert completes; continuing to type immediately after insert works.
- [ ] The template button's `mousedown` does not steal editor focus; the unknown/unavailable `inputActions` path also does not drop focus to body.
- [ ] Keyboard: after Tab/Enter open, insert, Escape close, focus remains on the trigger or editor, not `document.body`.
- [ ] Pressing Escape in the editor (or elsewhere) while the menu is open also closes the menu.

### H2 (layout)

- [ ] Before/after opening the menu, the trigger and activity/usage do not jump horizontally; the composer height change is acceptable or eliminated.
- [ ] At 320-400px viewport, narrow conversation container, right sidebar open, and embedded/side-by-side views, the menu is fully visible, not horizontally clipped, and long lists scroll.
- [ ] In light/dark themes, the menu and trigger's border, background, and text contrast are readable, and font size follows or is at least not worse than the setting.

### Main flow and states

- [ ] Loading shows progress copy; the empty state guides the user to the "Inputs" panel to add templates; load failure can be retried.
- [ ] Success feedback is not blocked by `recordUse` delay/failure; fallback copy success has a message; copy failure gives an actionable next step.
- [ ] `recordUse` happens only once; copy failure does not count; if insert/copy succeeds but POST fails, it does not misreport or break the insert result.
- [ ] Missing `inputActions`, `captureInsertion` throwing, `insertText` returning false, and clipboard permission denied all degrade correctly.
- [ ] The menu/DOM/logs never contain template content; `recordUse` sends only id.
- [ ] With multiple composer instances, `aria-controls`/menu ids are unique and the trigger has an understandable name.

### Engineering

- [ ] Add the key paths listed in M4 to tests, or at least add slow/failed network, Escape, empty state, no `inputActions`, and "content not rendered" assertions.
- [ ] Change the CI trigger branch to `main` (or include both), so `npm run test:ci` actually runs on the target branch.
- [ ] README's lock/fallback description matches the real `insertText`/`composerBlock` contract.
- [ ] Push to `https://github.com/shaowenchen/dsh-voice` only after real-browser visual acceptance passes.

---

## 7. Judgment on the "open and insert next to the input box" goal

From the code contract, the entry sits in the official `conversation.composer.dock` below the conversation input box, uses the slot standard prop `inputActions`, captures the current selection with `captureInsertion()` before inserting with `insertText()` on template click, and copies with a message on failure; the menu shows only names/tags and does not bring template content into the composer. **These means are right for the user's original pain point of "having to leave the conversation for the main panel", and the interface level is chosen correctly.**

However, this goal cannot yet be called fully achieved:

1. H1 makes "click to insert and keep typing" unnatural on both mouse and keyboard paths, especially since the value of the composer entry is saving one switch;
2. H2 makes the entry move itself and the existing statistic readouts every time it opens, visually unlike a stable composer accessory;
3. Actual cursor insertion, real slot injection, and visual layout still have no browser evidence; jsdom tests alone cannot declare completion.

My judgment is therefore: **the feature direction and interface contract meet the goal; only after fixing H1 and H2 and completing real-browser acceptance is it recommended to deliver and push as v0.3.0.** Review conclusion: **deliver after fixes** (2 H-level issues).

---

## Implementer follow-up (2026-12-23)

The following records changes made after the review; the original review conclusions remain above.

- **H1 fixed**: the trigger button, template button, retry button, and "Open Inputs panel" button all call `preventDefault()` on `mousedown` to preserve editor focus; Escape changed to a document-level keydown while `open`, and on close `closeMenu({ restoreFocus: true })` returns focus to the trigger when necessary; keyboard opening (`event.detail === 0` or the trigger already focused) automatically focuses the first menu item. Added tests covering `mousedown`, keyboard-open focus, and Escape refocus.
- **H2 fixed**: the menu now uses the slot standard prop `useDocumentPortal` to render as a `position: fixed` floating layer, anchored above the trigger using its `getBoundingClientRect()`, and recomputed on resize/scroll; menu width is clamped to the viewport and max height computed from available space above. Opening/closing the menu no longer changes dock width or height. Trigger height changed to 22px to match the host dock row height; success/fallback messages changed to fixed toasts inside the portal, no longer growing the composer inline. The visual and real-focus parts still need real-browser visual confirmation.
- **M1 fixed**: after successful insert/fallback copy, close the menu and show the message first, then record use in the background with `void recordUse(...).catch()`; slow/failed count POSTs no longer block success feedback. Added a slow-POST test.
- **M2 fixed**: the empty state adds "Add or manage common inputs in the 'Inputs' main panel in the left sidebar" and an "Open Inputs panel" button; copy-failure copy points to the "Inputs" panel, with the error message and "Open Inputs panel" button kept in the menu, and the error message does not auto-dismiss. Added empty-state and copy-failure tests.
- **M3 fixed**: menu id uses React `useId()`, and `aria-controls` is output only when open; added a test that ids are unique across two composer instances.
- **M4 fixed (partial)**: added tests for missing `inputActions`, clipboard failure, slow use count, opening the main panel from the empty state, load-failure retry, menu not rendering template content, `mousedown` focus preservation, Escape refocus, and unique ids. Still missing host integration tests after real `renderSlot` injection and real-browser focus/pixel acceptance.
- **M5 fixed**: README's lock/fallback definition changed to the actual boundary of `insertText` returning false (submit/send lock, draft revision change, disposed), and notes that it does not cover host `composerBlock`/removed and other UI read-only states.
- **M6 fixed**: CI trigger branches changed to `[main, master]`; the repository's default branch is currently `master`, and the final push goes to `master`.
- **L2 partial**: trigger height changed to 22px; remaining font sizes/theme variables and real-browser contrast are still not visually verified.
- **Not yet addressed (low priority)**: L1 copy/order, L3 silent refresh on menu open, L4 composer error-state version-mismatch copy, L5 duplicate-name distinction/consecutive insert; plus real-browser acceptance of focus, narrow screens, dark theme, right sidebar, and embedded views.
- **Tests**: `npm test` currently **64/64** passing; `npm run test:ci` is **63/63** (excluding install tests). H1/H2 code and structural tests are covered, but pixels, real Lexical focus, and real slot injection still need confirmation in a refreshed browser.
