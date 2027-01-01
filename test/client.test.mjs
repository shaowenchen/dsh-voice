import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const clientSource = readFileSync(fileURLToPath(new URL('../lib/client.js', import.meta.url)), 'utf8')

const ReactStub = {
  createElement(type, props, ...children) {
    return { type, props: props ?? null, children }
  },
  Fragment: Symbol('Fragment'),
  useState() { throw new Error('useState is not available in the registration test') },
  useEffect() { throw new Error('useEffect is not available in the registration test') },
  useMemo() { throw new Error('useMemo is not available in the registration test') },
  useCallback() { throw new Error('useCallback is not available in the registration test') },
  useRef() { throw new Error('useRef is not available in the registration test') },
}

function makeDocument() {
  const head = {
    children: [],
    appendChild(element) {
      element.parentNode = head
      head.children.push(element)
    },
    removeChild(element) {
      head.children = head.children.filter((child) => child !== element)
      element.parentNode = null
    },
  }
  return {
    head,
    createElement() {
      return {
        attributes: {},
        textContent: '',
        parentNode: null,
        setAttribute(name, value) {
          this.attributes[name] = value
        },
      }
    },
  }
}

function loadPlugin() {
  let registration = null
  const windowStub = {
    __ModuleLoader__: {
      load(entry) {
        registration = entry
      },
    },
  }
  new Function('window', clientSource)(windowStub)
  assert.ok(registration, 'the bundle registers a module factory')
  assert.equal(registration.id, 'dsh-voice')
  const plugin = registration.factory((specifier) => {
    if (specifier === 'react') return ReactStub
    throw new Error(`unexpected client dependency: ${specifier}`)
  })
  return plugin
}

function makeCtx() {
  const registrations = []
  const locales = new Map()
  const disposers = []
  return {
    ctx: {
      get() {
        return undefined
      },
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
        inject(_name, callback) {
          return callback()
        },
        register(options, component) {
          registrations.push({ options, component })
          return () => {}
        },
      },
    },
    registrations,
    locales,
    dispose() {
      while (disposers.length > 0) disposers.pop()()
    },
  }
}

test('the client bundle registers localized dictionaries, sidebar/main slots and the composer entry', () => {
  const originalDocument = globalThis.document
  const document = makeDocument()
  globalThis.document = document
  try {
    const plugin = loadPlugin()
    assert.equal(plugin.name, 'dsh-voice')
    assert.deepEqual(plugin.inject, ['slots', 'locale'])

    const { ctx, registrations, locales, dispose } = makeCtx()
    plugin.apply(ctx)
    assert.equal(document.head.children.length, 1, 'one style element is installed')
    assert.deepEqual([...locales.keys()], ['dshVoice'])
    const dictionaries = locales.get('dshVoice')
    assert.ok(dictionaries.zh && dictionaries.en)
    assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort())

    // Every visible label used by the panel must exist in both dictionaries.
    for (const key of [
      'panel.title', 'panel.subtitle', 'panel.back', 'panel.backTitle', 'panel.refresh', 'panel.refreshTitle',
      'panel.loadError', 'panel.refreshing', 'panel.cacheNote',
      'panel.scanDetails', 'panel.scanDetailsTitle', 'panel.scanWarning', 'panel.scanFailedWarning', 'panel.privacyNote',
      'period.week', 'period.weekTitle', 'period.month', 'period.monthTitle',
      'view.label', 'view.stats',
      'composer.button', 'composer.title', 'composer.loading', 'composer.loadError', 'composer.retry',
      'composer.empty', 'composer.emptyHint', 'composer.openPanel', 'composer.note', 'composer.inserted',
      'composer.copiedFallback', 'composer.copyFailed',
      'voice.button', 'voice.title', 'voice.settingsTitle', 'voice.settingsSub', 'voice.openSettings',
      'voice.settingsHint', 'voice.refresh', 'voice.conflictSaved', 'voice.pendingTitle',
      'voice.pendingSettingsHint', 'voice.dismiss', 'voice.lastNoticeTitle', 'voice.ariaStart', 'voice.requesting', 'voice.recording', 'voice.transcribing',
      'voice.stop', 'voice.cancel', 'voice.close', 'voice.retry', 'voice.insert', 'voice.copy',
      'voice.copied', 'voice.copyFailed', 'voice.inserted', 'voice.insertFallback', 'voice.conflict', 'voice.empty',
      'voice.loading', 'voice.loadError', 'voice.unavailable', 'voice.permission', 'voice.permissionInApp',
      'voice.insecure', 'voice.audioBlocked', 'voice.deviceMissing',
      'voice.unsupported', 'voice.interrupted', 'voice.tooLarge', 'voice.tooLong', 'voice.providerReady',
      'voice.providerUnprepared', 'voice.providerDownloading', 'voice.providerChecking', 'voice.providerLoading',
      'voice.providerWaking', 'voice.providerCancelling', 'voice.providerCancelled', 'voice.providerFailed',
      'voice.prepare', 'voice.prepareTitle', 'voice.preparing', 'voice.cancelPrepare', 'voice.cancelPrepareTitle', 'voice.localEstimate',
      'voice.noProvider', 'voice.note', 'voice.start',
      'voice.locationLocal', 'voice.downloadProgress', 'voice.cancelRecording',
      'voice.settings', 'voice.ariaStop', 'voice.ariaPending', 'voice.ariaSetup', 'voice.transcript',
      'voice.cancelledHidden', 'voice.cancelledBlur', 'voice.ariaClosePanel', 'voice.pendingHint',
      'voice.downloadSource', 'voice.downloadSourceAuto', 'voice.deviceBusy',
      'voice.fail.invalidAudio', 'voice.fail.timeout', 'voice.fail.cancelled',
      'voice.fail.speechUnavailable', 'voice.fail.unknown',
            'voice.usageTitle', 'voice.usageSub', 'voice.usageTotals', 'voice.usageToday',
      'voice.configTitle', 'voice.configProvider', 'voice.configId', 'voice.configLanguages',
      'voice.configDisk', 'voice.configMemory', 'voice.configSources', 'voice.configRoot',
      'voice.usageError', 'voice.usageEmpty', 'voice.usageNote',
      'voice.outputTitle', 'voice.outputSub', 'voice.outputReady', 'voice.outputUnsupported',
      'voice.outputVoice', 'voice.outputVoiceAuto', 'voice.outputVoiceAutoTitle', 'voice.outputRate', 'voice.outputPitch',
      'voice.outputSample', 'voice.outputStop', 'voice.outputRead', 'voice.outputReadStop',
      'voice.outputLoading', 'voice.outputSampleText', 'voice.outputEmpty', 'voice.outputNote',
      'voice.outputError', 'voice.usageSummaryTitle', 'voice.usageSummarySub', 'voice.usageCount',
      'voice.usageDuration', 'voice.usageChars', 'voice.usageTokens', 'voice.usageDictation',
      'voice.usageRange', 'voice.usageLoading',
      'analysis.title', 'analysis.sub', 'analysis.topics', 'analysis.features', 'analysis.languages',
      'analysis.lengths', 'analysis.insights', 'analysis.streak', 'analysis.streakHint', 'analysis.bestDay',
      'analysis.bestDayHint', 'analysis.average', 'analysis.averageHint', 'analysis.peakHour',
      'analysis.peakHourHint', 'analysis.maxChars', 'analysis.maxCharsHint', 'analysis.weekday', 'analysis.note',
      'analysis.empty', 'analysis.unit.count', 'analysis.unit.chars', 'analysis.dayUnit',
      'analysis.topic.debug', 'analysis.topic.review', 'analysis.topic.translate', 'analysis.topic.plan',
      'analysis.topic.research', 'analysis.topic.ops', 'analysis.topic.explain', 'analysis.topic.implement',
      'analysis.topic.summarize', 'analysis.topic.polish', 'analysis.topic.other',
      'analysis.feature.question', 'analysis.feature.code', 'analysis.feature.link', 'analysis.feature.file',
      'analysis.feature.command', 'analysis.language.cjk', 'analysis.language.latin', 'analysis.language.mixed',
      'analysis.language.none', 'analysis.length.short', 'analysis.length.medium', 'analysis.length.long',
      'analysis.weekday.0', 'analysis.weekday.1', 'analysis.weekday.2', 'analysis.weekday.3',
      'analysis.weekday.4', 'analysis.weekday.5', 'analysis.weekday.6',
      'type.all', 'type.text', 'type.voice', 'type.other',
      'stats.inputTitle', 'stats.inputScope', 'stats.sessionTitle', 'stats.sessionScope',
      'stat.voiceDuration', 'stat.voiceDurationHint', 'stat.sessions', 'stat.activeDuration',
      'stat.voiceSummaryFoot',
      'trend.title', 'trend.tooltip.all', 'trend.tooltip.text', 'trend.tooltip.voice', 'trend.tooltip.other',
      'trend.summary.all', 'trend.summary.text', 'trend.summary.voice', 'trend.summary.other',
      'metric.count', 'metric.chars', 'metric.tokens', 'metric.duration',
      'hourly.title', 'hourly.tooltip', 'breakdown.workspaceTitle', 'breakdown.modelTitle',
      'breakdown.empty', 'duration.seconds', 'duration.hm',
    ]) {
      assert.equal(typeof dictionaries.zh[key], 'string', `missing zh key ${key}`)
      assert.equal(typeof dictionaries.en[key], 'string', `missing en key ${key}`)
    }
    assert.equal(dictionaries.zh['panel.title'], '语音')
    assert.match(dictionaries.zh['stat.voiceDuration'], /语音时长/)
    assert.equal(dictionaries.zh['voice.prepare'], '下载')
    assert.equal(dictionaries.en['voice.prepare'], 'Download')
    assert.equal(dictionaries.en['voice.prepareTitle'], 'Download local model')
    assert.equal(dictionaries.zh['voice.cancelPrepare'], '取消')
    assert.equal(dictionaries.en['voice.cancelPrepare'], 'Cancel')
    assert.equal(dictionaries.zh['voice.refresh'], '刷新')
    assert.equal(dictionaries.en['voice.refresh'], 'Refresh')
    assert.equal(dictionaries.zh['panel.back'], '返回')
    assert.equal(dictionaries.en['panel.back'], 'Back')
    assert.equal(dictionaries.zh['panel.scanDetails'], '详情')
    assert.equal(dictionaries.en['panel.scanDetails'], 'Details')
    assert.equal(dictionaries.zh['period.week'], '7天')
    assert.equal(dictionaries.en['period.week'], '7d')
    assert.equal(dictionaries.zh['period.month'], '30天')
    assert.equal(dictionaries.en['period.month'], '30d')

    assert.equal(registrations.length, 4)
    const sidebar = registrations.find((entry) => entry.options.name === 'sidebar.panellist')
    const main = registrations.find((entry) => entry.options.name === 'main')
    const composerEntries = registrations.filter((entry) => entry.options.name === 'conversation.composer.dock')
    const assistantActions = registrations.filter((entry) => entry.options.name === 'conversation.chat.assistant-actions')
    const composer = composerEntries[0]
    assert.ok(sidebar, 'sidebar entry registered')
    assert.ok(main, 'main panel registered')
    assert.ok(composer, 'composer entry registered')
    assert.equal(composerEntries.length, 1, 'one merged composer entry is registered')
    assert.equal(assistantActions.length, 1, 'assistant read-aloud action is registered')
    assert.equal(assistantActions[0].options.id, 'dsh-voice-read-aloud')
    assert.equal(sidebar.options.id, 'voice')
    assert.equal(sidebar.options.locale, 'dshVoice')
    assert.equal(sidebar.options.label(), '语音')
    assert.equal(main.options.key, 'voice')
    assert.equal(typeof main.component, 'function')
    assert.equal(composer.options.id, 'dsh-voice-entry')
    assert.equal(composer.options.order, 2)
    assert.equal(composer.options.label(), '语音输入')
    assert.equal(typeof composer.component, 'function')
    assert.match(clientSource, /function ComposerVoicePanel/)
    assert.equal(clientSource.includes('data-composer-view-panel'), false, 'the bottom compact panel is removed')
    const render = (node) => (node && typeof node.type === 'function' ? render(node.type(node.props)) : node)
    const icon = render(sidebar.component({ size: 18 }))
    assert.equal(icon.type, 'svg')

    dispose()
    assert.equal(document.head.children.length, 0, 'disposal removes the installed style')
  } finally {
    if (originalDocument === undefined) delete globalThis.document
    else globalThis.document = originalDocument
  }
})

test('the primary button uses host fill/foreground tokens', () => {
  assert.match(clientSource, /--dsw-alias-button-primary-fill/)
  assert.match(clientSource, /--dsw-alias-label-primary-foreground/)
})

test('the client source does not import a Harness Client package', () => {
  assert.equal(/require\(['"]@deepseek-ai\//.test(clientSource), false)
  assert.equal(/from ['"]@deepseek-ai\//.test(clientSource), false)
  assert.match(clientSource, /api\/dsh\.voice/)
})

test('plugin manager locale metadata uses the Inputs title and new description', () => {
  const zh = JSON.parse(readFileSync(fileURLToPath(new URL('../locale/zh.json', import.meta.url)), 'utf8'))
  const en = JSON.parse(readFileSync(fileURLToPath(new URL('../locale/en.json', import.meta.url)), 'utf8'))
  assert.equal(zh.meta.title, '语音')
  assert.equal(en.meta.title, 'Voice')
  assert.match(zh.meta.description, /本地语音输入与朗读输出/)
  assert.match(en.meta.description, /Local voice input and read-aloud output/)
})
