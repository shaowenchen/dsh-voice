/**
 * dsh-voice — pure aggregation core.
 *
 * Folds read-only DSH session logs into *metadata only* about the user's
 * inputs: per-day counts, character counts, rough token estimates, input type
 * (text / voice / other), voice duration and transcript size, active sessions,
 * active duration, hourly distribution and workspace/model buckets.
 *
 * Input text never enters a stored or returned record. It is measured while
 * streaming and immediately dropped. The same module powers the Host plugin,
 * the CLI and the test suite.
 *
 * @module dsh-voice/core
 */

import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createZstdDecompress } from 'node:zlib'

/** Input modalities tracked by the plugin. `other` is reserved for future ones. */
export const INPUT_TYPES = Object.freeze(['text', 'voice', 'other'])

/** Rough token estimate: CJK code points / 1.5 + other code points / 4, rounded up. */
export const DEFAULT_ESTIMATE = Object.freeze({
  cjkCharsPerToken: 1.5,
  otherCharsPerToken: 4,
})

/** Number of days in the long trend window (including today). */
export const MONTH_DAYS = 30
/** Number of days in the short trend window (including today). */
export const WEEK_DAYS = 7

const HOURS = 24
const DAY_MS = 86_400_000
const GENERATION_RE = /^session(?:\.v(\d+))?\.jsonl(\.zstd)?$/
const SESSION_ID_RE = /(session-[0-9a-z-]+)/i
const CJK_CHAR_RE = /[\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af\uff00-\uffef]/u
const AUDIO_PART_TYPES = new Set([
  'audio', 'voice', 'input_audio', 'voice_message', 'audio_message', 'voice-message', 'audio-message',
])
const SKIP_DIRS = new Set(['media', 'attachments'])

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function pad2(value) {
  return String(value).padStart(2, '0')
}

/** Normalize the two token-estimate ratios, falling back to defaults. */
export function normalizeEstimate(estimate) {
  const cjk = finiteNumber(estimate?.cjkCharsPerToken)
  const other = finiteNumber(estimate?.otherCharsPerToken)
  return {
    cjkCharsPerToken: cjk && cjk > 0 ? cjk : DEFAULT_ESTIMATE.cjkCharsPerToken,
    otherCharsPerToken: other && other > 0 ? other : DEFAULT_ESTIMATE.otherCharsPerToken,
  }
}

/** Accept an IANA time zone, or fall back to the Host system zone. */
export function resolveTimeZone(timeZone) {
  if (typeof timeZone === 'string' && timeZone.trim()) {
    const candidate = timeZone.trim()
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(0)
      return candidate
    } catch {
      /* invalid IANA zone: use the system zone */
    }
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/**
 * Build day/hour helpers for one time zone. Day keys are `YYYY-MM-DD` in that
 * zone; hours are 0–23.
 * @param {string} [timeZone]
 */
export function createClock(timeZone) {
  const tz = resolveTimeZone(timeZone)
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  })
  function locate(ms) {
    const parts = formatter.formatToParts(new Date(ms))
    let year = ''
    let month = ''
    let day = ''
    let hour = ''
    for (const part of parts) {
      if (part.type === 'year') year = part.value
      else if (part.type === 'month') month = part.value
      else if (part.type === 'day') day = part.value
      else if (part.type === 'hour') hour = part.value
    }
    return { year: Number(year), month: Number(month), day: Number(day), hour: Number(hour) }
  }
  return {
    timeZone: tz,
    locate,
    dayKey(ms) {
      const { year, month, day } = locate(ms)
      return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
    },
    hourOf(ms) {
      const { hour } = locate(ms)
      return ((hour % 24) + 24) % 24
    },
  }
}

/** The last `count` local calendar dates ending at `todayKey`, oldest first. */
export function recentDayKeys(todayKey, count) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayKey)
  if (!match) throw new Error(`invalid day key: ${todayKey}`)
  const end = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const keys = []
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(end - index * DAY_MS)
    keys.push(`${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`)
  }
  return keys
}

/** Extract readable text from a message content field (string or part array). */
export function textOfContent(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    let output = ''
    for (const part of content) {
      if (typeof part === 'string') output += part
      else if (isRecord(part) && typeof part.text === 'string') output += part.text
    }
    return output
  }
  if (isRecord(content) && typeof content.text === 'string') return content.text
  return ''
}

/**
 * Measure one input string in Unicode code points. Whitespace counts; the
 * token estimate is a documented heuristic, not a tokenizer.
 * @param {string} text
 * @param {{cjkCharsPerToken?: number, otherCharsPerToken?: number}} [estimate]
 */
export function measureText(text, estimate) {
  const value = typeof text === 'string' ? text : ''
  const ratios = normalizeEstimate(estimate)
  let chars = 0
  let cjk = 0
  for (const char of value) {
    chars += 1
    if (CJK_CHAR_RE.test(char)) cjk += 1
  }
  const tokens = chars === 0
    ? 0
    : Math.ceil(cjk / ratios.cjkCharsPerToken + (chars - cjk) / ratios.otherCharsPerToken)
  return { chars, cjk, tokens }
}

/** Input-analysis topics derived from local keyword heuristics (never stored text). */
export const ANALYSIS_TOPICS = Object.freeze([
  'debug', 'review', 'translate', 'plan', 'research', 'ops', 'explain', 'implement', 'summarize', 'polish', 'other',
])
/** Structural features counted per input (a message may have several). */
export const ANALYSIS_FEATURES = Object.freeze(['question', 'code', 'link', 'file', 'command'])
/** Detected script/language mix. */
export const ANALYSIS_LANGUAGES = Object.freeze(['cjk', 'latin', 'mixed', 'none'])
/** Input length buckets in Unicode code points. */
export const ANALYSIS_LENGTHS = Object.freeze(['short', 'medium', 'long'])

const TOPIC_RULES = [
  ['debug', /(报错|错误|异常|失败|崩溃|不生效|排查|修复|问题|bug|error|exception|fail(?:ed|ure)?|traceback|crash|debug|fix|issue)/i],
  ['review', /(review|审查|评审|检查|优化|改进|建议|audit|inspect|improve|optimize)/i],
  ['translate', /(翻译|translate)/i],
  ['plan', /(计划|方案|规划|设计|路线|步骤|plan|design|roadmap|strategy|proposal)/i],
  ['research', /(调研|搜索|查一下|查找|对比|比较|研究|调查|research|search|compare|investigate)/i],
  ['ops', /(部署|发布|服务器|容器|日志|监控|告警|备份|k8s|kubernetes|docker|nginx|systemd|deploy|release|server|container|log|monitor|alert|incident|ops)/i],
  ['explain', /(解释|为什么|为何|原理|区别|怎么|如何|是什么|explain|why|how|what|difference|understand)/i],
  ['implement', /(实现|新增|添加|写一|写个|编写|生成|开发|重构|改造|implement|add|create|build|write|refactor|generate)/i],
  ['summarize', /(总结|概括|提炼|摘要|summarize|summary|tl;dr)/i],
  ['polish', /(润色|改写|措辞|polish|rewrite)/i],
]

function emptyAnalysis() {
  const topics = {}
  for (const topic of ANALYSIS_TOPICS) topics[topic] = 0
  const features = {}
  for (const feature of ANALYSIS_FEATURES) features[feature] = 0
  const languages = {}
  for (const language of ANALYSIS_LANGUAGES) languages[language] = 0
  const lengths = {}
  for (const length of ANALYSIS_LENGTHS) lengths[length] = 0
  return { topics, features, languages, lengths, maxChars: 0 }
}

function normalizeAnalysis(source) {
  const target = emptyAnalysis()
  if (!isRecord(source)) return target
  for (const topic of ANALYSIS_TOPICS) target.topics[topic] = Math.max(0, Math.floor(finiteNumber(source.topics?.[topic]) ?? 0))
  for (const feature of ANALYSIS_FEATURES) target.features[feature] = Math.max(0, Math.floor(finiteNumber(source.features?.[feature]) ?? 0))
  for (const language of ANALYSIS_LANGUAGES) target.languages[language] = Math.max(0, Math.floor(finiteNumber(source.languages?.[language]) ?? 0))
  for (const length of ANALYSIS_LENGTHS) target.lengths[length] = Math.max(0, Math.floor(finiteNumber(source.lengths?.[length]) ?? 0))
  target.maxChars = Math.max(0, Math.floor(finiteNumber(source.maxChars) ?? 0))
  return target
}

function addAnalysisInto(target, source) {
  const normalized = normalizeAnalysis(source)
  for (const topic of ANALYSIS_TOPICS) target.topics[topic] += normalized.topics[topic]
  for (const feature of ANALYSIS_FEATURES) target.features[feature] += normalized.features[feature]
  for (const language of ANALYSIS_LANGUAGES) target.languages[language] += normalized.languages[language]
  for (const length of ANALYSIS_LENGTHS) target.lengths[length] += normalized.lengths[length]
  target.maxChars = Math.max(target.maxChars, normalized.maxChars)
}

/**
 * Analyze one input string into aggregate-friendly buckets without retention.
 * Topic selection is a local keyword heuristic (CJK + English); it is not a
 * semantic classifier and never leaves the Host.
 * @param {string} text
 */
export function analyzeInputText(text) {
  const value = typeof text === 'string' ? text : ''
  const trimmed = value.trim()
  let cjk = 0
  let latin = 0
  let chars = 0
  for (const char of value) {
    chars += 1
    if (CJK_CHAR_RE.test(char)) cjk += 1
    else if (/[A-Za-z]/.test(char)) latin += 1
  }
  const language = cjk > 0 && latin > 0 ? 'mixed'
    : cjk > 0 ? 'cjk'
      : latin > 0 ? 'latin'
        : 'none'
  const length = chars < 80 ? 'short' : chars < 400 ? 'medium' : 'long'
  let topic = 'other'
  if (trimmed) {
    for (const [name, rule] of TOPIC_RULES) {
      if (rule.test(trimmed)) { topic = name; break }
    }
  }
  const features = []
  if (/[?？]/.test(trimmed)
    || /^(为什么|为何|怎么|如何|能否|可以|是否|有没有|what|why|how|can|could|should|is|are|do|does|did|would)\b/i.test(trimmed)) {
    features.push('question')
  }
  if (/```|`[^`\n]+`/.test(trimmed)) features.push('code')
  if (/https?:\/\/\S+/i.test(trimmed)) features.push('link')
  if (/(?:^|[\s(])(?:~\/|\.{1,2}\/|\/)[\w./-]+|[\w-]+\.(?:ts|tsx|js|jsx|json|md|py|go|rs|java|css|html|yml|yaml|sh)\b/i.test(trimmed)) features.push('file')
  if (/^\/[A-Za-z][\w-]*/.test(trimmed)) features.push('command')
  return { topic, language, length, features, chars }
}

/**
 * Whether a session header belongs to a top-level human session. Delegated
 * subagent and side sessions are excluded: their prompts can be recorded as
 * source.kind "user" but are not the user's own input.
 * @param {any} header session header line.
 */
export function isHumanSessionHeader(header) {
  if (!isRecord(header)) return false
  const origin = typeof header.origin === 'string' ? header.origin.toLowerCase() : ''
  if (origin === 'subagent' || origin === 'side') return false
  const depth = finiteNumber(header.delegationDepth)
  if (depth !== null && depth > 0) return false
  return true
}

function partType(part) {
  return isRecord(part) && typeof part.type === 'string' ? part.type.toLowerCase() : ''
}

function isAudioMedia(value) {
  if (typeof value !== 'string') return false
  const lowered = value.toLowerCase()
  return lowered.startsWith('audio/') || lowered.startsWith('voice/')
}

function isAudioObject(value) {
  if (!isRecord(value)) return false
  const type = typeof value.type === 'string' ? value.type.toLowerCase() : ''
  if (AUDIO_PART_TYPES.has(type)) return true
  if (isAudioMedia(value.mediaType) || isAudioMedia(value.mimeType)) return true
  return false
}

function isAudioPart(part) {
  if (typeof part === 'string') return false
  if (!isRecord(part)) return false
  const type = partType(part)
  if (AUDIO_PART_TYPES.has(type)) return true
  if (type === 'input' && isAudioObject(part.audio)) return true
  if (isAudioMedia(part.mediaType) || isAudioMedia(part.mimeType)) return true
  if (part.audio != null && part.audio !== false) return true
  if (isAudioObject(part.audio) || isAudioObject(part.voice)) return true
  for (const candidate of [part.attachment, part.media, part.file]) {
    if (isAudioObject(candidate)) return true
    if (isRecord(candidate) && (isAudioMedia(candidate.mediaType) || isAudioMedia(candidate.mimeType))) return true
  }
  return false
}

function isAudioAttachment(attachment) {
  if (!isRecord(attachment)) return false
  if (isAudioObject(attachment)) return true
  if (isAudioMedia(attachment.mediaType) || isAudioMedia(attachment.mimeType)) return true
  return typeof attachment.transcript === 'string'
}

function isTextPart(part) {
  if (typeof part === 'string') return true
  if (!isRecord(part)) return false
  const type = partType(part)
  if (type === 'text') return true
  if (type === '') return typeof part.text === 'string'
  return false
}

function isOtherPart(part) {
  if (typeof part === 'string') return false
  if (!isRecord(part)) return false
  if (isTextPart(part) || isAudioPart(part)) return false
  const type = partType(part)
  if (type) return true
  return part.attachment != null || part.image != null || part.image_url != null
}

function contentParts(content) {
  if (typeof content === 'string') return [{ type: 'text', text: content }]
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? { type: 'text', text: part } : part)).filter(isRecord)
  }
  if (isRecord(content)) return [content]
  return []
}

function textFromParts(parts) {
  let output = ''
  for (const part of parts) {
    if (!isTextPart(part)) continue
    if (typeof part === 'string') output += part
    else if (typeof part.text === 'string') output += part.text
  }
  return output
}

function attachmentsOf(data) {
  const result = []
  const seen = new Set()
  const add = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) add(item)
      return
    }
    if (!isRecord(value)) return
    const id = nonEmptyString(value.attachmentId) ?? nonEmptyString(value.id)
    if (id) {
      if (seen.has(id)) return
      seen.add(id)
    }
    result.push(value)
  }
  add(data.attachments)
  add(data.attachment)
  return result
}

function transcriptCandidate(value) {
  if (typeof value === 'string') return value
  if (isRecord(value)) {
    for (const key of ['transcript', 'transcription', 'text', 'content']) {
      if (typeof value[key] === 'string') return value[key]
    }
  }
  return null
}

function extractTranscriptFromObject(value) {
  if (!isRecord(value)) return null
  for (const key of ['transcript', 'transcription', 'transcriptText', 'audioTranscript', 'voiceTranscript']) {
    const found = transcriptCandidate(value[key])
    if (found) return found
  }
  return null
}

function eventTranscript(data) {
  const direct = extractTranscriptFromObject(data)
  if (direct) return direct
  for (const key of ['audio', 'voice']) {
    const nested = extractTranscriptFromObject(data[key])
    if (nested) return nested
  }
  const message = isRecord(data.message) ? data.message : null
  if (message) {
    const nested = extractTranscriptFromObject(message)
    if (nested) return nested
  }
  return null
}

function partTranscript(part) {
  for (const key of ['transcript', 'transcription', 'transcriptText', 'text']) {
    const found = transcriptCandidate(part[key])
    if (found) return found
  }
  for (const nested of [part.audio, part.voice, part.attachment]) {
    if (!isRecord(nested)) continue
    const found = extractTranscriptFromObject(nested)
    if (found) return found
  }
  return null
}

function eventInputType(event) {
  const data = isRecord(event.data) ? event.data : {}
  const candidates = [
    data.inputType,
    data.inputKind,
    data.modality,
    data.contentType,
    data.kind,
    data.source?.inputType,
    data.source?.modality,
    data.message?.inputType,
    data.message?.modality,
  ]
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue
    const lowered = candidate.toLowerCase()
    if (/voice|audio|speech/.test(lowered)) return 'voice'
    if (/text|typed|keyboard/.test(lowered)) return 'text'
    if (/image|video|file|document|other/.test(lowered)) return 'other'
  }
  return null
}

function isAudioEventType(type) {
  if (typeof type !== 'string') return false
  if (/^(?:user\/|session\/)?(?:voice|audio)(?:[-/](?:message|input|prompt))?$/i.test(type)) return true
  if (/^(?:voice|audio)[-_](?:message|input|prompt)$/i.test(type)) return true
  return false
}

function isInputEvent(event) {
  const type = typeof event.type === 'string' ? event.type : ''
  if (type === 'user/message' || type === 'session/prompt' || type === 'user/input') return true
  return isAudioEventType(type)
}

function durationOf(value) {
  if (!isRecord(value)) return null
  const ms = finiteNumber(value.durationMs)
  if (ms !== null) return Math.max(0, ms)
  const seconds = finiteNumber(value.durationSeconds)
  if (seconds !== null) return Math.max(0, seconds * 1000)
  const duration = finiteNumber(value.duration)
  // DSH time fields are milliseconds; a future seconds-bearing field should use
  // `durationSeconds`. Plain `duration` is therefore treated as milliseconds.
  if (duration !== null) return Math.max(0, duration)
  return null
}

function durationOfAudio(value) {
  if (Array.isArray(value)) {
    let sum = 0
    let found = false
    for (const item of value) {
      const duration = durationOfAudio(item)
      if (duration !== null) {
        sum += duration
        found = true
      }
    }
    return found ? sum : null
  }
  if (!isRecord(value)) return null
  const direct = durationOf(value)
  if (direct !== null) return direct
  for (const key of ['audio', 'voice', 'attachment']) {
    const nested = durationOfAudio(value[key])
    if (nested !== null) return nested
  }
  return null
}

function resolveVoiceDuration(data, parts) {
  // 1. Event-level explicit duration.
  const direct = durationOf(data)
  if (direct !== null) return direct
  // 2. Event-level audio/voice payload.
  for (const key of ['audio', 'voice']) {
    const nested = durationOfAudio(data[key])
    if (nested !== null) return nested
  }
  // 3. Audio content parts (sum when a message carries several clips).
  let partSum = 0
  let partFound = false
  for (const part of parts) {
    if (!isAudioPart(part)) continue
    const duration = durationOf(part)
      ?? durationOf(part.audio)
      ?? durationOf(part.voice)
      ?? durationOf(part.attachment)
    if (duration !== null) {
      partSum += duration
      partFound = true
    }
  }
  if (partFound) return partSum
  // 4. Audio attachments not already represented by content parts.
  let attachmentSum = 0
  let attachmentFound = false
  for (const attachment of attachmentsOf(data)) {
    if (!isAudioAttachment(attachment)) continue
    const duration = durationOf(attachment)
    if (duration !== null) {
      attachmentSum += duration
      attachmentFound = true
    }
  }
  if (attachmentFound) return attachmentSum
  return 0
}

function extractText(data, parts) {
  const fromParts = textFromParts(parts)
  if (fromParts) return fromParts
  if (typeof data.content === 'string') return data.content
  if (typeof data.text === 'string') return data.text
  if (typeof data.prompt === 'string') return data.prompt
  if (isRecord(data.message) && typeof data.message.content === 'string') return data.message.content
  return ''
}

function extractVoiceTranscript(data, parts) {
  const top = eventTranscript(data)
  if (top) return top
  const fromAudioParts = []
  for (const part of parts) {
    if (!isAudioPart(part)) continue
    const transcript = partTranscript(part)
    if (transcript) fromAudioParts.push(transcript)
  }
  if (fromAudioParts.length > 0) return fromAudioParts.join('\n')
  const fromAttachments = []
  for (const attachment of attachmentsOf(data)) {
    if (!isAudioAttachment(attachment)) continue
    const transcript = transcriptCandidate(attachment.transcript)
      ?? transcriptCandidate(attachment.transcription)
      ?? extractTranscriptFromObject(attachment.audio)
      ?? extractTranscriptFromObject(attachment.voice)
    if (transcript) fromAttachments.push(transcript)
  }
  if (fromAttachments.length > 0) return fromAttachments.join('\n')
  return textFromParts(parts)
}

/**
 * Classify one durable session event as user input metadata.
 *
 * Returns `null` for non-input events and for input-bearing messages whose
 * `source.kind` is not `user` (agent instructions, runtime context, etc.).
 * Audio material always wins: a message carrying an audio part/attachment or
 * a voice/audio event type is `voice`. Its text is the transcript (or fallback
 * text parts). The returned text is measured by the caller and never stored.
 *
 * @param {any} event durable session event `{ type, seq, time, data }`.
 * @returns {{type: 'text'|'voice'|'other', text: string, durationMs: number}|null}
 */
export function classifyUserInput(event) {
  if (!isRecord(event) || !isInputEvent(event)) return null
  const data = isRecord(event.data) ? event.data : {}
  const sourceKind = isRecord(data.source) ? data.source.kind : undefined
  if (event.type === 'user/message') {
    if (sourceKind !== 'user') return null
  } else if (sourceKind !== undefined && sourceKind !== null && sourceKind !== 'user') {
    return null
  }

  const content = data.content ?? data.text ?? data.prompt ?? data.message?.content
  const parts = contentParts(content)
  const text = extractText(data, parts)
  const audioInContent = parts.some(isAudioPart)
    || attachmentsOf(data).some(isAudioAttachment)
    || (data.audio != null && data.audio !== false)
    || (data.voice != null && data.voice !== false)
  const eventSuggestsVoice = isAudioEventType(event.type)
  const explicit = eventInputType(event)

  let type
  if (audioInContent || eventSuggestsVoice) type = 'voice'
  else if (explicit === 'voice') type = 'voice'
  else if (explicit === 'text') type = 'text'
  else if (explicit === 'other') type = 'other'
  else if (text) type = 'text'
  else if (parts.some(isOtherPart)) type = 'other'
  else type = 'other'

  if (type === 'voice') {
    return {
      type,
      text: extractVoiceTranscript(data, parts),
      durationMs: resolveVoiceDuration(data, parts),
    }
  }
  return { type, text: type === 'text' || type === 'other' ? text : '', durationMs: 0 }
}

/** Model hint from the durable events that record which model served a turn. */
export function modelFromEvent(event) {
  if (!isRecord(event)) return null
  const data = isRecord(event.data) ? event.data : {}
  if (event.type === 'request/header') {
    const header = isRecord(data.header) ? data.header : data
    const config = isRecord(header.config) ? header.config : header
    if (typeof config.provider === 'string' && config.provider
      && typeof config.model === 'string' && config.model) {
      return { provider: config.provider, model: config.model }
    }
  }
  if (event.type === 'model/selection') {
    if (typeof data.provider === 'string' && data.provider
      && typeof data.model === 'string' && data.model) {
      return { provider: data.provider, model: data.model }
    }
  }
  if (event.type === 'assistant/message') {
    const message = isRecord(data.message) ? data.message : {}
    const source = isRecord(message.source) ? message.source : null
    if (source && typeof source.provider === 'string' && source.provider
      && typeof source.model === 'string' && source.model) {
      return { provider: source.provider, model: source.model }
    }
  }
  return null
}

function modelKey(provider, model) {
  return `${provider}\u0000${model}`
}

function emptyTypeBucket() {
  return {
    count: 0,
    chars: 0,
    tokens: 0,
    durationMs: 0,
    hourly: new Array(HOURS).fill(0),
  }
}

function emptyByType() {
  const byType = {}
  for (const type of INPUT_TYPES) byType[type] = emptyTypeBucket()
  return byType
}

function emptyDay() {
  return {
    count: 0,
    chars: 0,
    tokens: 0,
    durationMs: 0,
    hourly: new Array(HOURS).fill(0),
    byType: emptyByType(),
    models: {},
    firstEventAt: null,
    lastEventAt: null,
    firstInputAt: null,
    lastInputAt: null,
    analysis: emptyAnalysis(),
  }
}

function addModel(day, hint, chars, tokens) {
  const key = modelKey(hint.provider, hint.model)
  let entry = day.models[key]
  if (!entry) {
    entry = day.models[key] = {
      provider: hint.provider,
      model: hint.model,
      count: 0,
      chars: 0,
      tokens: 0,
    }
  }
  entry.count += 1
  entry.chars += chars
  entry.tokens += tokens
}

/**
 * Create a streaming fold for one session log. `push(event)` consumes durable
 * events in order; `finish()` returns a metadata-only contribution that can be
 * cached and merged. Non-human sessions fold to an empty contribution.
 *
 * @param {any} header session header line.
 * @param {{timeZone?: string, estimate?: {cjkCharsPerToken?: number, otherCharsPerToken?: number}}} [options]
 */
export function createSessionFolder(header, options = {}) {
  const estimate = normalizeEstimate(options.estimate)
  const clock = createClock(options.timeZone)
  const humanSession = isHumanSessionHeader(header)
  const sessionId = typeof header?.id === 'string' ? header.id : ''
  const cwd = typeof header?.cwd === 'string' && header.cwd ? header.cwd : null
  const origin = typeof header?.origin === 'string' ? header.origin : null
  const createdAt = finiteNumber(header?.createdAt)
  const days = Object.create(null)
  const activity = Object.create(null)
  /** Inputs seen before the first model hint; attributed to the first hint that follows. */
  const pendingModel = []
  let modelHint = null

  function ensureDay(dayKey) {
    let day = days[dayKey]
    if (!day) day = days[dayKey] = { ...emptyDay(), dayKey }
    return day
  }

  function ensureActivity(dayKey, time) {
    let entry = activity[dayKey]
    if (!entry) entry = activity[dayKey] = { first: time, last: time }
    if (time < entry.first) entry.first = time
    if (time > entry.last) entry.last = time
  }

  function resolveModel(hint) {
    modelHint = hint
    while (pendingModel.length > 0) {
      const pending = pendingModel.shift()
      const day = days[pending.dayKey]
      if (day) addModel(day, hint, pending.chars, pending.tokens)
    }
  }

  function push(event) {
    if (!humanSession || !isRecord(event)) return
    const time = finiteNumber(event.time)
    if (time !== null) ensureActivity(clock.dayKey(time), time)

    const hint = modelFromEvent(event)
    if (hint) resolveModel(hint)

    const input = classifyUserInput(event)
    if (!input) return
    const inputTime = time ?? createdAt
    if (inputTime === null) return
    const dayKey = clock.dayKey(inputTime)
    const day = ensureDay(dayKey)
    const measured = measureText(input.text, estimate)
    const hour = clock.hourOf(inputTime)
    day.count += 1
    day.chars += measured.chars
    day.tokens += measured.tokens
    day.durationMs += input.durationMs
    day.hourly[hour] += 1
    const typed = day.byType[input.type] ?? (day.byType[input.type] = emptyTypeBucket())
    typed.count += 1
    typed.chars += measured.chars
    typed.tokens += measured.tokens
    typed.durationMs += input.durationMs
    typed.hourly[hour] += 1
    if (day.firstInputAt === null || inputTime < day.firstInputAt) day.firstInputAt = inputTime
    if (day.lastInputAt === null || inputTime > day.lastInputAt) day.lastInputAt = inputTime
    const analysis = analyzeInputText(input.text)
    day.analysis.topics[analysis.topic] += 1
    day.analysis.languages[analysis.language] += 1
    day.analysis.lengths[analysis.length] += 1
    for (const feature of analysis.features) day.analysis.features[feature] += 1
    day.analysis.maxChars = Math.max(day.analysis.maxChars, analysis.chars)

    if (modelHint) addModel(day, modelHint, measured.chars, measured.tokens)
    else pendingModel.push({ dayKey, chars: measured.chars, tokens: measured.tokens })
  }

  function finish() {
    if (!humanSession) {
      return { sessionId, cwd, origin, humanSession: false, days: {} }
    }
    if (pendingModel.length > 0) {
      resolveModel(modelHint ?? { provider: 'unknown', model: 'unknown' })
    }
    for (const dayKey of Object.keys(days)) {
      const day = days[dayKey]
      const span = activity[dayKey]
      day.firstEventAt = span ? span.first : day.firstInputAt
      day.lastEventAt = span ? span.last : day.lastInputAt
    }
    return { sessionId, cwd, origin, humanSession: true, days }
  }

  return { push, finish, get humanSession() { return humanSession } }
}

/**
 * Read one stored session log and fold only its user-input metadata. Supports
 * canonical `.jsonl` and compressed `.jsonl.zstd` logs. Non-human sessions are
 * detected from the header and skipped without reading the rest of the file.
 *
 * @param {string} filePath absolute path.
 * @param {{timeZone?: string, estimate?: object, signal?: AbortSignal}} [options]
 */
export async function readSessionFileInputs(filePath, options = {}) {
  const stream = createReadStream(filePath, options.signal ? { signal: options.signal } : undefined)
  const input = filePath.endsWith('.zstd') ? stream.pipe(createZstdDecompress()) : stream
  const lines = createInterface({ input, crlfDelay: Infinity })
  let header = null
  let folder = null
  let sawFirst = false
  try {
    for await (const line of lines) {
      if (!line) continue
      let parsed
      try {
        parsed = JSON.parse(line)
      } catch {
        continue
      }
      if (!sawFirst) {
        sawFirst = true
        if (isRecord(parsed) && parsed.type === 'session') {
          header = parsed
          if (!isHumanSessionHeader(header)) return createSessionFolder(header, options).finish()
          folder = createSessionFolder(header, options)
          continue
        }
      }
      if (!folder) {
        // Tolerate a legacy log without a session header: synthesize one.
        const fallbackId = SESSION_ID_RE.exec(filePath)?.[1] ?? ''
        header = { id: fallbackId, cwd: null, createdAt: null }
        folder = createSessionFolder(header, options)
      }
      folder.push(parsed)
    }
  } finally {
    lines.close()
    stream.destroy()
  }
  if (!folder) return createSessionFolder(header, options).finish()
  return folder.finish()
}

function pickGenerationFile(dir, entries) {
  let best = null
  let bestVersion = -1
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const match = GENERATION_RE.exec(entry.name)
    if (!match) continue
    const version = match[1] === undefined ? 0 : Number(match[1])
    if (version > bestVersion) {
      bestVersion = version
      best = join(dir, entry.name)
    }
  }
  return best
}

async function discoverSessionLogs(root) {
  const logs = []
  const stack = [{ dir: root, depth: 0 }]
  while (stack.length > 0) {
    const { dir, depth } = stack.pop()
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    const file = pickGenerationFile(dir, entries)
    if (file) logs.push(file)
    if (depth >= 6) continue
    for (const entry of entries) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue
      stack.push({ dir: join(dir, entry.name), depth: depth + 1 })
    }
  }
  logs.sort()
  return logs
}

async function mapPool(items, limit, worker) {
  const results = []
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next
      next += 1
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}

/** Empty merge accumulator for one scan. */
export function createAggregate() {
  return { days: new Map() }
}

function ensureAggregateDay(aggregate, dayKey) {
  let day = aggregate.days.get(dayKey)
  if (!day) {
    day = {
      ...emptyDay(),
      sessions: new Set(),
      activeMs: 0,
      workspaces: {},
    }
    // `models` and `workspaces` hold plain JSON-like entries, unlike the
    // contribution's per-session model buckets.
    day.models = {}
    aggregate.days.set(dayKey, day)
  }
  return day
}

function addTypeInto(target, source) {
  target.count += source.count
  target.chars += source.chars
  target.tokens += source.tokens
  target.durationMs += source.durationMs
  for (let hour = 0; hour < HOURS; hour += 1) {
    target.hourly[hour] += source.hourly?.[hour] ?? 0
  }
}

/**
 * Merge one metadata-only contribution into an aggregate. Never mutates the
 * contribution, so cached entries stay reusable.
 * @param {ReturnType<typeof createAggregate>} aggregate
 * @param {any} contribution
 */
export function mergeContribution(aggregate, contribution) {
  if (!isRecord(contribution) || contribution.humanSession === false) return aggregate
  const sessionId = nonEmptyString(contribution.sessionId) ?? '(unknown)'
  const cwd = nonEmptyString(contribution.cwd) ?? '(unknown)'
  for (const [dayKey, contributionDay] of Object.entries(contribution.days ?? {})) {
    if (!isRecord(contributionDay) || !contributionDay.count) continue
    const day = ensureAggregateDay(aggregate, dayKey)
    day.count += contributionDay.count
    day.chars += contributionDay.chars
    day.tokens += contributionDay.tokens
    day.durationMs += contributionDay.durationMs ?? 0
    for (let hour = 0; hour < HOURS; hour += 1) {
      day.hourly[hour] += contributionDay.hourly?.[hour] ?? 0
    }
    for (const type of INPUT_TYPES) {
      const source = contributionDay.byType?.[type]
      if (source) addTypeInto(day.byType[type], source)
    }
    addAnalysisInto(day.analysis, contributionDay.analysis)
    for (const model of Object.values(contributionDay.models ?? {})) {
      if (!isRecord(model)) continue
      const key = modelKey(model.provider, model.model)
      let entry = day.models[key]
      if (!entry) {
        entry = day.models[key] = {
          provider: model.provider,
          model: model.model,
          count: 0,
          chars: 0,
          tokens: 0,
        }
      }
      entry.count += model.count ?? 0
      entry.chars += model.chars ?? 0
      entry.tokens += model.tokens ?? 0
    }
    let workspace = day.workspaces[cwd]
    if (!workspace) workspace = day.workspaces[cwd] = { cwd, count: 0, chars: 0, tokens: 0, sessions: new Set() }
    workspace.count += contributionDay.count
    workspace.chars += contributionDay.chars
    workspace.tokens += contributionDay.tokens
    workspace.sessions.add(sessionId)
    day.sessions.add(sessionId)
    const first = finiteNumber(contributionDay.firstEventAt)
    const last = finiteNumber(contributionDay.lastEventAt)
    if (first !== null && last !== null && last > first) day.activeMs += last - first
    const inputAt = finiteNumber(contributionDay.lastInputAt)
    if (inputAt !== null && (day.lastInputAt === null || inputAt > day.lastInputAt)) {
      day.lastInputAt = inputAt
    }
  }
  return aggregate
}

/**
 * Scan a sessions root and merge every top-level session's input metadata.
 * Unchanged files are served from `options.cache` (keyed by path, validated by
 * size and mtime); only new/changed logs are decompressed and folded.
 *
 * @param {string} root sessions root directory.
 * @param {{
 *   cache?: Map<string, {key: string, contribution: any}>,
 *   timeZone?: string,
 *   estimate?: object,
 *   signal?: AbortSignal,
 *   concurrency?: number,
 *   force?: boolean,
 *   now?: number,
 * }} [options]
 */
export async function scanSessionRoot(root, options = {}) {
  const startedAt = Date.now()
  const cache = options.cache ?? new Map()
  const concurrency = Math.max(1, Math.floor(finiteNumber(options.concurrency) ?? 2))
  const force = options.force === true
  let rootError = null
  try {
    const info = await stat(root)
    if (!info.isDirectory()) rootError = `sessions root is not a directory: ${root}`
  } catch {
    rootError = `sessions root is unavailable: ${root}`
  }
  if (rootError) {
    return {
      aggregate: createAggregate(),
      scan: {
        files: 0,
        read: 0,
        cached: 0,
        skipped: 0,
        failed: 0,
        humanSessions: 0,
        cacheSize: cache.size,
        elapsedMs: Date.now() - startedAt,
        scannedAt: Date.now(),
        errors: [],
        rootError,
      },
      generatedAt: Date.now(),
      cache,
    }
  }
  const files = await discoverSessionLogs(root)
  const present = new Set(files)
  for (const path of [...cache.keys()]) {
    if (!present.has(path)) cache.delete(path)
  }

  const entries = await Promise.all(files.map(async (filePath) => {
    try {
      const info = await stat(filePath)
      const key = `${info.size}:${info.mtimeMs}`
      const cached = cache.get(filePath)
      if (!force && cached && cached.key === key) {
        return { filePath, key, cached: true, contribution: cached.contribution }
      }
      return { filePath, key, cached: false }
    } catch (error) {
      return { filePath, error }
    }
  }))

  let read = 0
  let cachedCount = 0
  let failed = 0
  const errors = []
  const contributions = await mapPool(entries, concurrency, async (entry) => {
    if (entry.error) {
      failed += 1
      errors.push(entry.filePath)
      return null
    }
    if (entry.cached) {
      cachedCount += 1
      return entry.contribution
    }
    read += 1
    try {
      const contribution = await readSessionFileInputs(entry.filePath, {
        timeZone: options.timeZone,
        estimate: options.estimate,
        signal: options.signal,
      })
      cache.set(entry.filePath, { key: entry.key, contribution })
      return contribution
    } catch (error) {
      failed += 1
      errors.push(entry.filePath)
      const fallback = cache.get(entry.filePath)
      return fallback ? fallback.contribution : null
    }
  })

  const aggregate = createAggregate()
  let humanSessions = 0
  let skippedSessions = 0
  for (const contribution of contributions) {
    if (!contribution) continue
    if (contribution.humanSession === false) {
      skippedSessions += 1
      continue
    }
    humanSessions += 1
    mergeContribution(aggregate, contribution)
  }

  return {
    aggregate,
    scan: {
      files: files.length,
      read,
      cached: cachedCount,
      skipped: skippedSessions,
      failed,
      humanSessions,
      cacheSize: cache.size,
      elapsedMs: Date.now() - startedAt,
      scannedAt: Date.now(),
      errors: errors.slice(0, 8),
      rootError: null,
    },
    generatedAt: Date.now(),
    cache,
  }
}

function zeroTypeSummary() {
  return {
    text: { count: 0, chars: 0, tokens: 0, durationMs: 0 },
    voice: { count: 0, chars: 0, tokens: 0, durationMs: 0 },
    other: { count: 0, chars: 0, tokens: 0, durationMs: 0 },
  }
}

export function summarizeType(day, type) {
  const source = day?.byType?.[type]
  if (!source) return { count: 0, chars: 0, tokens: 0, durationMs: 0 }
  return {
    count: source.count,
    chars: source.chars,
    tokens: source.tokens,
    durationMs: source.durationMs,
  }
}

function summarizeAnalysis(day) {
  return normalizeAnalysis(day?.analysis)
}

function summarizeKeys(dayMap, keys) {
  const summary = {
    days: keys.length,
    count: 0,
    chars: 0,
    tokens: 0,
    durationMs: 0,
    activeSessions: 0,
    activeDays: 0,
    activeMs: 0,
    byType: zeroTypeSummary(),
    analysis: emptyAnalysis(),
  }
  const sessions = new Set()
  for (const key of keys) {
    const day = dayMap.get(key)
    if (!day) continue
    summary.count += day.count
    summary.chars += day.chars
    summary.tokens += day.tokens
    summary.durationMs += day.durationMs
    summary.activeMs += day.activeMs
    if (day.count > 0) summary.activeDays += 1
    for (const id of day.sessions) sessions.add(id)
    for (const type of INPUT_TYPES) {
      const target = summary.byType[type]
      const source = day.byType[type]
      target.count += source.count
      target.chars += source.chars
      target.tokens += source.tokens
      target.durationMs += source.durationMs
    }
    addAnalysisInto(summary.analysis, day.analysis)
  }
  summary.activeSessions = sessions.size
  return summary
}

function hourlyKeys(dayMap, keys) {
  const result = { all: new Array(HOURS).fill(0) }
  for (const type of INPUT_TYPES) result[type] = new Array(HOURS).fill(0)
  for (const key of keys) {
    const day = dayMap.get(key)
    if (!day) continue
    for (let hour = 0; hour < HOURS; hour += 1) result.all[hour] += day.hourly[hour]
    for (const type of INPUT_TYPES) {
      const source = day.byType[type].hourly
      for (let hour = 0; hour < HOURS; hour += 1) result[type][hour] += source[hour]
    }
  }
  return result
}

function computeInsights(dayMap, monthKeys, todayKey) {
  let currentStreak = 0
  for (let index = monthKeys.length - 1; index >= 0; index -= 1) {
    const day = dayMap.get(monthKeys[index])
    if (!day || !day.count) break
    currentStreak += 1
  }
  let longestStreak = 0
  let running = 0
  let bestDay = null
  const weekday = Array.from({ length: 7 }, (_, index) => ({ weekday: index, count: 0, chars: 0, tokens: 0, activeDays: 0 }))
  let activeDays = 0
  let peakHour = { hour: null, count: 0 }
  const hourly = new Array(HOURS).fill(0)
  for (const key of monthKeys) {
    const day = dayMap.get(key)
    if (!day || !day.count) { running = 0; continue }
    running += 1
    if (running > longestStreak) longestStreak = running
    activeDays += 1
    if (!bestDay || day.count > bestDay.count || (day.count === bestDay.count && day.chars > bestDay.chars)) {
      bestDay = { date: key, count: day.count, chars: day.chars, tokens: day.tokens }
    }
    const [year, month, date] = key.split('-').map(Number)
    const weekdayIndex = new Date(Date.UTC(year, month - 1, date)).getUTCDay()
    const target = weekday[weekdayIndex]
    target.count += day.count
    target.chars += day.chars
    target.tokens += day.tokens
    target.activeDays += 1
    for (let hour = 0; hour < HOURS; hour += 1) hourly[hour] += day.hourly[hour] ?? 0
  }
  for (let hour = 0; hour < HOURS; hour += 1) {
    if (hourly[hour] > peakHour.count) peakHour = { hour, count: hourly[hour] }
  }
  let todayActiveHours = 0
  const today = dayMap.get(todayKey)
  if (today) for (let hour = 0; hour < HOURS; hour += 1) if ((today.hourly[hour] ?? 0) > 0) todayActiveHours += 1
  const total = monthKeys.reduce((result, key) => {
    const day = dayMap.get(key)
    if (!day) return result
    result.count += day.count
    result.chars += day.chars
    result.tokens += day.tokens
    return result
  }, { count: 0, chars: 0, tokens: 0 })
  return {
    currentStreak,
    longestStreak,
    bestDay,
    activeDays,
    averagePerActiveDay: activeDays > 0
      ? {
        count: Math.round((total.count / activeDays) * 10) / 10,
        chars: Math.round((total.chars / activeDays) * 10) / 10,
        tokens: Math.round((total.tokens / activeDays) * 10) / 10,
      }
      : { count: 0, chars: 0, tokens: 0 },
    weekday,
    peakHour,
    todayActiveHours,
    monthAveragePerDay: {
      count: Math.round((total.count / monthKeys.length) * 10) / 10,
      chars: Math.round((total.chars / monthKeys.length) * 10) / 10,
      tokens: Math.round((total.tokens / monthKeys.length) * 10) / 10,
    },
  }
}

/**
 * Project an aggregate into the JSON payload used by the panel and CLI.
 * The payload contains counts and lengths only; no input text is included.
 *
 * @param {ReturnType<typeof createAggregate>} aggregate
 * @param {{timeZone?: string, estimate?: object, now?: number, generatedAt?: number, scan?: any}} [options]
 */
export function buildStatsPayload(aggregate, options = {}) {
  const clock = createClock(options.timeZone)
  const now = finiteNumber(options.now) ?? Date.now()
  const todayKey = clock.dayKey(now)
  const monthKeys = recentDayKeys(todayKey, MONTH_DAYS)
  const weekKeys = monthKeys.slice(-WEEK_DAYS)
  const dayMap = aggregate?.days instanceof Map ? aggregate.days : new Map()

  const seriesEntry = (key) => {
    const day = dayMap.get(key)
    return {
      date: key,
      count: day?.count ?? 0,
      chars: day?.chars ?? 0,
      tokens: day?.tokens ?? 0,
      durationMs: day?.durationMs ?? 0,
      activeSessions: day?.sessions?.size ?? 0,
      activeMs: day?.activeMs ?? 0,
      byType: {
        text: summarizeType(day, 'text'),
        voice: summarizeType(day, 'voice'),
        other: summarizeType(day, 'other'),
      },
      analysis: summarizeAnalysis(day),
    }
  }
  const monthSeries = monthKeys.map(seriesEntry)
  const weekSeries = monthSeries.slice(-WEEK_DAYS)
  const todayBucket = dayMap.get(todayKey)
  const today = {
    date: todayKey,
    count: todayBucket?.count ?? 0,
    chars: todayBucket?.chars ?? 0,
    tokens: todayBucket?.tokens ?? 0,
    durationMs: todayBucket?.durationMs ?? 0,
    activeSessions: todayBucket?.sessions?.size ?? 0,
    activeMs: todayBucket?.activeMs ?? 0,
    lastInputAt: todayBucket?.lastInputAt ?? null,
    byType: {
      text: summarizeType(todayBucket, 'text'),
      voice: summarizeType(todayBucket, 'voice'),
      other: summarizeType(todayBucket, 'other'),
    },
    hourly: todayBucket ? todayBucket.hourly.slice() : new Array(HOURS).fill(0),
    hourlyByType: hourlyKeys(dayMap, [todayKey]),
    analysis: summarizeAnalysis(todayBucket),
  }

  const workspaceMap = new Map()
  const modelMap = new Map()
  for (const key of monthKeys) {
    const day = dayMap.get(key)
    if (!day) continue
    for (const workspace of Object.values(day.workspaces ?? {})) {
      let entry = workspaceMap.get(workspace.cwd)
      if (!entry) {
        entry = { cwd: workspace.cwd, count: 0, chars: 0, tokens: 0, sessions: new Set() }
        workspaceMap.set(workspace.cwd, entry)
      }
      entry.count += workspace.count
      entry.chars += workspace.chars
      entry.tokens += workspace.tokens
      for (const id of workspace.sessions) entry.sessions.add(id)
    }
    for (const model of Object.values(day.models ?? {})) {
      const key2 = modelKey(model.provider, model.model)
      let entry = modelMap.get(key2)
      if (!entry) {
        entry = { provider: model.provider, model: model.model, count: 0, chars: 0, tokens: 0 }
        modelMap.set(key2, entry)
      }
      entry.count += model.count
      entry.chars += model.chars
      entry.tokens += model.tokens
    }
  }
  const byWorkspace = [...workspaceMap.values()]
    .map((entry) => ({
      cwd: entry.cwd,
      count: entry.count,
      chars: entry.chars,
      tokens: entry.tokens,
      sessions: entry.sessions.size,
    }))
    .sort((a, b) => b.count - a.count || b.chars - a.chars || a.cwd.localeCompare(b.cwd))
  const byModel = [...modelMap.values()]
    .sort((a, b) => b.count - a.count || b.chars - a.chars
      || a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model))
  const weekSummary = summarizeKeys(dayMap, weekKeys)
  const monthSummary = summarizeKeys(dayMap, monthKeys)
  const insights = computeInsights(dayMap, monthKeys, todayKey)

  return {
    ok: true,
    generatedAt: finiteNumber(options.generatedAt) ?? now,
    timeZone: clock.timeZone,
    estimate: normalizeEstimate(options.estimate),
    privacy: { storesInputText: false },
    today,
    week: weekSummary,
    month: monthSummary,
    trend: { week: weekSeries, month: monthSeries },
    hourly: {
      today: hourlyKeys(dayMap, [todayKey]),
      week: hourlyKeys(dayMap, weekKeys),
      month: hourlyKeys(dayMap, monthKeys),
    },
    analysis: {
      today: summarizeAnalysis(todayBucket),
      week: weekSummary.analysis,
      month: monthSummary.analysis,
    },
    insights,
    byWorkspace,
    byModel,
    scan: options.scan ?? null,
    error: options.error ?? null,
  }
}

/**
 * Convenience one-shot used by tests and the CLI: scan, build the payload and
 * return both. The caller owns the cache for later incremental scans.
 */
export async function collectStats(options = {}) {
  const cache = options.cache ?? new Map()
  const scanned = await scanSessionRoot(options.sessionsRoot, {
    cache,
    timeZone: options.timeZone,
    estimate: options.estimate,
    signal: options.signal,
    concurrency: options.concurrency,
    force: options.force,
    now: options.now,
  })
  const payload = buildStatsPayload(scanned.aggregate, {
    timeZone: options.timeZone,
    estimate: options.estimate,
    now: options.now,
    generatedAt: scanned.generatedAt,
    scan: scanned.scan,
    error: scanned.scan?.rootError ?? null,
  })
  payload.refreshIntervalMs = options.refreshIntervalMs ?? 30_000
  return { payload, scan: scanned.scan, cache }
}
