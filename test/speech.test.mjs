import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SpeechRequestError, validateWave } from '../lib/speech.js'
import { createVoiceUsageStore, resolveVoiceDataFile } from '../lib/voice-usage.js'
import { createAggregate, buildStatsPayload } from '../lib/core.js'

const tempDirs = []
test.after(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempHome(prefix) {
  const home = await mkdtemp(join(tmpdir(), prefix))
  tempDirs.push(home)
  return home
}

function wav(seconds = 1) {
  const samples = Math.round(seconds * 16000)
  const bytes = Buffer.alloc(44 + samples * 2)
  bytes.write('RIFF', 0, 'ascii')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVE', 8, 'ascii')
  bytes.write('fmt ', 12, 'ascii')
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(16000, 24)
  bytes.writeUInt32LE(32000, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36, 'ascii')
  bytes.writeUInt32LE(samples * 2, 40)
  return bytes
}

test('validateWave accepts canonical 16 kHz mono PCM16 and rejects other audio', () => {
  assert.equal(validateWave(wav(1), 120), 1)
  assert.throws(() => validateWave(Buffer.from('not a wave')), (error) => {
    assert.ok(error instanceof SpeechRequestError)
    assert.equal(error.code, 'invalid-audio')
    return true
  })
  assert.throws(() => validateWave(wav(0), 120), /canonical 16 kHz mono PCM16/)
  assert.throws(() => validateWave(wav(2), 1), /exceeds 1 seconds/)
  const stereo = Buffer.from(wav(1))
  stereo.writeUInt16LE(2, 22)
  assert.throws(() => validateWave(stereo), /canonical 16 kHz mono PCM16/)
})

test('voice usage records counts, durations and lengths without transcript text', async () => {
  const home = await tempHome('dsh-voice-usage-')
  const dataFile = join(home, 'plugin-data', 'common-inputs.json')
  const store = createVoiceUsageStore({ dataFile, timeZone: 'UTC' })
  assert.equal(resolveVoiceDataFile(dataFile), join(home, 'plugin-data', 'voice-usage.json'))
  await store.record({ at: Date.UTC(2026, 11, 23, 10, 30), chars: 12, tokens: 5, durationMs: 2100 })
  await store.record({ at: Date.UTC(2026, 11, 23, 11, 30), chars: 3, tokens: 1, durationMs: 900 })
  const summary = await store.summary(Date.UTC(2026, 11, 23, 12, 0))
  assert.deepEqual(summary.usage, { today: 2, week: 2, month: 2, total: 2 })
  const hours = new Array(24).fill(0)
  hours[10] = 1
  hours[11] = 1
  assert.deepEqual(summary.today, { date: '2026-12-23', count: 2, chars: 15, tokens: 6, durationMs: 3000, hours })
  assert.deepEqual(summary.hourly.today, hours)
  assert.deepEqual(summary.hourly.week, hours)
  assert.deepEqual(summary.hourly.month, hours)
  const file = JSON.parse(await readFile(join(home, 'plugin-data', 'voice-usage.json'), 'utf8'))
  assert.equal(file.version, 1)
  assert.equal(file.total.count, 2)
  assert.equal(JSON.stringify(file).includes('chars'), true)
  assert.equal(file.byDay['2026-12-23'].hours[10], 1)
  assert.equal(file.byDay['2026-12-23'].hours[11], 1)
})

test('voice usage fills the voice stats buckets when session logs have no audio events', async () => {
  const home = await tempHome('dsh-voice-merge-')
  const store = createVoiceUsageStore({ dataFile: join(home, 'common-inputs.json'), timeZone: 'UTC' })
  const now = Date.UTC(2026, 11, 23, 12, 0)
  const earlier = Date.UTC(2026, 11, 20, 9, 0)
  await store.record({ at: now - 3600000, chars: 10, tokens: 4, durationMs: 1500 })
  await store.record({ at: earlier, chars: 20, tokens: 8, durationMs: 2500 })
  const payload = buildStatsPayload(createAggregate(), { timeZone: 'UTC', now })
  await store.attachSummary(payload, now)
  assert.deepEqual(payload.today.byType.voice, { count: 1, chars: 10, tokens: 4, durationMs: 1500 })
  assert.deepEqual(payload.week.byType.voice, { count: 2, chars: 30, tokens: 12, durationMs: 4000 })
  assert.deepEqual(payload.month.byType.voice, { count: 2, chars: 30, tokens: 12, durationMs: 4000 })
  assert.deepEqual(payload.trend.week.find((day) => day.date === '2026-12-23').byType.voice, {
    count: 1, chars: 10, tokens: 4, durationMs: 1500,
  })
  assert.deepEqual(payload.trend.month.find((day) => day.date === '2026-12-20').byType.voice, {
    count: 1, chars: 20, tokens: 8, durationMs: 2500,
  })
  assert.equal(payload.hourly.today.voice[11], 1)
  assert.equal(payload.hourly.week.voice[9], 1)
  assert.equal(payload.today.hourlyByType.voice[11], 1)
  assert.equal(payload.today.count, 0, 'session input totals stay session-derived')
  assert.equal(payload.today.byType.text.count, 0, 'text bucket is untouched')
  assert.equal(payload.voiceInputs.usage.total, 2)
  assert.equal(payload.voiceInputs.usage.today, 1)
  assert.equal(payload.voiceInputs.today.count, 1)
  assert.equal(payload.voiceInputs.today.durationMs, 1500)
  assert.equal(payload.voiceInputs.week.durationMs, 4000)
  assert.equal(payload.voiceInputs.trend.month.find((day) => day.date === '2026-12-20').count, 1)
})

test('session-derived voice events take precedence over plugin dictation usage', async () => {
  const home = await tempHome('dsh-voice-precedence-')
  const store = createVoiceUsageStore({ dataFile: join(home, 'common-inputs.json'), timeZone: 'UTC' })
  const now = Date.UTC(2026, 11, 23, 12, 0)
  await store.record({ at: now - 3600000, chars: 10, tokens: 4, durationMs: 1500 })
  const payload = buildStatsPayload(createAggregate(), { timeZone: 'UTC', now })
  payload.today.byType.voice = { count: 1, chars: 7, tokens: 3, durationMs: 2000 }
  payload.hourly.today.voice[4] = 1
  await store.attachSummary(payload, now)
  assert.deepEqual(payload.today.byType.voice, { count: 1, chars: 7, tokens: 3, durationMs: 2000 })
  assert.equal(payload.hourly.today.voice[4], 1)
  assert.equal(payload.hourly.today.voice[11], 0)
})

test('a corrupt voice usage file fails loudly instead of overwriting', async () => {
  const home = await tempHome('dsh-voice-corrupt-')
  const dataFile = join(home, 'common-inputs.json')
  const file = join(home, 'voice-usage.json')
  await writeFile(file, '{ "version": 1, "byDay": {"2026-12-23": {')
  const store = createVoiceUsageStore({ dataFile, timeZone: 'UTC' })
  await assert.rejects(() => store.record({ chars: 1, tokens: 1, durationMs: 1 }), /not valid JSON/)
  assert.match(await readFile(file, 'utf8'), /\{ "version": 1/)
})
