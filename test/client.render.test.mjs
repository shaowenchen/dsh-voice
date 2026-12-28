import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import {
  buildStatsPayload, createAggregate, createSessionFolder, mergeContribution,
} from '../lib/core.js'

const require = createRequire(import.meta.url)
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
  url: 'http://127.0.0.1:3080/',
  pretendToBeVisual: true,
})
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.Node = dom.window.Node
globalThis.Event = dom.window.Event
globalThis.MouseEvent = dom.window.MouseEvent
globalThis.KeyboardEvent = dom.window.KeyboardEvent
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const originalClipboard = globalThis.navigator ? globalThis.navigator.clipboard : undefined
const originalVisibilityState = Object.getOwnPropertyDescriptor(dom.window.document, 'visibilityState')
const originalHidden = Object.getOwnPropertyDescriptor(dom.window.document, 'hidden')
const originalMediaDevices = globalThis.navigator ? globalThis.navigator.mediaDevices : undefined
const originalAudioContext = dom.window.AudioContext
const originalDateNow = Date.now
const originalIsSecureContext = Object.getOwnPropertyDescriptor(dom.window, 'isSecureContext')
const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(dom.window, 'speechSynthesis')
const originalSpeechSynthesisUtterance = Object.getOwnPropertyDescriptor(dom.window, 'SpeechSynthesisUtterance')
const originalUserAgent = Object.getOwnPropertyDescriptor(globalThis.navigator, 'userAgent')

const React = require('react')
const ReactDOMClient = require('react-dom/client')
const act = React.act

const clientSource = readFileSync(fileURLToPath(new URL('../lib/client.js', import.meta.url)), 'utf8')
let clientRegistration = null
dom.window.__ModuleLoader__ = {
  load(registration) {
    clientRegistration = registration
  },
}
new Function('window', clientSource)(dom.window)
assert.ok(clientRegistration, 'the client bundle registers a module factory')
const plugin = clientRegistration.factory((specifier) => {
  if (specifier === 'react') return React
  return require(specifier)
})

const NOW = Date.UTC(2026, 11, 23, 12, 0, 0)

function makeStatsPayload({ voice = true, voiceInputs } = {}) {
  const folder = createSessionFolder({
    type: 'session', version: 4, id: 'session-ui', createdAt: NOW - 3_600_000, cwd: '/tmp/work',
  }, { timeZone: 'UTC' })
  folder.push({
    type: 'user/message', seq: 1, time: NOW - 3_600_000,
    data: { content: [{ type: 'text', text: 'panel text' }], source: { kind: 'user' } },
  })
  if (voice) {
    folder.push({
      type: 'user/message', seq: 2, time: NOW - 1_800_000,
      data: {
        content: [{ type: 'audio', transcript: '语音转写', durationMs: 3200 }],
        source: { kind: 'user' },
      },
    })
  }
  const aggregate = createAggregate()
  mergeContribution(aggregate, folder.finish())
  const payload = buildStatsPayload(aggregate, {
    timeZone: 'UTC', now: NOW, generatedAt: NOW,
  })
  payload.refreshIntervalMs = 30000
  payload.scan = { files: 1, read: 1, cached: 0, skipped: 0, failed: 0, humanSessions: 1 }
  payload.voiceInputs = voiceInputs ?? {
    available: true,
    storagePath: '/tmp/voice-usage.json',
    usage: { today: 0, week: 0, month: 0, total: 0 },
    today: { date: '2026-12-23', count: 0, chars: 0, tokens: 0, durationMs: 0 },
  }
  return payload
}

function makeFetch({ stats = makeStatsPayload(), statsCalls = [] } = {}) {
  return async (url, init = {}) => {
    if (url === '/api/dsh.voice') {
      statsCalls.push(url)
      return { ok: true, status: 200, json: async () => stats }
    }
    if (url === '/api/dsh.voice/speech') {
      return { ok: true, status: 200, json: async () => speechCatalog() }
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
}

function makeHost(services = {}) {
  const registrations = []
  const locales = new Map()
  const disposers = []
  const ctx = {
    get(key) { return services[key] },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    locale: {
      register(namespace, dictionaries) {
        locales.set(namespace, dictionaries)
        return () => {}
      },
      bind(namespace) {
        return (key) => locales.get(namespace)?.zh?.[key] ?? key
      },
    },
    slots: {
      inject(_name, callback) { return callback() },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  return {
    ctx,
    registrations,
    locales,
    dispose() {
      while (disposers.length > 0) disposers.pop()()
    },
  }
}

const mounted = []
const hosts = []

test.afterEach(async () => {
  while (mounted.length > 0) {
    const root = mounted.pop()
    try {
      await act(async () => root.unmount())
    } catch {
      /* already unmounted */
    }
  }
  while (hosts.length > 0) hosts.pop().dispose()
  if (globalThis.navigator) globalThis.navigator.clipboard = originalClipboard
  if (globalThis.navigator) globalThis.navigator.mediaDevices = originalMediaDevices
  dom.window.AudioContext = originalAudioContext
  Date.now = originalDateNow
  if (originalIsSecureContext) Object.defineProperty(dom.window, 'isSecureContext', originalIsSecureContext)
  else delete dom.window.isSecureContext
  if (originalUserAgent) Object.defineProperty(globalThis.navigator, 'userAgent', originalUserAgent)
  else delete globalThis.navigator.userAgent
  if (originalVisibilityState) Object.defineProperty(dom.window.document, 'visibilityState', originalVisibilityState)
  if (originalHidden) Object.defineProperty(dom.window.document, 'hidden', originalHidden)
  plugin.voiceUi?.set({ pendingText: '', pendingSeconds: 0, lastNotice: null })
  plugin.ttsState?.reset()
  if (originalSpeechSynthesis) Object.defineProperty(dom.window, 'speechSynthesis', originalSpeechSynthesis)
  else delete dom.window.speechSynthesis
  if (originalSpeechSynthesisUtterance) Object.defineProperty(dom.window, 'SpeechSynthesisUtterance', originalSpeechSynthesisUtterance)
  else delete dom.window.SpeechSynthesisUtterance
  dom.window.sessionStorage.clear()
  dom.window.document.body.innerHTML = ''
})

test.after(() => { dom.window.close() })

function click(element) {
  element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
}

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)) })
}

function findTab(container, prefix) {
  return [...container.querySelectorAll('.dsin-tab')]
    .find((element) => element.textContent.trim().startsWith(prefix))
}

function findButton(scope, text) {
  return [...scope.querySelectorAll('button')]
    .find((element) => element.textContent.trim() === text)
}

function findControl(scope, label) {
  return [...scope.querySelectorAll('[aria-label]')]
    .find((element) => element.getAttribute('aria-label') === label)
}

function assertIconOnly(scope) {
  for (const button of scope.querySelectorAll('button')) {
    assert.equal(button.textContent.trim(), '', 'action buttons must be icon-only')
    const label = button.getAttribute('aria-label')
    assert.ok(label && /^[\x20-\x7E\u2026]+$/.test(label), `English aria-label required, got ${label}`)
    assert.equal(button.getAttribute('title'), label, 'hover title must match the English aria-label')
  }
}

function views(container) {
  return [...container.querySelectorAll('.dsin-view')]
}

function trendChart(container) {
  return [...container.querySelectorAll('.dsin-chart')]
    .find((element) => (element.getAttribute('aria-label') ?? '').includes('输入趋势'))
}

async function renderPanel(fetchImpl, { services } = {}) {
  globalThis.fetch = fetchImpl
  const host = makeHost(services ?? {})
  hosts.push(host)
  plugin.apply(host.ctx)
  const main = host.registrations.find((entry) => entry.options.name === 'main')
  assert.ok(main, 'main panel is registered')
  const container = dom.window.document.createElement('div')
  dom.window.document.body.appendChild(container)
  const root = ReactDOMClient.createRoot(container)
  mounted.push(root)
  await act(async () => {
    root.render(React.createElement(main.component, {}))
  })
  await flush()
  return { container, host, root }
}

function TestPortal({ children }) {
  return React.createElement('div', { 'data-composer-portal': 'true' }, children)
}

const useTestDocumentPortal = () => TestPortal

function composerTrigger(container) {
  return container.querySelector('[data-composer-trigger="true"]')
}

function composerMenu(container) {
  return container.querySelector('.dsin-composer-menu')
}

function composerMenuOpen(container) {
  const menu = composerMenu(container)
  return Boolean(menu && !menu.hasAttribute('hidden'))
}

function voiceView(container) {
  return container.querySelector('[data-composer-view-panel="voice"]')
}

async function renderComposer(fetchImpl, { inputActions, services, sessionId = 'session-test', useInput } = {}) {
  globalThis.fetch = fetchImpl
  const host = makeHost(services ?? {})
  hosts.push(host)
  plugin.apply(host.ctx)
  const composer = host.registrations.find((entry) => entry.options.name === 'conversation.composer.dock')
  assert.ok(composer, 'composer entry is registered')
  const container = dom.window.document.createElement('div')
  dom.window.document.body.appendChild(container)
  const root = ReactDOMClient.createRoot(container)
  mounted.push(root)
  await act(async () => {
    root.render(React.createElement(composer.component, {
      inputActions,
      sessionId,
      useDocumentPortal: useTestDocumentPortal,
      useInput,
    }))
  })
  await flush()
  return { container, host, root }
}

async function openComposer(container) {
  const trigger = composerTrigger(container)
  assert.ok(trigger, 'composer trigger exists')
  await act(async () => { click(trigger) })
  await flush()
}

async function renderVoice(fetchImpl, { inputActions, sessionId = 'session-voice', useInput, services } = {}) {
  const result = await renderComposer(fetchImpl, { inputActions, sessionId, useInput, services })
  await openComposer(result.container)
  return result
}

function speechCatalog(overrides = {}) {
  return {
    ok: true,
    available: true,
    providers: [
      {
        id: 'sensevoice-local', name: 'SenseVoiceSmall (INT8)', location: 'host-local', languages: ['auto'],
        downloadSources: ['https://huggingface.co', 'https://hf-mirror.com'],
        setupEstimate: { recommendedDiskBytes: 1_000_000_000, expectedMemoryBytes: 1_000_000_000, minimumMinutes: 1, maximumMinutes: 10 },
        preparation: { phase: 'ready' },
      },
    ],
    selection: { mode: 'auto', providerId: 'sensevoice-local', language: 'auto' },
    maxAudioBytes: 4 * 1024 * 1024,
    maxDurationSeconds: 120,
    modelRoot: '/tmp/sensevoice',
    ...overrides,
  }
}

function installFakeMedia({ permissionDenied = false } = {}) {
  const calls = { started: 0, stopped: 0, tracksStopped: 0, closed: 0, processors: [], events: [] }
  if (globalThis.navigator) {
    globalThis.navigator.mediaDevices = {
      async getUserMedia() {
        if (permissionDenied) {
          const error = new Error('denied')
          error.name = 'NotAllowedError'
          throw error
        }
        return {
          getTracks: () => [{ stop() { calls.tracksStopped += 1 } }],
          getAudioTracks: () => [{ addEventListener() {}, stop() { calls.tracksStopped += 1 } }],
        }
      },
    }
  }
  class FakeAudioContext {
    constructor(options = {}) {
      calls.started += 1
      calls.events.push('audioContext')
      this.sampleRate = Number(options.sampleRate) > 0 ? Number(options.sampleRate) : 16000
      this.destination = {}
    }
    resume() { return Promise.resolve() }
    close() {
      calls.closed += 1
      return Promise.resolve()
    }
    createMediaStreamSource() { return { connect() {}, disconnect() {} } }
    createScriptProcessor(bufferSize) {
      const processor = {
        bufferSize,
        onaudioprocess: null,
        connect() {},
        disconnect() {},
      }
      calls.processors.push(processor)
      return processor
    }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} } }
  }
  dom.window.AudioContext = FakeAudioContext
  calls.fakeNow = 1_000_000
  Date.now = () => calls.fakeNow
  return calls
}

function installFakeSpeech() {
  const spoken = []
  const cancelled = []
  const synth = {
    getVoices: () => [
      { voiceURI: 'zh-voice', name: '中文语音', lang: 'zh-CN', default: true },
      { voiceURI: 'en-voice', name: 'English Voice', lang: 'en-US', default: false },
    ],
    speak(utterance) { spoken.push(utterance) },
    cancel() { cancelled.push(true) },
    addEventListener() {},
    removeEventListener() {},
  }
  class FakeUtterance {
    constructor(text) { this.text = text; this.rate = 1; this.pitch = 1; this.lang = '' }
  }
  dom.window.speechSynthesis = synth
  dom.window.SpeechSynthesisUtterance = FakeUtterance
  return { synth, spoken, cancelled }
}

function feedVoice(media, kind, { seconds = 1 } = {}) {
  const processor = media.processors[media.processors.length - 1]
  assert.ok(processor && typeof processor.onaudioprocess === 'function', 'audio processor is running')
  const total = Math.round(seconds * 16000)
  const samples = new Float32Array(total)
  if (kind === 'speech') {
    for (let index = 0; index < total; index += 1) samples[index] = Math.sin(index / 9) * 0.08
  }
  for (let offset = 0; offset < total; offset += 2048) {
    const block = samples.subarray(offset, offset + 2048)
    media.fakeNow += Math.round((block.length / 16000) * 1000)
    processor.onaudioprocess({ inputBuffer: { getChannelData: () => block } })
  }
}

test('the panel is titled 语音 and renders the voice cards without Snippets', async () => {
  installFakeSpeech()
  const { container } = await renderPanel(makeFetch())
  assert.match(container.querySelector('.dsin-title').textContent, /语音/)
  assert.equal(container.textContent.includes('常用输入'), false)
  assert.equal(container.textContent.includes('Snippets'), false)
  assert.ok(views(container).length === 1)
  const titles = [...container.querySelectorAll('.dsin-panel-title')].map((element) => element.textContent)
  assert.ok(titles.includes('语音输入'))
  assert.ok(titles.includes('语音输出'))
  assert.ok(titles.includes('语音使用'))
  assert.equal(titles.includes('输入分析'), false)
  assert.equal(titles.includes('按工作区'), false)
  assertIconOnly(container)
})

test('the voice usage card shows today voice metrics and the dictation totals', async () => {
  const voiceInputs = {
    available: true,
    storagePath: '/tmp/voice-usage.json',
    usage: { today: 1, week: 2, month: 3, total: 4 },
    today: { date: '2026-12-23', count: 1, chars: 12, tokens: 5, durationMs: 2100 },
  }
  const { container } = await renderPanel(makeFetch({ stats: makeStatsPayload({ voice: true, voiceInputs }) }))
  const panel = [...container.querySelectorAll('.dsin-panel')]
    .find((element) => element.querySelector('.dsin-panel-title')?.textContent === '语音使用')
  assert.ok(panel)
  assert.match(panel.textContent, /今日语音输入/)
  assert.match(panel.textContent, /今日语音时长/)
  assert.match(panel.textContent, /3 秒/)
  assert.match(panel.textContent, /今日转写字符/)
  assert.match(panel.textContent, /插件听写记录：今日 1 次 · 近 7 天 2 次 · 近 30 天 3 次 · 累计 4 次/)
  assert.match(panel.textContent, /近 7 天 1 次 · 近 30 天 1 次/)
})

test('the voice output card lists voices and previews speech synthesis', async () => {
  const speech = installFakeSpeech()
  const { container } = await renderPanel(makeFetch())
  const panel = [...container.querySelectorAll('.dsin-panel')]
    .find((element) => element.querySelector('.dsin-panel-title')?.textContent === '语音输出')
  assert.ok(panel)
  assert.match(panel.textContent, /浏览器语音合成可用 · 2 个声音/)
  assert.doesNotMatch(panel.textContent, /语速|音调|试听/)
  const voiceSelect = panel.querySelector('select')
  assert.ok(voiceSelect)
  assert.equal(voiceSelect.getAttribute('aria-label'), 'Voice')
  assert.deepEqual([...voiceSelect.options].map((option) => option.value), ['', 'zh-voice', 'en-voice'])
  assert.equal(panel.querySelectorAll('input[type="range"]').length, 2)
  assert.equal(panel.querySelectorAll('input[type="range"]')[0].getAttribute('aria-label'), 'Speech rate')
  assert.equal(panel.querySelectorAll('input[type="range"]')[1].getAttribute('aria-label'), 'Pitch')
  await act(async () => { click(findControl(panel, 'Preview')) })
  assert.equal(speech.spoken.length, 1)
  assert.match(speech.spoken[0].text, /dsh-voice/)
  assert.ok(findControl(panel, 'Stop'))
  await act(async () => { click(findControl(panel, 'Stop')) })
  assert.ok(speech.cancelled.length >= 1)
  assert.ok(findControl(panel, 'Preview'))
  assertIconOnly(panel)
})

test('the Voice page shows the voice model configuration and prepares the local model', async () => {
  const calls = []
  const localBase = {
    id: 'sensevoice-local', name: 'SenseVoiceSmall (INT8)', location: 'host-local', languages: ['auto'],
    downloadSources: ['https://huggingface.co', 'https://hf-mirror.com'],
    setupEstimate: { recommendedDiskBytes: 1_000_000_000, expectedMemoryBytes: 1_000_000_000, minimumMinutes: 1, maximumMinutes: 10 },
  }
  const unprepared = speechCatalog({ providers: [{ ...localBase, preparation: { phase: 'unprepared' } }] })
  const downloading = speechCatalog({
    providers: [{ ...localBase, preparation: { phase: 'downloading', completedBytes: 1_048_576, totalBytes: 10_485_760 } }],
  })
  const base = makeFetch()
  const fetchImpl = async (url, init = {}) => {
    if (url === '/api/dsh.voice/speech') {
      if (init.method === 'POST') {
        const body = JSON.parse(init.body)
        calls.push(body)
        if (body.op === 'prepare') return { ok: true, status: 200, json: async () => downloading }
        return { ok: true, status: 200, json: async () => unprepared }
      }
      return { ok: true, status: 200, json: async () => unprepared }
    }
    return base(url, init)
  }
  const { container } = await renderPanel(fetchImpl)
  const panel = [...container.querySelectorAll('.dsin-panel')]
    .find((element) => element.querySelector('.dsin-panel-title')?.textContent === '语音输入')
  assert.ok(panel)
  assert.match(panel.textContent, /模型配置/)
  assert.match(panel.textContent, /识别器 ID/)
  assert.match(panel.textContent, /支持语言/)
  assert.match(panel.textContent, /预计磁盘/)
  assert.match(panel.textContent, /模型目录/)
  assert.match(panel.textContent, /sensevoice-local/)
  assert.match(panel.textContent, /\/tmp\/sensevoice/)
  const sourceSelect = findControl(panel, 'Download source')
  assert.ok(sourceSelect)
  assert.equal(sourceSelect.tagName, 'SELECT')
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, 'value').set
  await act(async () => {
    setter.call(sourceSelect, 'https://hf-mirror.com')
    sourceSelect.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  })
  await act(async () => { click(findControl(panel, 'Download local model')) })
  await flush()
  const prepared = calls.find((call) => call.op === 'prepare')
  assert.ok(prepared)
  assert.equal(prepared.providerId, 'sensevoice-local')
  assert.equal(prepared.downloadSource, 'https://hf-mirror.com')
  assert.match(panel.textContent, /正在下载模型/)
  assert.match(panel.textContent, /已下载 1\.0 MB \/ 10\.5 MB/)
  assertIconOnly(panel)
})

test('the voice usage card shows a load error and recovers through Retry', async () => {
  let failures = 1
  const base = makeFetch()
  const fetchImpl = async (url, init) => {
    if (url === '/api/dsh.voice' && failures > 0) {
      failures -= 1
      return { ok: false, status: 500, json: async () => ({ ok: false, error: 'offline' }) }
    }
    return base(url, init)
  }
  const { container } = await renderPanel(fetchImpl)
  assert.match(container.textContent, /加载失败/)
  const retry = findControl(container, 'Retry')
  assert.ok(retry)
  await act(async () => { click(retry) })
  await flush()
  assert.match(container.textContent, /今日语音输入/)
  assertIconOnly(container)
})

test('assistant replies can be read aloud from the assistant action', async () => {
  const speech = installFakeSpeech()
  const requests = []
  const fetchImpl = async (url, init) => {
    if (url === '/api/dsh.voice/message') {
      requests.push(JSON.parse(init.body))
      return { ok: true, status: 200, json: async () => ({ ok: true, text: '# 标题\n**你好** [链接](https://example.com)' }) }
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
  globalThis.fetch = fetchImpl
  const host = makeHost({})
  hosts.push(host)
  plugin.apply(host.ctx)
  const action = host.registrations.find((entry) => entry.options.name === 'conversation.chat.assistant-actions')
  assert.ok(action)
  const container = dom.window.document.createElement('div')
  dom.window.document.body.appendChild(container)
  const root = ReactDOMClient.createRoot(container)
  mounted.push(root)
  await act(async () => {
    root.render(React.createElement(action.component, { sessionId: 'session-1', messageId: 'message-1' }))
  })
  await flush()
  const button = container.querySelector('.dsin-tts-action')
  assert.ok(button)
  assert.equal(button.textContent.trim(), '')
  assert.equal(button.getAttribute('aria-label'), 'Read aloud')
  assert.equal(button.getAttribute('title'), 'Read aloud')
  await act(async () => { click(button) })
  await flush()
  assert.deepEqual(requests, [{ op: 'message-text', sessionId: 'session-1', messageId: 'message-1' }])
  assert.equal(speech.spoken.length, 1)
  assert.equal(speech.spoken[0].text, '标题\n你好 链接')
  assert.equal(button.getAttribute('aria-label'), 'Stop reading')
  await act(async () => { click(button) })
  await flush()
  assert.ok(speech.cancelled.length >= 1)
  assert.equal(button.getAttribute('aria-label'), 'Read aloud')
})

test('the composer voice entry streams speech and inserts phrases into the input box', async () => {
  const media = installFakeMedia()
  const snippet = { token: 'span' }
  const inserted = []
  const inputActions = {
    captureInsertion() { return snippet },
    insertText(text, span) { inserted.push({ text, span }); return true },
  }
  const requests = []
  const fetchImpl = async (url, init) => {
    if (url === '/api/dsh.voice/speech') {
      if (init?.method === 'POST') {
        const body = JSON.parse(init.body)
        requests.push(body)
        if (body.op === 'transcribe') {
          return {
            ok: true, status: 200,
            json: async () => ({
              ok: true, text: 'VOICE_HELLO', audioSeconds: 1, inferenceSeconds: 0.1,
              providerId: 'sensevoice-local',
            }),
          }
        }
        if (body.op === 'record') {
          return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true }) }
        }
        return { ok: true, status: 200, json: async () => speechCatalog() }
      }
      return { ok: true, status: 200, json: async () => speechCatalog() }
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
  const { container } = await renderVoice(fetchImpl, { inputActions })
  assert.equal(media.started, 1, 'clicking the voice entry starts listening immediately')
  assert.match(container.textContent, /正在听写/)
  const trigger = composerTrigger(container)
  assert.equal(trigger.getAttribute('aria-label'), 'Stop dictation')
  assert.equal(container.querySelector('.dsin-composer-menu'), null, 'no bottom compact panel exists')
  feedVoice(media, 'speech', { seconds: 1 })
  feedVoice(media, 'silence', { seconds: 0.7 })
  await flush()
  await flush()
  const transcribe = requests.find((request) => request.op === 'transcribe')
  assert.ok(transcribe)
  assert.equal(transcribe.providerId, 'sensevoice-local')
  assert.match(transcribe.audioBase64, /^[A-Za-z0-9+/]+=*$/)
  assert.deepEqual(inserted, [{ text: 'VOICE_HELLO', span: snippet }])
  await act(async () => { click(trigger) })
  await flush()
  await flush()
  const recorded = requests.find((request) => request.op === 'record')
  assert.ok(recorded)
  assert.equal(recorded.text, 'VOICE_HELLO')
  assert.equal(recorded.audioSeconds, 1)
  assert.match(container.textContent, /已插入到输入框/)
})

test('the composer voice entry streams partial text into an empty input box and revises it', async () => {
  const media = installFakeMedia()
  const listeners = new Set()
  const store = {
    draft: '',
    draftRev: 0,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setDraft(text) {
      store.draft = text
      store.draftRev += 1
      for (const listener of listeners) listener()
    },
  }
  const useInput = (selector) => React.useSyncExternalStore(store.subscribe, () => selector(store))
  const inputActions = {
    captureInsertion() { return { draftRev: store.draftRev } },
    insertText() { throw new Error('live streaming should update the draft instead of inserting') },
    setDraft: store.setDraft,
  }
  const transcripts = ['你好', '你好世界']
  let transcribeCalls = 0
  const fetchImpl = async (url, init) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body)
      if (body.op === 'record') return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true }) }
      if (body.op === 'transcribe') {
        const text = transcripts[Math.min(transcribeCalls, transcripts.length - 1)]
        transcribeCalls += 1
        return { ok: true, status: 200, json: async () => ({ ok: true, text, audioSeconds: 1, providerId: 'sensevoice-local' }) }
      }
      return { ok: true, status: 200, json: async () => speechCatalog() }
    }
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderVoice(fetchImpl, { inputActions, useInput })
  feedVoice(media, 'speech', { seconds: 1 })
  await flush()
  await flush()
  assert.equal(store.draft, '你好', 'the in-progress utterance appears in the input box')
  feedVoice(media, 'silence', { seconds: 0.7 })
  await flush()
  await flush()
  assert.equal(store.draft, '你好世界', 'the finished utterance replaces the partial text')
  await act(async () => { click(composerTrigger(container)) })
  await flush()
  await flush()
  assert.equal(store.draft, '你好世界')
})

test('an unprepared model shows a hint when the Inputs page is unavailable', async () => {
  const media = installFakeMedia()
  const localCatalog = speechCatalog({
    providers: [
      { id: 'sensevoice-local', name: 'SenseVoiceSmall (INT8)', location: 'host-local', languages: ['auto'], preparation: { phase: 'unprepared' } },
    ],
  })
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => localCatalog }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  await act(async () => { click(composerTrigger(container)) })
  await flush()
  assert.equal(media.started, 0, 'an unprepared model does not start listening')
  assert.match(container.textContent, /语音设置与语音记录在左侧「输入」页/)
  assert.equal(container.querySelector('.dsin-composer-menu'), null, 'no bottom panel opens')
})

test('single-clicking the voice trigger with an unprepared model opens the Inputs page', async () => {
  const selected = []
  const localCatalog = speechCatalog({
    providers: [
      { id: 'sensevoice-local', name: 'SenseVoiceSmall (INT8)', location: 'host-local', languages: ['auto'], preparation: { phase: 'unprepared' } },
    ],
  })
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => localCatalog }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
    services: {
      layout: {
        selectPanel(panelId) { selected.push(panelId) },
      },
    },
  })
  await act(async () => { click(composerTrigger(container)) })
  await flush()
  assert.deepEqual(selected, ['voice'])
  assert.equal(composerMenuOpen(container), false)
})

test('an insertion conflict keeps the transcript and the trigger opens the Inputs page', async () => {
  const media = installFakeMedia()
  const selected = []
  const fetchImpl = async (url, init) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body)
      if (body.op === 'transcribe') {
        return { ok: true, status: 200, json: async () => ({ ok: true, text: 'PENDING_TEXT', audioSeconds: 1, providerId: 'sensevoice-local' }) }
      }
      if (body.op === 'record') return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true }) }
      return { ok: true, status: 200, json: async () => speechCatalog() }
    }
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return { token: 'span' } }, insertText() { return false } },
    services: {
      layout: {
        selectPanel(panelId) { selected.push(panelId) },
      },
    },
  })
  const trigger = composerTrigger(container)
  await act(async () => { click(trigger) })
  await flush()
  feedVoice(media, 'speech', { seconds: 1 })
  feedVoice(media, 'silence', { seconds: 0.7 })
  await flush()
  await flush()
  assert.match(container.textContent, /草稿已变化/)
  assert.ok(container.querySelector('[data-voice-pending="true"]'))
  assert.equal(trigger.getAttribute('title'), 'Pending transcript')
  await act(async () => { click(trigger) })
  await flush()
  assert.deepEqual(selected, ['voice'], 'clicking the pending trigger opens the Voice page')
})

test('the composer voice entry reports permission errors', async () => {
  installFakeMedia({ permissionDenied: true })
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  assert.match(container.textContent, /没有拿到麦克风权限/)
})

test('the Inputs page shows a pending transcript and copies it', async () => {
  const media = installFakeMedia()
  const copied = []
  globalThis.navigator.clipboard = { writeText: async (text) => { copied.push(text) } }
  const speechRequests = []
  const fetchImpl = async (url, init) => {
    if (url === '/api/dsh.voice/speech') {
      if (init?.method === 'POST') {
        const body = JSON.parse(init.body)
        speechRequests.push(body)
        if (body.op === 'record') return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true }) }
        if (body.op === 'transcribe') {
          return { ok: true, status: 200, json: async () => ({ ok: true, text: 'PENDING_TEXT', audioSeconds: 1, providerId: 'sensevoice-local' }) }
        }
        return { ok: true, status: 200, json: async () => speechCatalog() }
      }
      return { ok: true, status: 200, json: async () => speechCatalog() }
    }
    if (url === '/api/dsh.voice') {
      return { ok: true, status: 200, json: async () => makeStatsPayload() }
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
  const { container: composer } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return { token: 'span' } }, insertText() { return false } },
  })
  feedVoice(media, 'speech', { seconds: 1 })
  feedVoice(media, 'silence', { seconds: 0.7 })
  await flush()
  await flush()
  assert.match(composer.textContent, /草稿已变化/)

  const { container } = await renderPanel(fetchImpl)
  assert.match(container.textContent, /待复制转写/)
  assert.match(container.querySelector('.dsin-voice-transcript').textContent, /PENDING_TEXT/)
  await act(async () => { click(findControl(container, 'Copy')) })
  await flush()
  assert.deepEqual(copied, ['PENDING_TEXT'])
  const record = speechRequests.find((request) => request.op === 'record')
  assert.ok(record)
  assert.equal(record.text, 'PENDING_TEXT')
  assert.equal(record.audioSeconds, 1)
  assert.doesNotMatch(container.textContent, /待复制转写/)
  assertIconOnly(container)
})

test('the composer voice trigger is keyboard reachable and starts listening', async () => {
  const media = installFakeMedia()
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  const trigger = composerTrigger(container)
  trigger.focus()
  assert.equal(dom.window.document.activeElement, trigger)
  assert.equal(trigger.getAttribute('aria-label'), 'Start dictation')
  await act(async () => { click(trigger) })
  await flush()
  assert.equal(media.started, 1)
})

test('the composer voice entry stops at the maximum duration and reports it', async () => {
  const media = installFakeMedia()
  const inserted = []
  const requests = []
  const fetchImpl = async (url, init) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body)
      requests.push(body)
      if (body.op === 'record') return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true }) }
      return { ok: true, status: 200, json: async () => ({ ok: true, text: 'AUTO_STOP_TEXT', audioSeconds: 0.2, providerId: 'sensevoice-local' }) }
    }
    return { ok: true, status: 200, json: async () => speechCatalog({ maxDurationSeconds: 0.2 }) }
  }
  const { container } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return { token: 'span' } }, insertText(text) { inserted.push(text); return true } },
  })
  feedVoice(media, 'speech', { seconds: 1 })
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)) })
  await flush()
  await flush()
  assert.ok(requests.some((request) => request.op === 'transcribe'))
  assert.deepEqual(inserted, ['AUTO_STOP_TEXT'])
  assert.match(container.textContent, /听写已达到最长 0\.2 秒/)
})

test('the composer voice entry cancels recording when the page is hidden', async () => {
  const media = installFakeMedia()
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  Object.defineProperty(dom.window.document, 'visibilityState', { value: 'hidden', configurable: true })
  Object.defineProperty(dom.window.document, 'hidden', { value: true, configurable: true })
  await act(async () => { dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange')) })
  await flush()
  assert.equal(media.tracksStopped > 0, true)
  assert.equal(composerMenuOpen(container), false)
  assert.match(container.textContent, /页面被隐藏，听写已取消/)
})

test('the composer voice entry localizes local speech failure codes', async () => {
  const media = installFakeMedia()
  const fetchImpl = async (url, init) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    if (init?.method === 'POST') {
      return { ok: false, status: 504, json: async () => ({ ok: false, error: 'inference timed out', code: 'timeout' }) }
    }
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return { token: 'span' } }, insertText() { return true } },
  })
  feedVoice(media, 'speech', { seconds: 1 })
  feedVoice(media, 'silence', { seconds: 0.7 })
  await flush()
  await flush()
  assert.match(container.textContent, /语音识别超时/)
  assert.doesNotMatch(container.textContent, /inference timed out/)
})

test('the composer voice entry reports a busy microphone', async () => {
  installFakeMedia()
  globalThis.navigator.mediaDevices = {
    async getUserMedia() {
      const error = new Error('busy')
      error.name = 'NotReadableError'
      throw error
    },
  }
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  assert.match(container.textContent, /麦克风被其他应用占用/)
})

test('unmounting during streaming drops pending transcription and insertion', async () => {
  const media = installFakeMedia()
  const releases = []
  const transcribeCalls = []
  const inserted = []
  const fetchImpl = async (url, init) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body)
      if (body.op === 'transcribe') {
        transcribeCalls.push(body)
        return new Promise((resolve) => {
          releases.push(() => resolve({
            ok: true, status: 200,
            json: async () => ({ ok: true, text: 'UNMOUNTED', audioSeconds: 1 }),
          }))
        })
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, text: 'UNMOUNTED', audioSeconds: 1 }) }
    }
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container, root } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return { token: 'span' } }, insertText(text) { inserted.push(text); return true } },
  })
  feedVoice(media, 'speech', { seconds: 1 })
  await flush()
  assert.ok(transcribeCalls.length > 0)
  const index = mounted.indexOf(root)
  if (index >= 0) mounted.splice(index, 1)
  await act(async () => { root.unmount() })
  await act(async () => {
    for (const release of releases) release()
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
  await flush()
  assert.deepEqual(inserted, [])
})

test('the composer voice entry cancels recording on window blur', async () => {
  const media = installFakeMedia()
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  await act(async () => { dom.window.dispatchEvent(new dom.window.Event('blur')) })
  await flush()
  assert.equal(media.tracksStopped > 0, true)
  assert.equal(composerMenuOpen(container), false)
  assert.match(container.textContent, /窗口失去焦点，听写已取消/)
})

test('the composer loads the speech catalog on mount for one-click recording', async () => {
  const speechRequests = []
  const fetchImpl = async (url, init) => {
    if (url === '/api/dsh.voice/speech') {
      speechRequests.push(init?.method ?? 'GET')
      return { ok: true, status: 200, json: async () => speechCatalog() }
    }
    throw new Error(`unexpected fetch: ${url}`)
  }
  await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  assert.equal(speechRequests.length, 1)
})

test('clicking the voice trigger again stops, transcribes and inserts', async () => {
  const media = installFakeMedia()
  const inserted = []
  const requests = []
  const fetchImpl = async (url, init) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    if (init?.method === 'POST') {
      const body = JSON.parse(init.body)
      requests.push(body)
      if (body.op === 'record') return { ok: true, status: 200, json: async () => ({ ok: true, recorded: true }) }
      return { ok: true, status: 200, json: async () => ({ ok: true, text: 'TOGGLE_TEXT', audioSeconds: 1, providerId: 'sensevoice-local' }) }
    }
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderVoice(fetchImpl, {
    inputActions: { captureInsertion() { return { token: 'span' } }, insertText(text) { inserted.push(text); return true } },
  })
  const trigger = composerTrigger(container)
  assert.match(container.textContent, /正在听写/)
  feedVoice(media, 'speech', { seconds: 1 })
  await act(async () => { click(trigger) })
  await flush()
  await flush()
  assert.ok(requests.some((request) => request.op === 'transcribe'))
  assert.deepEqual(inserted, ['TOGGLE_TEXT'])
  assert.equal(composerMenuOpen(container), false)
})

test('the composer keeps polling an active model download and shows the trigger state', async () => {
  let gets = 0
  const localBase = {
    id: 'sensevoice-local', name: 'SenseVoiceSmall (INT8)', location: 'host-local', languages: ['auto'],
    downloadSources: ['https://huggingface.co', 'https://hf-mirror.com'],
  }
  const downloading = speechCatalog({
    providers: [{ ...localBase, preparation: { phase: 'downloading', completedBytes: 1024, totalBytes: 4096 } }],
  })
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    gets += 1
    return { ok: true, status: 200, json: async () => downloading }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  assert.equal(composerTrigger(container).getAttribute('title'), 'Preparing model')
  const afterMount = gets
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1700)) })
  assert.ok(gets > afterMount, 'preparation progress polling continues in the background')
  assert.equal(composerTrigger(container).getAttribute('title'), 'Preparing model')
})

test('clicking the voice trigger starts recording immediately', async () => {
  const media = installFakeMedia()
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  const trigger = composerTrigger(container)
  assert.equal(trigger.textContent.trim(), '', 'the composer voice trigger is icon-only')
  await act(async () => {
    trigger.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 }))
  })
  await flush()
  assert.equal(media.started, 1, 'a single click starts listening without a double-click window')
  assert.equal(composerMenuOpen(container), false, 'single click starts without opening the panel')
})

test('the microphone request is issued inside the click gesture', async () => {
  const media = installFakeMedia()
  let inDispatch = false
  let observedInGesture = false
  let constraints = null
  const original = globalThis.navigator.mediaDevices.getUserMedia
  globalThis.navigator.mediaDevices.getUserMedia = async (options) => {
    observedInGesture = inDispatch
    constraints = options
    media.events.push('getUserMedia')
    return original(options)
  }
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  await act(async () => {
    inDispatch = true
    composerTrigger(container).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 }))
    inDispatch = false
  })
  await flush()
  assert.equal(observedInGesture, true, 'getUserMedia is called while the click is still being handled')
  assert.deepEqual(constraints, { audio: { echoCancellation: true, noiseSuppression: true }, video: false })
  assert.equal(media.started, 1)
  assert.deepEqual(media.events, ['getUserMedia', 'audioContext'], 'the microphone request starts before the audio context is created')
})

test('a rejected audio constraint retries with simple audio-only constraints', async () => {
  const media = installFakeMedia()
  const seen = []
  const original = globalThis.navigator.mediaDevices.getUserMedia
  globalThis.navigator.mediaDevices.getUserMedia = async (options) => {
    seen.push(options)
    if (seen.length === 1) {
      const error = new Error('constraints')
      error.name = 'OverconstrainedError'
      throw error
    }
    return original(options)
  }
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  await act(async () => { click(composerTrigger(container)) })
  await flush()
  assert.equal(seen.length, 2)
  assert.deepEqual(seen[1], { audio: true })
  assert.equal(media.processors.length, 1, 'the capture connects after the retry')
})

test('an insecure page reports that HTTPS is required for the microphone', async () => {
  const media = installFakeMedia()
  dom.window.isSecureContext = false
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  await act(async () => { click(composerTrigger(container)) })
  await flush()
  assert.equal(media.started, 0)
  assert.match(container.textContent, /HTTPS/)
  assert.match(container.textContent, /麦克风/)
})

test('permission denial inside an in-app browser adds a browser hint', async () => {
  installFakeMedia({ permissionDenied: true })
  Object.defineProperty(globalThis.navigator, 'userAgent', {
    value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) MicroMessenger/8.0',
    configurable: true,
  })
  const fetchImpl = async (url) => {
    if (url !== '/api/dsh.voice/speech') throw new Error(`unexpected fetch: ${url}`)
    return { ok: true, status: 200, json: async () => speechCatalog() }
  }
  const { container } = await renderComposer(fetchImpl, {
    inputActions: { captureInsertion() { return null }, insertText() { return true } },
  })
  await act(async () => { click(composerTrigger(container)) })
  await flush()
  assert.match(container.textContent, /没有拿到麦克风权限/)
  assert.match(container.textContent, /Safari 或 Chrome/)
})

