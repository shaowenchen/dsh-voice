# dsh-voice

The "Inputs" plugin for DeepSeek Harness (package and plugin id `dsh-voice`). The repository name and plugin id are `dsh-voice`; the UI title is **Inputs**, and the description is **Local voice input + input stats**.

Repository: <https://github.com/shaowenchen/dsh-voice>

## Install

Install the latest version straight from GitHub (the default `master` branch):

```sh
dsh plugin --profile web add github:shaowenchen/dsh-voice
```

`dsh plugin` installs the package into the profile's `node_modules` and adds
`dsh-voice` to the profile's `dsh.profile.bundles` automatically (the
package declares `dsh.bundle.patch`). No npm account is required and no extra
configuration is needed; restart `dsh web` afterwards.

To pin a specific commit, append `#<commit>`:

```sh
dsh plugin --profile web add github:shaowenchen/dsh-voice#36f99b1
```

### Switching from a local install

If the profile already records a local `file:` install, remove the local
dependency and add the GitHub source. The voice-usage file under
`$DSH_HOME/plugin-data/dsh-voice/` is not removed:

```sh
dsh plugin --profile web remove dsh-voice
dsh plugin --profile web add github:shaowenchen/dsh-voice
```

Run these commands when no sessions are running, then restart `dsh web`.

### Upgrade

```sh
dsh plugin --profile web update dsh-voice
# or re-run the install command:
dsh plugin --profile web add github:shaowenchen/dsh-voice
```

`dsh plugin --profile web update dsh-voice` refreshes the GitHub-installed
package from its spec. A commit-pinned install stays on that commit until you run
`add` again.

### Uninstall

```sh
dsh plugin --profile web remove dsh-voice
```

Requirements: DSH `^0.3.0-rc.4`, Node.js `>= 22` (the plugin uses Node's built-in
zstd decompression). Voice input needs the DSH speech-to-text registry and local SenseVoice
provider packages (`@deepseek-ai/dsh-experimental-speech-to-text` and
`@deepseek-ai/dsh-experimental-speech-to-text-sensevoice`) in the DSH installation; the
plugin's bundle patch activates them. No cloud recognizer is configured and no extra npm
dependency is installed into your profile. The microphone requires a secure browser context
(`http://localhost` or HTTPS).

> **Voice input bundle conflict**: the plugin activates its own `speechToText` registry and
> local SenseVoice provider. Do not enable the official **Voice input** bundle
> (`@deepseek-ai/dsh-experimental-voice-input-bundle`) at the same time; both provide the same
> service. If you already enabled it, disable it before using the Inputs voice view.

## Overview

The plugin focuses on two capabilities:

- **Input stats**: today's text/voice input count, characters, estimated tokens, voice duration, active sessions and active time, 7/30-day trends, breakdowns by hour and by workspace/model, plus plugin voice dictation usage.
- **Local voice input**: a composer entry captures microphone audio continuously, transcribes it locally with SenseVoice as you speak, and writes the text into the current draft phrase by phrase. The official Voice input UI bundle is not required.

One icon-only entry is registered below the conversation input box (composer dock): **Voice
input**. A click starts or stops dictation. All voice configuration and display — model readiness,
recognizer configuration, download source, model download controls, pending transcript, last
dictation message, voice-dictation summary, and input statistics — lives in the sidebar **Inputs**
page; Snippets were removed in 0.6.0.

> **Privacy boundary**: Session input text is used only for streaming length calculation; it is **not stored, cached, returned, or displayed**. Voice audio stays on this Host and is transcribed locally by the SenseVoice model in memory; the plugin does not save audio or transcript text. Voice usage records only counts, durations, and transcript lengths. After inserting a transcript and sending, it enters the session record as ordinary user text.

## Features

### Voice input

- Single-clicking the composer **Voice input** trigger starts live dictation immediately when the local recognizer is ready; single-clicking it again stops listening, finalizes the last phrase, and keeps the text already written into the draft. The bottom entry is just the icon — no panel, menu or double-click gesture. If the recognizer is not ready, preparing, or a transcript is pending, a single click opens the **Inputs** page (left sidebar) where all configuration and display information lives; without layout navigation a transient hint says so. The trigger icon changes to a stop square and the busy/pending border is shown. The browser captures PCM through Web Audio, downsamples to canonical 16 kHz mono PCM16 WAV per speech segment, and the Host validates each segment before calling the speech provider.
- **Live recognition**: SenseVoiceSmall is an offline recognizer, so the plugin gives it a streaming experience with client-side endpointing. Audio is framed at 20 ms and an energy VAD with an adaptive noise floor detects speech; while an utterance is open, the growing buffer is re-transcribed about every 700 ms and the in-progress text replaces the previous provisional text. After roughly 560 ms of silence the utterance is finalized and committed. With an empty draft the whole provisional result is written to the input box as it changes; when the draft already has content (or the Host does not expose the input snapshot), each finalized phrase is inserted at the cursor with `insertText` instead. Latin fragments are separated by a space, CJK text stays continuous. If the user edits the draft by hand while live text is shown, the plugin switches to phrase-by-phrase insertion and keeps the manual edit.
- Recognition is **local only**: the bundle patch activates DSH's speech-to-text registry with the local **SenseVoiceSmall** recognizer (`sensevoice-local`). No cloud recognizer is configured. The first use needs an explicit model download (about 1 GB, 1–10 minutes) stored under `$DSH_HOME/speech-to-text/sensevoice`; choose a download mirror when the provider offers several sources.
- There is no bottom popup: readiness, the model configuration grid (recognizer, ID, languages, disk, memory, download sources, model root), the **Download local model**/**Cancel preparation** controls with progress polling, the **Refresh status** action, the pending transcript (copy/dismiss), the last dictation message/error, the voice-dictation usage summary, and the privacy note all live in the **Voice input** card at the top of the **Inputs** page. A dictation session is capped at 120 seconds by default; hitting the limit stops automatically and shows a transient notice. Each utterance is capped at 15 seconds. Hiding the browser tab or moving focus away from the window while dictating cancels the active dictation (the provisional tail is removed in live mode; already committed phrases stay). Cancel keeps text that was already committed, but drops the in-progress utterance.
- If insertion is rejected (the draft changed under `insertText`), the un-inserted fragment is kept in browser memory and shown in the **Voice input** card on the **Inputs** page with **Copy** and **Dismiss** buttons; the bottom trigger shows a pending indicator and a click opens the **Inputs** page. No transcript is stored on the Host by this feature.
- Local failure codes are localized (invalid audio, timeout, service error, cancelled, speech unavailable). A failed partial transcription is ignored and retried on the next segment; when a finalized phrase fails, listening stops, committed text stays, a transient toast shows the error, and the **Inputs** page keeps the last dictation message under the **Voice input** card.
- A dictation session records one voice usage entry (count, audio duration, transcript characters/tokens, hour) in a sibling `voice-usage.json` when it stops, cancels, or fails with committed text; no transcript text is stored. The summary is returned as `voiceInputs` (and shown in its own **Voice dictation** panel), and it fills the `Voice` stats buckets (today/week/month, 7/30-day trend, hourly) when the session logs contain no audio events of their own — the current DSH session logs record a sent transcript as text. The matching count/chars/tokens are moved from the `text` bucket to `voice` so the type breakdown still sums to the session total; session totals themselves stay session-derived, and session-derived voice events take precedence when present.

### Input stats

- **Today summary**: input count, characters, estimated tokens, active sessions, and session active time; switch between `All / Text / Voice / Other`.
- **Voice input**: voice count, voice duration, transcript characters / estimated tokens from session audio events/attachments; when the session logs have no audio events, the plugin's `voice-usage.json` dictation records fill the voice buckets instead.
- **Voice dictation**: a separate panel for plugin voice input (see "Voice input usage") with today/week/month/total counts, today's duration and transcript length, and an empty/error state; it is independent of the session type filter.
- **Trends**: last 7 days / last 30 days bar chart; the metric switches between count, characters, and tokens; voice can also switch to duration.
- **By hour**: 24-hour input count, following the selected range and input type.
- **Breakdowns**: last 30 days input count, characters, and token estimate by workspace (session `cwd`) and by model (`provider/model`).
- **Auto-refresh**: the Input stats view refreshes every 30 seconds by default while open; manual refresh, a loading state, failure retry, and scan warnings are supported.
- **Read-only aggregation**: only scans `~/.dsh/sessions/**/session[.vN].jsonl(.zstd)`; never writes session logs.
- **Incremental cache**: session stats are cached by file `size + mtimeMs`; unchanged logs are reused directly, and only changed logs are decompressed again.

### Input analysis

- The stats API now includes an `analysis` block (today / week / month) and an `insights` block. All values are aggregate counters; input text is analyzed while streaming and immediately discarded.
- **Topics** (one primary topic per input): debug/fix, review/improve, translate, plan/design, research/compare, deploy/ops, explain/ask, implement/write, summarize, polish/rewrite, other. Matching is a local CJK + English keyword heuristic, not a semantic classifier.
- **Features** (multi-label): question, code snippet, link, file path, slash command.
- **Language mix**: mostly CJK, mostly Latin, mixed, or no text. **Length**: short (<80 chars), medium (80–399), long (≥400).
- **Daily insights**: current and longest input streak within 30 days, best day, active-day averages, peak hour, longest single input, and weekday distribution.
- The panel shows these in an **Input analysis** section with bar lists, chips and insight cards. The standalone CLI prints a compact analysis summary and `--json` includes all fields.

### General

- Standard DSH bundle: `dsh.bundle` in `package.json`, `cordis.patch.yml` (speech registry/local provider + Host row), schemastery `Config`, and exact Fetch routes on the authenticated channel.
- Standalone CLI: `dsh-voice` outputs session stats and separate plugin voice dictation usage without opening the Web UI (`--json` for scripts).
- Voice recognition reuses the DSH speech-to-text service and local SenseVoice provider; the plugin provides its own microphone UI and HTTP route instead of enabling the official Voice input bundle.
- The frontend uses only host `--dsw-alias-*` theme variables and plain DOM/CSS charts; no chart library or UI component library is introduced.

## Panel

The sidebar entry is named **Inputs**. The panel header title is **Inputs**, with the subtitle
**Voice input + input stats**. The main panel shows a **Voice input** card at the top (readiness,
recognizer configuration, download source, model download/cancel, refresh, pending transcript,
last dictation message, and privacy note) followed by the input statistics: type filter, input
metric group, today's session group, trend, by-hour distribution, plugin voice-dictation summary,
workspace/model breakdown, and scan details.

### Composer entry

The composer dock below the conversation input box registers one entry at slot
`conversation.composer.dock` (id `dsh-voice-entry`, order 2, label **Voice input**). It renders
only an icon-only button (microphone / stop / busy dot) with an accessible name and tooltip; there
is no bottom popup or menu. The button preserves editor focus via `mousedown.preventDefault()`.
Transient toasts (inserted, copied, cancelled, error) are portaled above the trigger and dismiss
automatically.

- Single click when the local model is ready: start live dictation immediately; the icon changes
  to a stop square. Single click again: stop, finalize the last phrase, and keep the text in the
  current draft. There is no double-click gesture and no click-timing delay.
- If the model is unprepared, preparing, or a transcript is pending, a single click switches to the
  **Inputs** page (left sidebar) where every configuration and display item lives; when layout
  navigation is unavailable a transient hint is shown instead.
- Model selection, the configuration grid (recognizer, ID, languages, estimated disk and memory,
  download sources, model directory), the download-source picker, the Download/Cancel/Retry
  preparation actions, the **Refresh status** button, the pending transcript (copy/dismiss), the
  last dictation message/error, the voice-dictation summary, and the privacy note live in the
  **Voice input** card at the top of the **Inputs** page.
- The trigger shows busy, pending, and preparing state (dot, border, title, accessible name,
  and a compact live region). Hiding the browser tab or moving focus away from the window while
  dictating cancels the active dictation and shows a transient notice.
- The entry is session-scoped; switching sessions cancels any active recording/request. The
  plugin does not store audio or transcript on the Host; the local SenseVoice model receives each
  utterance in memory. A pending transcript stays in browser memory until copied or dismissed.
- The entry appears only in the conversation UI; opening the **Inputs** main panel replaces the
  conversation, and the entry is restored on return.

The UI supports Chinese and English i18n, with Chinese as the default locale. Layout uses panel container queries (`@container`) rather than switching solely on viewport width, so the main panel also switches to a single column when the right sidebar opening narrows it.

## Local development install and configuration

### Local file install

For local development, install from a checkout:

```bash
# Install or update the local directory copy in the profile
dsh plugin --profile web add file:/path/to/dsh-voice
```

If the profile already records this dependency, re-run `add` to refresh the `file:` local copy; you can also remove the old dependency before installing. After installation, it is recommended to check:

```bash
dsh --profile web --dump-config 2>&1 | grep -A 10 'id: dsh-voice'
# Expect to see voiceDataFile, sessionsRoot, timeZone, and other settings
```

You can also use the Web UI **Plugins** page or the `plugin_manager` tool's `install_bundle` (target: the absolute path above).

> **Update/restart reminder**: Installing or updating changes the profile. If DSH's HMR service is enabled, after the local package files are updated you can first refresh the profile copy, then use `plugin_manager`'s `set_plugin` (target `include:dsh-voice`, enabled true) to trigger recomposition without restarting dsh-web. Only `patchReload: startup` config changes or an unavailable HMR service require
> `systemctl --user restart dsh-web`. **Before restarting, confirm via `session/list` that no sessions are running**;
> if any are running, wait for an idle window. After a restart, the startup URL token changes, so get the new URL from `journalctl --user -u dsh-web`.
>
> **Hard-link scope for `file:` local installs**: The profile copy and existing files in the local repository may share inodes, so modifying an existing local file is reflected directly in the profile; however, **new files do not appear automatically**. After an update, confirm that
> `node_modules/dsh-voice/lib/` contains all files (especially newly added modules), or re-run
> `dsh plugin --profile web add file:/path/to/dsh-voice`.

### Config override example

Override this plugin's row in `~/.dsh/profiles/web/cordis.patch.yml` (matching by id replaces the entire `config`, so include every field you want to keep):

```yaml
- id: dsh-voice
  name: dsh-voice
  config:
    sessionsRoot: ''
    voiceDataFile: ''
    timeZone: 'Asia/Shanghai'
    cjkCharsPerToken: 1.5
    otherCharsPerToken: 4
    refreshIntervalMs: 30000
    scanConcurrency: 2
```

| Config key | Default | Description |
| --- | --- | --- |
| `sessionsRoot` | `''` | Session log root directory. Empty uses `$DSH_HOME/sessions` (or `~/.dsh/sessions` when `DSH_HOME` is unset); supports the `~/` prefix. |
| `voiceDataFile` | `''` | Voice-usage JSON file. Empty uses `$DSH_HOME/plugin-data/dsh-voice/voice-usage.json`; supports the `~/` prefix. |
| `timeZone` | `''` | IANA time zone used for day/hour bucketing. Empty uses the host system time zone. |
| `cjkCharsPerToken` | `1.5` | Divisor per CJK character for the rough token estimate. |
| `otherCharsPerToken` | `4` | Divisor per non-CJK character for the rough token estimate. |
| `refreshIntervalMs` | `30000` | Auto-refresh interval of the Input stats view, minimum 5000. |
| `scanConcurrency` | `2` | Concurrency when re-reading changed logs, 1–8. |

## Data definitions

### Session input stats

- Only **top-level human sessions** are counted: the session header `origin` is not `subagent`/`side`, and `delegationDepth` is 0 or less.
- In current DSH (v4 logs), user input is `user/message` with `data.source.kind === 'user'`.
- Older/future event names are also supported: `session/prompt`, `user/input`, and voice events of the form `voice/message`, `audio/input` (`source.kind` must be absent or `user`).
- **Do not count** `agent/inbox/spliced`: it is a mirror of the same user message before delivery and records the same message as the later `user/message`, so counting it would double-count.
- **Do not count** `agent-message` in subagent sessions, and exclude delegation prompts in subagent sessions marked `source.kind=user` (such logs do exist).
- Do not count system-injected messages such as `user-approval`, `runtime-context`, `time-context`, `agent-instructions`, `skill-catalog`, and `compact-checkpoint`.

### Input types: text / voice / other

- **Voice**: any of the following makes an input voice: `content` contains parts such as `audio`, `voice`, `input_audio`, `voice_message`, `audio_message`; an audio attachment (`mediaType`/`mimeType` starting with `audio/` or `voice/`, or with `transcript`); event-level audio payloads such as `audio`/`voice` or audio fields such as `durationMs`/`durationSeconds`; the event type itself is a voice event; or an explicit `inputType`/`modality`/`kind` says voice.
- **Text**: no audio material and has text content (or an explicit type of text).
- **Other**: a reserved type. Only non-text/non-voice content such as images and files, or an unrecognized modality, falls here; future modalities can reuse this bucket.
- Mixed text and images without audio is treated as text; mixed text and audio is treated as voice.
- Voice **transcript** source priority: event-level `transcript` / `transcription` / `audioTranscript` / `voiceTranscript` (and same-named fields in `audio`/`voice`/`message` objects) → the audio part's `transcript` / `transcription` / `text`, or transcript fields inside the part's `audio`/`voice`/`attachment` → top-level audio attachment transcript fields → the message's ordinary text parts.
- Voice **duration** priority: event-level `durationMs` / `durationSeconds` / `duration` → `audio`/`voice` object → audio content parts (summed across multiple) → top-level audio attachments (summed across multiple). `durationMs` is milliseconds, `durationSeconds` is seconds, and a bare `duration` is treated as milliseconds. Missing duration fields are recorded as 0.
- Real logs from the current DSH `0.3.0-rc.4` contain only `text` content parts, with **no audio events/attachments**; session-derived voice counters are therefore 0. Plugin voice dictation is tracked in `voiceInputs` and fills the voice stats buckets (today/week/month, trend, hourly) in that case; session-derived voice events take precedence when they exist so nothing is double-counted. Tests cover `audio` parts, audio attachments, transcript fields, duration fields, and future `voice/message` events with fixed fixtures.

### Characters and tokens

- **Character count** uses Unicode code points (an emoji counts as 1 character) and includes whitespace.
- **Tokens are a rough estimate, not a tokenizer result**:

  ```
  tokens = ceil(CJK characters / cjkCharsPerToken + other characters / otherCharsPerToken)
  default: ceil(CJK / 1.5 + other / 4)
  ```

  CJK includes Chinese, Japanese, and Korean ideographs, kana, hangul, CJK punctuation, and full-width characters. The thresholds can be adjusted via config.
- Total characters/tokens include text input, voice transcripts, and text within "other"; the characters/tokens in voice stats specifically refer to **transcript text**.

### Active sessions and active time

- **Active sessions**: the number of sessions with at least one counted user input that day. `activeSessions` for `today`, `week`, and `month` is the deduplicated count; the per-day trend is also deduplicated.
- **Active time**: for sessions with input that day, take the time span from the day's **first session event to its last session event**, then sum across sessions. A single-event session is 0. This includes model thinking, tool execution, and waiting for the user, so it is an **upper bound** on the "session active span", not pure typing time.
- `activeDays` in the trend is the number of days with input in the window (not the number of session days).

### By hour, workspace, model

- **By hour**: input counts by local hour (0–23) in the configured time zone; the API returns both an all-types array and 24-hour arrays for `text`/`voice`/`other`.
- **Workspace**: taken from the session header's `cwd`; recorded as `(unknown)` when missing.
- **Model**: the most recent provider/model from `request/header` (`header.config.provider/model`), `model/selection`, or `assistant/message`. If an input occurs before the first model prompt, it is attributed to the first model prompt after it; if the entire session has no model prompt, it is recorded as `unknown/unknown`.
- `byType` in `week`/`month` is a window aggregate; `byWorkspace` and `byModel` always cover the **last 30 days** and do not change with the frontend input-type filter.

### Input analysis

- `analysis.today`, `analysis.week`, and `analysis.month` each contain `topics`, `features`, `languages`, `lengths`, and `maxChars`.
- `topics` counts one primary topic per human input (heuristic keyword priority: debug, review, translate, plan, research, ops, explain, implement, summarize, polish, other).
- `features` counts overlapping structural signals; one message can increment question + code + file, for example.
- `languages` and `lengths` partition all inputs (including voice transcripts); `maxChars` is the longest single input in code points.
- `insights` covers the last 30 days: `currentStreak`, `longestStreak`, `bestDay`, `activeDays`, `averagePerActiveDay`, `weekday` (Sun–Sat), `peakHour`, `todayActiveHours`, and `monthAveragePerDay`.
- Trend day entries include their own `analysis` object. The API never returns input text; see Privacy below.

### Voice input usage (plugin-owned)

- A dictation session records one entry when it stops, cancels, or fails with committed text: count, audio seconds as `durationMs`, transcript characters and rough tokens, and local hour. A dictation with no committed text does not count. No audio or transcript text is stored.
- File: `$DSH_HOME/plugin-data/dsh-voice/voice-usage.json` by default (override with `voiceDataFile`), with `version: 1`, `byDay` (each day stores count/chars/tokens/durationMs/hours[24]/lastAt), and `total`.
- The Host attaches this summary as `voiceInputs` in the stats response and fills the voice buckets (`today`/`week`/`month` `byType.voice`, per-day trend `byType.voice`, and the `voice` hourly array) when the session-derived voice bucket is empty; the same count/chars/tokens are subtracted (clamped at 0) from the matching `text` bucket and hourly text array so the type breakdown still sums to the session total. Session input totals, active sessions, active time, analysis, workspace and model breakdowns remain session-based. Because dictation usage is counted when a dictation ends with committed text, a dictation that is never sent still counts as voice while the session total may not include it; when the session had text inputs the breakdown stays consistent, otherwise voice can exceed the day's session total.
- The standalone CLI attaches the same `voiceInputs` summary and prints it as a separate line.
- A corrupt `voice-usage.json` fails loudly for recording and shows `voiceInputs.error` in stats (and the separate stats panel warning); the session-derived stats remain readable and the corrupt file is not overwritten.

## Privacy

- Session input stats include only: input count, characters, token estimate, duration, date, session id, `cwd`, model provider/model, source file counts, and error count. They **contain no session input content, session title, or user message content**; content is used only while streaming to compute length and then discarded.
- Voice input: microphone audio is held only in the browser capture and sent to the Host `/api/dsh.voice/speech` route; the Host passes it to the local SenseVoice provider in memory and does not write audio or transcript text to disk. Voice usage persists only counts, duration, transcript character/token counts, and local hour in `voice-usage.json`, and only after a dictation with committed text ends (stop, cancel, or failure).
- A voice transcript inserted into the draft and sent becomes ordinary user text in the session log; the plugin voice usage file itself contains no transcript text, `/api/dsh.voice` returns no transcript text, and the `voiceInputs` summary only reclassifies voice stats from the `text` bucket into `voice` (never changes session totals) when session logs have no audio events.
- Input analysis is computed from the input text while streaming and only aggregate counters (topics/features/languages/lengths/insights) are returned or cached; the text itself is discarded. Topic and feature labels are keyword heuristics, not semantic judgements.
- The stats cache lives only in Host process memory; the first scan after a DSH restart re-reads all logs. No stats cache is written to disk, and no session logs are written.
- `scan.errors` keeps at most 8 failed file paths, and `scan.rootError` records why the log root is unavailable; neither contains file content.

## Incremental reading and caching

- Each session log file is keyed by `stat.size + stat.mtimeMs`; when the key is unchanged, the previous metadata contribution is used directly without decompressing again.
- Only new or changed logs are read; for subagent logs, only the session header is read to confirm `origin`, and the rest is skipped immediately (the event stream is not read to completion).
- The `scan` field reports `files / read / cached / skipped / failed / humanSessions / cacheSize / elapsedMs / scannedAt / errors / rootError`, making it easy to confirm whether the cache is effective.
- A manual refresh (panel button) re-runs `stat` and reuses unchanged cache entries; passing `force=1` (CLI `--force` or a direct request with `?force=1`) ignores the cache and re-reads all logs.
- A benchmark with about 88 session logs (about 42 MB) on 2026-12-23: the first scan took about 1.8 seconds, and a second scan in the same process took about 21 ms (87 hits, only the currently active session read again). Results vary as the number and size of logs change.

## API and CLI

### HTTP routes

The Host registers exact routes on the authenticated channel:

```
GET  /api/dsh.voice              # session input stats; includes voiceInputs
GET  /api/dsh.voice?force=1      # ignore the session log cache and re-read
GET  /api/dsh.voice/speech       # local recognizer catalog, readiness, and audio limits
POST /api/dsh.voice/speech       # op: prepare | cancel-prepare | transcribe | record
```

Responses carry `cache-control: no-store`. The Snippets routes (`/api/dsh.voice/snippets`) were removed in 0.6.0.

Speech request bodies for `POST /api/dsh.voice/speech`:

```jsonc
{ "op": "prepare", "providerId": "sensevoice-local", "downloadSource": "https://hf-mirror.com" }
{ "op": "cancel-prepare", "providerId": "sensevoice-local" }
{ "op": "transcribe", "audioBase64": "UklGR…", "providerId": "sensevoice-local", "language": "auto" }
{ "op": "record", "text": "transcribed text", "audioSeconds": 2.4 }
```

- `GET /api/dsh.voice/speech` returns `{ ok, available, providers, selection, maxAudioBytes, maxDurationSeconds }`; each provider has its `preparation` state (`ready`, `unprepared`, `downloading`, `checking`, `loading`, `waking`, `unavailable`, `failed`, `cancelled`). When the Host speech service is unavailable, `available` is `false` and `providers` is empty.
- `prepare` starts or joins recognizer preparation (for the local model this downloads ~1 GB) and accepts an optional `downloadSource` from the provider's advertised sources; `cancel-prepare` cancels it. Both return the refreshed catalog.
- `transcribe` accepts canonical 16 kHz mono PCM16 WAV base64, up to 4 MiB / 120 seconds. Success returns `{ ok, text, audioSeconds, inferenceSeconds, providerId, mimeType }`; errors use `{ ok:false, error, code, available }` (400 invalid audio/request, 404 unknown provider, 499 cancelled, 503 speech unavailable, 502 recognizer failure). Registry failure codes such as `invalid-audio`, `timeout`, `service-error`, and `cancelled` are passed through and localized by the UI.
- `record` records one accepted transcript into `voice-usage.json` (`text` is measured into chars/tokens on the Host and not stored or returned). Call it only after the user inserts or copies the transcript; the standalone `transcribe` operation does not record usage.
- The route never logs or returns audio bytes; only the transcript text is returned to the browser.

Main fields of the input stats response:

```jsonc
{
  "ok": true,
  "generatedAt": 1797969493346,
  "timeZone": "Asia/Shanghai",
  "estimate": { "cjkCharsPerToken": 1.5, "otherCharsPerToken": 4 },
  "privacy": { "storesInputText": false },
  "today": {
    "date": "2026-12-23",
    "count": 13, "chars": 5241, "tokens": 2319, "durationMs": 0,
    "activeSessions": 6, "activeMs": 12345678,
    "byType": {
      "text":  { "count": 13, "chars": 5241, "tokens": 2319, "durationMs": 0 },
      "voice": { "count": 0,  "chars": 0,    "tokens": 0,    "durationMs": 0 },
      "other": { "count": 0,  "chars": 0,    "tokens": 0,    "durationMs": 0 }
    },
    "hourly": [/* 24 all-type counts */],
    "hourlyByType": { "all": [/* 24 */], "text": [/* 24 */], "voice": [/* 24 */], "other": [/* 24 */] }
  },
  "week":  { "days": 7,  "count": 0, "chars": 0, "tokens": 0, "durationMs": 0,
             "activeSessions": 0, "activeDays": 0, "activeMs": 0, "byType": { /* three types */ } },
  "month": { "days": 30, /* same as above */ },
  "trend": {
    "week":  [/* 7 entries of { date, count, chars, tokens, durationMs, activeSessions, activeMs, byType } */],
    "month": [/* 30 entries, same fields */]
  },
  "hourly": {
    "today": { "all": [/* 24 */], "text": [/* 24 */], "voice": [/* 24 */], "other": [/* 24 */] },
    "week":  { /* same as above */ },
    "month": { /* same as above */ }
  },
  "byWorkspace": [{ "cwd": "/home/...", "count": 48, "chars": 51950, "tokens": 20627, "sessions": 5 }],
  "byModel": [{ "provider": "self", "model": "deepseek-v4.1-flash", "count": 81, "chars": 29339, "tokens": 13115 }],
  "voiceInputs": {
    "available": true,
    "storagePath": "/home/you/.dsh/plugin-data/dsh-voice/voice-usage.json",
    "usage": { "today": 1, "week": 2, "month": 3, "total": 4 },
    "today": { "date": "2026-12-23", "count": 1, "chars": 24, "tokens": 10, "durationMs": 1800 },
    "week": { "count": 2, "chars": 50, "tokens": 20, "durationMs": 3600 },
    "month": { "count": 3, "chars": 70, "tokens": 28, "durationMs": 5400 },
    "total": { "count": 4, "chars": 90, "tokens": 36, "durationMs": 7200 },
    "trend": { "week": [/* { date, count, chars, tokens, durationMs } */], "month": [/* 30 entries */] }
  },
  "scan": { "files": 88, "read": 1, "cached": 87, "skipped": 6, "failed": 0, "humanSessions": 82 },
  "refreshIntervalMs": 30000,
  "error": null
}
```

### Standalone CLI

```bash
# Default reads $DSH_HOME/sessions (or ~/.dsh/sessions) and outputs today/7-day/30-day totals and details
node bin/dsh-voice.js

# Specify log root, time zone, voice usage file, and show 30 days of detail
node bin/dsh-voice.js --root ~/.dsh/sessions --timezone Asia/Shanghai \
  --voice-file ~/.dsh/plugin-data/dsh-voice/voice-usage.json --days 30

# JSON with the same structure as the API (including voiceInputs)
node bin/dsh-voice.js --json

# Ignore the in-process log cache (usually irrelevant for a one-shot CLI; mainly for tests/troubleshooting)
node bin/dsh-voice.js --force
```

- The CLI attaches `voice-usage.json` (when present) as the separate `voiceInputs` summary, fills the voice stats buckets the same way as the Host route, and prints the dictation summary on its own line; session totals are not modified.
- A `voice-usage.json` read error is reported as `voiceInputs.error` without hiding session stats.
- After installing into a profile, you can also run `dsh-voice` directly (the bin name).

## Local development and tests

```bash
cd /path/to/dsh-voice
npm install
npm test
npm run test:ci   # 57 tests; excludes test/install.test.mjs, which requires the local dsh CLI

# Low-memory safety: the test scripts already run files sequentially with a
# 15s per-test timeout. Add a heap cap on shared/low-memory hosts:
NODE_OPTIONS=--max-old-space-size=512 npm test
```

Current test coverage (58 tests; `npm test` passes all of them; CI runs 57 and excludes the install test):

- `test/core.test.mjs`: character/token estimation; input-type detection (text/voice/other); voice attachment and transcript/duration variants; session header filtering; day/hour bucketing; model attribution; active sessions and active time; aggregation and 7/30-day payloads; zstd and plain JSONL reading; incremental cache; cache cleanup; unavailable root.
- `test/host.test.mjs`: registration of the stats and speech routes (and absence of the removed snippets route); speech catalog, prepare/cancel/record, download-source forwarding, WAV validation, unavailable speech service, transcript error paths, separate voice usage and no transcript text; log cache/`force=1`; missing log root; config parsing.
- `test/client.test.mjs`: browser bundle registration; Chinese/English dictionary key consistency; sidebar/main panel/voice composer slot registration; style install and cleanup.
- `test/client.render.test.mjs`: real panel rendering with jsdom + React, verifying the title, stats layout (no Snippets), voice/filter tooltips, load-failure retry, scan warnings, the separate voice-dictation stats panel, the Inputs-page voice settings card (model configuration, download-source choice, prepare progress), streaming capture with fake Web Audio, live partial revision via `setDraft`, phrase insertion, icon-only trigger behavior, composer model-setup navigation, permission errors, draft-conflict pending transcript shown and copied on the Inputs page, keyboard focus, auto-stop/hidden/blur cancellation, busy-microphone handling, unmount safety, lazy catalog loading, and polling an active download.
- `test/install.test.mjs`: installs the bundle into a temporary `DSH_HOME` with `dsh plugin --profile inputs-test add`, checks the profile dependency, bundle selection, speech rows in `cordis.patch.yml`, new host files, and composed config, and verifies that the installed copy can resolve `@deepseek-ai/schemastery` and load the Host module. It does not touch the real profile.
- `test/speech.test.mjs`: canonical WAV validation; voice usage recording and separate-category attachment (today/week/month, hourly buckets, no session-total changes, no text); corrupt voice usage file behavior.
- CI: `.github/workflows/ci.yml` runs `npm run test:ci` on push/pull request; the install test depends on the local `dsh` CLI and runs only under local `npm test`.

You can also do a read-only spot-check against real logs:

```bash
node bin/dsh-voice.js --days 7
```

## File structure

```
dsh-voice/
├── bin/dsh-voice.js          # standalone CLI (session stats + voice usage summary)
├── lib/
│   ├── core.js                # log discovery/reading/aggregation + privacy-preserving input analysis; pure functions
│   ├── speech.js              # speech route helpers, WAV validation, speech service access
│   ├── voice-usage.js         # plugin-owned voice usage JSON store and separate stats summary
│   ├── index.js               # Host: Config, /api/dsh.voice, speech route
│   ├── config.js              # schemastery Config (defaults and validation)
│   └── client.js              # browser sidebar stats panel + voice composer entry
├── locale/{zh,en}.json        # plugin manager title/description
├── cordis.patch.yml           # bundle patch: speech registry + local SenseVoice + Host row
├── test/                      # fixed-fixture unit tests, Host routes, frontend rendering, install test
├── .github/workflows/ci.yml   # GitHub Actions: non-install tests
├── docs/                      # in-repo development docs (UX reviews, install handoff; not packed into npm)
├── icon.svg                   # original icon
├── README.md
└── LICENSE
```

### Development notes

- [UX review v0.1](./docs/UX-REVIEW.md)
- [UX review v0.2](./docs/UX-REVIEW-0.2.md)
- [UX review v0.3](./docs/UX-REVIEW-0.3.md)
- [UX review v0.4](./docs/UX-REVIEW-0.4.md)
- [UX review v0.5](./docs/UX-REVIEW-0.5.md)
- [Deployment and hot-reload notes](./docs/INSTALL-HANDOFF.md)

## Known limitations and extension points

- **The first scan** still needs to decompress every log and read session headers; only later scans hit the in-memory cache. There is no cross-process disk cache.
- **Voice stats vs plugin voice dictation**: the current DSH `0.3.0-rc.4` session logs have no audio input events, so the session-derived voice metric is 0 in real panel data. The plugin's `voice-usage.json` dictation records fill the voice stats buckets when the session-derived voice bucket is empty (today/week/month cards, trend, hourly) and the matching count/chars/tokens are moved from the text bucket into voice; they are also returned as `voiceInputs` and shown in the **Voice dictation** panel. Session input totals stay session-derived. When future audio events, attachments, or transcript fields are added, they will be counted automatically using the rules in `lib/core.js` and take precedence over plugin dictation.
- If future DSH versions use new content part type names or new event names, extend `AUDIO_PART_TYPES`, `isAudioEventType()`, and `eventInputType()` in `lib/core.js`, and add fixed fixtures to `test/core.test.mjs`. If a new modality is neither text nor voice, it can reuse the reserved `other` bucket directly.
- **Active time is an upper bound**: it is computed from the first-to-last event span of a session on that day and includes waiting and tool execution; do not treat it as pure keyboard/voice input time.
- **Tokens are not a tokenizer result**: they are only a linear rough estimate based on CJK/non-CJK character counts, suitable for trends and orders of magnitude; for exact usage, use the real model usage in the session.
- **Model attribution** is inferred from event order: a first input that occurs before a model prompt is attributed to the first model after it, and a session with no model prompt gets `unknown/unknown`.
- Session stats in the panel and API only show the last 7/30 days; older logs are still scanned/cached but not shown in trends. Workspace/model breakdowns are fixed at the last 30 days and do not change with the frontend type filter.
- Subagent/side sessions and `agent/inbox/spliced` mirrors are not counted; if future DSH changes the naming or structure of delivery events, re-check the definitions and update the tests.
- When the session root is missing/unreadable, the UI shows a warning and offers retry; when the root exists but is empty, it still shows 0 and an empty state. Files that fail to read keep their previous cache contribution (if any) and are counted in the warning.
- **Voice input on mobile**: mobile browsers only expose the microphone on secure origins (`localhost` or `https://`). The click on the mic icon calls `getUserMedia` first and creates/resumes the `AudioContext` right after — both synchronously inside the same click gesture (mobile Safari rejects a microphone request issued after an await, outside a gesture, or after another permission-gated API); a constrained audio request that fails with `OverconstrainedError`/`TypeError` retries with `{ audio: true }`. An insecure page reports that HTTPS is required; a denied permission in an in-app browser (WeChat/QQ/Weibo/Alipay/DingTalk) adds a hint to open the page in Safari or Chrome.
- **Voice input limits**: requires `localhost`/HTTPS and Web Audio; the Host accepts only canonical 16 kHz mono PCM16 WAV up to 4 MiB / 120 seconds per request, and the client caps utterances at 15 seconds and a session at 120 seconds. Recognition is local SenseVoice only; the model needs an explicit ~1 GB download (a mirror can be selected when advertised) and is stored under `$DSH_HOME/speech-to-text/sensevoice`. The live text is a client-driven approximation built from complete re-transcriptions of the growing utterance, not a native streaming model output, so a provisional phrase can be revised until its endpoint commits it. There is no cloud fallback, waveform preview, language picker in the UI, or alternate recognizer. Voice usage is stored separately (`voice-usage.json`) and attached as `voiceInputs`; it fills the voice stats buckets when session logs have no audio events, and does not create session events or modify session totals. The record of a dictation session is written once when it stops, cancels, or fails with committed text. Do not enable the official Voice input bundle at the same time as this plugin's speech rows.
- Exact per-day/per-hour chart values are currently presented via bar `title` (mouse hover) and panel summary/peak text; a keyboard-focusable data table is not yet provided. The responsive layout switches based on panel container width, but narrow-screen/dark-theme visual acceptance is still needed in a real browser.

## License

MIT; see [LICENSE](./LICENSE).
