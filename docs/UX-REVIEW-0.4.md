# Inputs Plugin v0.4.0 UI/UX Review (Voice Input in the Composer Dock)

- Review date: 2026-12-23 (Asia/Shanghai)
- Review target: `dsh-voice@0.4.0` (working tree with the uncommitted 0.4.0 voice changes), running on DSH `0.3.0-rc.4`
- Review method: read-only review + read-only verification; **did not modify plugin code, tests, package files, profile, or git history; did not restart dsh-web; did not touch `~/Code/dsh-tasks-plugin`**; only wrote this file (plus temporary files under `/tmp` for one data-correctness script, removed afterwards)
- Review scope: the new Voice input composer entry (`dsh-voice-entry`), `ComposerVoiceInput`, recording/WAV helpers, `/api/dsh.voice/speech`, the speech registry/provider rows in `cordis.patch.yml`, the plugin voice usage store and stats merge, related i18n/CSS/docs, and interaction with the Snippets entry. It does not redesign the official Voice input bundle or exercise live recognizer credentials.

**One-line conclusion:** The voice flow is structurally sound (registry wiring, canonical WAV validation, start/stop/cancel, transcription, insertion, conflict fallback), and the entry is clearly placed in the composer dock; however, **plugin voice usage double-counts sent transcripts in stats (H1)**, **the recognizer selector/local-model setup is unreachable when the current recognizer is ready and the selection is not persisted (H2)**, and **keyboard users cannot enter the portaled panel to stop/cancel/prepare (H3)**. The conclusion is **deliver after fixes** (3 H-level issues); fix the H items and the first round of M items, then do real-browser and screen-reader acceptance before release.

---

## 1. Scope and evidence

### Read

- `lib/client.js`: `ComposerVoiceInput` (2693-3468), recording/WAV helpers (2393-2642), `useSpeechCatalog` (2644-2691), voice CSS (849-864), `voice.*` dictionaries (73-125, 301-353), slot registrations (3584-3602), Snippets keyboard-focus comparison (2135-2160, 2206-2264)
- `lib/speech.js`: WAV validation (35-56), catalog (68-88), prepare/cancel (105-120), transcribe (126-184)
- `lib/index.js`: `/api/dsh.voice` and voice-merge (194-229), speech route and usage recording (264-326), store creation (181-192)
- `lib/voice-usage.js`: record (158-188), summary (190-237), mergeInto (240-320), corrupt-file handling (68-104, 116-139)
- `lib/core.js`: input classification (496-541), stats payload and trend shape (1120-1216)
- `cordis.patch.yml` (12-36), `package.json`, `locale/en.json`, `locale/zh.json`, `bin/dsh-voice.js` (27-31, 141-210)
- `README.md` (voice, privacy, API, limits, limitations sections; line references below), `docs/INSTALL-HANDOFF.md` (0.4.0 notes)
- `test/speech.test.mjs`, `test/client.render.test.mjs:1135-1286`, `test/host.test.mjs:350-467`, `test/client.test.mjs:140-220`, `test/install.test.mjs`
- Reference host source for contracts and comparison (`@deepseek-ai/dsh-experimental-speech-to-text/src/types.ts`, `src/index.ts`; `@deepseek-ai/dsh-speech-to-text-deepseek/src/*`; `@deepseek-ai/dsh-experimental-speech-to-text-sensevoice/README.md`, `src/config.ts`, `src/recognizer.ts`; `@deepseek-ai/dsh-experimental-client-ui-voice-input/src/client/VoiceInput.tsx`, `failure-text.ts`; `@deepseek-ai/dsh-client-ui-renderer/src/client/document-portal.tsx`; `@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/InputBar.tsx` and `InputBar.module.css`)
- DSH speech registry contract: `SpeechFailureCode`, `SpeechPreparationState`, `SpeechProviderView.downloadSources`, `SpeechPreparationState.download`, `SpeechToText.configure()`/`snapshot().selection`

### Verification performed

1. `npm test`: **74/74 passed**; `npm run test:ci`: **73/73 passed** (CI includes `test/speech.test.mjs` and excludes only the CLI-dependent install test). `test/speech.test.mjs` alone: 4/4.
2. `cordis_inspect` (Client / Slots / `listSubTree`, 2026-12-23 ~11:50): `conversation.composer.dock` has occupants `activity` (order 0), `usage` (order 1), `dsh-voice-quick` (order 2, active), and `dsh-voice-entry` (order 3, active). Standard props include `inputActions`, `sessionId`, and `useDocumentPortal`.
3. `cordis_inspect` (Host, same time): running DSH is `0.3.0-rc.4`; service `speechToText` exists; active config rows are `dsh-voice-speech-to-text` (`@deepseek-ai/dsh-experimental-speech-to-text`), `dsh-voice-speech-to-text-deepseek`, `dsh-voice-speech-to-text-sensevoice`, and `dsh-voice`. No config entries exist for `@deepseek-ai/dsh-experimental-voice-input-bundle` or `@deepseek-ai/dsh-experimental-client-ui-voice-input`, so the official voice UI bundle is not enabled in this profile.
4. **Data-correctness reproduction (H1):** ran an inline Node script (temp directory only) that wrote a session log containing one `user/message` text `"VOICE_HELLO"`, collected stats, recorded one plugin voice usage with the same 11 characters, and called `mergeInto`. Before merge: `today.count=1`, `chars=11`, `byType.text.count=1`, `byType.voice.count=0`. After merge: `today.count=2`, `chars=22`, `tokens=6`, `byType.text.count=1`, `byType.voice.count=1`. This confirms the double count below.
5. Host data directory currently contains only `common-inputs.json`; there is no `voice-usage.json` and no `~/.dsh/speech-to-text` model cache yet. This matches the reported runtime state (DeepSeek unavailable, SenseVoice unprepared) and is not treated as a defect.
6. `curl` without session credentials returned **401** for `/api/dsh.voice/speech` and `/api/dsh.voice`; I did not look for tokens. The 200/catalog responses quoted in the task description were **not independently replayed**; the live service/config/slot state above was independently checked.
7. The working tree reflects the files as of 2026-12-23 11:55 CST (client 11:41, speech/index/voice-usage 11:38-11:46, package/README 11:47).

### Evidence limits

- This environment has **no browser-control or screenshot capability**; this review did not open or visually inspect the Web GUI. All layout, focus, theme, and mobile conclusions come from plugin CSS, host source, live slot metadata, and jsdom tests. In particular, portal positioning, dark/light contrast, narrow viewports, and actual focus behavior are unverified.
- jsdom does not compute layout and does not move real focus; the new render tests call the component directly with fake `inputActions` and a fake `MediaRecorder`/microphone. They verify component structure and copy, not real Lexical focus, real `renderSlot` props, or browser permission flows.
- Actual microphone capture, permission dialogs, WAV decoding/resampling in a real browser, SenseVoice model download, and DeepSeek cloud transcription were not executed (no browser, no credentials, model not downloaded).
- Server-side retention of audio by the DeepSeek cloud recognizer cannot be verified from this repository; the privacy review covers plugin/Host code and the local files it writes.
- No screen-reader/accessibility-tree testing was performed; accessibility findings are derived from markup/code and known AT behavior.

---

## 2. Main flow and state checks

| Stage | Code behavior | Review conclusion |
| --- | --- | --- |
| Entry visibility | `dsh-voice-entry` order 3 in `conversation.composer.dock`, mic icon + "Voice input" pill; Snippets at order 2 | Discoverable and visually consistent with the dock; both live entries active |
| Catalog load | GET `/api/dsh.voice/speech` on mount; loading/error/retry states exist | Works; catalog is not aborted on unmount, and errors are silently hidden once data exists (M6, M5) |
| Not-ready explanation | If the selected recognizer is not ready, clicking opens a setup panel with provider select, phase, local estimate, download/cancel actions | Explains sign-in/model-download reasons well in the panel; **panel is unreachable when the current recognizer is ready (H2)** |
| Provider selection | `<select>` only rendered inside the setup panel; selection is local component state keyed by `providerId`; transcribe sends that id | Not persisted; not reachable in the common ready state; explicit local choice can silently revert to cloud on remount (H2) |
| Prepare/download | POST `op:'prepare'`; UI polls catalog every 1.5 s while panel is open; progress bytes and cancel button shown | Basic progress/cancel works; ignores download sources/diagnostics; can stick in "Preparing…" if polling fails (M5) |
| Start/permission | Click trigger starts immediately when recordable; phase `requesting` awaits `getUserMedia`; panel shows cancel | Correct flow and cleanup after late grant; permission errors mostly mapped, `NotReadableError` is mislabeled (M2) |
| Recording/stop/cancel | Elapsed timer (200 ms tick), Stop, Cancel, trigger toggles stop; `stoppingRef` prevents double stop; session change cancels | Works structurally; auto-stop at 120 s gives no notice and background-tab behavior is unhandled (M4); keyboard cannot reach Stop/Cancel (H3) |
| Transcribing | POST `op:'transcribe'` with base64 canonical WAV; AbortController; cancel button | Correct abort path; only two failure codes localized and no actionable recovery (M2); unmount-during-decode race can still upload/insert (M6) |
| Insert/fallback | `captureInsertion()` at start; `insertText(text, span)`; on false/no `inputActions`, transcript shown with Insert/Copy; toast on success | Main path correct and tested; closing the panel or starting a new recording can silently discard the pending transcript (M3) |
| Errors/retry | `permission`, `deviceMissing`, `unsupported`, `interrupted`, `empty`, `tooLarge` mapped; Retry; provider switch resets feedback | `tooLong` never shown; `NotReadableError`/SpeechFailureCode gaps; Retry after quota/auth failure just re-records (M2/M4) |
| Privacy | Host does not write audio/transcript text; `voice-usage.json` stores counts, duration, chars/tokens, hours; transcript returned to browser | Implementation matches "no audio/transcript text on disk", but UI note is overbroad and omits metadata/cloud/sent-message behavior; recording UI does not show destination (M1) |
| Stats | `mergeInto` adds plugin voice usage to `today`, `week`, `month`, `trend`, `hourly`, `activeDays`, `byType.voice` | **Double counts a sent dictation** (session text + plugin voice) and counts unsent/discarded dictations (H1) |

---

## 3. Findings (by priority)

### Priority summary table

| ID | Priority | Problem |
| --- | --- | --- |
| H1 | High | Plugin voice usage double-counts a transcript that is inserted and sent: the session log counts it as text, the plugin merge counts it again as voice; unsent dictations are also counted |
| H2 | High | Recognizer selection and local-model setup are unreachable while the current recognizer is ready, and the selection is not persisted; an explicit local choice can silently revert to DeepSeek cloud on remount/refresh |
| H3 | High | The portaled voice panel never takes keyboard focus; keyboard users cannot reach Stop/Cancel/Prepare/Close after opening it |
| M1 | Medium | The in-UI privacy note is broader than the implementation: it omits stored length/duration metadata, cloud processing, and that a sent transcript enters the conversation; recording UI does not show which recognizer receives audio |
| M2 | Medium | Failure handling is incomplete: only `sign-in-required` and `speech-unavailable` are localized; most `SpeechFailureCode` values show raw host diagnostics, `NotReadableError` is mislabeled as unsupported, and there are no sign-in/switch-to-local recovery actions |
| M3 | Medium | A conflict-fallback transcript can be silently discarded by closing the panel or starting a new recording; pending text remains in state with no way to reopen it |
| M4 | Medium | The 120 s auto-stop has no user notice (`voice.tooLong` unused; `options` discarded), and recording continues when the tab is hidden/blurred while background timer throttling can silently truncate audio |
| M5 | Medium | Provider preparation UI ignores `downloadSources` and download failure diagnostics; a prepare started before catalog polling fails can leave the button disabled and polling forever |
| M6 | Medium | Lifecycle races: unmount during finalize/decode does not invalidate the generation before the transcribe request/insert; catalog/prepare requests are not aborted; 1.5 s polling can overlap |
| M7 | Medium | Accessibility details: elapsed timer updates 5×/s inside an `aria-live` status region; trigger label/disabled state does not follow phase; `aria-haspopup`/`group` semantics, transcript labeling, and "waking" status text are inaccurate |
| M8 | Medium | README/UI/CLI accuracy: stale "voice stats are 0" section, stale voice-duration hint, "shows voiceInputs.error in stats" not surfaced in the panel, incomplete API error codes, and selection instructions that do not match the UI |
| M9 | Medium | Tests do not cover the stats double count, provider selection visibility/persistence, keyboard focus, auto-stop/cancel, unmount races, preparation failures, failure-code mapping, or the unavailable-service UI |
| M10 | Medium | The official Voice input bundle conflict is only a README warning; enabling both registers a duplicate `speechToText` service and produces loader/activation errors with no runtime guard |
| L1 | Low | Several `voice.*` keys are unused, and phase presentation is inconsistent (`waking` shown as Ready while Cancel preparation is shown; `cancelling` remains clickable) |
| L2 | Low | Visual details are unverified: small 11-12.5 px text inside the panel, `maxHeight` floor of 140 px can push the panel above a short viewport, z-index 1000 vs host overlays; no dark/narrow/mobile acceptance |
| L3 | Low | Request bodies are buffered up to the host's 300 MiB bridge cap before the route checks the 4 MiB audio limit; on a 3.5 GiB machine this is a memory risk |
| L4 | Low | Both dock overlays share z-index 1000; while voice is recording, outside clicks are suppressed, so the Snippets menu can open over the active voice panel/toast |
| L5 | Low | No microphone device picker/waveform (the official UI has both), and no documentation of this limitation; usage can be recorded for a dictation that is never inserted |

### High priority (must fix)

#### H1: Sent voice transcripts are double-counted in stats, and unsent dictations are counted too

**Location:** `lib/index.js:298-306` (records usage for every non-empty transcription), `lib/voice-usage.js:240-320` (merge adds counts/chars/tokens/duration to today/week/month/trend/hourly and `byType.voice`), `lib/core.js:496-541` (a `user/message` with text and `source.kind='user'` is classified as `text`), `README.md:107` and `README.md:312-313` (explicitly states both the merge and that a sent transcript becomes ordinary user text).

**Reproducible scenario (verified):**

1. The user dictates a sentence, accepts the insertion, and sends the message. The Host records one plugin voice entry (`count=1`, `chars=N`, `durationMs`) when `/api/dsh.voice/speech` returns the transcript.
2. The sent message is written to the session log as a `user/message` with text content and `source.kind='user'`. `classifyUserInput` classifies it as `text`, contributing `count=1`, `chars=N`, `tokens=…` to the session-derived stats.
3. `GET /api/dsh.voice` runs `buildStatsPayload` (text already counted) and then `voiceUsage.mergeInto` adds the same utterance again as `voice`, and also adds it to `today.count`, `week.count`, `month.count`, trends, hourly buckets, and `characters/tokens`.
4. With one dictated-and-sent message, the panel shows **2 inputs** and **2× characters/tokens**; the same message appears under both the Text and Voice filters. An inline reproduction returned `today.count: 1 → 2`, `chars: 11 → 22`, `text.count: 1`, `voice.count: 1`.
5. Independently, a dictation that is transcribed but never inserted (or is discarded after a conflict) is still recorded as a voice input, and a retry after a lost response increments the count again.

**Impact:** The Inputs statistics (the plugin's other main feature) become wrong as soon as voice is used and sent; totals, text/voice filters, trends, hourly buckets, and active days can disagree. The README's stats claim cannot be trusted. This is a data-integrity bug, not a visual issue.

**Recommendation (choose one explicit semantics):**

- **Preferred if no DSH support exists for tagging user messages with a voice modality:** keep plugin dictation as its own category (`voiceInputs`, like snippet usage counts) and do **not** add it into session input totals, by-type buckets, trends, or hourly buckets. The panel can show a "Voice dictation" card separately; docs must say so.
- **If voice must count as the message's type:** add a supported marker to the submitted message/session event (for example via a DSH-provided input-modality field) and make `classifyUserInput` treat that message as `voice`, so only the session scanner counts it; the plugin voice store would then only hold fallback metrics or be removed from the merge.
- Define whether an unsent/conflicted transcript counts; if yes, label the metric "transcriptions" rather than "inputs". Add an integration test that writes a `user/message` with the transcript and performs a plugin voice record, asserting the final payload has exactly one count and no doubled characters/tokens. Update README and the stats labels accordingly.

#### H2: Recognizer choice is unreachable when the current recognizer is ready, and the selection is not persisted

**Location:** `lib/client.js:3088-3112` (`handleTrigger` starts recording immediately when `recordable`), `lib/client.js:2930-2933` (start guard), `lib/client.js:3309-3412` (panel body; provider setup is only rendered in the non-recording `else` branch at `3396`), `lib/client.js:3238-3253` (provider `<select>`), `lib/client.js:2704`, `2732-2738`, `3031` (component-local `providerId`, synced only when missing/invalid, sent on transcribe), `lib/index.js:285-315` and `lib/speech.js:105-120` (no select/configure op), `README.md:104`, `README.md:151`, `README.md:526`.

**Reproducible scenarios:**

1. **Cloud ready:** With DeepSeek credentials configured, `/api/dsh.voice/speech` reports `deepseek-asr` `ready`. Clicking the mic calls `handleTrigger` → `recordable` → `startRecording()`; the panel shows requesting/recording/transcribing only and never renders `renderProviderSetup`. There is no way to open the recognizer selector to prepare/use the local SenseVoice model from the normal UI. The same applies in reverse when local is ready and the user wants cloud.
2. **Local choice not saved:** If the setup panel is reachable (current provider unpreparable, or after an error), selecting another provider only calls `setProviderId(...)` (component state). No host request stores it (`speechToText.configure()` exists in the registry and is not used). After a composer remount/page refresh, `chosenProvider` falls back to `data.selection.providerId` (host `auto` selection). With `autoOrder: [deepseek-asr, sensevoice-local]`, a now-ready DeepSeek cloud recognizer is selected first, so the next click records and uploads audio to the cloud even if the user had explicitly chosen the local model. The same reset happens on a different composer instance/session mount.
3. **No destination indicator:** While recording, the panel shows only "Recording…" with the timer; the selected provider and cloud/local location are not shown, so the user cannot confirm where audio is going before or during capture.

**Impact:** The feature's advertised choice ("DeepSeek cloud or local SenseVoice") is only reachable in the failure path, and an explicit privacy-preserving local selection can silently become a cloud upload after a reload. This blocks claiming the voice goal is met and is a privacy/consent problem, not just a UI nit.

**Recommendation:**

- Always expose a way to open the recognizer/setup panel (for example a secondary "Recognizer" control next to the trigger, a "Change recognizer" row inside recording/feedback states, and an entry in the Inputs main panel). Do not gate the selector on readiness.
- Add a host op (for example `POST /api/dsh.voice/speech` `op:'select'`) that calls the registry's `speechToText.configure({ providerId })` (with `auto` supported if desired) and returns the refreshed catalog; wait for `selection.providerId` to match before starting a recording, as the official voice UI does with its `switching` state. If `configure` is unavailable (no settings/profile entry), persist the choice plugin-side and include it in the catalog selection instead of reverting silently.
- Show the current recognizer and `cloud`/`local` location in the trigger tooltip/aria-label and in every panel state (especially recording/transcribing). Treat an explicit selection as explicit (do not let host auto-selection override it silently).
- Add tests for: ready-provider trigger still allowing setup; selection followed by remount/reload; selection sent to the host; no cloud upload after an explicit local selection.

#### H3: Keyboard users cannot enter the portaled panel

**Location:** `lib/client.js:3446-3467` (portal panel), `lib/client.js:3430-3445` (trigger), comparison `lib/client.js:2206-2264` (the Snippets menu moves focus to the first item on keyboard open), `lib/client.js:2830-2846` (`closePanel` refocus), host portal implementation `dsh-client-ui-renderer/src/client/document-portal.tsx` (layer appended to `document.body`, `display: contents`). Official voice UI: `VoiceInput.tsx` uses a setup dialog with `data-modal-autofocus` and renders the recording row in place.

**Reproducible scenario (code-provable):**

1. Tab to the "Voice input" trigger and press Enter/Space. `handleTrigger` starts recording (if ready) or opens the setup panel; focus remains on the trigger. There is no `keyboardOpenRef`/focus effect in `ComposerVoiceInput`.
2. The panel is mounted into the host document portal, which appends its layer to the end of `document.body`. Tab from the trigger therefore walks the rest of the application DOM before reaching the panel's controls; with the trigger in the composer dock, the user cannot practically Tab to "Stop and transcribe", "Cancel recording", "Download local model", or the provider `<select>`.
3. Pressing Escape cancels the recording entirely (document-level keydown) rather than stopping and transcribing. Even the auto-stop path requires waiting 120 s instead of using a keyboard stop. A keyboard user cannot prepare the local model at all after opening the setup panel.
4. Mouse users are unaffected because the trigger/buttons preserve editor focus, but the keyboard path has no entry point into the panel.

**Impact:** The voice feature is effectively mouse-only. `aria-expanded`/`aria-controls` announce that a panel opened, but focus stays outside it and the portal is at the end of the tab order; this fails basic WCAG 2.1 keyboard access for a primary input feature. The Snippets menu in the same plugin already solved this pattern.

**Recommendation:**

- Track keyboard-initiated opening (same `event.detail === 0` / `document.activeElement === triggerRef.current` logic as Snippets) and move focus into the panel on open: to "Stop and transcribe" if a recording just started, otherwise to the first actionable control (Start/Prepare/Close) or the panel container (`tabIndex=-1` with an accessible name).
- When a recording is started from the keyboard, focus the Stop button as soon as recording begins; keep Tab/Shift-Tab within the panel while it is open (or make it a non-modal dialog with explicit focus management) and return focus to the trigger on close (the existing `closePanel({restoreFocus:true})` can be reused).
- Add structural tests that open via keyboard and assert focus lands inside the panel, Escape returns focus to the trigger, and the Stop/Cancel/Prepare buttons are tabbable; then do a real screen-reader/keyboard pass.

### Medium priority (recommended for the first round)

#### M1: The privacy note is broader than the implementation and omits what is actually kept

**Location:** `lib/client.js:345` (English note), `lib/client.js:117` (Chinese note), rendered at `lib/client.js:3458`; storage in `lib/index.js:300-306` and `lib/voice-usage.js:158-188` (chars, tokens, durationMs, hours, lastAt); `README.md:81`, `107`, `312-313`; recording UI `lib/client.js:3322-3340` does not show the provider.

**Symptom:** The note says "Audio is sent only to the recognizer configured on this Host; neither audio nor transcript is stored." In the code:

- No audio or transcript **text** is written to the Host plugin files (correct), but `voice-usage.json` stores transcript character/token counts, audio duration, hour buckets, and timestamps, and `/api/dsh.voice` returns them; the note does not mention this metadata.
- It does not say that a transcript inserted and sent becomes ordinary user text in the session log (the README does say this at `312-313`).
- "sent only to the recognizer configured on this Host" does not distinguish DeepSeek cloud (audio leaves the machine to an external service, whose retention is outside this code) from the local SenseVoice model; the Chinese wording for "the speech recognition service configured on this machine" can easily be read as a local service.
- While recording, the panel shows only "Recording…" and the timer, not whether the destination is cloud or local.

**Impact:** Users making a privacy decision from the UI note may accept more than the implementation describes (or miss that a sent transcript is persisted as a conversation message). The README is more precise than the UI, which is a trust/documentation mismatch.

**Recommendation:** Mirror the README in the UI, qualified by destination, for example: "Audio is processed only by the recognizer below (DeepSeek cloud or local SenseVoice). This Host writes no audio or transcript text; stats store only counts, duration, and transcript lengths. A transcript you insert and send becomes conversation text." Show the selected provider name + cloud/local in the recording and transcribing status. Keep the Chinese and English texts in sync.

#### M2: Failure mapping and recovery are incomplete

**Location:** `lib/client.js:2980-2986` (`speechFailureMessage` maps only `sign-in-required` and `speech-unavailable`), `lib/client.js:2895-2905` (`recordingErrorMessage`), `lib/client.js:2532-2540` (`getUserMedia` error mapping), `lib/speech.js:176-183` (passes `error.code` through to HTTP), registry `SpeechFailureCode` in `dsh-experimental-speech-to-text/src/types.ts` (`api-key-invalid`, `rate-limited`, `quota-exceeded`, `service-unavailable`, `invalid-audio`, `timeout`, `service-error`).

**Symptom:**

- Most registry failure codes are returned in `payload.code` but fall into the generic `voice.failed` branch, which prints the Host diagnostic message (English, provider-specific) to the user. The registry documentation explicitly says `SpeechFailureCode` consumers localize and the message stays a Host diagnostic; this consumer does not.
- `NotReadableError` (microphone busy/hardware failure) is not `NotAllowedError`/`NotFoundError`, so it falls to `unsupported` and tells the user that the browser lacks MediaRecorder/localhost/HTTPS, which is the wrong cause.
- There is no recovery action for credential or quota failures: the only paths are a generic Retry (which starts a new recording and fails again) or Close. The official UI offers a sign-in action and, when available, a "use local" action.
- `prepare` failures use the raw error string too (`voice.failed` at `3142`).

**Recommendation:** Map every `SpeechFailureCode` to a localized, actionable message (including `api-key-invalid`, `rate-limited`, `quota-exceeded`, `service-unavailable`, `invalid-audio`, `timeout`, `service-error`); add a separate `deviceBusy`/`notReadable` recording kind; where the host can expose the account/settings entry, offer "Sign in"/"Configure API key" and "Use local recognizer" actions (or at least state the exact next step). Do not make plain Retry the only option for non-transient failures. Add tests for at least one non-mapped failure code and `NotReadableError`.

#### M3: A conflict-fallback transcript can be silently lost

**Location:** `lib/client.js:3061-3067` (sets `pendingText` and `phase='feedback'`), `lib/client.js:2830-2846` (`closePanel` clears message/panel but not `pendingText`), `lib/client.js:2864-2870` (`handleClose`), `lib/client.js:2874-2880` (outside click), `lib/client.js:3088-3112` (`handleTrigger`), `lib/client.js:2942` (`startRecording` clears `pendingText`), `lib/client.js:3396` + `3264-3271` (provider setup "Start recording" is rendered while conflict feedback/pending text is shown).

**Reproducible scenarios:**

1. Force `insertText` to return false (draft changed while recording) so the transcript is held in the conflict panel with Insert/Copy. Press Escape, click outside, or close the panel. `pendingText` remains in React state but `panelOpen` is false and there is no reopen affordance. Clicking the mic again with a ready provider calls `startRecording`, which clears `pendingText`; the transcript is gone without a confirmation.
2. While the conflict panel is shown, the provider setup row is still rendered (the `else` branch at `3396`) and its "Start recording" button clears the pending text in `startRecording` (`2942`) before starting a new recording.
3. Even the "Close" button in the feedback row (`3405-3410`) discards the visible transcript state with no prompt.

**Impact:** Dictation text is the user's only copy (the Host does not store it). Losing it on an accidental Escape/outside click or a new recording contradicts the conflict fallback's purpose. The conflict path is rare, but the loss is silent and unrecoverable.

**Recommendation:** Treat pending transcript as sticky. If the panel is closed while `pendingText` exists, either keep it open with a confirmation ("Discard transcript?"), keep a small reopen affordance/notice, or persist it in component state across panel close and reopen it when the trigger is clicked. In `handleTrigger`, if `pendingText` exists, reopen the feedback panel instead of starting a new recording. Hide/disable the provider "Start recording" button while a transcript is pending, or require explicit discard. Clear pending text only on Insert, Copy, or explicit Discard. Add tests for Escape/outside click/new recording while a transcript is pending.

#### M4: Auto-stop at 120 s is silent and background recording is unhandled

**Location:** `lib/client.js:2975-2977` (auto-stop timer calls `stopRecording({ auto: true })`), `lib/client.js:2988-2990` and `lib/client.js:3085` (`options` is passed but discarded as `void options`), i18n `lib/client.js:100`/`328` (`voice.tooLong` exists but is never used), `lib/client.js:2621-2626` (decode truncates at `maxSeconds`), official `VoiceInput.tsx:147-156` (cancels on window blur and `visibilitychange` hidden, and only handles transcribing separately).

**Symptom:**

- When the recording reaches the 120 s limit it auto-stops and continues to transcribe/insert, but the user receives no "reached the limit and stopped automatically" notice. If they keep speaking, the tail is silently dropped (also enforced by the decode truncation).
- In a hidden/background tab, the browser throttles `setTimeout` (often to ~1 s/min), so the auto-stop can fire late; the MediaRecorder/chunks may capture more than 120 s and the decode silently truncates it. The plugin does not listen to `visibilitychange` or window `blur` (the official voice UI cancels recording when hidden/blurred), so audio can continue to be captured while the user is elsewhere.
- After auto-stop the `voice.tooLong` key is dead code; tests do not simulate timers.

**Recommendation:** Pass the `auto` flag through to the success/fallback path and show `voice.tooLong` (a status message or toast) when auto-stop fires. Add `visibilitychange`/`blur` handling to cancel or pause recording (or document the deliberate behavior), clear timers/tracks on that path, and keep the 120 s cap enforced. Add fake-timer tests for auto-stop, notice text, and visibility/blur cancellation.

#### M5: Provider preparation ignores sources/diagnostics and can get stuck in "Preparing…"

**Location:** `lib/client.js:3206-3297` (`renderProviderSetup` shows only phase/bytes/estimate; ignores `provider.downloadSources`, `preparation.download`, `preparation.steps`), `lib/speech.js:105-111` (`prepareSpeech` forwards no `downloadSource`), `lib/client.js:3129-3145` (`prepareProvider` ignores the POST response and sets `preparing`), `lib/client.js:2740-2750` (preparing reset excludes `unprepared`), `lib/client.js:2752-2756` (1.5 s polling while `preparing`), `lib/client.js:2676-2680` + `3384-3395` (catalog errors are hidden when data exists).

**Symptom and reproduction:**

1. SenseVoice advertises `downloadSources` (by default `huggingface.co` and `hf-mirror.com`) and emits `preparation.download` reasons/sources on failure. The plugin neither exposes a source choice nor passes `downloadSource` to `prepare`; users on a blocked network cannot try the mirror, and a failure shows only the raw `prep.message`, not the classified reason/resource/source/HTTP status. The official SenseVoice README states the voice UI offers advertised sources before preparation or retry.
2. Click Prepare. The POST returns a refreshed catalog, which the client ignores (`3135-3138`) and then follows with a quiet GET. If that GET (and subsequent 1.5 s polls) fail, `data` remains at the stale `unprepared` phase, `preparing` stays `true`, the reset effect (`2745`) does not have `unprepared` in its terminal list, and the polling effect keeps running every 1.5 s while the panel is open. The Prepare button (`3276`) stays disabled with "Preparing…" and no error is shown because catalog errors are only rendered when `!data` (`3384`).
3. While the provider is `downloading`, polling continues; if the user switches to another provider, `isPreparing`/`preparing` can act on the wrong provider.

**Recommendation:** Accept and validate an optional `downloadSource` in the host `prepare` op and forward it to `speech.prepare(id, { downloadSource })`; show a source picker when `downloadSources.length > 1`. Display `preparation.download` diagnostics (reason, resource, source, status) in the error state. Use the POST response as the new catalog instead of discarding it; on repeated catalog-load failures, stop preparing and polling and show a recoverable retry message; include `unprepared` in the reset conditions or track the request with an explicit pending id/timeout. Add tests for prepare → downloading → ready/failed, source selection, and a failing poll.

#### M6: Unmount/polling lifecycle races

**Location:** `lib/client.js:2781-2788` (unmount cleanup clears timers/aborts/disposes but does not increment `generationRef` or mark unmounted), `lib/client.js:3009-3013`, `3042`, `3050-3053` (stop continuation still sends the transcribe request and calls `insertText` if the generation matches), `lib/client.js:2790-2807` (sessionId reset does invalidate), `lib/client.js:2644-2691` (`useSpeechCatalog` fetch has no AbortController), `lib/client.js:2752-2756` (polling does not single-flight).

**Symptom:**

- If the component unmounts while `recording.stop()` is decoding/resampling (after Stop was clicked and before `abortRef` is set), the unmount cleanup sets `recordingRef` to null and calls `dispose()`, but `generationRef` is unchanged. `stopRecording` resumes, passes the generation check, creates a fetch, uploads the audio, and on success calls `captureInsertion`/`insertText` on the stored `inputActions` (which may belong to a session that is no longer visible). If unmount happens after `abortRef` is set, the fetch is aborted; the race window is the decode gap.
- Catalog GETs and prepare/cancel POSTs are not aborted on unmount; polling can overlap if a request takes longer than 1.5 s (older responses are dropped by the request counter but requests are not canceled).
- Switching sessions is safer because the `sessionId` effect increments the generation and aborts, but navigating away/unmounting (for example opening the Inputs main panel) uses the weaker cleanup path.

**Recommendation:** In the unmount cleanup, increment `generationRef.current` and set a `mounted` ref to false before disposing; check both before starting the transcribe fetch and before/after `insertText`. Add an AbortController for catalog loads (and optionally prepare/cancel), abort on unmount, and make polling single-flight (skip if a request is in flight). Add jsdom tests for unmount during stop and during transcription, asserting no fetch after unmount and no `insertText` after unmount.

#### M7: Accessibility details beyond keyboard entry

**Location:** `lib/client.js:3324-3327` (recording status row `role=status` + `aria-live=polite` contains the elapsed timer; `2972-2974` updates every 200 ms), `lib/client.js:3431-3445` (trigger `aria-label` always `voice.ariaStart`, `aria-haspopup='true'`, not disabled while requesting/transcribing), `lib/client.js:3452` (`role='group'`), `lib/client.js:3364` (transcript div has no label/region role), `lib/client.js:2451-2453` (`waking` maps to "Ready"), `lib/client.js:3239-3243` (label + aria-label on select).

**Symptom:**

- The elapsed timer inside the polite live region changes five times per second, so screen readers may continuously announce "Recording… 00:01 / 00:02 / …". The announcement should be limited to the phase change; the timer should be outside the live region (`aria-hidden` or a separate `role="timer"` without live updates).
- The trigger's accessible name stays "Start voice input" while it actually stops a recording, and during requesting/transcribing it is still clickable but does nothing (`3089-3093`). It should reflect phase (start/stop/cancel/setup) and expose `disabled`/`aria-busy` or `aria-expanded` consistently.
- `aria-haspopup="true"` means a menu, but the panel is `role="group"` with no dialog semantics; if the panel is non-modal that can be acceptable, but the combination is confusing. The transcript fallback has no `aria-label`/`role="region"` (e.g. "Transcript").
- `waking` is marked recordable and active; the status says "Ready" while a "Cancel preparation" button is shown (`3231-3235`, `3281-3287`). `cancelling` also keeps an enabled Cancel button.
- Provider select has both a wrapping `<label>` text and `aria-label`; ensure the computed name is the intended one and that status text (readiness) is associated via `aria-describedby`.

**Recommendation:** Separate static live status from the timer; make the trigger label/disabled/aria-busy phase-aware; choose correct `aria-haspopup`/dialog semantics for the popover; label the transcript region; render "Waking…" (already translated) instead of Ready while waking and disable cancel during cancelling; test the markup structurally and verify the accessibility tree in a real browser.

#### M8: Documentation and UI text disagree with the implementation

**Location:** `README.md:509` (still says voice stats are a reserved capability and "voice is 0 in real panel data", contradicting `README.md:107` and the implemented merge), `README.md:267` (says a corrupt `voice-usage.json` "shows `voiceInputs.error` in stats"; the client never reads `voiceInputs` — grep shows it only in the CLI and tests — so the panel gives no warning), `README.md:104`/`526` (instructions to select local / "selecting another provider is manual" do not match H2), `README.md:366` (error status list omits 404 provider-unavailable and 499 cancelled, and does not list the registry `SpeechFailureCode` values), `lib/client.js:213`/`441` (`stat.voiceDurationHint` says voice duration comes only from audio events/attachments, but now plugin dictation duration is merged), `bin/dsh-voice.js:31` (help says voice count/duration/chars are 0 when logs have no voice events, ignoring `voice-usage.json`), `README.md:157-158` vs actual panel behavior.

**Recommendation:** Update the README limitations section, the stat hint, and the CLI help to reflect plugin voice usage; either surface `voiceInputs.error` as a non-blocking warning in the stats panel or change the README wording to "in the API payload"; document the actual provider-selection/persistence behavior and the full error-code/status contract (`404 provider-unavailable`, `499 cancelled`, `502` with registry codes); make the "default (cloud)" instructions match the host's `auto` selection order. Also note the unsent-dictation counting semantics once H1 is resolved.

#### M9: Test gaps for the risky new paths

**Location:** `test/speech.test.mjs`; `test/client.render.test.mjs:1135-1286`; `test/host.test.mjs:398-455`; `test/client.test.mjs:140-220`.

Currently covered: record/transcribe/insert; provider setup + prepare POST; permission error; conflict fallback copy; catalog/prepare/cancel/transcribe API; canonical WAV/rejection; voice usage record/merge; corrupt file; registration/i18n; install bundle rows.

Not covered and recommended:

- **H1:** a sent transcript + plugin voice record producing one count (not two), and the unsent/discarded decision.
- **H2:** setup/selector reachable while the ready provider is active; selection persisted across remount/refresh; no silent cloud switch after explicit local selection.
- **H3/M7:** keyboard open → focus inside panel; Stop/Cancel/Prepare tabbable; Escape returns focus; aria-live behavior; phase-aware trigger label.
- **M3:** Escape/outside-click/trigger/new-recording while a conflict transcript is pending.
- **M4:** fake timers for 120 s auto-stop and `voice.tooLong`; visibility/blur handling.
- **M5:** prepare transitions (downloading/ready/failed), download source, download diagnostics, polling failure does not lock "Preparing…".
- **M6:** unmount during stop and transcribe; catalog abort; overlapping polls.
- **M2:** non-mapped failure codes (e.g. `quota-exceeded`, `rate-limited`), `NotReadableError`, speech service unavailable UI (GET available false and POST 503), empty transcript, no-`inputActions` copy fallback, copy failure, `tooLarge`.
- **M8:** stats view displays/reports `voiceInputs.error`.
- The voice tests call `renderVoice` directly with fake `inputActions` rather than through host `renderSlot`; they prove component behavior, not the real slot contract. Keep a real-page manual smoke test for that.

#### M10: Official Voice input bundle conflict has only a documentation warning

**Location:** `cordis.patch.yml:12-26` (unconditional registry/provider rows), official `dsh-experimental-voice-input-bundle/cordis.patch.yml` (registers its own `speech-to-text` row and providers), `README.md:64-67`, Cordis `reflect.ts:341-343` (`service "speechToText" has been registered at ...` throws on duplicate), `docs/INSTALL-HANDOFF.md:17-18`.

**Symptom:** The README correctly says not to enable both, but nothing detects or prevents it. With both bundles enabled, the second `SpeechToText` service registration throws, and the plugin's provider rows can then fail with duplicate provider ids; depending on load order the Inputs plugin and/or its speech providers are only partially activated. The user sees loader/plugin errors rather than an Inputs-specific explanation, and the plugin's route may end up serving the official providers (which could mask the mismatch).

**Recommendation:** Keep the warning, and add a startup/health check where possible that reports a clear message when `ctx.get('speechToText')` is already owned by another registration; include the exact conflicting row ids and how to disable them in README troubleshooting. Consider a plugin-manager note or a check in the Inputs settings UI. If bundle composition can be made conditional, prefer reusing an existing `speechToText` service rather than registering another. Add an install/compose test or documented acceptance step for this conflict.

### Low priority (optional)

#### L1: Dead i18n keys and phase-display inconsistencies

`voice.cancel`, `voice.insertFallback`, `voice.tooLong`, `voice.setupTitle`, `voice.elapsed`, `voice.providerNote`, and `voice.providerWaking` are defined but unused in `lib/client.js` (search lines 80, 88, 100, 107, 117-121, 328, 335, 345-349). `voicePhaseText` maps `waking` to "Ready" (`2451-2453`) while `isVoicePreparationActive` (`2487-2491`) shows "Cancel preparation". Either use the intended keys or remove them; make phase labels match the provider contract. Run a key-usage check (not just key-set equality) if practical.

#### L2: Visual/theme acceptance still missing; a few layout edge cases

No screenshots or browser pass exist for this feature. Code-level observations: panel text is 11-12.5 px (`850-862`), the panel width is 340 px clamped to viewport, `maxHeight` uses `Math.max(140, rect.top - gap - margin)` (`2768`), which can exceed available space above the trigger when the trigger is high on a short viewport; z-index 1000 (`3414-3428`) may interact with other host overlays; dark/light tokens have fallbacks but contrast is unverified; touch/mobile behavior and the anchored overlay during scroll (capture listener) are unverified. Run light/dark, 320-400 px viewport, right-sidebar-open, short viewport, and long-provider/failure-content checks.

#### L3: Buffered request bodies up to 300 MiB before the 4 MiB check

The host bridge buffers buffered routes up to `DEFAULT_MAX_REQUEST_BODY_BYTES = 300 MiB` (`dsh-client-connection/src/http-bridge.ts:11-14`), and `readJsonBody` (`lib/index.js:112-117`) parses the whole JSON before `transcribeSpeech` checks the base64 length (`lib/speech.js:133-151`). A buggy or hostile authenticated client can pin a large amount of memory on a 3.5 GiB machine. Check `Content-Length`/`encoded.length` early and reject with 413 before `request.text()`/JSON parse, or lower the route's cap.

#### L4: Two dock overlays can overlap during recording

The voice panel is ignored by outside-click handling while requesting/recording/transcribing (`lib/client.js:2874-2879`). Clicking the adjacent Snippets trigger during recording opens its own portal menu (`open` state is independent) while the voice panel stays open; both are fixed above adjacent triggers with z-index 1000 and can overlap, as can their toasts. Consider closing the sibling overlay or sharing an overlay-open state in the dock. The Snippets menu itself works and was verified before; this is only a coexistence edge.

#### L5: No microphone device picker/waveform; undiscussed limitations

The plugin uses `getUserMedia({ audio: { echoCancellation, noiseSuppression } })` with no device choice (`lib/client.js:2526-2531`) and has no waveform (`VoiceInput` official UI has a `MicrophonePicker` and `Waveform`). Users with multiple microphones must rely on browser site settings, and the README limitations list (`README.md:526`) mentions missing waveform/language picker but not microphone selection. Also note (with H1) that a transcription is counted even if the user never inserts it; decide/document that policy.

---

## 4. Regression and boundary conclusions

- **Snippets entry and existing panel:** both entries are active in the same dock (orders 2 and 3); the voice panel uses the same `useDocumentPortal` fixed-overlay pattern, so it does not change dock width/height. All existing rendering tests (74 total, 73 CI) pass. No regression found in snippet insertion/fallback, stats rendering, or panel layout from the new code.
- **Stats payload:** `/api/dsh.voice` now includes `voiceInputs` and merges voice usage. The double-count issue (H1) affects totals/by-type/trends/hourly; the new tests only merge into an empty aggregate and therefore miss it. Corrupt `voice-usage.json` keeps stats readable and sets `voiceInputs.error`, but the panel does not display that error (M8).
- **Provider/service optionality:** the speech route is registered even when `speechToText` is missing; GET returns `{available:false, providers:[]}` and POST returns 503 with `speech-unavailable` (tested). The client shows an unavailable state with Retry; fine. The bundle patch's three speech rows are unconditional and add a second speech registry alongside the official bundle (M10).
- **Speech contract:** `lib/speech.js` matches the registry contract for canonical 16 kHz mono PCM16 WAV, 4 MiB/120 s limits, provider resolution, cancellation, and error-code pass-through. Base64 canonicality and WAV header/length checks are strict and tested. The plugin's route duplicates the official speech API rather than using the registry's Remote, so selection (`configure`) and readiness (`follow`) support are not automatically inherited—this is the root of H2 and M5.
- **Storage/privacy:** the Host writes no audio/transcript text; the only new plugin file is `voice-usage.json` (counts, chars/tokens, duration, hour, lastAt). No transcript text was found in the API response, plugin file, or Host logs in the reviewed paths; the client keeps transcript text only in component state. The UI note still overstates/omits details (M1). The transcript inserted and sent becomes a session user message, which is what creates H1's double count.
- **Security/robustness:** exact fetch routes are on the authenticated `/api` channel (owner-only check in host `rpc-host.ts`), responses are `no-store`, and no audio is logged/returned. The request-body buffering caveat is L3. No audio or transcript is written to disk by this plugin.
- **Version/metadata:** `package.json` and `package-lock.json` are 0.4.0; description/keywords updated; `engines.dsh` matches running 0.3.0-rc.4; `test:ci` includes `test/speech.test.mjs`; install test covers the new bundle rows and host files. README is mostly updated except the stale sections in M8.

---

## 5. Test coverage and verification boundaries

### Covered by automated tests

- Speech helpers and voice usage: WAV acceptance/rejection, voice usage record/merge today/week/month/hourly/activeDays/no text, corrupt file (4 tests in `test/speech.test.mjs`).
- Host routes: catalog, prepare/cancel, invalid audio, transcribe, usage merge and no transcript in payload/file, missing speech service 503.
- Client: slot registration of `dsh-voice-entry` (id/order/label), i18n key-set, recording → transcribe → insert, provider setup → prepare, permission error, conflict fallback copy, plus the existing Snippets/stats regressions.
- Install/bundle: new files, speech rows in composed config, host module load.

### Not covered by automated tests; must be verified in a real browser/manually

- H1 outcome with a real submitted message; a unit/integration test is feasible first.
- H2 actual provider-select visibility/persistence and cloud-vs-local request destination across reload/remount.
- H3/M7 real focus, Tab order into the body portal, keyboard stop/cancel/prepare, Escape return focus, screen-reader live-region behavior, accessibility tree names/roles.
- Microphone permission prompt (allow/deny/device missing/busy/interrupted), real MediaRecorder formats, OfflineAudioContext decode/resample, 120 s auto-stop and background-tab behavior.
- Real WAV upload/transcribe with DeepSeek credentials and with the local SenseVoice model (download progress, source choice, failure diagnostics, cancel, retry); current host has neither ready.
- Panel positioning/overflow in light/dark, narrow (320-400 px) and short viewports, right sidebar, mobile/touch, scroll anchoring, and z-index against other host overlays.
- Conflict transcript survival across close/reopen/new recording; toast timing; Snippets/overlay coexistence.
- Real Host 200 responses (the 401 curl result and task-provided 200 evidence are not an independent replay), slow/failing network for polling/prepare.

---

## 6. Acceptance checklist

### H1 (stats)

- [ ] One dictated message that is inserted and sent counts as exactly one input; characters/tokens are not doubled in today/week/month/trends/hourly.
- [ ] Decide and document whether an unsent or discarded transcription counts; label the metric accordingly.
- [ ] Add a test with a session `user/message` plus a plugin voice record; explicitly choose voice vs text vs separate dictation metric.

### H2 (provider control)

- [ ] The recognizer selector/setup panel can be opened even when the current recognizer is ready; the user can prepare/select local SenseVoice when DeepSeek is ready and vice versa.
- [ ] Selection persists across composer remount/page refresh; an explicit local choice never silently sends audio to DeepSeek cloud on the next session.
- [ ] The current recognizer and cloud/local destination are visible on the trigger/tooltip and in recording/transcribing states.
- [ ] Changing the recognizer waits for the host selection to take effect before recording.

### H3 (keyboard)

- [ ] Opening the panel from the keyboard moves focus to the first actionable control (Stop when recording; Start/Prepare/Close otherwise).
- [ ] Tab/Shift-Tab reach Stop/Cancel/Prepare/Close/provider select; Escape closes and returns focus to the trigger/editor; keyboard recording can be stopped and transcribed.

### Main flow and states

- [ ] Unavailable cloud/setup states explain the exact next step; sign-in/API-key and local-download paths are actionable.
- [ ] Preparation shows progress, supports cancel, shows download source choice when advertised and classified failure diagnostics, and does not lock on polling failure.
- [ ] Auto-stop shows `voice.tooLong`; background/visibility behavior is defined; cancel at each phase stops tracks and aborts the request.
- [ ] Conflict transcript survives close/reopen or requires explicit discard; no silent loss.
- [ ] All `SpeechFailureCode` values and `NotReadableError` are mapped to localized, actionable messages; `speech-unavailable` (503) UI is localized.
- [ ] The privacy note matches the implementation and README in both languages; no audio/transcript text is stored; metadata storage and sent-message behavior are stated.
- [ ] Closing/opening the panel cannot leave stale toasts or labels; timeout and retry feedback are clear.

### Accessibility and visual

- [ ] The elapsed timer does not repeatedly announce in the live region; status changes are announced once.
- [ ] Trigger label/disabled/aria-busy follow phase; `aria-haspopup`/dialog vs group semantics are correct; transcript has an accessible label; waking/cancelling labels match state.
- [ ] Unique ids across multiple composer instances (useId) verified; duplicate live regions avoided.
- [ ] Light/dark, narrow/short viewports, mobile touch, right sidebar, scroll anchoring, and overlay z-index visually accepted in a real browser.

### Engineering, docs, and release

- [ ] Unmount/session-change guards and catalog/prepare abort are implemented; no late upload/insert after unmount.
- [ ] README (`509`, `267`, `104`/`526`, `366`), stat hint, CLI help, and API error docs are updated; `voiceInputs.error` is shown in the panel or the docs are corrected.
- [ ] M9 tests added; `npm test` and `npm run test:ci` both pass with `test/speech.test.mjs` included.
- [ ] Official Voice input bundle conflict has a runtime/diagnostic story beyond the README warning.
- [ ] Do a real browser acceptance pass before releasing/pushing v0.4.0.

---

## 7. Judgment on the "voice dictation in the Inputs plugin" goal

The plumbing is right: the Inputs plugin owns its composer entry (`dsh-voice-entry`, order 3) without enabling the official voice UI bundle; it activates the official speech registry and both recognizers from its bundle patch; canonical WAV validation, prepare/cancel, recording with MediaRecorder + 16 kHz resampling, transcribe, insert-at-captured-span, conflict fallback, and local voice-usage persistence are all present and covered by structural tests. The interface contract with `conversation.composer.dock` (`inputActions`, `sessionId`, `useDocumentPortal`) is correct, and both live dock entries are active.

The goal is **not yet fully met**:

1. H1 makes the new voice stats—one of the plugin's headline features—incorrect as soon as a dictated message is sent, and counts discarded dictations.
2. H2 means users cannot reliably choose or keep the local recognizer; an explicit local choice can silently revert to cloud, which is both a missing feature and a privacy regression.
3. H3 makes the feature unusable with a keyboard, and the panel's live-region/label details (M7) plus the privacy note (M1) need correction before users can trust it.
4. Actual microphone, WAV decode, provider download, focus, layout, and screen-reader behavior have no browser evidence; jsdom tests cannot substitute.

**Review conclusion: deliver after fixes** (3 H-level issues). Fix H1-H3, address the first round of M items (especially M1/M2/M3/M4/M5), add the missing tests, update the docs, and complete real-browser + keyboard/screen-reader acceptance before releasing/pushing v0.4.0.

---

## Follow-up verification (2026-12-23)

Re-reviewed the working tree at 2026-12-23 12:07 CST; read-only on code/profile/git (only appended this section). Re-ran tests: `npm test` **83/83**, `npm run test:ci` **82/82**. Live `conversation.composer.dock` still lists `dsh-voice-quick` (order 2) and `dsh-voice-entry` (order 3) active. Authenticated API responses were not independently replayed (curl without a session still returns 401); the implementer-reported live `select` persistence check is consistent with the code path below. No browser or screen-reader pass was possible in this environment.

### High findings

- **H1 — resolved.** `voice-usage.js:245-248` now only calls `attachSummary` (sets `voiceInputs`; it does not touch `today`/`week`/`month`/`trend`/`hourly`/`activeDays`/`byType`). `transcribe` no longer records (`lib/index.js:316-323`); an explicit `record` op measures and stores counts only (`294-314`). The client calls `reportAcceptedVoice` only after `insertText` succeeds or the fallback Copy succeeds (`lib/client.js:3300-3301`, `3478-3479`, `3503`), not on transcription alone. The stats view renders a separate **Voice dictation** panel (`1600-1641`), and tests cover no-session-total changes, insert/copy-only recording, and the separate panel.
- **H2 — resolved.** A chevron (`data-voice-settings`, `lib/client.js:3875-3885`) always opens setup; the provider select calls `selectProvider` → `op:'select'` (`3415-3437`) → `speechToText.configure` (`lib/speech.js:120-134`), returning the refreshed catalog. Selection survives remounts/reloads through the registry; `requesting`/`recording`/`transcribing` render the selected recognizer name plus cloud/local (`3676-3723`), and a download-source picker is shown when the provider advertises multiple sources (`3610-3622`).
- **H3 — resolved.** Keyboard-initiated open (mic or chevron) focuses the first enabled `[data-voice-primary="true"]` control (or the `tabIndex=-1` panel) and re-focuses the primary control as phases change (`lib/client.js:2972-2984`); the panel is `role=dialog` with an accessible name; Escape returns focus to the trigger; the elapsed timer is outside the live region (`role="timer" aria-hidden`); trigger label/`aria-busy`/`disabled` follow phase; `aria-haspopup="dialog"`, transcript region label, `waking` text, and disabled-cancel-while-cancelling are in place. Keyboard tests were added.

**Remaining High: 0.**

### Remaining Medium / residuals

- **M10 (open, unchanged):** the official Voice input bundle conflict is still only documented in `README.md:64-67`; there is no runtime guard. Enabling both bundles still causes duplicate `speechToText`/provider registration errors. Keep the warning and add a diagnostic/troubleshooting step (or a startup check) before release if feasible.
- **M4 (partially open, small-Medium):** `visibilitychange` hidden now cancels recording (`lib/client.js:3078-3089`), and auto-stop shows `voice.tooLong` on the inserted path; window `blur` still does not cancel recording (the official voice UI cancels on blur), and the `tooLong` notice is not shown in the conflict/error outcomes of an auto-stopped recording.
- **Small Low residuals:** a failed `select` leaves component `providerId` on the attempted provider while showing a "could not switch" message (revert or re-fetch on failure would be cleaner); when the setup panel is open and the current recognizer is ready, the mic trigger's accessible name is "Voice input settings" while clicking it starts recording (and both controls can share that name); README:104 still says "select the local recognizer" although auto-selection may already select it; a few old `voice.*` keys (`voice.cancel`, `voice.insertFallback`, `voice.failed`, `voice.setupTitle`, `voice.elapsed`, `voice.providerNote`) remain unused.
- **M1/M2/M3/M5/M6/M7/M8/M9:** verified addressed in code and tests (privacy note now names cloud/local and stored metadata; all `SpeechFailureCode` values + `deviceBusy` localized with **Use local recognizer**; sticky pending transcript with disabled Start; download sources/diagnostics/POST catalog/reset on error; unmount/abort/single-flight; timer outside live region and corrected labels/roles; README/CLI/UI text and `voiceInputs.error` warning updated; tests added). No remaining Medium beyond the residuals above and M10.

### Docs / README / UI consistency

- **Yes, substantially consistent with the code.** The README now states the separate `voiceInputs` category (not merged, no double-count), the persisted recognizer selection, download mirrors, localized failure codes, status codes/ops, corrupt-file warning, and insert/copy-only recording; the UI privacy note in both languages matches the storage behavior; the CLI help/output and test counts (`83`/`82`) match. Only minor wording/cleanup items remain (README:104, unused keys, sign-in link documented as absent).

### What remains for real-browser / screen-reader acceptance

- Refresh the browser so the new client bundle runs against the recomposed host; confirm live `/api/dsh.voice/speech` selection and `record` behavior end-to-end.
- Microphone allow/deny/busy, start/stop/cancel, 120 s auto-stop notice, hidden-tab cancel, and window-blur behavior with a real MediaRecorder.
- Keyboard/screen-reader pass: chevron and mic open → focus lands on the primary control; Tab/Shift-Tab reach provider select, download source, Start/Prepare/Cancel/Close; Escape returns focus to the trigger; screen reader announces phase changes once without timer chatter; dialog/region names are spoken; after insert/copy focus returns sensibly.
- Recognizer flow: open setup while cloud/local is ready, select local, reload and confirm persistence; prepare local with mirror choice, progress/cancel/failure diagnostics; verify **Use local recognizer** on a cloud failure; confirm the recorder dest label matches the actual request.
- Pending-transcript close/reopen; separate **Voice dictation** stats panel and corrupt-file warning; provided API still returns no transcript text and totals are not double-counted after a sent dictation.
- Visual pass in light/dark, narrow/short viewports, mobile/touch, right sidebar, scroll anchoring, and coexistence with the Snippets overlay/toast.

**Updated conclusion:** **deliver** from the code/UX review standpoint — all three prior High findings are resolved and **0 High issues remain**; M10 remains a documented operational risk. Release/push still requires the real-browser and screen-reader acceptance pass above, which this environment cannot perform.

### Post-follow-up fixes (2026-12-23, author note)

After the follow-up verification above, the remaining M4 residuals and minor low items were also addressed: recording now also cancels on window `blur` (with a localized notice); the duration-limit notice is included in the conflict, empty, and failure fallback messages when auto-stop triggered; a failed recognizer `select` reverts the local selector to the previous provider; the mic trigger's accessible name reflects the open-panel close action; and unused `voice.*` keys were removed. `npm test` now passes **85/85** and `npm run test:ci` **84/84**. The official Voice input bundle conflict remains a documented README warning (M10); real-browser and screen-reader acceptance is still pending.
