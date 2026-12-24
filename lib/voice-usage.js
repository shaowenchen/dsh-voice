/**
 * Plugin-owned voice input usage store.
 *
 * The Inputs plugin exercises voice input itself: it captures microphone audio,
 * transcribes it through an external recognizer, and inserts the transcript
 * into the draft. Those utterances never appear as audio events in session
 * logs, so the session-derived voice counters would stay at zero. This module
 * records counts, durations, and transcript lengths (never the transcript
 * text) in a small JSON file and attaches the summary to the stats payload.
 */
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createClock, recentDayKeys, resolveTimeZone, WEEK_DAYS, MONTH_DAYS } from './core.js'

const STORE_VERSION = 1

/** Error with an HTTP status for malformed voice usage files. */
export class VoiceStoreError extends Error {
  constructor(message, { status = 500, code = 'voice-store-error', cause } = {}) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'VoiceStoreError'
    this.status = status
    this.code = code
  }
}

/** Resolve the voice-usage file beside a legacy data-file path. */
export function resolveVoiceDataFile(dataFile) {
  return join(dirname(dataFile), 'voice-usage.json')
}

function emptyState() {
  return {
    version: STORE_VERSION,
    byDay: {},
    total: { count: 0, chars: 0, tokens: 0, durationMs: 0 },
  }
}

function finiteNonNegative(value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : fallback
}

function normalizeHourly(hours) {
  const normalized = new Array(24).fill(0)
  if (Array.isArray(hours)) {
    for (let index = 0; index < 24; index += 1) normalized[index] = Math.floor(finiteNonNegative(hours[index]))
  }
  return normalized
}

function normalizeDay(value) {
  if (!value || typeof value !== 'object') {
    throw new VoiceStoreError('voice usage data is invalid', { code: 'invalid-voice-data' })
  }
  return {
    count: Math.floor(finiteNonNegative(value.count)),
    chars: Math.floor(finiteNonNegative(value.chars)),
    tokens: Math.floor(finiteNonNegative(value.tokens)),
    durationMs: Math.floor(finiteNonNegative(value.durationMs)),
    hours: normalizeHourly(value.hours),
    lastAt: Number.isFinite(Number(value.lastAt)) ? Number(value.lastAt) : null,
  }
}

function normalizeState(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new VoiceStoreError('voice usage data is not a JSON object', { code: 'invalid-voice-data' })
  }
  if (parsed.version !== STORE_VERSION) {
    throw new VoiceStoreError(`unsupported voice usage data version: ${String(parsed.version)}`, {
      code: 'unsupported-voice-version',
    })
  }
  const byDay = {}
  if (parsed.byDay !== undefined) {
    if (!parsed.byDay || typeof parsed.byDay !== 'object' || Array.isArray(parsed.byDay)) {
      throw new VoiceStoreError('voice usage byDay is invalid', { code: 'invalid-voice-data' })
    }
    for (const [key, value] of Object.entries(parsed.byDay)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) {
        throw new VoiceStoreError(`invalid voice usage day key: ${key}`, { code: 'invalid-voice-data' })
      }
      byDay[key] = normalizeDay(value)
    }
  }
  const rawTotal = parsed.total
  const total = rawTotal && typeof rawTotal === 'object'
    ? {
      count: Math.floor(finiteNonNegative(rawTotal.count)),
      chars: Math.floor(finiteNonNegative(rawTotal.chars)),
      tokens: Math.floor(finiteNonNegative(rawTotal.tokens)),
      durationMs: Math.floor(finiteNonNegative(rawTotal.durationMs)),
    }
    : {
      count: 0,
      chars: 0,
      tokens: 0,
      durationMs: 0,
    }
  return { version: STORE_VERSION, byDay, total }
}

/**
 * Create one voice usage store bound to the given plugin data location.
 * @param {{ dataFile: string, timeZone?: string }} options
 */
export function createVoiceUsageStore({ voiceDataFile, dataFile, timeZone }) {
  const file = voiceDataFile ?? resolveVoiceDataFile(dataFile)
  const clock = createClock(timeZone)
  let cache = null
  let queue = Promise.resolve()

  async function load() {
    if (cache) return cache
    let text
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        cache = emptyState()
        return cache
      }
      throw error
    }
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch (error) {
      throw new VoiceStoreError(`voice usage data is not valid JSON (${file})`, {
        code: 'invalid-voice-data',
        cause: error,
      })
    }
    cache = normalizeState(parsed)
    return cache
  }

  async function persist(state) {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`
    await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    await rename(temp, file)
    try {
      await chmod(file, 0o600)
    } catch {
      /* best effort */
    }
  }

  async function snapshot() {
    return await load()
  }

  /** Record one accepted voice dictation (no audio or text is stored). */
  async function record({ at = Date.now(), chars = 0, tokens = 0, durationMs = 0 } = {}) {
    const run = async () => {
      const state = await load()
      const when = Number.isFinite(Number(at)) ? Number(at) : Date.now()
      const dayKey = clock.dayKey(when)
      const hour = clock.hourOf(when)
      const day = state.byDay[dayKey] ?? {
        count: 0, chars: 0, tokens: 0, durationMs: 0, hours: new Array(24).fill(0), lastAt: null,
      }
      const amountChars = Math.max(0, Math.floor(finiteNonNegative(chars)))
      const amountTokens = Math.max(0, Math.floor(finiteNonNegative(tokens)))
      const amountDuration = Math.max(0, Math.round(finiteNonNegative(durationMs)))
      day.count += 1
      day.chars += amountChars
      day.tokens += amountTokens
      day.durationMs += amountDuration
      day.hours[hour] += 1
      day.lastAt = when
      state.byDay[dayKey] = day
      state.total.count += 1
      state.total.chars += amountChars
      state.total.tokens += amountTokens
      state.total.durationMs += amountDuration
      await persist(state)
      cache = state
      return state
    }
    const next = queue.then(run, run)
    queue = next.catch(() => {})
    return await next
  }

  /** Build the JSON-safe voiceInputs summary. */
  async function summary(now = Date.now()) {
    const state = await snapshot()
    const todayKey = clock.dayKey(now)
    const monthKeys = recentDayKeys(todayKey, MONTH_DAYS)
    const weekKeys = monthKeys.slice(-WEEK_DAYS)
    const dayEntry = (key) => {
      const day = state.byDay[key]
      return {
        date: key,
        count: day?.count ?? 0,
        chars: day?.chars ?? 0,
        tokens: day?.tokens ?? 0,
        durationMs: day?.durationMs ?? 0,
        hours: normalizeHourly(day?.hours),
      }
    }
    const sumKeys = (keys) => {
      const result = { count: 0, chars: 0, tokens: 0, durationMs: 0 }
      for (const key of keys) {
        const day = state.byDay[key]
        if (!day) continue
        result.count += day.count
        result.chars += day.chars
        result.tokens += day.tokens
        result.durationMs += day.durationMs
      }
      return result
    }
    const today = dayEntry(todayKey)
    const sumHours = (keys) => {
      const result = new Array(24).fill(0)
      for (const key of keys) {
        const day = state.byDay[key]
        if (!day) continue
        for (let hour = 0; hour < 24; hour += 1) result[hour] += day.hours[hour] ?? 0
      }
      return result
    }
    return {
      available: true,
      storagePath: file,
      usage: {
        today: today.count,
        week: sumKeys(weekKeys).count,
        month: sumKeys(monthKeys).count,
        total: state.total.count,
      },
      today,
      week: sumKeys(weekKeys),
      month: sumKeys(monthKeys),
      total: { ...state.total },
      trend: {
        week: weekKeys.map(dayEntry),
        month: monthKeys.map(dayEntry),
      },
      hourly: {
        today: sumHours([todayKey]),
        week: sumHours(weekKeys),
        month: sumHours(monthKeys),
      },
    }
  }

  /**
   * Fill the payload's voice buckets from the plugin dictation store when the
   * session logs have no audio events of their own (current DSH logs record a
   * sent transcript as text), and move the matching count/chars/tokens out of
   * the text bucket so text + voice + other still equals the total. Session
   * totals stay session-derived and session-derived voice events take
   * precedence so nothing is double-counted.
   */
  function mergeVoiceStats(payload, voiceSummary) {
    if (!payload || !voiceSummary || voiceSummary.available !== true) return payload
    const voiceDays = new Map()
    for (const day of [...(voiceSummary.trend?.month ?? []), ...(voiceSummary.trend?.week ?? [])]) {
      if (day && typeof day.date === 'string') voiceDays.set(day.date, day)
    }
    const fillBucket = (bucket, entry) => {
      if (!bucket || !entry) return
      if (Number(bucket.count) > 0) return
      if (!(Number(entry.count) > 0)) return
      bucket.count = entry.count
      bucket.chars = entry.chars
      bucket.tokens = entry.tokens
      bucket.durationMs = entry.durationMs
    }
    const reclassifyText = (textBucket, entry) => {
      if (!textBucket || !entry) return
      const count = Math.max(0, Number(textBucket.count) || 0)
      textBucket.count = Math.max(0, count - Math.min(count, Number(entry.count) || 0))
      textBucket.chars = Math.max(0, (Number(textBucket.chars) || 0) - (Number(entry.chars) || 0))
      textBucket.tokens = Math.max(0, (Number(textBucket.tokens) || 0) - (Number(entry.tokens) || 0))
    }
    const fillHours = (target, source) => {
      if (!Array.isArray(target) || !Array.isArray(source) || target.length !== source.length) return
      if (target.some((value) => Number(value) > 0)) return
      if (!source.some((value) => Number(value) > 0)) return
      for (let index = 0; index < target.length; index += 1) target[index] = source[index]
    }
    const fillDay = (day) => {
      if (!day || typeof day.date !== 'string') return
      const entry = voiceDays.get(day.date)
      const voice = day.byType?.voice
      if (!voice || !entry) return
      if (Number(voice.count) > 0) return
      fillBucket(voice, entry)
      if (Number(voice.count) > 0) reclassifyText(day.byType?.text, entry)
    }
    fillDay(payload.today)
    const fillPeriod = (summary, entry) => {
      const voice = summary?.byType?.voice
      if (!voice || !entry) return
      if (Number(voice.count) > 0) return
      fillBucket(voice, entry)
      if (Number(voice.count) > 0) reclassifyText(summary.byType?.text, entry)
    }
    fillPeriod(payload.week, voiceSummary.week)
    fillPeriod(payload.month, voiceSummary.month)
    for (const day of payload.trend?.week ?? []) fillDay(day)
    for (const day of payload.trend?.month ?? []) fillDay(day)
    const reclassifyHours = (textHours, voiceHours) => {
      if (!Array.isArray(textHours) || !Array.isArray(voiceHours)) return
      for (let hour = 0; hour < textHours.length && hour < voiceHours.length; hour += 1) {
        textHours[hour] = Math.max(0, (Number(textHours[hour]) || 0) - (Number(voiceHours[hour]) || 0))
      }
    }
    const fillHourly = (bucket, source) => {
      if (!bucket || !bucket.voice || !Array.isArray(bucket.voice)) return
      const before = bucket.voice.some((value) => Number(value) > 0)
      fillHours(bucket.voice, source)
      if (!before && bucket.voice.some((value) => Number(value) > 0)) reclassifyHours(bucket.text, source)
    }
    fillHourly(payload.hourly?.today, voiceSummary.hourly?.today)
    fillHourly(payload.hourly?.week, voiceSummary.hourly?.week)
    fillHourly(payload.hourly?.month, voiceSummary.hourly?.month)
    fillHourly(payload.today?.hourlyByType, voiceSummary.hourly?.today)
    return payload
  }

  async function attachSummary(payload, now = Date.now()) {
    const voiceSummary = await summary(now)
    payload.voiceInputs = voiceSummary
    mergeVoiceStats(payload, voiceSummary)
    return payload
  }

  return { file, timeZone: resolveTimeZone(timeZone), snapshot, record, summary, attachSummary, mergeVoiceStats }
}
