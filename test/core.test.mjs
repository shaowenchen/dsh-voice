import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, unlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import {
  DEFAULT_ESTIMATE, INPUT_TYPES, analyzeInputText, buildStatsPayload, classifyUserInput, collectStats,
  createAggregate, createClock, createSessionFolder, isHumanSessionHeader, measureText,
  mergeContribution, readSessionFileInputs, recentDayKeys, scanSessionRoot, summarizeType,
} from '../lib/core.js'

const T = (day, hour, minute = 0) => Date.UTC(2026, 11, day, hour, minute, 0)

function user(seq, time, text, extra = {}) {
  return {
    type: 'user/message',
    seq,
    time,
    data: {
      content: [{ type: 'text', text }],
      source: { kind: 'user' },
      ...extra,
    },
  }
}

function voice(seq, time, transcript, durationMs, extra = {}) {
  return {
    type: 'user/message',
    seq,
    time,
    data: {
      content: [{
        type: 'audio',
        transcript,
        durationMs,
        attachment: { attachmentId: `aud-${seq}`, mediaType: 'audio/wav' },
      }],
      source: { kind: 'user' },
      ...extra,
    },
  }
}

function sampleEvents() {
  return [
    user(1, T(23, 1), 'PRIVATE_ALPHA'),
    { type: 'request/header', seq: 2, time: T(23, 1, 0) + 1000, data: { header: { config: { provider: 'p1', model: 'm1' } } } },
    user(3, T(23, 2), '机密输入'),
    { type: 'tool/call', seq: 4, time: T(23, 3), data: { turn: 1, name: 'bash' } },
    voice(5, T(23, 4), '语音abc', 5000),
    { type: 'model/selection', seq: 6, time: T(23, 5), data: { provider: 'p2', model: 'm2' } },
    user(7, T(24, 5), 'NEXT_MARKER'),
    { type: 'step/end', seq: 8, time: T(24, 5, 10), data: { turn: 2 } },
  ]
}

const SAMPLE_HEADER = { type: 'session', version: 4, id: 'session-sample', createdAt: T(23, 0), cwd: '/work/a' }
const SAMPLE_NOW = T(24, 12)

function aggregateSample() {
  const folder = createSessionFolder(SAMPLE_HEADER, { timeZone: 'UTC' })
  for (const event of sampleEvents()) folder.push(event)
  return folder.finish()
}

test('measureText counts Unicode code points and uses the documented heuristic', () => {
  assert.deepEqual(measureText(''), { chars: 0, cjk: 0, tokens: 0 })
  assert.deepEqual(measureText('你好 world'), { chars: 8, cjk: 2, tokens: 3 })
  assert.deepEqual(measureText('😀'), { chars: 1, cjk: 0, tokens: 1 })
  assert.equal(measureText('abcd').tokens, 1)
  assert.equal(measureText('abcd', { cjkCharsPerToken: 1, otherCharsPerToken: 2 }).tokens, 2)
  assert.equal(measureText('abcd', { cjkCharsPerToken: 0, otherCharsPerToken: -1 }).tokens, 1)
  assert.equal(DEFAULT_ESTIMATE.cjkCharsPerToken, 1.5)
  assert.deepEqual(INPUT_TYPES, ['text', 'voice', 'other'])
})

test('classifyUserInput keeps only human input and classifies text / voice / other', () => {
  assert.deepEqual(classifyUserInput(user(1, T(23, 1), 'hello')), { type: 'text', text: 'hello', durationMs: 0 })
  assert.equal(classifyUserInput({
    type: 'user/message', seq: 1, time: T(23, 1),
    data: { content: [{ type: 'text', text: 'x' }], source: { kind: 'agent-instructions' } },
  }), null)
  assert.equal(classifyUserInput({
    type: 'user/message', seq: 1, time: T(23, 1),
    data: { content: [{ type: 'text', text: 'x' }], source: { kind: 'time-context' } },
  }), null)
  assert.equal(classifyUserInput({
    type: 'agent/inbox/spliced', seq: 1, time: T(23, 1),
    data: { inserted: [{ content: [{ type: 'text', text: 'mirror' }], source: { kind: 'user' } }] },
  }), null, 'the inbox mirror is intentionally not double-counted')
  assert.deepEqual(classifyUserInput(voice(1, T(23, 1), '转写', 3200)), {
    type: 'voice', text: '转写', durationMs: 3200,
  })
  assert.deepEqual(classifyUserInput({
    type: 'user/message', seq: 1, time: T(23, 1),
    data: { content: [], source: { kind: 'user' }, inputType: 'voice', transcript: '显式语音' },
  }), { type: 'voice', text: '显式语音', durationMs: 0 })
  assert.deepEqual(classifyUserInput({
    type: 'voice/message', seq: 1, time: T(23, 1),
    data: { transcript: '未来语音事件', durationSeconds: 2 },
  }), { type: 'voice', text: '未来语音事件', durationMs: 2000 })
  assert.deepEqual(classifyUserInput({
    type: 'user/message', seq: 1, time: T(23, 1),
    data: {
      content: [{ type: 'image', attachment: { attachmentId: 'img-1', mediaType: 'image/png' } }],
      source: { kind: 'user' },
    },
  }), { type: 'other', text: '', durationMs: 0 })
})

test('classifyUserInput accepts audio attachments and transcript/ duration variants', () => {
  assert.deepEqual(classifyUserInput({
    type: 'user/message', seq: 1, time: T(23, 1),
    data: {
      content: [],
      source: { kind: 'user' },
      attachments: [{
        attachmentId: 'a1', mediaType: 'audio/mpeg', transcript: '附件转写', durationSeconds: 2.5,
      }],
    },
  }), { type: 'voice', text: '附件转写', durationMs: 2500 })
  assert.deepEqual(classifyUserInput({
    type: 'user/message', seq: 1, time: T(23, 1),
    data: {
      content: [{ type: 'audio', text: 'part text', durationMs: 10 }, { type: 'audio', durationMs: 20 }],
      source: { kind: 'user' },
    },
  }), { type: 'voice', text: 'part text', durationMs: 30 })
  assert.deepEqual(classifyUserInput({
    type: 'user/message', seq: 1, time: T(23, 1),
    data: { content: [{ type: 'audio' }], source: { kind: 'user' }, durationMs: 5000 },
  }), { type: 'voice', text: '', durationMs: 5000 })
  assert.deepEqual(classifyUserInput({
    type: 'user/message', seq: 1, time: T(23, 1),
    data: {
      content: [{ type: 'audio' }, { type: 'text', text: 'fallback transcript' }],
      source: { kind: 'user' },
    },
  }), { type: 'voice', text: 'fallback transcript', durationMs: 0 })
})

test('isHumanSessionHeader excludes subagent, side and delegated sessions', () => {
  assert.equal(isHumanSessionHeader({}), true)
  assert.equal(isHumanSessionHeader({ origin: 'subagent' }), false)
  assert.equal(isHumanSessionHeader({ origin: 'side' }), false)
  assert.equal(isHumanSessionHeader({ delegationDepth: 1 }), false)
  assert.equal(isHumanSessionHeader(null), false)
})

test('a subagent session folds to an empty contribution even when a prompt says kind=user', () => {
  const folder = createSessionFolder({ id: 'sub', origin: 'subagent', delegationDepth: 1 }, { timeZone: 'UTC' })
  folder.push(user(1, T(23, 1), 'delegated prompt'))
  const contribution = folder.finish()
  assert.equal(contribution.humanSession, false)
  assert.deepEqual(contribution.days, {})
})

test('createSessionFolder aggregates daily totals, types, hours, models and active spans', () => {
  const contribution = aggregateSample()
  assert.equal(contribution.sessionId, 'session-sample')
  assert.equal(contribution.cwd, '/work/a')
  assert.deepEqual(Object.keys(contribution.days).sort(), ['2026-12-23', '2026-12-24'])

  const day23 = contribution.days['2026-12-23']
  assert.equal(day23.count, 3)
  assert.equal(day23.chars, 22)
  assert.equal(day23.tokens, 10)
  assert.equal(day23.durationMs, 5000)
  assert.equal(day23.byType.text.count, 2)
  assert.equal(day23.byType.text.chars, 17)
  assert.equal(day23.byType.text.tokens, 7)
  assert.equal(day23.byType.text.durationMs, 0)
  assert.equal(day23.byType.voice.count, 1)
  assert.equal(day23.byType.voice.chars, 5)
  assert.equal(day23.byType.voice.tokens, 3)
  assert.equal(day23.byType.voice.durationMs, 5000)
  assert.equal(day23.byType.other.count, 0)
  assert.equal(day23.hourly[1], 1)
  assert.equal(day23.hourly[2], 1)
  assert.equal(day23.hourly[4], 1)
  assert.equal(day23.byType.voice.hourly[4], 1)
  assert.equal(day23.firstEventAt, T(23, 1))
  assert.equal(day23.lastEventAt, T(23, 5))
  assert.equal(day23.models['p1\u0000m1'].count, 3)
  assert.equal(day23.models['p1\u0000m1'].chars, 22)
  assert.equal(day23.models['p1\u0000m1'].tokens, 10)
  assert.equal(day23.models['p2\u0000m2'], undefined, 'the model switch happens after the day inputs')

  const day24 = contribution.days['2026-12-24']
  assert.equal(day24.count, 1)
  assert.equal(day24.chars, 11)
  assert.equal(day24.tokens, 3)
  assert.equal(day24.byType.text.count, 1)
  assert.equal(day24.byType.text.chars, 11)
  assert.equal(day24.byType.text.tokens, 3)
  assert.equal(day24.firstEventAt, T(24, 5))
  assert.equal(day24.lastEventAt, T(24, 5, 10))
  assert.equal(day24.models['p2\u0000m2'].count, 1)
  assert.equal(day24.models['p2\u0000m2'].chars, 11)
  assert.equal(day24.models['p2\u0000m2'].tokens, 3)
})

test('first input before any model hint is attributed to the next model hint', () => {
  const folder = createSessionFolder({ id: 'pending', cwd: '/w' }, { timeZone: 'UTC' })
  folder.push(user(1, T(23, 1), 'before hint'))
  folder.push(user(2, T(23, 2), 'still before hint'))
  folder.push({ type: 'request/header', seq: 3, time: T(23, 3), data: { header: { config: { provider: 'p', model: 'm' } } } })
  folder.push(user(4, T(23, 4), 'after hint'))
  const contribution = folder.finish()
  const day = contribution.days['2026-12-23']
  assert.equal(day.models['p\u0000m'].count, 3)
  assert.equal(day.models['p\u0000m'].tokens, day.tokens)
})

test('a session with no model hint reports unknown/unknown', () => {
  const folder = createSessionFolder({ id: 'unknown', cwd: '/w' }, { timeZone: 'UTC' })
  folder.push(user(1, T(23, 1), 'no model'))
  const contribution = folder.finish()
  const day = contribution.days['2026-12-23']
  assert.equal(day.models['unknown\u0000unknown'].count, 1)
})

test('day/hour buckets follow the configured time zone', () => {
  const eventTime = T(23, 18, 30)
  const event = user(1, eventTime, 'timezone')
  const utc = createSessionFolder({ id: 'tz', cwd: '/w' }, { timeZone: 'UTC' })
  utc.push(event)
  assert.equal(utc.finish().days['2026-12-23'].hourly[18], 1)

  const shanghai = createSessionFolder({ id: 'tz', cwd: '/w' }, { timeZone: 'Asia/Shanghai' })
  shanghai.push(event)
  const shanghaiDay = shanghai.finish().days['2026-12-24']
  assert.equal(shanghaiDay.hourly[2], 1)

  const clock = createClock('Asia/Shanghai')
  assert.equal(clock.dayKey(eventTime), '2026-12-24')
  assert.equal(clock.hourOf(eventTime), 2)
  assert.deepEqual(recentDayKeys('2026-12-24', 3), ['2026-12-22', '2026-12-23', '2026-12-24'])
})

test('mergeContribution keeps unique active sessions, workspace and model buckets', () => {
  const aggregate = createAggregate()
  const first = aggregateSample()
  mergeContribution(aggregate, first)
  mergeContribution(aggregate, {
    sessionId: 'session-other',
    cwd: '/work/b',
    humanSession: true,
    days: {
      '2026-12-23': {
        count: 1,
        chars: 6,
        tokens: 2,
        durationMs: 0,
        hourly: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        byType: {
          text: { count: 1, chars: 6, tokens: 2, durationMs: 0, hourly: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
          voice: { count: 0, chars: 0, tokens: 0, durationMs: 0, hourly: new Array(24).fill(0) },
          other: { count: 0, chars: 0, tokens: 0, durationMs: 0, hourly: new Array(24).fill(0) },
        },
        models: { 'p1\u0000m1': { provider: 'p1', model: 'm1', count: 1, chars: 6, tokens: 2 } },
        firstEventAt: T(23, 12),
        lastEventAt: T(23, 12),
        firstInputAt: T(23, 12),
        lastInputAt: T(23, 12),
      },
    },
  })
  const day = aggregate.days.get('2026-12-23')
  assert.equal(day.count, 4)
  assert.equal(day.sessions.size, 2)
  assert.equal(day.activeMs, 4 * 60 * 60 * 1000)
  assert.equal(day.models['p1\u0000m1'].count, 4)
  assert.equal(day.workspaces['/work/a'].sessions.size, 1)
  assert.equal(day.workspaces['/work/b'].sessions.size, 1)
  assert.equal(day.byType.text.count, 3)

  const payload = buildStatsPayload(aggregate, { timeZone: 'UTC', now: SAMPLE_NOW })
  assert.equal(payload.week.activeDays, 2)
  assert.equal(payload.week.activeSessions, 2)
  assert.equal(payload.week.count, 5)
  assert.equal(payload.byWorkspace.length, 2)
  assert.equal(payload.byModel.find((entry) => entry.model === 'm1').count, 4)
})

test('buildStatsPayload returns today plus zero-filled 7/30-day trends without input text', () => {
  const aggregate = createAggregate()
  mergeContribution(aggregate, aggregateSample())
  const payload = buildStatsPayload(aggregate, {
    timeZone: 'UTC', now: SAMPLE_NOW, generatedAt: SAMPLE_NOW, estimate: DEFAULT_ESTIMATE,
  })
  assert.equal(payload.ok, true)
  assert.equal(payload.timeZone, 'UTC')
  assert.deepEqual(payload.estimate, DEFAULT_ESTIMATE)
  assert.equal(payload.privacy.storesInputText, false)
  assert.equal(payload.today.date, '2026-12-24')
  assert.equal(payload.today.count, 1)
  assert.equal(payload.today.chars, 11)
  assert.equal(payload.today.tokens, 3)
  assert.equal(payload.today.activeSessions, 1)
  assert.equal(payload.today.activeMs, 10 * 60 * 1000)
  assert.equal(payload.today.byType.voice.count, 0)
  assert.equal(payload.today.byType.voice.durationMs, 0)
  assert.equal(payload.today.hourly[5], 1)
  assert.equal(payload.today.hourlyByType.text[5], 1)
  assert.equal(payload.today.hourlyByType.voice[5], 0)
  assert.equal(payload.week.days, 7)
  assert.equal(payload.month.days, 30)
  assert.equal(payload.week.count, 4)
  assert.equal(payload.month.count, 4)
  assert.equal(payload.week.chars, 33)
  assert.equal(payload.week.tokens, 13)
  assert.equal(payload.week.byType.text.count, 3)
  assert.equal(payload.week.byType.text.chars, 28)
  assert.equal(payload.week.byType.text.tokens, 10)
  assert.equal(payload.week.byType.voice.count, 1)
  assert.equal(payload.week.byType.voice.chars, 5)
  assert.equal(payload.week.byType.voice.tokens, 3)
  assert.equal(payload.week.byType.voice.durationMs, 5000)
  assert.equal(payload.week.activeSessions, 1)
  assert.equal(payload.week.activeDays, 2)
  assert.equal(payload.trend.week.length, 7)
  assert.equal(payload.trend.month.length, 30)
  assert.equal(payload.trend.week.at(-1).date, '2026-12-24')
  assert.equal(payload.trend.month[0].date, '2026-11-25')
  assert.equal(payload.trend.month[0].count, 0)
  assert.equal(payload.trend.week.at(-2).count, 3)
  assert.equal(payload.trend.week.at(-2).byType.voice.count, 1)
  assert.equal(payload.trend.week.at(-2).byType.voice.durationMs, 5000)
  assert.equal(payload.hourly.today.all[5], 1)
  assert.equal(payload.hourly.today.text[5], 1)
  assert.equal(payload.hourly.week.voice[4], 1)
  assert.equal(payload.hourly.month.all[1], 1)
  assert.deepEqual(payload.byWorkspace, [{ cwd: '/work/a', count: 4, chars: 33, tokens: 13, sessions: 1 }])
  assert.deepEqual(payload.byModel, [
    { provider: 'p1', model: 'm1', count: 3, chars: 22, tokens: 10 },
    { provider: 'p2', model: 'm2', count: 1, chars: 11, tokens: 3 },
  ])
  const serialized = JSON.stringify(payload)
  for (const secret of ['PRIVATE_ALPHA', '机密输入', '语音abc', 'NEXT_MARKER']) {
    assert.equal(serialized.includes(secret), false, `payload leaked input text: ${secret}`)
  }
})

test('today summary follows the scan day in the configured zone', () => {
  const aggregate = createAggregate()
  mergeContribution(aggregate, aggregateSample())
  const payload = buildStatsPayload(aggregate, {
    timeZone: 'UTC', now: T(23, 12),
  })
  assert.equal(payload.today.date, '2026-12-23')
  assert.equal(payload.today.count, 3)
  assert.equal(payload.today.byType.voice.count, 1)
  assert.equal(payload.today.byType.voice.durationMs, 5000)
})

async function writeLog(filePath, header, events, { malformed = false } = {}) {
  const lines = []
  if (header) lines.push(JSON.stringify(header))
  if (malformed) lines.push('{not json')
  for (const event of events) lines.push(JSON.stringify(event))
  const content = `${lines.join('\n')}\n`
  if (filePath.endsWith('.zstd')) await writeFile(filePath, zstdCompressSync(Buffer.from(content)))
  else await writeFile(filePath, content)
}

test('readSessionFileInputs reads zstd and plain logs and tolerates a missing header', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-voice-read-'))
  const header = { type: 'session', version: 4, id: 'session-read', createdAt: T(23, 0), cwd: '/work/read' }
  const compressed = join(dir, 'session.v4.jsonl.zstd')
  await writeLog(compressed, header, [user(1, T(23, 1), 'zstd input')], { malformed: true })
  const fromZstd = await readSessionFileInputs(compressed, { timeZone: 'UTC' })
  assert.equal(fromZstd.humanSession, true)
  assert.equal(fromZstd.days['2026-12-23'].count, 1)

  const plain = join(dir, 'session.v4.jsonl')
  await writeLog(plain, header, [user(1, T(23, 1), 'plain input')])
  const fromPlain = await readSessionFileInputs(plain, { timeZone: 'UTC' })
  assert.equal(fromPlain.days['2026-12-23'].count, 1)

  const legacy = join(dir, 'legacy.jsonl')
  await writeLog(legacy, null, [user(1, T(23, 1), 'headerless input')])
  const fromLegacy = await readSessionFileInputs(legacy, { timeZone: 'UTC' })
  assert.equal(fromLegacy.humanSession, true)
  assert.equal(fromLegacy.days['2026-12-23'].count, 1)
})

test('scanSessionRoot incrementally caches unchanged logs and skips subagent sessions', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-voice-scan-'))
  const root = join(home, 'sessions')
  const project = join(root, 'project')
  const sessionA = join(project, 'session-a')
  const sessionB = join(project, 'session-b')
  const sessionC = join(project, 'session-c')
  await mkdir(sessionA, { recursive: true })
  await mkdir(sessionB, { recursive: true })
  await mkdir(sessionC, { recursive: true })

  const headerA = { type: 'session', version: 4, id: 'session-a', createdAt: T(23, 0), cwd: '/work/a' }
  const headerB = { type: 'session', version: 4, id: 'session-b', createdAt: T(23, 0), cwd: '/work/b' }
  const headerC = {
    type: 'session', version: 4, id: 'session-c', createdAt: T(23, 0), cwd: '/work/c',
    origin: 'subagent', delegationDepth: 1,
  }
  const eventsA = [user(1, T(23, 1), 'a1'), user(2, T(23, 2), 'a2')]
  const eventsB = [user(1, T(23, 3), 'b1')]
  const eventsC = [user(1, T(23, 4), 'delegated')]
  const fileA = join(sessionA, 'session.v4.jsonl.zstd')
  const fileAV3 = join(sessionA, 'session.v3.jsonl')
  const fileB = join(sessionB, 'session.v4.jsonl')
  const fileC = join(sessionC, 'session.v4.jsonl')
  await writeLog(fileA, headerA, eventsA)
  await writeLog(fileAV3, headerA, [user(1, T(23, 9), 'old generation')])
  await writeLog(fileB, headerB, eventsB)
  await writeLog(fileC, headerC, eventsC)

  const cache = new Map()
  const first = await scanSessionRoot(root, { cache, timeZone: 'UTC', concurrency: 2 })
  assert.equal(first.scan.files, 3, 'v3 is ignored when v4 exists')
  assert.equal(first.scan.read, 3)
  assert.equal(first.scan.cached, 0)
  assert.equal(first.scan.skipped, 1)
  assert.equal(first.scan.humanSessions, 2)
  assert.equal(first.scan.failed, 0)
  assert.equal(first.aggregate.days.get('2026-12-23').count, 3)
  assert.equal(first.cache.size, 3)

  const second = await scanSessionRoot(root, { cache, timeZone: 'UTC' })
  assert.equal(second.scan.read, 0)
  assert.equal(second.scan.cached, 3)
  assert.equal(second.aggregate.days.get('2026-12-23').count, 3)

  // Rewrite session-a with one more input; its stat key changes.
  await writeLog(fileA, headerA, [...eventsA, user(3, T(23, 10), 'a3')])
  const bumped = new Date(Date.now() + 2000)
  await utimes(fileA, bumped, bumped)
  const third = await scanSessionRoot(root, { cache, timeZone: 'UTC' })
  assert.equal(third.scan.read, 1)
  assert.equal(third.scan.cached, 2)
  assert.equal(third.aggregate.days.get('2026-12-23').count, 4)

  const forced = await scanSessionRoot(root, { cache, timeZone: 'UTC', force: true })
  assert.equal(forced.scan.read, 3)
  assert.equal(forced.scan.cached, 0)

  const subagent = await readSessionFileInputs(fileC, { timeZone: 'UTC' })
  assert.equal(subagent.humanSession, false)

  // Removed logs are dropped from the cache and the aggregate.
  await unlink(fileB)
  const fourth = await scanSessionRoot(root, { cache, timeZone: 'UTC' })
  assert.equal(fourth.scan.files, 2)
  assert.equal(fourth.scan.cacheSize, 2)
  assert.equal(fourth.aggregate.days.get('2026-12-23').count, 3)
})

test('scanSessionRoot reports an unavailable root instead of pretending it is empty', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-voice-root-'))
  const missing = join(home, 'missing')
  const cache = new Map()
  const result = await scanSessionRoot(missing, { cache, timeZone: 'UTC' })
  assert.equal(result.scan.files, 0)
  assert.match(result.scan.rootError, /sessions root is unavailable/)
  assert.equal(result.aggregate.days.size, 0)
  const collected = await collectStats({ sessionsRoot: missing, cache, timeZone: 'UTC', now: T(23, 12) })
  assert.match(collected.payload.error, /sessions root is unavailable/)
})

test('collectStats returns a payload and an owned cache for reuse', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-voice-collect-'))
  const root = join(home, 'sessions')
  const dir = join(root, 'project', 'session-x')
  await mkdir(dir, { recursive: true })
  const header = { type: 'session', version: 4, id: 'session-x', createdAt: T(23, 0), cwd: '/work/x' }
  await writeLog(join(dir, 'session.v4.jsonl.zstd'), header, [user(1, T(23, 2), 'collect me')])

  const cache = new Map()
  const first = await collectStats({ sessionsRoot: root, timeZone: 'UTC', cache, now: T(23, 12) })
  const second = await collectStats({ sessionsRoot: root, timeZone: 'UTC', cache, now: T(23, 12) })
  assert.equal(first.payload.today.count, 1)
  assert.equal(second.payload.scan.read, 0)
  assert.equal(second.payload.today.count, 1)
  assert.equal(second.payload.refreshIntervalMs, 30_000)
})

test('summarizeType exposes zero buckets for every type', () => {
  assert.deepEqual(summarizeType(undefined, 'voice'), { count: 0, chars: 0, tokens: 0, durationMs: 0 })
  assert.deepEqual(summarizeType({ byType: { voice: { count: 1, chars: 2, tokens: 3, durationMs: 4 } } }, 'voice'), {
    count: 1, chars: 2, tokens: 3, durationMs: 4,
  })
})


test('analyzeInputText derives topics, features, language and length without retaining text', () => {
  assert.equal(analyzeInputText('修一下这个报错').topic, 'debug')
  assert.equal(analyzeInputText('请翻译这段内容').topic, 'translate')
  assert.equal(analyzeInputText('总结这段内容').topic, 'summarize')
  assert.equal(analyzeInputText('设计一个部署方案').topic, 'plan')
  const english = analyzeInputText('How do I fix `parse()` in /tmp/a.js?')
  assert.equal(english.topic, 'debug')
  assert.equal(english.language, 'latin')
  assert.equal(english.length, 'short')
  assert.deepEqual([...english.features].sort(), ['code', 'file', 'question'])
  const mixed = analyzeInputText('请检查 https://example.com/a.json 里的实现')
  assert.equal(mixed.language, 'mixed')
  assert.ok(mixed.features.includes('link'))
  assert.ok(mixed.features.includes('file'))
  assert.equal(analyzeInputText('/summarize now').features.includes('command'), true)
  assert.equal(analyzeInputText('x'.repeat(80)).length, 'medium')
  assert.equal(analyzeInputText('x'.repeat(400)).length, 'long')
})

test('session contributions aggregate analysis and daily insights as counts only', () => {
  const folder = createSessionFolder({ type: 'session', version: 4, id: 'session-analysis', createdAt: T(22, 0), cwd: '/work/a' }, { timeZone: 'UTC' })
  folder.push(user(1, T(23, 9), '修一下这个报错 PRIVATE_FIX_TEXT'))
  folder.push(user(2, T(23, 10), 'How do I fix `parse()` in /tmp/a.js?'))
  folder.push(user(3, T(23, 10, 30), '请翻译这段内容'))
  folder.push(user(4, T(22, 22), '总结这段内容'))
  const aggregate = createAggregate()
  mergeContribution(aggregate, folder.finish())
  const payload = buildStatsPayload(aggregate, { timeZone: 'UTC', now: T(23, 12) })
  const analysis = payload.analysis
  assert.equal(analysis.month.topics.debug, 2)
  assert.equal(analysis.month.topics.translate, 1)
  assert.equal(analysis.month.topics.summarize, 1)
  assert.equal(analysis.month.features.question, 1)
  assert.equal(analysis.month.features.code, 1)
  assert.equal(analysis.month.features.file, 1)
  assert.equal(analysis.month.languages.latin, 1)
  assert.equal(analysis.month.languages.cjk, 2)
  assert.equal(analysis.month.languages.mixed, 1)
  assert.equal(analysis.month.lengths.short, 4)
  assert.equal(analysis.today.topics.debug, 2)
  assert.equal(analysis.today.counts, undefined)
  assert.equal(payload.insights.currentStreak, 2)
  assert.equal(payload.insights.longestStreak, 2)
  assert.equal(payload.insights.bestDay.date, '2026-12-23')
  assert.equal(payload.insights.bestDay.count, 3)
  assert.equal(payload.insights.activeDays, 2)
  assert.equal(payload.insights.peakHour.hour, 10)
  assert.equal(payload.insights.peakHour.count, 2)
  assert.equal(payload.insights.weekday.reduce((sum, entry) => sum + entry.count, 0), 4)
  assert.equal(payload.month.analysis.topics.debug, 2)
  assert.equal(JSON.stringify(payload).includes('PRIVATE_FIX_TEXT'), false)
})
