# dsh-voice Deployment and Hotfix Record (0.2.0–0.4.0)

Date: 2026-12-23 (Asia/Shanghai)
Plugin directory: `$REPO_DIR`
Repository history note: the repository was later reset to a single initial commit and force-pushed to `master`; commit subjects in older documents refer to the pre-reset history.

Placeholders: `$REPO_DIR` is the local plugin checkout; `$DSH_HOME` is the DSH home directory.

## 0.11.0 voice-focused redesign (2026-12-25)

- Re-imagined `dsh-voice` as a voice input/output plugin rather than an Inputs
  statistics replacement:
  - Panel title/sidebar: **语音 / Voice** (panel id `voice`); subtitle
    "本地语音输入与朗读输出".
  - The old general input-statistics UI (tabs, input analysis, trends, hourly
    charts, workspace/model breakdowns) is no longer rendered on the page; the
    page now shows **Voice input**, **Voice output**, and **Voice usage** cards.
- Added browser read-aloud output:
  - New assistant-action slot `dsh-voice-read-aloud` (order 21) renders a
    speaker button under each completed assistant reply.
  - Clicking fetches the reply text through `POST /api/dsh.voice/message`
    (`op: "message-text"`, using DSH `sessionPersistence`/`sessions`), strips
    Markdown, and plays it with `SpeechSynthesis`; clicking again stops it.
  - The Voice page adds a **Voice output** card with voice selector, rate
    (0.5–2), pitch (0–2), and Preview/Stop; settings persist in browser
    `localStorage["dsh-voice.tts"]`. Text never leaves the device for read-aloud.
- Added host route `/api/dsh.voice/message`; route list is now stats, speech,
  message. Host test helper uses fake `sessionPersistence`.
- Panel tests rewritten for the Voice page; added tests for read-aloud action
  and voice output preview; dictionaries/metadata updated (`语音`/`Voice`).
  `npm run test:ci` passes; `npm test` includes the install test.
- CLI `bin/dsh-voice.js` now prints only plugin voice dictation usage instead of
  general input metadata.
- Deployment note: profile recopy/recompose still required for the running
  dsh-web to pick up the new client bundle.

## 0.10.5 request the microphone before the audio context (2026-12-24)

- Align with the official DSH voice-input client (`client-ui-voice-input/src/client/audio.ts`):
  call `navigator.mediaDevices.getUserMedia` first inside the click gesture, then create/resume the
  `AudioContext` (using the browser's native sample rate; the plugin already resamples to 16 kHz).
  Previously the audio context was created/resumed before `getUserMedia`, which can leave the
  microphone request outside the user activation on mobile Safari.
- Tests: `npm run test:ci` 64/64 passes (gesture test also asserts the call order
  `getUserMedia` → `audioContext`).
- Deployment: refresh the profile copy + recompose `include:dsh-voice`; on the phone do a full
  page refresh (and if the browser remembered an earlier "deny", reset the site's microphone
  permission to Allow).

## 0.10.4 clearer permission message (2026-12-24)

- The permission-denied message now names a concrete settings path instead of the vague "make sure
  the browser itself is allowed to access the microphone": bilingual `voice.permission` tells the
  user to allow the site microphone in the browser site settings (iPhone: Settings › Safari ›
  Microphone) and tap the mic again. No behavior change; tests 64/64 pass.

## 0.10.3 mobile microphone permission fix (2026-12-24)

- Mobile browsers reported that the microphone permission could not be obtained. The capture
  flow started recording from a `useEffect` after a state update, so `getUserMedia` was issued
  after React's effect tick (outside the click's user activation) and after `await`ing an audio
  context resume; mobile Safari rejects that with `NotAllowedError`.
- `ComposerVoicePanel` now exposes `control.start()` and the composer click handler calls it
  synchronously, so `AudioContext` creation/resume and `getUserMedia` happen in the click gesture.
  The resume promise is started (not awaited) before requesting the microphone.
- Added a fallback: an `OverconstrainedError`/`TypeError` from the echo-cancellation/noise-suppression
  constraints retries with `{ audio: true }`; context `resume()` is retried after permission; a still
  suspended context raises a new `audioBlocked` error instead of `unsupported`.
- New errors/messages: `insecure` (page not HTTPS), `audioBlocked`, and `permission` now explains
  browser/system site settings; an in-app browser user agent (MicroMessenger, QQ, Weibo, Alipay,
  DingTalk, WeCom) appends a hint to open the page in Safari/Chrome. `mediaFailure()` maps
  `PermissionDeniedError`/`DevicesNotFoundError`/`TrackStartError` names too.
- Tests: `npm run test:ci` 64/64 passes (added gesture-synchronous `getUserMedia`, constraint
  fallback, insecure-context, and in-app-browser hint tests).
- Deployment: refresh the profile copy (`dsh plugin --profile web add file:$REPO_DIR`), recompose
  `include:dsh-voice`, and refresh the phone page.

## 0.10.2 voice UI consolidated into the Inputs page (2026-12-24)

- The bottom composer entry is now only the icon button plus transient toasts. The portaled compact
  voice panel (`dsin-composer-menu` / `ComposerVoicePanel` UI) was removed entirely; a single click
  starts/stops dictation when ready, and opens the Inputs page when the model is unprepared,
  preparing, or a transcript is pending (or shows a transient hint when layout navigation is absent).
- `ComposerVoicePanel` is now a headless controller mounted inside the composer entry; it keeps the
  Web Audio streaming, VAD, transcription, draft insertion, timers, and state reporting, and returns
  `null`. Dictation results/errors are shown as toasts (auto-dismissing) and recorded in a shared
  module-level `voiceUi` store.
- The **Voice input** card at the top of the Inputs page now also shows a **pending transcript**
  (with Copy/Dismiss; Copy records voice usage and clears it) and the **last dictation message/error**,
  alongside readiness, model configuration, download controls, refresh, and the privacy note. All
  voice configuration and display information lives there.
- Tests: `npm run test:ci` 60/60 passes (removed compact-panel tests, added unprepared hint,
  conflict→pending→trigger opens Inputs page, and Inputs-page pending copy tests). `plugin.voiceUi`
  is exposed for resetting shared state between tests.
- Deployment: refresh the profile copy (`dsh plugin --profile web add file:$REPO_DIR`), recompose
  `include:dsh-voice`, and refresh the Web page.

## 0.10.1 remove the double-click gesture (2026-12-24)

- The composer voice trigger is single-click only: the 260 ms click debounce and the
  `onDoubleClick` handler were removed. A ready trigger starts/stops listening immediately on a
  single click; a pending transcript or active preparation opens the compact panel; an unprepared
  model jumps to the Inputs page (or opens the compact panel when no layout navigation exists).
- The compact panel still offers **Open voice settings** for the pending/preparing case; the
  submit-conflict and no-layout flows are the only ways the panel opens now.
- Tests updated: immediate single-click test (no 320 ms wait), double-click test removed, and the
  settings-jump test now drives a pending-transcript conflict. `npm run test:ci` 62/62 passes.
- Deployment: refresh the profile copy (`dsh plugin --profile web add file:$REPO_DIR`), recompose
  `include:dsh-voice`, and refresh the Web page.

## 0.10.0 voice stats use plugin dictation records (2026-12-24)

- **Bug**: the Inputs page's `Voice inputs today` / `今日语音输入` card, the Voice filter
  cards/trend/hourly, and the CLI all showed 0 because DSH `0.3.0-rc.4` session logs have no
  audio events — a dictated transcript sent to the model is logged as ordinary text. The plugin's
  own `voice-usage.json` showed the real dictation numbers in the separate **Voice dictation**
  panel, so the two voice views disagreed.
- **Fix**: `createVoiceUsageStore().attachSummary(payload)` now fills the payload's voice buckets
  (`today`/`week`/`month` `byType.voice`, per-day trend `byType.voice`, `hourly.*.voice`, and
  `today.hourlyByType.voice`) from the plugin dictation summary when the session-derived voice
  bucket is empty. The same count/chars/tokens are subtracted (clamped at 0) from the matching
  `text` bucket and hourly text array so text + voice + other still sums to the session total.
  Session totals, active sessions/time, analysis and workspace/model breakdowns stay session-based.
  Session-derived voice events still take precedence when present (verified by a host test), so a
  future DSH audio event cannot be double-counted.
- `voice-usage.js` `summary()` now exposes per-day `hours` and `hourly: { today, week, month }`
  aggregates; the stats payload gains no new endpoint and `voiceInputs` keeps its shape.
- Labels updated: `stat.voiceDurationHint`, `voice.usageSub`, `voice.usageNote` (both languages);
  CLI help/notes updated. Tests: `npm run test:ci` 62/62 passes (new host route test for the real
  no-audio-event case, plugin-vs-session precedence test, updated voice-usage tests).
- **Deployment**: run `dsh plugin --profile web add file:$REPO_DIR` and recompose
  `include:dsh-voice`, then refresh the Web page.

## 0.9.0 voice settings moved to the Inputs page (2026-12-24)

- **Bottom composer panel simplified**: the model configuration grid (recognizer, ID, languages,
  disk/memory estimate, download sources, model root), the download-source select, and the
  Download/Cancel preparation controls were removed from the composer voice panel. The bottom panel
  now only shows readiness, Start dictation, Open voice settings, Stop/Cancel, elapsed time, live
  transcript caption, messages, and pending-transcript Insert/Copy.
- **Voice input settings card on the Inputs page**: the main panel now starts with a "语音输入"
  card containing the readiness line, the full model configuration grid, the preparation estimate,
  the download-source picker, Download local model / Cancel preparation, Refresh status, and the
  privacy note. Preparation polling still runs while a download is active; the existing
  `/api/dsh.voice/speech` `prepare` / `cancel-prepare` operations are unchanged.
- **Opening interaction**: the composer single click still starts/stops listening when ready. When
  the model is not ready, a single click now opens the Inputs page directly (`layout.selectPanel('inputs')`)
  instead of a panel full of configuration; the compact panel (double-click or fallback) has an
  "打开语音设置" button that does the same. When the host has no layout service, the button is
  omitted and the panel shows Retry instead.
- Labels: added `voice.settingsTitle`, `voice.settingsSub`, `voice.openSettings`, `voice.settingsHint`,
  `voice.refresh` in both dictionaries; recording wording in tooLong/tooLarge/pendingHint/invalidAudio
  now says "听写" (dictation). The `voice.config*` keys stay (used by the Inputs page card).
- The composer trigger is now icon-only (22×22 microphone/stop/dot button) and shows no visible
  label; `aria-label`, `title`, and the screen-reader status line still carry the text.
- Tests: `npm run test:ci` 60/60 passes (two new composer navigation tests plus the Inputs-page
  settings/prepare test; old composer prepare/download tests were replaced). `npm test` still has
  the sandbox-only install failure (pnpm store lock outside the workspace).
- **Deployed 2026-12-24 09:3x** after the file policy changed to danger-full-access:
  `dsh plugin --profile web add file:$REPO_DIR` refreshed the profile copy (now hardlinked to
  the repo), and `plugin_manager set_plugin include:dsh-voice` off/on recomposed it. Both 0.8.0
  (streaming dictation) and 0.9.0 (settings moved to the Inputs page, icon-only bottom trigger)
  are now in the profile; the Web page needs a refresh to load the new client bundle.

## 0.8.0 streaming dictation (2026-12-23)

- **Voice input is now streaming instead of record-then-transcribe.** The browser captures PCM with
  Web Audio (ScriptProcessorNode, 20 ms frames, 16 kHz mono), runs an energy VAD with an adaptive
  noise floor, and emits partial/complete utterances. SenseVoiceSmall is still the local offline
  recognizer; a growing open utterance is re-transcribed about every 700 ms and the provisional
  text replaces the previous one. About 560 ms of silence (or a 15 s utterance cap) commits the
  phrase. The Host API (`/api/dsh.voice/speech`, `op: "transcribe"`) and the speech provider are
  unchanged; each partial/final is a normal canonical WAV request.
- With an empty draft the plugin writes/revises the live text through `inputActions.setDraft` and
  the Host `useInput` snapshot (live mode). With a non-empty draft it falls back to inserting each
  committed phrase at the cursor with `inputActions.insertText`. Manual edits during live text
  switch the session to phrase-by-phrase insertion instead of overwriting the edit.
- Single click on the trigger starts listening; a second click stops and finalizes. Cancel/hide/blur
  drop the provisional tail and keep already committed phrases. Voice usage is recorded once per
  session when it stops, cancels, or fails with committed text. Labels changed: 开始听写 / 停止听写 /
  取消听写 / 正在听写….
- The panel now shows a live transcript caption; `voice.streaming` and `voice.edited` were added to
  both dictionaries. README, locale metadata, package version 0.8.0, and render tests were updated.
- Tests: `npm run test:ci` 58/58 passes. `npm test` is 58/59 in this sandbox because
  `test/install.test.mjs` cannot write the pnpm store lock outside the workspace
  (`EROFS/ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK`); that failure is environmental and unrelated to
  the feature.
- **Deployment pending at the time of writing**: the sandbox could not write `$DSH_HOME` (EROFS on
  `profiles/web/package.json.lock`), so the profile copy still has the old `lib/client.js`. Run
  `dsh plugin --profile web add file:$REPO_DIR`, then recompose/HMR `include:dsh-voice` (or the
  established `plugin_manager set_plugin` step) and refresh the Web page.

## 0.7.2 follow-up (2026-12-23)

- Composer voice interaction: single click with a ready local model starts recording without opening the panel, changes the trigger icon to a stop square, and a second single click stops + transcribes + inserts automatically. A short click debounce distinguishes double-click.
- Double-clicking the trigger opens the model-configuration panel without starting a recording. Single click with an unprepared model or a pending transcript opens the panel for setup/fallback.
- The panel now shows model configuration (recognizer, id, languages, estimated disk/memory, download sources, model directory); the catalog exposes `modelRoot`.
- `npm test` passes 58/58 and `npm run test:ci` 57/57.

## 0.7.1 follow-up (2026-12-23)

- Voice trigger behavior: when the local SenseVoice model is ready, the composer **Voice input** trigger starts recording on the first click and stops + transcribes on the second click; a successful transcript is inserted automatically. If the model is unprepared or a transcript is pending, the panel opens for setup/fallback instead of starting a new recording.
- The panel's Start/Stop/Cancel controls remain; `npm test` passes 56/56 and `npm run test:ci` 55/55.
- Deployment: refresh the profile copy and HMR-recompose; do not restart `dsh-web` while sessions run.

## 0.7.0 follow-up (2026-12-23)

- Added privacy-preserving **input analysis**: per-day aggregate topic/feature/language/length counters plus 30-day insights (streaks, best day, averages, peak hour, longest input, weekday distribution). Text is analysed while streaming and discarded; only counters are returned/cached.
- The stats API now exposes `analysis` (today/week/month), `insights`, and per-trend-day `analysis`; the panel renders an **Input analysis** section, and the CLI prints a compact summary.
- No raw input text is stored or returned. `npm test` passes 56/56 and `npm run test:ci` 55/55.
- Deployment: refresh the profile copy and HMR-recompose; do not restart `dsh-web` while sessions run.

## 0.6.0 follow-up (2026-12-23)

- **Snippets removed**: deleted `lib/snippets.js` and `test/snippets.test.mjs`; removed the `/api/dsh.voice/snippets` routes, the `commonInputs` stats field, the Snippets editor/view and composer Snippets tab, the snippet CLI handling, and snippet config. The plugin now stays focused on input stats + local voice input.
- The sidebar **Inputs** page is stats-only. The composer entry is voice-only (`dsh-voice-entry`, order 2, label **Voice input**), keeping the same portaled panel, local-only SenseVoice flow, pending-transcript and busy/preparing state handling.
- Config `dataFile` was replaced by `voiceDataFile` (default `$DSH_HOME/plugin-data/dsh-voice/voice-usage.json`). Existing `common-inputs.json` and `voice-usage.json` files are not deleted by the plugin.
- README, locale metadata, tests, and the bundle patch were updated. `npm test` passes 53/53 and `npm run test:ci` 52/52.
- Deployment: refresh the profile copy and HMR-recompose; do not restart `dsh-web` while sessions run.

## Test memory incident (2026-12-23 14:08, Asia/Shanghai)

- Kernel log: an OOM-killed `MainThread` process (PID 1309451) in `dsh-subprocess-1305995-...scope` used ~4.87 GB anon RSS with ~13.4 GB virtual memory. It was a `node --test` child from the full `test/client.render.test.mjs` run started at 14:06:41 without a memory cap or timeout.
- The render suite hung right after `two composer instances keep unique menu ids`; the next test, `the composer menu recovers from a failed load`, was the culprit test in the pre-fix merged build. Its container-wide `findButton(container, '重试')` matched the still-mounted hidden Voice panel's Retry button, clicked that catalog-retry path, and the test never completed. The hidden Voice panel also loaded its speech catalog eagerly on every composer mount, so every snippet-focused composer test exercised an unexpected speech fetch.
- Fixes already shipped in the merged composer: speech catalog loading is lazy and only runs while the Voice tab is active; snippet tests scope selectors to the visible Snippets tab; the merge keeps a single composer entry and explicitly disables snippet actions while recording. All 44 render tests were then run individually with `NODE_OPTIONS=--max-old-space-size=512` and a 15s timeout: every one passed at 125-132 MB RSS. The full render file peaked at 238 MB RSS; the full CI set peaked at 238 MB RSS and passed 87/87.
- Test harness hardening: npm test scripts now pass `--test-concurrency=1 --test-timeout=15000`; CI runs `test:ci` with `NODE_OPTIONS=--max-old-space-size=512`. The README documents the low-memory command. Full `npm test` under the cap passed 88/88 at 236 MB RSS, with no residual `node --test`/jsdom processes.
- If a render test ever hangs again, do not run the whole file unguarded: reproduce with `NODE_OPTIONS=--max-old-space-size=512 timeout 15s node --test --test-force-exit --test-name-pattern='<escaped test name>' test/client.render.test.mjs`, check for leftover test processes, and only then run the full suite under the cap.

## 0.5.0 follow-up (2026-12-23)

- **Merged composer entry**: the separate **Snippets** (`order 2`) and **Voice input** (`order 3`) dock entries are now one **Inputs** entry (`dsh-voice-quick`, order 2) opening a single portaled panel with **Snippets** and **Voice input** tabs. The voice view is embedded, lazy-loads its catalog only when active, keeps pending transcripts when the panel closes, and the trigger shows busy/pending state.
- **Local recognizer only**: the cloud DeepSeek ASR row (`dsh-voice-speech-to-text-deepseek`) was removed. The patch now activates only the DSH speech-to-text registry and local SenseVoice provider, with `defaultProvider: sensevoice-local` / `autoOrder: [sensevoice-local]`. The `select` host op and provider picker/cloud fallback UI were removed; the local model download/mirror choice remains.
- README, package/locale metadata, tests, and the API docs were updated. Do not enable the official Voice input bundle alongside this plugin.
- Deployment: refresh the profile copy and HMR-recompose; do not restart `dsh-web` while sessions run.

## 0.4.0 follow-up (2026-12-23)

- Added plugin-owned voice dictation: a **Voice input** composer entry (`dsh-voice-entry`, order 3), browser MediaRecorder capture and WAV resampling, and authenticated `/api/dsh.voice/speech` routes.
- The bundle patch now activates the DSH speech-to-text registry and its DeepSeek cloud + local SenseVoice recognizers (`dsh-voice-speech-to-text`, `...-deepseek`, `...-sensevoice`) without enabling the official Voice input UI bundle.
- Added plugin-owned voice usage (`voice-usage.json`) attached as a separate `voiceInputs` category in the stats payload and standalone CLI (not merged into session totals; recorded when a transcript is inserted/copied).
- A chevron button beside the mic always opens recognizer setup; selection persists through `speechToText.configure` (verified live: select `sensevoice-local` → explicit; select `auto` → restored). The local model download supports advertised mirror selection. Keyboard open focuses the primary panel control, Escape returns focus, pending transcripts survive panel close, cloud failure codes are localized, and a **Use local recognizer** action is offered when available.
- `npm test` **85/85** passing; `npm run test:ci` **84/84** passing. The real profile was refreshed with `dsh plugin --profile web add file:...` and recomposed via HMR `plugin_manager set_plugin`; dsh-web was not restarted.
- Live speech catalog after deployment: DeepSeek cloud recognizer is `unavailable` (`sign-in-required`); local SenseVoice is `unprepared` (needs an explicit ~1 GB model download). The user needs to configure DeepSeek credentials or click **Download local model** before recording can succeed.
- Do not enable the official Voice input bundle at the same time: both register `speechToText` (duplicate rows fail). Keep it disabled.

## 0.3.0 follow-up (2026-12-23)

- Added the composer entry next to the conversation input box (`conversation.composer.dock`, id `dsh-voice-quick`, order 2) and fixed the UX review's H1/H2 and M1–M6: focus preservation/refocus, the `useDocumentPortal` floating layer, background counting, empty-state and copy-failure guidance, `useId`, added test coverage, README wording, and the CI branch.
- `npm test` **64/64** passing; `npm run test:ci` **63/63** passing.
- Deployed on 2026-12-23 by refreshing the profile copy + HMR `plugin_manager set_plugin`; **this task did not restart `dsh-web` again**. The running process (started at 09:55:04, from a separate restart in the environment) serves `/api/dsh.voice` and `/api/dsh.voice/snippets` with 200, and `dsh-voice-quick` is active in the composer slot.
- Browser pages must be refreshed to load the 0.3.0 client code; real focus, pixel, and narrow-screen visual acceptance has not yet been done.
- The GitHub repository has been created and pushed to `master`; the earlier "local commits only, not pushed" state no longer applies. The branch history was subsequently reset to a single initial commit and force-pushed.

## What happened

Around 09:20 on 2026-12-23, the "Inputs" page was unavailable. Investigation found:

- The profile's `node_modules/dsh-voice/lib/` already had the new `client.js`/`index.js`/`config.js`,
  but **was missing `lib/snippets.js`** (this file was added after the first install, and hard links do not add new files).
- The running `dsh-web` process (started at 04:27:36) still had the old Host; it registered only
  `/api/dsh.voice`, not `/api/dsh.voice/snippets`.
- The result was "new frontend + old Host": the new client defaults to "Common Inputs" and requests
  `/api/dsh.voice/snippets`, gets **404**, and the page shows a load failure.

## Fix (without restarting dsh-web)

2026-12-23 09:23 CST:

1. Refresh the profile's local package copy to fill in new files:

```bash
dsh plugin --profile web add file:$REPO_DIR
```

   After installation `lib/snippets.js` appeared, and the profile version is 0.2.0.

2. Re-compose the plugin via the enabled HMR service:

   `plugin_manager` tool: `action: set_plugin`, `target: include:dsh-voice`,
   `enabled: true`. It returned `application: applied`; the only warning was the existing unrelated
   `web-search-ddg (dsh-web-search-ddg): failed to import`.

3. dsh-web was not restarted; the process was still the one started at 04:27:36. Before and after the fix,
   the official `session/list` showed 84 sessions and 2 running, and no session interruption was observed.

## Verification after the fix

- `GET /api/dsh.voice/snippets`: **200**, `ok:true`, six seeded built-in templates;
  `storagePath=$DSH_HOME/plugin-data/dsh-voice/common-inputs.json`.
- `GET /api/dsh.voice`: **200**, with the `commonInputs` usage summary.
- Data file created: `$DSH_HOME/plugin-data/dsh-voice/common-inputs.json` (containing six seeded built-in templates).
- Client main-slot check: the `main` slot has `dsh-voice`'s `inputs` occupant, `active: true`.
- The profile plugin line `include:dsh-voice` is active, and its config includes `dataFile`.
- If the browser page is still in the old error state, **refresh the page** (or click Retry); no need to restart dsh-web.

## If this happens again

Handle in this order:

```bash
# 1. Confirm the files in the profile are complete (especially the newly added lib/snippets.js)
ls -la $DSH_HOME/profiles/web/node_modules/dsh-voice/lib/
# 2. Fill in the local package copy (hard links do not add new files automatically)
dsh plugin --profile web add file:$REPO_DIR
# 3. Re-compose with HMR (no dsh-web restart needed)
#    plugin_manager: set_plugin, target include:dsh-voice, enabled true
# 4. Verify routes
#    GET /api/dsh.voice and /api/dsh.voice/snippets should both return 200
```

If HMR is unavailable, then consider a restart; **before restarting, confirm the official `session/list` has running=0**:

```bash
tok=$(journalctl --user -u dsh-web --no-pager -n 1200 2>/dev/null \
  | grep -oE 'token=[A-Za-z0-9_-]+' | tail -1 | cut -d= -f2)
rm -f /tmp/dshcj-inputs.txt
curl -s -m 10 -o /dev/null -c /tmp/dshcj-inputs.txt "http://127.0.0.1:3080/?token=$tok"
curl -s -m 30 -b /tmp/dshcj-inputs.txt -X POST http://127.0.0.1:3080/api/session/list \
  -H 'content-type: application/json' \
  -d '{"type":"client-request","rpcId":"idle-check","method":"session/list","payload":{"args":{"_request":{}}}}' \
  | python3 -c 'import json,sys; r=json.load(sys.stdin); items=r["result"]["value"]["items"]; run=[s for s in items if s.get("running")]; print("sessions",len(items),"running",len(run)); [print("-",s["sessionId"],s.get("projections",{}).get("values",{}).get("title","")) for s in run]'
```

After confirming running=0:

```bash
systemctl --user restart dsh-web
systemctl --user is-active dsh-web
journalctl --user -u dsh-web --no-pager -n 300 2>/dev/null \
  | grep -oE 'http://127\.0\.0\.1:3080/\?token=[A-Za-z0-9_-]+' | tail -1
```

After the restart the token changes; open the new URL, and old tabs may get 401.

## Notes

- Some files in `$DSH_HOME/profiles/web/node_modules/dsh-voice` and the local repository are **hard links**;
  editing an existing file locally is immediately reflected in the profile copy, but **newly added files do not appear automatically**
  and must be refreshed with `dsh plugin add` or copied manually. When adding files in the future, prefer refreshing via the official install command.
- The common inputs data file contains content the user explicitly saved; do not delete or overwrite it, and do not commit it to the repository;
  six seeded built-in templates have been created.
- The template file itself is not in session logs; after inserting and sending, the text enters the session record as an ordinary user message.
- The GitHub repository has been created and pushed to `master`; this file is kept as the 0.2.0 hotfix record, and 0.3.0 is covered by README and `docs/UX-REVIEW-0.3.md`.
- If the page is still abnormal, first confirm `/api/dsh.voice/snippets` returns 200, then check whether the browser needs a hard refresh;
  do not restart directly while there are running sessions.
