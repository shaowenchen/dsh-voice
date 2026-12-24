/**
 * dsh-voice — host half.
 *
 * A voice-focused plugin: local speech-to-text dictation, browser read-aloud
 * support, and voice usage analytics.
 *
 * Serves the authenticated exact Fetch routes:
 * - `/api/dsh.voice` — voice usage payload and session-derived voice buckets.
 * - `/api/dsh.voice/speech` — local voice recognition and dictation usage.
 * - `/api/dsh.voice/message` — reads one assistant reply's visible text so the
 *   browser can read it aloud with the system speech synthesis.
 *
 * Input text is measured while streaming and dropped: neither the cache nor
 * the route response contains a single character of the user's input.
 *
 * @module dsh-voice
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { Config } from './config.js'
import {
  buildStatsPayload,
  createAggregate,
  measureText,
  normalizeEstimate,
  scanSessionRoot,
} from './core.js'
import {
  cancelSpeechPreparation,
  getSpeechService,
  prepareSpeech,
  speechCatalog,
  SpeechRequestError,
  transcribeSpeech,
  SPEECH_MAX_AUDIO_BYTES,
  SPEECH_MAX_DURATION_SECONDS,
} from './speech.js'
import { createVoiceUsageStore } from './voice-usage.js'

export const name = 'dsh-voice'

/** No hard service requirements: the route registers when `connection` exists. */
export const inject = []

export { Config }

const ROUTE = '/api/dsh.voice'
const ROUTE_SPEECH = '/api/dsh.voice/speech'
const ROUTE_MESSAGE = '/api/dsh.voice/message'
const MESSAGE_WINDOW = 256

function jsonResponse(payload, status = 200) {
  return Response.json(payload, { status, headers: { 'cache-control': 'no-store' } })
}

/** Read an optional DSH service without failing when the composition lacks it. */
function getService(ctx, key) {
  try {
    return typeof ctx.get === 'function' ? ctx.get(key) : undefined
  } catch {
    return undefined
  }
}

/**
 * Read one completed assistant message's visible text for browser read-aloud.
 * Uses the Host session store so the text never has to be scraped from the DOM.
 * @param ctx - Host context carrying `sessionPersistence` and `sessions`.
 * @param sessionId - Session id that owns the reply.
 * @param messageId - Durable assistant message id.
 * @param signal - Caller cancellation.
 * @returns The reply text, or `undefined` when the message is not stored.
 */
export async function readAssistantMessageText(ctx, sessionId, messageId, signal) {
  const persistence = getService(ctx, 'sessionPersistence')
  const sessions = getService(ctx, 'sessions')
  if (!persistence || typeof persistence.open !== 'function') return undefined
  const live = sessions && typeof sessions.get === 'function' ? sessions.get(sessionId) : undefined
  if (live && typeof sessions.flush === 'function') {
    try { await sessions.flush(live) } catch { /* read the stored log below */ }
  }
  let length = typeof live?.seq === 'number' ? live.seq : undefined
  if (length === undefined && typeof persistence.stat === 'function') {
    try {
      const stored = await persistence.stat(sessionId)
      if (Number.isInteger(stored?.eventCount)) length = stored.eventCount
    } catch { /* fall back to forward scanning below */ }
  }
  const handle = await persistence.open(sessionId, 'read')
  const textIn = (events) => {
    for (const event of events) {
      if (event?.type !== 'assistant/message' || event?.data?.message?.id !== messageId) continue
      const content = Array.isArray(event.data.message.content) ? event.data.message.content : []
      return content.flatMap((block) => (block && block.type === 'text' && typeof block.text === 'string' ? [block.text] : [])).join('')
    }
    return undefined
  }
  try {
    if (length !== undefined) {
      for (let stop = length; stop > 0; stop -= MESSAGE_WINDOW) {
        const from = Math.max(0, stop - MESSAGE_WINDOW)
        const result = await handle.read(from, stop - from, signal ? { signal } : undefined)
        const found = textIn(result.events)
        if (found !== undefined) return found
      }
      return undefined
    }
    for (let from = 0; ; from += MESSAGE_WINDOW) {
      const result = await handle.read(from, MESSAGE_WINDOW, signal ? { signal } : undefined)
      const found = textIn(result.events)
      if (found !== undefined || result.events.length < MESSAGE_WINDOW) return found
    }
  } finally {
    try { await handle.close?.() } catch { /* ignore */ }
  }
}

/** Read a config value, tolerating an accessor object used by some compositions. */
function readSetting(config, key, fallback) {
  let value = config?.[key]
  if (value && typeof value === 'object' && typeof value.get === 'function') value = value.get()
  return value === undefined || value === null ? fallback : value
}

function expandHome(path) {
  if (path === '~') return homedir()
  if (path.startsWith('~/')) return join(homedir(), path.slice(2))
  return path
}

function resolveDshHome() {
  return typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim()
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
}

/** Resolve the sessions root from config, `$DSH_HOME`, or `~/.dsh`. */
export function resolveSessionsRoot(config) {
  const configured = readSetting(config, 'sessionsRoot', '')
  if (typeof configured === 'string' && configured.trim()) return expandHome(configured.trim())
  return join(resolveDshHome(), 'sessions')
}

/** Resolve the voice-usage JSON file from config or `$DSH_HOME/plugin-data`. */
export function resolveVoiceDataFile(config) {
  const configured = readSetting(config, 'voiceDataFile', '')
  if (typeof configured === 'string' && configured.trim()) return expandHome(configured.trim())
  return join(resolveDshHome(), 'plugin-data', 'dsh-voice', 'voice-usage.json')
}

/** Effective plugin options with defaults, independent of Cordis schema validation. */
export function resolveOptions(config) {
  const concurrency = Number(readSetting(config, 'scanConcurrency', 2))
  const refreshIntervalMs = Number(readSetting(config, 'refreshIntervalMs', 30_000))
  return {
    sessionsRoot: resolveSessionsRoot(config),
    voiceDataFile: resolveVoiceDataFile(config),
    timeZone: typeof readSetting(config, 'timeZone', '') === 'string'
      ? readSetting(config, 'timeZone', '').trim()
      : '',
    estimate: normalizeEstimate({
      cjkCharsPerToken: readSetting(config, 'cjkCharsPerToken', 1.5),
      otherCharsPerToken: readSetting(config, 'otherCharsPerToken', 4),
    }),
    refreshIntervalMs: Number.isFinite(refreshIntervalMs) && refreshIntervalMs >= 5000
      ? refreshIntervalMs
      : 30_000,
    scanConcurrency: Number.isFinite(concurrency) && concurrency >= 1
      ? Math.min(8, Math.floor(concurrency))
      : 2,
  }
}

async function readJsonBody(request) {
  const text = await request.text()
  if (!text) return {}
  const parsed = JSON.parse(text)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
}

function createStore(ctx, options) {
  const cache = new Map()
  let inflight = null

  async function snapshot(requestOptions = {}) {
    if (inflight) return inflight
    const run = (async () => {
      let aggregate = createAggregate()
      let scan = null
      let error = null
      try {
        const result = await scanSessionRoot(options.sessionsRoot, {
          cache,
          timeZone: options.timeZone,
          estimate: options.estimate,
          concurrency: options.scanConcurrency,
          force: requestOptions.force === true,
        })
        aggregate = result.aggregate
        scan = result.scan
        if (scan?.rootError) error = scan.rootError
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught)
        ctx.logger?.warn?.(`dsh-voice: scan failed: ${error}`)
      }
      const payload = buildStatsPayload(aggregate, {
        timeZone: options.timeZone,
        estimate: options.estimate,
        generatedAt: Date.now(),
        scan,
        error,
      })
      payload.refreshIntervalMs = options.refreshIntervalMs
      return payload
    })()
    inflight = run
    try {
      return await run
    } finally {
      if (inflight === run) inflight = null
    }
  }

  return { snapshot }
}

// ── Cordis plugin ──

export function apply(ctx, config) {
  const options = resolveOptions(config)
  const store = createStore(ctx, options)
  const voiceUsage = createVoiceUsageStore({
    voiceDataFile: options.voiceDataFile,
    timeZone: options.timeZone,
  })
  const speechLimits = {
    maxAudioBytes: SPEECH_MAX_AUDIO_BYTES,
    maxDurationSeconds: SPEECH_MAX_DURATION_SECONDS,
    modelRoot: join(resolveDshHome(), 'speech-to-text', 'sensevoice'),
  }

  // Exact Fetch routes on the authenticated /api channel; the browser half calls them.
  ctx.inject(['connection'], (scope) => {
    scope.effect(() => scope.connection.fetch.register({
      path: ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          const url = new URL(request.url)
          const force = url.searchParams.get('force') === '1'
          const payload = await store.snapshot({ force })
          try {
            await voiceUsage.attachSummary(payload)
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            payload.voiceInputs = { available: false, error: message }
            ctx.logger?.warn?.(`dsh-voice: voice usage summary failed: ${message}`)
          }
          return jsonResponse(payload)
        } catch (error) {
          return jsonResponse({
            ok: false,
            generatedAt: Date.now(),
            error: error instanceof Error ? error.message : String(error),
          }, 500)
        }
      },
    }), 'dsh-voice: inputs route')

    scope.effect(() => scope.connection.fetch.register({
      path: ROUTE_MESSAGE,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          let body
          try {
            body = await readJsonBody(request)
          } catch {
            return jsonResponse({ ok: false, error: 'invalid JSON body' }, 400)
          }
          if (body.op !== undefined && body.op !== 'message-text') {
            return jsonResponse({ ok: false, error: `unknown op: ${String(body.op)}` }, 400)
          }
          const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : ''
          const messageId = typeof body.messageId === 'string' ? body.messageId.trim() : ''
          if (!sessionId || !messageId) {
            return jsonResponse({ ok: false, error: 'sessionId and messageId are required' }, 400)
          }
          const text = await readAssistantMessageText(ctx, sessionId, messageId, request.signal)
          if (text === undefined) {
            return jsonResponse({ ok: false, error: 'assistant message was not found' }, 404)
          }
          return jsonResponse({ ok: true, text })
        } catch (error) {
          return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, 500)
        }
      },
    }), 'dsh-voice: message route')

    scope.effect(() => scope.connection.fetch.register({
      path: ROUTE_SPEECH,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch(request) {
        const speech = getSpeechService(ctx)
        try {
          if (request.method === 'GET') return jsonResponse(speechCatalog(speech, speechLimits))
          let body
          try {
            body = await readJsonBody(request)
          } catch {
            return jsonResponse({ ok: false, error: 'invalid JSON body' }, 400)
          }
          if (!speech) {
            return jsonResponse({
              ok: false,
              available: false,
              error: 'speech service is not available; the Speech-to-text providers did not activate',
            }, 503)
          }
          const op = String(body.op ?? '')
          if (op === 'prepare') return jsonResponse(prepareSpeech(speech, body, speechLimits))
          if (op === 'cancel-prepare') {
            return jsonResponse(await cancelSpeechPreparation(speech, body, speechLimits))
          }
          if (op === 'record') {
            const text = typeof body.text === 'string' ? body.text : ''
            if (text.trim() === '') return jsonResponse({ ok: true, recorded: false })
            const seconds = Number(body.audioSeconds)
            const durationMs = Number.isFinite(seconds) && seconds > 0
              ? Math.min(Math.round(seconds * 1000), 3_600_000)
              : 0
            try {
              const measured = measureText(text, options.estimate)
              await voiceUsage.record({
                at: Date.now(),
                chars: measured.chars,
                tokens: measured.tokens,
                durationMs,
              })
              return jsonResponse({ ok: true, recorded: true })
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error)
              ctx.logger?.warn?.(`dsh-voice: voice usage record failed: ${message}`)
              return jsonResponse({ ok: false, recorded: false, error: message }, 500)
            }
          }
          if (op === 'transcribe') {
            const result = await transcribeSpeech(
              speech,
              body,
              request.signal ?? new AbortController().signal,
              speechLimits,
            )
            return jsonResponse({ ok: true, ...result })
          }
          return jsonResponse({ ok: false, error: `unknown op: ${op}` }, 400)
        } catch (error) {
          const status = error instanceof SpeechRequestError ? error.status : 500
          return jsonResponse({
            ok: false,
            available: Boolean(speech),
            error: error instanceof Error ? error.message : String(error),
            code: error instanceof SpeechRequestError ? error.code : undefined,
          }, status)
        }
      },
    }), 'dsh-voice: speech route')
  })
}
