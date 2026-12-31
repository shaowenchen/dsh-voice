# dsh-voice

English | [简体中文](./README.zh-CN.md)

A voice-focused plugin for DeepSeek Harness: local streaming voice input,
browser read-aloud output, and voice usage analytics.

Repository: <https://github.com/shaowenchen/dsh-voice>

## Install

Install from GitHub (default `master`):

```sh
dsh plugin --profile web add github:shaowenchen/dsh-voice
```

### Update

Push local changes to GitHub first, then install the latest commit into the
profile from GitHub:

```sh
dsh plugin --profile web update dsh-voice
```

GitHub is the only install source for this plugin. Local `link:` and `file:`
installs are deprecated and unsupported; do not install from a local checkout
directory.

Restart `dsh web` afterwards. The package declares `dsh.bundle.patch`, so
`dsh plugin` also adds `dsh-voice` to the profile's `dsh.profile.bundles`.

Requirements: DSH `>=0.3.0-rc.1 <0.5.0`, Node.js `>=22`. Voice input uses Web Audio and
requires `localhost` or HTTPS. Voice output uses the browser's built-in
`SpeechSynthesis` API.

## Overview

`dsh-voice` has three surfaces:

1. **Voice input** — a microphone icon below the conversation composer starts
   local streaming dictation. The local SenseVoiceSmall ONNX model transcribes
   while you speak and inserts phrases into the draft.
2. **Voice output** — every completed assistant reply gets a speaker button.
   Clicking it reads the reply aloud with the browser's system voices; clicking
   again stops. Voice, rate, and pitch are configurable on the Voice page.
3. **Voice page** — the sidebar **Voice** (语音) page holds input model setup and
   download controls, output voice settings, pending transcript handling, and a
   compact voice usage summary.

## Features

### Voice input

- Click the icon-only microphone button in the composer dock to start live
  dictation; click it again to stop and finalize the last phrase. There is no
  popup panel or double-click gesture.
- Audio is captured with Web Audio in 20 ms frames. An energy VAD with an
  adaptive noise floor detects speech; a growing utterance is re-transcribed
  about every 700 ms, and ~560 ms of silence commits it.
- With an empty draft, provisional text is written/revised through
  `inputActions.setDraft`; with an existing draft, finalized phrases are inserted
  at the cursor through `inputActions.insertText`.
- The microphone request is issued first, synchronously inside the click
  gesture, followed by AudioContext creation/resume. Mobile Safari requires this
  ordering; constrained audio failures retry with `{ audio: true }`.
- Model readiness, configuration (recognizer, ID, languages, disk/memory, download
  sources, model root), download/cancel preparation, refresh, pending transcript
  (Copy/Dismiss), and the last dictation message/error live on the **Voice** page.
- If insertion fails because the draft changed, the transcript is kept in
  browser memory and shown on the **Voice** page with Copy and Dismiss.
- Mobile errors are localized: permission denied (with a hint for in-app
  browsers such as WeChat/QQ/Weibo/Alipay/DingTalk), non-HTTPS pages, missing or
  busy microphones, and blocked audio capture.

### Voice output (read aloud)

- The plugin registers an action in the assistant message action bar. The
  button has a speaker icon; while reading it shows an animated four-bar wave
  and `data-action-ongoing="true"`.
- On click, the client asks the Host for that assistant message's visible text
  (`POST /api/dsh.voice/message`, `op: "message-text"`), strips Markdown
  constructs such as code fences, links, headings, and emphasis, then speaks the
  text with `SpeechSynthesisUtterance`.
- Clicking the active reply's button again cancels synthesis. Starting another
  reply cancels the previous reading.
- The **Voice output** card on the **Voice** page shows availability and the
  browser voice list, a voice selector (automatic or a specific system voice),
  rate (0.5–2.0), pitch (0–2.0), and a **Preview** button. Settings are stored in
  the browser under `localStorage["dsh-voice.tts"]`.
- No text is uploaded for read-aloud; synthesis uses the browser/OS voices on
  the device.

### Voice usage

- The **Voice usage** card shows today's voice count, duration, transcript
  characters and estimated tokens, plus plugin dictation totals (today, 7 days,
  30 days, all time) and the 7/30-day voice counts.
- Session voice events take precedence over plugin dictation records when the
  session log actually contains audio events. When it does not (current DSH
  versions record a dictated message as ordinary text), the plugin's
  `voice-usage.json` records fill the voice buckets and the matching
  count/chars/tokens move from the text bucket to voice.
- A dictation session records one usage entry when it stops, cancels, or fails
  with committed text. No audio or transcript text is stored.

### Privacy

- Audio is captured in the browser and sent only to the local Host's
  `/api/dsh.voice/speech` route, which forwards it in memory to the local
  SenseVoice provider. Audio and transcript text are not written to disk.
- `voice-usage.json` stores only counts, durations, characters, tokens, and
  local hours.
- Read-aloud fetches the reply text from the local Host and speaks it locally;
  it is not sent to any third-party TTS service.
- No session logs are modified.

## Panel

Sidebar entry: **Voice** (语音). Panel header: **Voice**, subtitle **Local voice
input and read-aloud output**.

The panel contains:

- **Voice input** — provider readiness, configuration grid, download source,
  Download local model / Cancel preparation, Refresh status, pending transcript,
  last dictation message, and privacy note.
- **Voice output** — browser speech synthesis availability, voice selector, rate
  and pitch sliders, Preview/Stop, and read-aloud note.
- **Voice usage** — voice metrics and dictation totals.

### Composer entry

The composer dock registers one icon-only button (`conversation.composer.dock`,
id `dsh-voice-entry`, order 2). It preserves editor focus via
`mousedown.preventDefault()`. A single click starts/stops dictation when ready;
if the model is unprepared/preparing, or a transcript is pending, it opens the
**Voice** page (or shows a transient hint when layout navigation is unavailable).

## Configuration

### Config override example

The bundle patch inserts `dsh-voice-speech-to-text`,
`dsh-voice-speech-to-text-sensevoice`, and `dsh-voice` rows. Override the
speech row in the profile's `cordis.patch.yml` when needed:

```yaml
- id: dsh-voice-speech-to-text
  name: '@deepseek-ai/dsh-experimental-speech-to-text'
  config:
    autoOrder:
      - sensevoice-local
    defaultProvider: sensevoice-local
    language: auto
```

## HTTP routes

All routes are registered on DSH's authenticated `/api` Fetch channel.

- `GET /api/dsh.voice` — stats payload including voice buckets and `voiceInputs`.
- `GET /api/dsh.voice/speech` — speech catalog (providers, readiness, limits).
- `POST /api/dsh.voice/speech` — `prepare`, `cancel-prepare`, `transcribe`,
  `record`.
- `POST /api/dsh.voice/message` — `{ op: "message-text", sessionId, messageId }`
  returns `{ ok: true, text }` for a completed assistant reply (used by
  read-aloud). Missing messages return 404.

## Usage examples

- **Dictation**: click the microphone icon beside the composer, speak, then click
  the stop icon (or click the microphone again) to finalize the last phrase.
- **Read a reply aloud**: click the speaker button under any completed assistant
  reply; click it again to stop. Voice, rate, and pitch are under **Voice output**
  on the **Voice** page.
- **Fetch a reply's text** (used by read-aloud):

```json
POST /api/dsh.voice/message
{ "op": "message-text", "sessionId": "<session id>", "messageId": "<message id>" }
```

- **Voice usage CLI**:

```sh
node bin/dsh-voice.js
node bin/dsh-voice.js --json
```

## Local development and tests

```sh
npm ci
npm run test:ci     # core, speech, host, client, render tests
npm test            # includes the dsh plugin install test
```

After a local change, commit and push to GitHub before updating the profile:

```sh
git push origin master
dsh plugin --profile web update dsh-voice
```

## File structure

```
├── bin/dsh-voice.js        # standalone voice usage CLI
├── cordis.patch.yml        # bundle rows for speech registry/provider + Host
├── docs/                   # deployment and UX review history
├── lib/
│   ├── client.js           # Voice page, composer entry, read-aloud action
│   ├── config.js           # Cordis config schema
│   ├── core.js             # session-log aggregation helpers
│   ├── index.js            # Host routes
│   ├── speech.js           # speech route helpers / WAV validation
│   ├── voice-usage.js      # voice dictation usage store
│   └── ...
├── locale/{zh,en}.json
├── test/
└── icon.svg
```

## Known limitations

- Read-aloud requires a browser with `SpeechSynthesis` and available voices;
  available voices and their quality depend on the device/browser.
- Read-aloud works on completed assistant replies; streaming replies are not
  read.
- The local recognizer is SenseVoiceSmall only; there is no cloud fallback.
- Voice input requires `localhost` or HTTPS and Web Audio.
- Voice usage records are written when a dictation ends with committed text,
  even if the text is never sent.

## License

MIT; see [LICENSE](./LICENSE).
