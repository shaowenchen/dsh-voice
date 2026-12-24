# Inputs Plugin 0.5.0 — UI/UX Review of the Merged Composer and Local-Only Voice

**Date:** 2026-12-23  
**Scope:** `/path/to/dsh-voice`, uncommitted 0.5.0 working tree.
**Review type:** Read-only UI/UX and state-behavior review. Only this document was written.

**Conclusion: deliver after fixes.** There is no broken core flow or data-integrity defect, but **one High-severity state-control/privacy issue** and **six Medium issues** remain in the new merged panel. Fix the High and the accessibility items below before treating the redesign as accepted, then complete the real-browser keyboard, screen-reader, microphone, and model-download acceptance that this environment cannot perform.

**Counts: High 1 · Medium 6 · Low 7.**

## 1. Scope and evidence

### What was reviewed

- `lib/client.js` (merged dock entry, dialog, tabs, hidden voice panel, voice lifecycle, trigger state, CSS), `lib/speech.js`, `lib/index.js`, `cordis.patch.yml`, `package.json`, locale metadata, `README.md`, `docs/INSTALL-HANDOFF.md`, and the affected tests.
- The previous reviews in `docs/UX-REVIEW-0.4.md` and earlier, to avoid re-reporting fixed issues and to compare the prior two-entry design with the merged design.
- The live deployment state, without modifying it.

### Evidence actually collected

| Check | Result |
|---|---|
| `npm test` | 85/85 passing |
| `npm run test:ci` | 84/84 passing |
| `dsh --profile web --dump-config` | Only `dsh-voice-speech-to-text` (`defaultProvider: sensevoice-local`, `autoOrder: [sensevoice-local]`), `dsh-voice-speech-to-text-sensevoice` (the local provider row), and `dsh-voice` are present. No `dsh-voice-speech-to-text-deepseek` row. |
| Installed profile copy | `~/.dsh/profiles/web/node_modules/dsh-voice` is version 0.5.0. Its `lib/client.js` and `cordis.patch.yml` SHA-256 hashes are identical to the reviewed working tree. |
| `cordis_inspect` client `Slots.listSubTree` for `conversation.composer.dock` | One active occupant: `dsh-voice` / `dsh-voice-quick`, order 2. No `dsh-voice-entry` occupant. The standard props include `useDocumentPortal`; the slot description explicitly says fixed overlays must portal to `document.body`. |
| Live `GET /api/dsh.voice/speech` | 401 unauthorized with an unauthenticated request. I did not locate or supply credentials. The live provider list was therefore not read directly; local-only is established from the live host config, the deployed bundle hash, and the tests. |
| Browser / screenshot | Not available. No browser was started and no visual acceptance was faked. |

### Evidence limits

The following remain unverified and must be accepted in a real browser:

- Visual rendering in light and dark themes, narrow-width layout, focus rings, and the nested voice panel inside the dialog.
- Real keyboard tab order, screen-reader announcements, and focus return with the host's actual portal implementation.
- Actual microphone capture, local model download and mirror choice, inference quality, and end-to-end transcription/insertion.
- The live provider catalog and preparation states over an authenticated page.

No code, test, package, locale, or profile file was changed by this review; `dsh-web` was not restarted, and `~/Code/dsh-tasks-plugin` was not accessed.

## 2. What the redesign does, and whether it reads as one input surface

The one-entry decision is coherent: snippets and voice both put text into the composer, so grouping them under one **Inputs** trigger and one dialog is a better conceptual fit than two separate dock cells. The implementation matches the stated design:

- One registration at `lib/client.js:3796-3804`: id `dsh-voice-quick`, order 2, label `composer.button`.
- One portaled `role="dialog"` (`lib/client.js:2494-2542`) with a `role="tablist"` and two tabs: Snippets and Voice input (`lib/client.js:2468-2492`).
- The voice view is embedded in the second tab and remains mounted while the menu is hidden (`lib/client.js:2521-2539`), including the lazy-catalog flag at `lib/client.js:2918`.
- The old `dsh-voice-entry` entry and provider picker are gone. The speech catalog now only loads when the voice tab is active, and the trigger shows a dot, border, and title for busy/pending state (`lib/client.js:2559-2578`).

The mental model is clear once the dialog is open: the two tabs are labeled with the action names, the dialog title is Inputs, and the empty Snippets state points to the management panel. Two discoverability concerns remain:

1. The trigger uses a generic text icon and the label **Inputs**. There is no microphone cue, so a user looking for the voice feature may not guess that voice lives behind Inputs. This is a regression in findability from the previous dedicated voice entry.
2. The sidebar page is also titled **Inputs**, but its views are **Snippets** and **Input stats**, not Snippets and Voice. Two surfaces with the same name and different content invite the wrong mental model, especially because the Snippets empty state's **Open Inputs** action navigates away from the conversation (`lib/client.js:2385-2388`, `lib/client.js:2407-2414`).

## 3. Main flow and state-control audit

### 3.1 State/action matrix

This is the most important part of the redesign review, because voice state deliberately outlives the dialog. The table reads from `ComposerQuickInputs` and `ComposerVoicePanel` (`lib/client.js:2180-2580`, `lib/client.js:2914-3680`).

| Action | While requesting / recording / transcribing | While a transcript is pending |
|---|---|---|
| Close button (`×`, `handleMenuClose`) | Cancels and closes (`lib/client.js:2320-2324`) | Closes; pending transcript kept |
| Escape | Cancels and closes (`lib/client.js:2267-2280`) | Closes; pending transcript kept |
| Outside click | Ignored, with no feedback (`lib/client.js:2254-2265`) | Closes; pending transcript kept |
| Trigger click | Ignored, with no feedback (`lib/client.js:2299-2313`) | Closes; pending transcript kept |
| Switch to the Snippets tab | Recording continues; the voice UI and its live status are hidden (`lib/client.js:2514-2539`) | Pending transcript kept in the hidden voice panel |
| Choose a snippet while busy | **Snippet inserts and the panel closes; the recording continues** (`lib/client.js:2326-2364`) | Closes; pending transcript kept |
| Auto-stop finishes and auto-insert succeeds | **Panel closes after background completion** (`lib/client.js:3262-3272`) | Not applicable |
| Change session | Aborts/disposes active voice and clears pending (`lib/client.js:2984-3004`); documented in README | Cleared without a notice |
| Window blur / page hidden | Cancels, closes, and shows a notice (`lib/client.js:3043-3064`) | Not applicable |
| Unmount | Aborts/disposes audio (`lib/client.js:2967-2982`) | In-memory pending text is lost |

The intended safety rule — do not let an outside click or trigger click close the panel while the microphone is live — is implemented at `lib/client.js:2260` and `lib/client.js:2311`. Two ordinary paths bypass that rule: choosing a snippet and completing an auto-stopped recording. Both are reported as **H1** below.

### 3.2 Discoverability and busy/pending feedback

- Good: while the panel is open and the voice tab is visible, the provider line shows the recognizer and `local`/`本机` (`lib/client.js:3407-3411`), the primary action depends on the phase, and the elapsed timer is outside the live region (`lib/client.js:3525-3568`).
- Good: the trigger changes its icon to a pulsing dot and its border for busy/pending (`lib/client.js:876-877`, `lib/client.js:2559-2578`), and the title has pending-specific text.
- Gap: when the panel is closed or the Snippets tab is active, the only persistent state cue is a small dot, a 1px border, and a hover-only title. The voice live region is inside the hidden tabpanel, so phase changes that happen there — notably a pending transcript and a preparation failure — are not announced. One-off notices still use the dialog notice or toast, so they are not uniformly lost. This is covered in M2 and H1.
- Gap: the trigger title maps every active phase to `voice.recording` (`lib/client.js:2567-2571`, with the aggregate `activePhase` at `lib/client.js:2943`). During `requesting` and `transcribing`, the title still says "Recording…".

### 3.3 Tab accessibility

What is correct:

- `role="tablist"` with an accessible name, two `role="tab"` buttons, `aria-selected`, and `aria-controls` pointing at matching tabpanel ids (`lib/client.js:2468-2492`; panels at `lib/client.js:2514-2528`).
- Tabpanels are labeled with `aria-labelledby`; the inactive panel uses `hidden`; the voice tabpanel is focusable with `tabIndex: -1` (`lib/client.js:2514-2528`).
- Keyboard open does move focus into the panel when a primary control is already available, and tested Escape returns focus to the trigger (`lib/client.js:2371-2383`; test at `test/client.render.test.mjs:1386-1418`).
- Mouse activation preserves the composer editor focus via `mousedown.preventDefault()`.

What is missing:

- No roving tabindex: both tabs stay in the tab sequence; the active tab should be the only tab stop and the inactive tab should be `tabIndex: -1`.
- No ArrowLeft/ArrowRight/Home/End handling. Enter/Space activation works because these are buttons, but the tab pattern is incomplete for assistive-technology users.
- On keyboard activation, focus jumps from the tab to the first panel control (`lib/client.js:2315-2318`, `lib/client.js:2371-2383`), so returning to the tablist requires Shift+Tab. Prefer keeping focus on the activated tab and letting the user move into the panel, or document and test the chosen behavior.
- The dialog is non-modal but has no focus containment; Tab can leave the open popover. That is acceptable for a popover only if the role and behavior are intentional; with `role="dialog"` it should be made explicit.
- The focus effect retries only while `keyboardOpenRef` is true, and clears that flag after the first attempt (`lib/client.js:2382`). If the first attempt happens while the Snippets list is still loading, the Snippets tabpanel has no `tabIndex`, so there is no focusable target and focus stays on the trigger even after the list arrives. The dependencies include `state.status` and `items.length`, which suggests a retry was intended; see L5. (The Voice tabpanel has `tabIndex: -1`, and its own effect re-focuses a primary control when catalog data arrives, so it is less exposed.)

### 3.4 Local-only honesty

The runtime story is honest:

- `cordis.patch.yml` activates only the registry and the local SenseVoice provider (`cordis.patch.yml:12-25`); the live dump confirms no DeepSeek ASR row and an `autoOrder` containing only `sensevoice-local`.
- The client has no cloud/DeepSeek speech strings, no recognizer picker, and no cloud fallback action. The test at `test/client.render.test.mjs:1286-1291` asserts that no provider picker is rendered and no `select` op is called; `test/install.test.mjs:43` asserts that the DeepSeek row is absent.
- The Voice tab's provider line says the recognizer is local (`lib/client.js:3407-3411`), and the privacy note says audio is transcribed locally, the plugin stores no audio or transcript text, only counts/duration/length, and a sent transcript becomes conversation text (`lib/client.js:3679`; locale strings at `lib/client.js:116` and `lib/client.js:364`). The host implementation matches: the `record` op measures text and stores counts only (`lib/index.js:294-314`).
- The download-source picker, preparation estimate, progress, cancel/retry, and failure diagnostics are present and use the local provider's `preparation` phases (`lib/client.js:3407-3518`, `lib/client.js:2636-2681`). The lazy catalog's error states and retry actions are present with and without cached data (`lib/client.js:3611-3637`).

Remaining non-runtime references (L1): the header and `SPEECH_AUTO_ORDER` in `lib/speech.js:7` and `lib/speech.js:17` still name `deepseek-asr`; `lib/voice-usage.js:5` still says "external recognizer"; `README.md:96` still calls the dock action a **Snippets** button; and the 0.4.0 section of `docs/INSTALL-HANDOFF.md` (lines 19-23) still describes cloud recognizers, a provider picker, and DeepSeek credentials. These do not change the live configuration, but they weaken the local-only story and can mislead a future maintainer.

### 3.5 Portal, hidden content, and focus

- The menu and toast are rendered through `useDocumentPortal` and anchored above the trigger (`lib/client.js:2435-2449`, `lib/client.js:2579`), matching the host slot's requirement that fixed overlays portal to the body.
- Outside-click detection checks both the trigger root and the portaled menu (`lib/client.js:2256-2262`), so clicks inside the portaled dialog do not close it.
- The menu carries `hidden` while closed, with a dedicated CSS override because it also has `display:flex` (`lib/client.js:879`, `lib/client.js:2500`). The voice panel is inside the hidden tabpanel and therefore hidden too.
- Focus restoration from a portaled menu is implemented with a `requestAnimationFrame` guard (`lib/client.js:2237-2252`) and is covered by the keyboard test. It still needs real-browser confirmation because the portal is outside `rootRef` and the browser's focus-fixup timing is what makes the return work.

## 4. Findings

### Priority summary

| ID | Severity | Finding | Location |
|---|---|---|---|
| H1 | High | Recording can continue behind a closed panel because snippet selection (and successful background insertion) bypasses the busy-close guards | `lib/client.js:2326-2364`, `lib/client.js:2514-2539`, `lib/client.js:3262-3272` |
| M1 | Medium | Tab keyboard model is incomplete; focus can leave the non-modal dialog | `lib/client.js:2468-2492`, `lib/client.js:2315-2318` |
| M2 | Medium | Trigger state is not in the accessible name and uses "Recording…" for every active phase | `lib/client.js:2559-2578`, `lib/client.js:2943` |
| M3 | Medium | Voice discoverability and the two different "Inputs" surfaces | `lib/client.js:2468-2492`, `lib/client.js:2559-2578`, `lib/client.js:3701-3734` |
| M4 | Medium | Preparation polling continues while the panel is hidden and discards results; no trigger progress | `lib/client.js:2902-2909`, `lib/client.js:2961-2965` |
| M5 | Medium | Escape silently discards an active recording/transcription; busy outside/trigger clicks are silent no-ops | `lib/client.js:2254-2280`, `lib/client.js:2299-2313` |
| M6 | Medium | Tests do not lock down the merged panel's new risk paths | `test/client.render.test.mjs:1346-1460` |
| L1 | Low | Stale cloud/external/picker references in source comments/docs | `lib/speech.js:7`, `lib/speech.js:17`, `lib/voice-usage.js:5`, `README.md:96`, `docs/INSTALL-HANDOFF.md:19-23` |
| L2 | Low | Dead pending-trigger CSS selector | `lib/client.js:903` vs `lib/client.js:3678` |
| L3 | Low | "Open Inputs" from the empty snippets state changes the whole conversation context without setting that expectation | `lib/client.js:2385-2388`, `lib/client.js:2407-2414` |
| L4 | Low | Session switch clears pending voice state and cancels recording without an in-UI notice | `lib/client.js:2984-3004` |
| L5 | Low | Keyboard-open focus is not retried when content is still loading | `lib/client.js:2371-2383` |
| L6 | Low | Voice panel is a bordered/shadowed card inside another bordered/shadowed scrollable dialog; visual result unverified | `lib/client.js:904` |
| L7 | Low | Menu minimum height can exceed available space above on very short viewports; unverified | `lib/client.js:2211-2222` |

### High

#### H1 — A live recording can outlive the panel and bypass the intended busy-close protection

**Location:** `lib/client.js:2326-2364` (`choose`), `lib/client.js:2339` and `lib/client.js:2355` (`closeMenu` on success), `lib/client.js:2254-2265` (outside-click guard), `lib/client.js:2299-2313` (trigger guard), `lib/client.js:2521-2539` (always-mounted voice panel), `lib/client.js:3262-3272` (auto-insert close).

**What happens:**

1. The user starts a recording, then switches to the Snippets tab. This is allowed; the voice panel becomes `hidden` but remains mounted, and the recorder keeps running.
2. The user clicks a snippet. `choose` inserts it and calls `closeMenu({restoreFocus: true})` with no check of `voiceControlRef.current.busy` (lines 2339 and 2355). The menu closes while the microphone is still active. The only remaining cue is the small trigger dot and its hover title; the voice status region is in the hidden tabpanel and is not announced.
3. The same surprise occurs if the user leaves the recording running on the Snippets tab until the auto-stop timer fires: a successful auto-insert calls `closePanel()` (lines 3262-3272), closing a panel the user may currently be using.

This directly contradicts the safety intent already expressed in the outside-click and trigger guards (lines 2260 and 2311), which are there to prevent closing during a live recording. Closing via `×` or Escape is safe because both cancel first; snippet selection has no equivalent guard.

**Impact:** The microphone can remain live after the input panel appears closed. A user may begin speaking or assume the feature has stopped, and the transcript can later auto-insert or become a pending transcript. The state is local-only and recoverable, but continued capture after an apparent close is a trust/privacy problem and a state-control regression in the redesign.

**Recommendation:**

- Treat `busy` as a close invariant in `choose`: while a recording/request/transcription is active, do not close the menu. Either keep the panel open and surface the Snippets result in-place, or stop-and-transcribe and return to the Voice tab.
- If recording across tabs is intentional, make it explicit: disable tab switching while recording, or keep the panel open and show a persistent recording banner in the Snippets tab. Do not allow a snippet action to close the panel while the recorder is live.
- Keep the trigger's accessible state in sync (see M2) and add a test for "choose snippet while recording" and "auto-stop while on Snippets tab."

### Medium

#### M1 — Tab keyboard semantics are incomplete

**Location:** `lib/client.js:2468-2492` (tabs), `lib/client.js:2514-2528` (panels), `lib/client.js:2315-2318` (`switchView`), `lib/client.js:2371-2383` (keyboard focus effect).

**Evidence:** The ARIA roles and relationships are wired correctly, but both tabs are always in the tab sequence, there is no Arrow/Home/End handling, and keyboard activation moves focus into the panel. The dialog also does not contain focus.

**Impact:** Keyboard and screen-reader users can still switch tabs with Tab and Enter, but the control does not behave like a standard tablist, and returning to the tabs from the panel costs extra navigation. This is a WCAG best-practice gap and a common source of keyboard disorientation.

**Recommendation:** Use roving `tabIndex` (active tab 0, inactive -1), handle ArrowLeft/ArrowRight/Home/End on the tablist, and decide whether activation keeps focus on the tab (APG style) or moves to the panel. Add structural tests for `tabIndex`, key handling, and `aria-selected` changes. If the popover remains non-modal, document that; otherwise add a focus trap and `aria-modal`.

#### M2 — The trigger's busy/pending state is mostly visual, and the title is phase-inaccurate

**Location:** `lib/client.js:2559-2578` (trigger), `lib/client.js:2567-2571` (title), `lib/client.js:2943` (`activePhase`), `lib/client.js:3659-3663` (`onStateChange`).

**Evidence:** The trigger's accessible name is its visible text, "Inputs". The red dot is `aria-hidden` (`lib/client.js:2576`), and the pending border is a color-only change. The title changes, but a title is not a reliable live status. `busy` aggregates `requesting`, `recording`, and `transcribing` (`lib/client.js:2943`), yet the title uses `voice.recording` for all three (`lib/client.js:2567-2568`). While the voice tab is hidden, its `role="status"` regions are hidden with it.

**Impact:** A screen-reader user may not know that the microphone is still live after switching tabs, that a pending transcript exists, or that a background preparation failed while the voice tab was hidden; one-off notices are announced, but ongoing state is not reliably available. A sighted user must hover to see the title and must notice a small dot or 1px border. The phase label is also wrong for the microphone-request and transcription phases.

**Recommendation:** Give the trigger a state-aware accessible name or description (for example "Inputs, recording" / "Inputs, pending transcript"), add `aria-busy` or a separate visually hidden live region outside the hidden tabpanel, and use phase-specific labels for requesting/recording/transcribing. Also surface pending on the Voice tab itself, not only on the trigger.

#### M3 — Voice is harder to discover, and the name "Inputs" now covers two different surfaces

**Location:** `lib/client.js:2468-2492` (tabs), `lib/client.js:2559-2578` (trigger), `lib/client.js:3701-3734` (sidebar Inputs panel), `lib/client.js:3796-3804` (dock registration).

**Evidence:** The merged trigger uses `IconText` and the label Inputs; the microphone is not represented until the dialog is opened and the voice tab selected. The sidebar page is also titled Inputs, but it offers Snippets and Input stats, not Voice. The empty Snippets state's "Open Inputs" action navigates to that different page.

**Impact:** Users who previously found voice from a dedicated microphone entry must now guess that voice is under Inputs, then switch tabs. Users who open the Inputs page expecting voice will not find it there. This is a discoverability regression, not a functional break.

**Recommendation:** Keep the one-panel design but add a microphone cue (trigger icon or adjacent hint) and a pending/recording badge on the Voice tab. Consider distinguishing the composer popover from the management page in wording (for example "Quick input" for the trigger or "Manage snippets" for the navigation action), while preserving the requested "Inputs" title if that is a product requirement.

#### M4 — Background model preparation is polled while hidden and its results are discarded

**Location:** `lib/client.js:2902-2909` (`mounted` is set false when the voice tab becomes inactive), `lib/client.js:2880` and `lib/client.js:2888` (results dropped), `lib/client.js:2961-2965` (1.5 s poll while `preparing`/`activePreparation`), `lib/client.js:3321` (`preparing = true`), `lib/client.js:3443-3464` (prepare UI).

**Evidence:** Once a download starts, `preparing` stays true. If the user closes the panel or switches to Snippets, the lazy-catalog effect sets `mounted.current = false` but the polling interval in `ComposerVoicePanel` continues because `preparing`/`activePreparation` is still true. Every response is then thrown away at the `mounted` check. The trigger has no preparing indicator.

**Impact:** A 1–10 minute model download can continue with no visible progress on the trigger; if the user closes during preparation, the UI can show a stale "Preparing" state until the voice tab is reopened, and the client keeps polling the host while discarding results. This is both a UX gap and avoidable background traffic.

**Recommendation:** Decouple "catalog state updates" from "voice tab is visible" for the duration of a preparation operation, or stop polling while inactive and reload when the tab becomes active. If preparation is meant to continue in the background, surface it on the trigger or a small status line and show completion/failure when the user returns.

#### M5 — Escape discards active audio without confirmation; blocked closes give no feedback

**Location:** `lib/client.js:2267-2280` (Escape cancels when busy), `lib/client.js:2254-2265` (outside click ignored), `lib/client.js:2299-2313` (trigger ignored), `lib/client.js:3025-3041` (`cancelVoice`).

**Evidence:** Escape normally closes the panel; during `requesting`/`recording`/`transcribing` it instead cancels and discards the audio, then closes. There is no confirmation and no "audio discarded" notice. Outside clicks and trigger clicks while busy return without any message, so the panel appears unresponsive.

**Impact:** A user who presses Escape to dismiss the view can lose an unsaved recording, and a user who clicks outside while recording may think the UI is stuck. Cancel and Stop are both visible inside the panel, but the global shortcuts have conflicting semantics.

**Recommendation:** Choose one clear behavior for Escape during recording: preferably stop-and-transcribe (so the audio is not silently lost), or require a second Escape/confirmation with an explicit "Discard recording?" message. For ignored outside/trigger clicks, show a short notice such as "Recording in progress — use Stop or Cancel in the panel."

#### M6 — The new merged-panel risk paths are not covered by tests

**Location:** `test/client.render.test.mjs:1346-1460` (pending-close and keyboard tests), `test/client.render.test.mjs:1507` (download source), `test/client.render.test.mjs:1569-1635` (unmount, blur, auto-stop).

**Missing coverage that matters:**

- No test that the speech catalog is not fetched until the voice tab is active (the lazy-load promise).
- No test for tab semantics: `aria-selected`, `aria-controls`, roving tabindex, or Arrow-key handling.
- No test for switching to Snippets while recording; no assertion that the voice live status is hidden or that the recording continues.
- No test for choosing a snippet while recording, which is the H1 path.
- No test for close-button/Escape/outside-click while busy, beyond the visibility/blur cancellation tests.
- No test for the trigger's accessible state/title during requesting, recording, transcribing, and pending.
- No test for preparation polling after the panel closes, or for catalog updates being discarded while inactive.
- No test for pending-state clearing on a `sessionId` change.

**Impact:** The behaviors most likely to regress in this redesign are precisely the ones without automated coverage. The existing 85/84 passing tests validate the happy paths well but do not lock down the merge's state boundaries.

**Recommendation:** Add focused jsdom tests for the bullets above, especially H1's two close paths and M4's inactive-poll behavior. A test can assert that the speech endpoint is not requested before the Voice tab is selected and that no close occurs while a recording is active.

### Low

#### L1 — Stale cloud/external/picker references in source and docs

`lib/speech.js:7` still says the patch activates "DeepSeek + local SenseVoice recognizers"; `lib/speech.js:17` exports `SPEECH_AUTO_ORDER = ['deepseek-asr', 'sensevoice-local']`, which is now dead (no internal use found); `lib/voice-usage.js:5` still says "external recognizer"; `README.md:96` still calls the dock action a **Snippets** button; `docs/INSTALL-HANDOFF.md:19-23` describes the removed cloud recognizer and provider picker under the 0.4.0 history. Update the comment/constant and the stale README sentence; mark the old handoff sections clearly historical. These do not affect the live local-only configuration.

#### L2 — Dead pending-trigger CSS

`lib/client.js:903` uses `.dsin-voice[data-has-pending="true"] .dsin-composer-trigger`, but `data-has-pending` is on the voice panel root (`lib/client.js:3678`) while the trigger is a sibling in `.dsin-composer`. The rule can never match. The working pending border is `.dsin-composer[data-voice-pending="true"] .dsin-composer-trigger` (`lib/client.js:877`). Remove the dead selector.

#### L3 — "Open Inputs" changes conversation context without saying so

From the empty Snippets state, **Open Inputs** calls `openPanel()` after closing the menu (`lib/client.js:2385-2388`, `lib/client.js:2407-2414`), which navigates to the sidebar Inputs page and replaces the conversation view. The label does not mention that the current view will be replaced. Consider "Manage snippets in the Inputs panel" or keep the action but explain the navigation.

#### L4 — Session switch clears pending/recording silently

The reset effect at `lib/client.js:2984-3004` aborts voice, clears pending text, and resets the panel when `sessionId` changes. The README documents this as session-scoped behavior, but the user gets no warning at the moment of switching. If a session switch is detected while `pendingText` or an active recording exists, show a short notice or preserve the pending text behind an explicit "discard" affordance.

#### L5 — Focus-on-open is not retried after content loads

The focus effect at `lib/client.js:2371-2383` clears `keyboardOpenRef.current` after its first attempt. If the first attempt sees only the loading placeholder on the Snippets tab, the Snippets tabpanel has no `tabIndex` and nothing is focusable; the later `state.status` change re-runs the effect but the flag is already false, so focus never moves. Keep the flag until a focusable target is found, or make the Snippets tabpanel focusable as a fallback and let the list receive focus when it arrives.

#### L6 — Nested card and nested scroll inside the dialog

The Voice tab embeds `.dsin-voice-panel`, which has its own border, shadow, padding, and `overflow:auto` (`lib/client.js:904`), inside the already bordered, shadowed, scrollable `.dsin-composer-menu`. This may read as a card inside a card and may produce two scroll areas. The code-level observation is clear; the visual result must be checked in a browser.

#### L7 — The menu's minimum height can exceed available space

`measureAnchor` clamps the maximum height to `min(380, max(160, rect.top - gap - margin))` (`lib/client.js:2211-2222`). When the trigger is within 160px of the top of the viewport, the minimum 160px can extend above the viewport even though the available space is smaller. The composer is normally near the bottom, so this is an edge case; verify on short/narrow viewports.

## 5. Code and test coverage summary

### What the tests already protect

- Snippet insert/copy fallback, usage counting, focus preservation on mousedown, Escape focus return, closing while slow usage recording, pending transcript retention across close, keyboard focus into the panel, download-source selection and progress, local failure-code localization, busy microphone, unmount during stop, visibility/blur cancellation, and auto-stop limit reporting (`test/client.render.test.mjs:1000-1661`).
- Host-side canonical WAV validation, local-only speech configuration, absence of the DeepSeek row, and `record` storing counts without transcript text (`test/speech.test.mjs`, `test/host.test.mjs`, `test/install.test.mjs`).
- The live deployed profile matches the reviewed client and patch, so the live client slot evidence applies to the 0.5.0 code.

### Coverage that should be added before the redesign is considered stable

1. Lazy catalog: no `/speech` request before the Voice tab is active; a failed lazy load is recoverable.
2. Tab accessibility: roles, `aria-selected`, `aria-controls`, roving tabindex, and arrow keys.
3. Recording across tabs and the H1 close paths (choose snippet, auto-insert).
4. Trigger state: accessible name/title for requesting, recording, transcribing, and pending; no state announcement lost when the voice tab is hidden.
5. Preparation while hidden: no infinite poll with discarded results; reopening picks up the latest state.
6. Session change: documented clearing is observable and, if desired, warned.

## 6. Acceptance checklist

### Must fix before sign-off

- [ ] **H1:** A snippet selection cannot close the panel while a recording/transcription is live; alternatively, recording is explicitly stopped and the user is told. Add tests for the choose path and the auto-stop path.
- [ ] **M1:** Implement the standard tab keyboard model (roving tabindex, arrow keys) and decide the focus policy on activation.
- [ ] **M2:** Expose busy/pending state in the trigger's accessible name or a live region outside the hidden tabpanel; use phase-specific labels.
- [ ] **M4:** Stop or correctly handle catalog polling while the voice tab is hidden; if background preparation is a feature, show it on the trigger.

### Should fix in the same pass

- [ ] **M3:** Add a microphone cue to the trigger and a pending/recording badge to the Voice tab; clarify the two "Inputs" surfaces.
- [ ] **M5:** Make Escape's cancel semantics explicit (confirmation or stop-and-transcribe) and give feedback for ignored busy clicks.
- [ ] **M6:** Add the missing tests listed in section 5.

### Real-browser acceptance still required

- [ ] Light and dark theme; narrow width; dialog placement above the trigger; no clipping or double-scroll surprises.
- [ ] Tab order from the composer through the trigger/tabs/panel; focus return on Escape and close; outside-click behavior.
- [ ] Screen-reader announcement of recording start, auto-stop, completion, pending transcript, and preparation failure.
- [ ] Actual microphone permission, recording, stop, transcription, insertion, pending fallback, and model download/mirror selection.

## 7. Final judgment

The redesign succeeds at its main goal: snippets and voice now read as one **Inputs** surface, the dialog is portaled and anchored correctly, and the voice path is genuinely local-only. The remaining issues are concentrated in state control and accessibility rather than in the core insertion/transcription plumbing. The one High issue is an ordinary path that closes the panel while the microphone is still live; it should be fixed before release. The Medium findings are mostly accessibility and background-state polish that the redesign's own "state stays mounted while hidden" choice makes important.

**Review conclusion: deliver after fixes (1 High, 6 Medium, 7 Low).** After H1 and the M1/M2/M4 accessibility/state items are addressed, and after the real-browser acceptance above, this is ready to ship.

---

## 8. Follow-up verification after fixes (2026-12-23, author note)

The following code/test changes were made after the review above; the review was read-only and did not modify them:

- **H1 — addressed.** While the voice tab is requesting/recording/transcribing, the Snippets tab is disabled, snippet items are not rendered, `choose` has a busy guard, and outside/trigger/close paths already cancel or ignore while busy. The menu can no longer be closed by selecting a snippet during a live recording. Added a jsdom test for the blocked tab, disabled actions, and the trigger click while recording. Closing with `x` or Escape while busy still explicitly cancels the recording and returns to the trigger; the user is not silently left recording.
- **M1 — addressed.** Tabs now use roving `tabIndex` (active tab 0, inactive -1), ArrowLeft/ArrowRight/Home/End switch tabs and move focus to the newly selected tab, and tab activation no longer teleports focus into the panel. Keyboard open still focuses the first actionable control; Escape closes and returns focus to the trigger. Test updated/added.
- **M2 — addressed.** The trigger now exposes a phase-specific accessible name and `title` (`requesting` / `recording` / `transcribing` / pending / preparing), `aria-busy` while active, and a compact `role=status` live region outside the hidden tabpanel; the visible icon is a microphone. The nested panel no longer needs to be inspected for basic state announcements.
- **M3 — partially addressed.** The trigger now has a microphone cue, the Voice tab carries a dot while busy/pending/preparing, and opening/triggering while active auto-selects the voice tab. The main sidebar page is still titled Inputs and contains Snippets/Inputs stats; the composer entry is also Inputs. This naming overlap is intentional (one Inputs surface) but remains a product-naming choice, not a bug.
- **M4 — addressed.** Catalog polling now runs only while the voice tab is active; preparing state is surfaced on the trigger (`正在准备…`) and as a Voice-tab dot. A test closes the panel during a download and asserts no polling occurs for 1.7 s, then reopens straight to the voice tab.
- **M5 — unchanged by design.** Escape during requesting/recording/transcribing cancels and closes without a confirmation prompt; the panel also offers explicit Cancel recording. This is documented behavior; a confirmation dialog is deferred.
- **M6 — partly addressed.** New tests cover H1's blocked-tab path, camera/speech lazy loading, tab roving/arrow navigation, the preparing trigger state, and inactive polling. Remaining untested paths: real sessionId change during recording, true focus containment across the portal, and real-browser/screen-reader behavior.
- **Lows:** removed the stale `deepseek-asr` constant and comment from `lib/speech.js`, removed the dead `.dsin-voice-settings` CSS, and updated the README "Snippets button" wording. The 0.4.0 handoff text is historical and intentionally documents the earlier cloud design. Silent session-switch clearing and the nested card/scroll/min-height visual details remain for a real-browser pass.

`npm test` now passes **88/88** and `npm run test:ci` **87/87**. The remaining acceptance is the real-browser visual/keyboard/screen-reader and actual microphone/model-download/transcription pass; the host-side local-only configuration and live merged slot were independently verified (one `dsh-voice-quick` occupant; only `sensevoice-local` in the speech catalog).
