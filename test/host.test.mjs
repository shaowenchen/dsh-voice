import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import {
  apply, resolveOptions, resolveSessionsRoot, resolveVoiceDataFile,
} from '../lib/index.js'

const tempDirs = []
test.after(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempHome(prefix) {
  const home = await mkdtemp(join(tmpdir(), prefix))
  tempDirs.push(home)
  return home
}

function makeCtx(services = {}) {
  const routes = []
  const disposers = []
  const connection = {
    fetch: {
      register(route) {
        routes.push(route)
        return async () => {}
      },
    },
  }
  const scope = {
    connection,
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
  }
  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    get(key) { return services[key] },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    inject(dependencies, callback) {
      assert.deepEqual(dependencies, ['connection'])
      callback(scope)
    },
  }
  return {
    ctx,
    routes,
    dispose() {
      while (disposers.length > 0) disposers.pop()()
    },
  }
}

async function writeLog(filePath, header, events) {
  const lines = [JSON.stringify(header), ...events.map((event) => JSON.stringify(event))]
  await writeFile(filePath, zstdCompressSync(Buffer.from(`${lines.join('\n')}\n`)))
}

function textEvent(seq, time, text) {
  return {
    type: 'user/message', seq, time,
    data: { content: [{ type: 'text', text }], source: { kind: 'user' } },
  }
}

function voiceEvent(seq, time, transcript, durationMs) {
  return {
    type: 'user/message', seq, time,
    data: {
      content: [{ type: 'audio', transcript, durationMs, attachment: { attachmentId: `h-${seq}`, mediaType: 'audio/wav' } }],
      source: { kind: 'user' },
    },
  }
}

async function fixture() {
  const home = await tempHome('dsh-voice-host-')
  const root = join(home, 'sessions')
  const voiceDataFile = join(home, 'plugin-data', 'voice-usage.json')
  const now = Date.now()
  const humanDir = join(root, 'project', 'session-host')
  const subDir = join(root, 'project', 'session-sub')
  await mkdir(humanDir, { recursive: true })
  await mkdir(subDir, { recursive: true })
  await writeLog(join(humanDir, 'session.v4.jsonl.zstd'), {
    type: 'session', version: 4, id: 'session-host', createdAt: now, cwd: '/work/host',
  }, [
    textEvent(1, now, 'HOST_SECRET_TEXT'),
    voiceEvent(2, now, 'HOST_SECRET_TRANSCRIPT', 2000),
  ])
  await writeLog(join(subDir, 'session.v4.jsonl.zstd'), {
    type: 'session', version: 4, id: 'session-sub', createdAt: now, cwd: '/work/sub',
    origin: 'subagent', delegationDepth: 1,
  }, [textEvent(1, now, 'delegated prompt')])
  return { home, root, now, voiceDataFile }
}

function routeByPath(routes, path) {
  const route = routes.find((candidate) => candidate.path === path)
  assert.ok(route, `route not registered: ${path}`)
  return route
}

async function requestJson(route, url = 'http://127.0.0.1/api/dsh.voice') {
  const response = await route.fetch(new Request(url))
  const payload = await response.json()
  return { response, payload }
}

async function postJson(route, body, url = 'http://127.0.0.1/api/dsh.voice/speech') {
  const response = await route.fetch(new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
  const payload = await response.json()
  return { response, payload }
}

test('the Host plugin registers the stats, speech and message routes and serves metadata only', async () => {
  const { root, voiceDataFile } = await fixture()
  const { ctx, routes, dispose } = makeCtx()
  apply(ctx, { sessionsRoot: root, voiceDataFile, timeZone: 'UTC', refreshIntervalMs: 15000, scanConcurrency: 1 })
  assert.equal(routes.length, 3)
  const statsRoute = routeByPath(routes, '/api/dsh.voice')
  const speechRoute = routeByPath(routes, '/api/dsh.voice/speech')
  const messageRoute = routeByPath(routes, '/api/dsh.voice/message')
  assert.deepEqual(statsRoute.methods, ['GET'])
  assert.deepEqual(speechRoute.methods, ['GET', 'POST'])
  assert.deepEqual(messageRoute.methods, ['POST'])
  assert.equal(routes.find((route) => route.path === '/api/dsh.voice/snippets'), undefined)

  const { response, payload } = await requestJson(statsRoute)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(payload.ok, true)
  assert.equal(payload.refreshIntervalMs, 15000)
  assert.equal(payload.scan.files, 2)
  assert.equal(payload.scan.read, 2)
  assert.equal(payload.scan.skipped, 1)
  assert.equal(payload.scan.failed, 0)
  assert.equal(payload.month.count, 2)
  assert.equal(payload.month.byType.voice.count, 1)
  assert.equal(payload.month.byType.voice.durationMs, 2000)
  assert.equal(payload.month.byType.voice.chars, 'HOST_SECRET_TRANSCRIPT'.length)
  assert.equal(payload.month.byType.text.chars, 'HOST_SECRET_TEXT'.length)
  assert.equal('commonInputs' in payload, false)
  const serialized = JSON.stringify(payload)
  assert.equal(serialized.includes('HOST_SECRET_TEXT'), false)
  assert.equal(serialized.includes('HOST_SECRET_TRANSCRIPT'), false)

  const speechCatalog = await requestJson(speechRoute, 'http://127.0.0.1/api/dsh.voice/speech')
  assert.equal(speechCatalog.response.status, 200)
  assert.equal(speechCatalog.payload.ok, true)
  assert.equal(speechCatalog.payload.available, false)
  dispose()
})

test('the stats route reuses cached logs and force=1 rereads everything', async () => {
  const { root, voiceDataFile } = await fixture()
  const { ctx, routes, dispose } = makeCtx()
  apply(ctx, { sessionsRoot: root, voiceDataFile, timeZone: 'UTC', scanConcurrency: 1 })
  const route = routeByPath(routes, '/api/dsh.voice')

  const first = await requestJson(route)
  assert.equal(first.payload.scan.read, 2)
  const second = await requestJson(route)
  assert.equal(second.payload.scan.read, 0)
  assert.equal(second.payload.scan.cached, 2)
  assert.equal(second.payload.month.count, 2)

  const refreshed = await requestJson(route, 'http://127.0.0.1/api/dsh.voice?refresh=1')
  assert.equal(refreshed.payload.scan.read, 0, 'refresh=1 only asks for a fresh response; unchanged logs stay cached')

  const forced = await requestJson(route, 'http://127.0.0.1/api/dsh.voice?force=1')
  assert.equal(forced.payload.scan.read, 2)
  assert.equal(forced.payload.scan.cached, 0)
  dispose()
})

test('a missing sessions root yields an empty, still-readable payload with a warning', async () => {
  const home = await tempHome('dsh-voice-empty-')
  const { ctx, routes, dispose } = makeCtx()
  apply(ctx, {
    sessionsRoot: join(home, 'does-not-exist'),
    voiceDataFile: join(home, 'voice-usage.json'),
    timeZone: 'UTC',
  })
  const { response, payload } = await requestJson(routeByPath(routes, '/api/dsh.voice'))
  assert.equal(response.status, 200)
  assert.equal(payload.ok, true)
  assert.equal(payload.scan.files, 0)
  assert.match(payload.error, /sessions root is unavailable/)
  assert.equal(payload.month.count, 0)
  assert.equal(payload.today.count, 0)
  dispose()
})

test('config resolution expands ~/ and falls back to $DSH_HOME paths', () => {
  assert.equal(resolveSessionsRoot({ sessionsRoot: '~/some/sessions' }), join(homedir(), 'some/sessions'))
  assert.equal(resolveVoiceDataFile({ voiceDataFile: '~/some/voice-usage.json' }), join(homedir(), 'some/voice-usage.json'))
  const previous = process.env.DSH_HOME
  const temp = '/tmp/dsh-voice-home-test'
  process.env.DSH_HOME = temp
  try {
    assert.equal(resolveSessionsRoot({}), join(temp, 'sessions'))
    assert.equal(resolveVoiceDataFile({}), join(temp, 'plugin-data', 'dsh-voice', 'voice-usage.json'))
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
  }
  const options = resolveOptions({})
  assert.equal(options.timeZone, '')
  assert.equal(options.refreshIntervalMs, 30000)
  assert.equal(options.scanConcurrency, 2)
  const defaultHome = process.env.DSH_HOME && process.env.DSH_HOME.trim()
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
  assert.equal(options.voiceDataFile, join(defaultHome, 'plugin-data', 'dsh-voice', 'voice-usage.json'))
  assert.deepEqual(options.estimate, { cjkCharsPerToken: 1.5, otherCharsPerToken: 4 })
  const clamped = resolveOptions({ scanConcurrency: 99, refreshIntervalMs: 10 })
  assert.equal(clamped.scanConcurrency, 8)
  assert.equal(clamped.refreshIntervalMs, 30000)
})

function wavBase64(seconds = 1, sampleRate = 16000) {
  const samples = Math.round(seconds * sampleRate)
  const bytes = Buffer.alloc(44 + samples * 2)
  bytes.write('RIFF', 0, 'ascii')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVE', 8, 'ascii')
  bytes.write('fmt ', 12, 'ascii')
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(sampleRate, 24)
  bytes.writeUInt32LE(sampleRate * 2, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36, 'ascii')
  bytes.writeUInt32LE(samples * 2, 40)
  return bytes.toString('base64')
}

function fakeSpeechService() {
  const calls = []
  const selection = { mode: 'auto', providerId: 'sensevoice-local', language: 'auto' }
  const local = {
    info: { id: 'sensevoice-local', name: 'SenseVoiceSmall (INT8)', location: 'host-local', languages: ['auto'] },
    preparation: { phase: 'ready' },
    transcribe: async () => ({ text: 'VOICE_HELLO', audioSeconds: 1, inferenceSeconds: 0.2 }),
  }
  const providers = [local]
  return {
    calls,
    listProviders: () => providers.map((item) => item.info),
    snapshot: () => ({
      providers: providers.map((item) => ({ ...item.info, preparation: item.preparation })),
      selection,
    }),
    prepare: (id, options) => { calls.push(['prepare', id, options?.downloadSource ?? null]) },
    cancelPreparation: async (id) => { calls.push(['cancelPrepare', id]) },
    resolve: (request) => {
      calls.push(['resolve', request.providerId ?? null, request.language ?? null])
      const chosen = providers.find((item) => item.info.id === request.providerId) ?? local
      return { ...request, provider: chosen }
    },
    transcribe: async (spec, signal) => {
      calls.push(['transcribe', spec.provider.info.id, Boolean(signal)])
      return await spec.provider.transcribe(spec.input ?? spec, signal)
    },
  }
}

test('the speech route exposes the catalog, validates audio and records accepted voice usage', async () => {
  const { root, voiceDataFile } = await fixture()
  const speech = fakeSpeechService()
  const { ctx, routes, dispose } = makeCtx({ speechToText: speech })
  apply(ctx, { sessionsRoot: root, voiceDataFile, timeZone: 'UTC' })
  const speechRoute = routeByPath(routes, '/api/dsh.voice/speech')
  const statsRoute = routeByPath(routes, '/api/dsh.voice')

  const catalog = await requestJson(speechRoute, 'http://127.0.0.1/api/dsh.voice/speech')
  assert.equal(catalog.response.status, 200)
  assert.equal(catalog.payload.available, true)
  assert.equal(catalog.payload.maxAudioBytes, 4 * 1024 * 1024)
  assert.equal(catalog.payload.maxDurationSeconds, 120)
  assert.equal(catalog.payload.providers.length, 1)
  assert.equal(catalog.payload.providers[0].id, 'sensevoice-local')
  assert.equal(catalog.payload.selection.providerId, 'sensevoice-local')

  const prepared = await postJson(speechRoute, {
    op: 'prepare', providerId: 'sensevoice-local', downloadSource: 'https://hf-mirror.com',
  })
  assert.equal(prepared.response.status, 200)
  assert.deepEqual(speech.calls[0], ['prepare', 'sensevoice-local', 'https://hf-mirror.com'])
  const canceled = await postJson(speechRoute, { op: 'cancel-prepare', providerId: 'sensevoice-local' })
  assert.equal(canceled.response.status, 200)
  assert.deepEqual(speech.calls[1], ['cancelPrepare', 'sensevoice-local'])

  const invalid = await postJson(speechRoute, { op: 'transcribe', audioBase64: 'AAAA' })
  assert.equal(invalid.response.status, 400)
  assert.equal(invalid.payload.ok, false)
  assert.equal(invalid.payload.code, 'invalid-audio')

  const transcript = await postJson(speechRoute, {
    op: 'transcribe', audioBase64: wavBase64(1), providerId: 'sensevoice-local', language: 'auto',
  })
  assert.equal(transcript.response.status, 200)
  assert.equal(transcript.payload.ok, true)
  assert.equal(transcript.payload.text, 'VOICE_HELLO')
  assert.equal(transcript.payload.providerId, 'sensevoice-local')
  assert.equal('voiceRecorded' in transcript.payload, false)
  assert.deepEqual(speech.calls.find((call) => call[0] === 'resolve'), ['resolve', 'sensevoice-local', 'auto'])
  assert.deepEqual(speech.calls.find((call) => call[0] === 'transcribe'), ['transcribe', 'sensevoice-local', true])

  const statsBefore = await requestJson(statsRoute)
  assert.equal(statsBefore.payload.voiceInputs.usage.total, 0, 'transcribing alone does not record accepted usage')
  assert.equal(statsBefore.payload.today.byType.voice.count, 1)
  assert.equal(statsBefore.payload.month.count, 2)

  const recorded = await postJson(speechRoute, { op: 'record', text: 'VOICE_HELLO', audioSeconds: 1 })
  assert.equal(recorded.response.status, 200)
  assert.equal(recorded.payload.recorded, true)

  const stats = await requestJson(statsRoute)
  assert.equal(stats.payload.ok, true)
  assert.equal(stats.payload.voiceInputs.usage.today, 1)
  assert.equal(stats.payload.voiceInputs.usage.total, 1)
  assert.equal(stats.payload.voiceInputs.today.count, 1)
  assert.equal(stats.payload.voiceInputs.today.chars, 'VOICE_HELLO'.length)
  assert.equal(stats.payload.today.byType.voice.count, 1, 'session voice count is not increased by plugin dictation')
  assert.equal(stats.payload.today.byType.voice.durationMs, 2000)
  assert.equal(stats.payload.month.byType.voice.count, 1)
  assert.equal(stats.payload.today.count, 2, 'session input totals are not double-counted')
  assert.equal(JSON.stringify(stats.payload).includes('VOICE_HELLO'), false)
  const voiceFile = JSON.parse(await readFile(voiceDataFile, 'utf8'))
  assert.equal(voiceFile.total.count, 1)
  assert.equal(JSON.stringify(voiceFile).includes('VOICE_HELLO'), false)

  const emptyRecord = await postJson(speechRoute, { op: 'record', text: '   ', audioSeconds: 1 })
  assert.equal(emptyRecord.payload.recorded, false)
  const unknown = await postJson(speechRoute, { op: 'wat' })
  assert.equal(unknown.response.status, 400)
  dispose()
})

test('the message route returns one assistant reply text from the session store', async () => {
  const events = [
    { type: 'assistant/message', seq: 1, data: { message: { id: 'msg-1', content: [
      { type: 'text', text: 'Hello ' },
      { type: 'tool_call', name: 'x' },
      { type: 'text', text: 'world' },
    ] } } },
    { type: 'assistant/message', seq: 2, data: { message: { id: 'msg-2', content: [
      { type: 'text', text: 'Second reply' },
    ] } } },
  ]
  const handle = {
    read: async (from, count) => ({ events: events.slice(from, from + count).filter(Boolean) }),
    close: async () => {},
  }
  const persistence = {
    stat: async () => ({ eventCount: events.length }),
    open: async () => handle,
  }
  const { root, voiceDataFile } = await fixture()
  const { ctx, routes, dispose } = makeCtx({ sessionPersistence: persistence })
  apply(ctx, { sessionsRoot: root, voiceDataFile, timeZone: 'UTC' })
  const route = routeByPath(routes, '/api/dsh.voice/message')
  const found = await postJson(route, { op: 'message-text', sessionId: 's-1', messageId: 'msg-2' }, 'http://127.0.0.1/api/dsh.voice/message')
  assert.equal(found.response.status, 200)
  assert.deepEqual(found.payload, { ok: true, text: 'Second reply' })
  const missing = await postJson(route, { op: 'message-text', sessionId: 's-1', messageId: 'nope' }, 'http://127.0.0.1/api/dsh.voice/message')
  assert.equal(missing.response.status, 404)
  const bad = await postJson(route, { op: 'message-text' }, 'http://127.0.0.1/api/dsh.voice/message')
  assert.equal(bad.response.status, 400)
  dispose()
})

test('the speech route explains an unavailable speech service', async () => {
  const { root, voiceDataFile } = await fixture()
  const { ctx, routes, dispose } = makeCtx()
  apply(ctx, { sessionsRoot: root, voiceDataFile, timeZone: 'UTC' })
  const speechRoute = routeByPath(routes, '/api/dsh.voice/speech')
  const get = await requestJson(speechRoute, 'http://127.0.0.1/api/dsh.voice/speech')
  assert.equal(get.payload.available, false)
  const post = await postJson(speechRoute, { op: 'transcribe', audioBase64: wavBase64(1) })
  assert.equal(post.response.status, 503)
  assert.equal(post.payload.ok, false)
  assert.match(post.payload.error, /speech service is not available/)
  dispose()
})

test('voice stats use plugin dictation records when session logs have no audio events', async () => {
  const home = await tempHome('dsh-voice-entry-stats-')
  const root = join(home, 'sessions')
  const voiceDataFile = join(home, 'plugin-data', 'voice-usage.json')
  const now = Date.now()
  const sessionDir = join(root, 'project', 'session-text')
  await mkdir(sessionDir, { recursive: true })
  await writeLog(join(sessionDir, 'session.v4.jsonl.zstd'), {
    type: 'session', version: 4, id: 'session-text', createdAt: now, cwd: '/work/text',
  }, [
    textEvent(1, now, 'plain text input'),
  ])
  const speech = fakeSpeechService()
  const { ctx, routes, dispose } = makeCtx({ speechToText: speech })
  apply(ctx, { sessionsRoot: root, voiceDataFile, timeZone: 'UTC' })
  const statsRoute = routeByPath(routes, '/api/dsh.voice')
  const speechRoute = routeByPath(routes, '/api/dsh.voice/speech')
  const before = await requestJson(statsRoute)
  assert.equal(before.payload.today.count, 1)
  assert.equal(before.payload.today.byType.text.count, 1)
  assert.equal(before.payload.today.byType.voice.count, 0)

  const recorded = await postJson(speechRoute, { op: 'record', text: '你好世界', audioSeconds: 2.5 })
  assert.equal(recorded.payload.recorded, true)
  const after = await requestJson(statsRoute)
  assert.deepEqual(after.payload.today.byType.voice, {
    count: 1, chars: '你好世界'.length, tokens: after.payload.voiceInputs.today.tokens, durationMs: 2500,
  })
  assert.equal(after.payload.today.count, 1, 'session input totals are not changed')
  assert.equal(after.payload.today.byType.text.count, 0, 'the matching text input moves to the voice bucket')
  assert.equal(after.payload.today.byType.text.chars, 'plain text input'.length - '你好世界'.length)
  assert.equal(after.payload.today.byType.text.tokens, 1)
  assert.equal(after.payload.trend.week.at(-1).byType.voice.count, 1)
  assert.equal(after.payload.trend.week.at(-1).byType.text.count, 0)
  assert.equal(after.payload.week.byType.voice.count, 1)
  assert.equal(after.payload.week.byType.text.count, 0)
  assert.ok(after.payload.hourly.today.voice.some((count) => count === 1))
  dispose()
})
