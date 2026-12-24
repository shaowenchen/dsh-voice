/**
 * dsh-voice — host half.
 *
 * Folds read-only session logs into daily user-input metadata (counts,
 * characters, rough tokens, text/voice/other, voice duration, active sessions
 * and active time, hourly and workspace/model buckets) and serves it from the
 * authenticated exact Fetch route `/api/dsh.voice` for the Web panel. The
 * `/api/dsh.voice/speech` route exposes local voice recognition and records
 * accepted voice usage metadata.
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

function jsonResponse(payload, status = 200) {
  return Response.json(payload, { status, headers: { 'cache-control': 'no-store' } })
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
