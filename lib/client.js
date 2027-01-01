/**
 * dsh-voice — browser half.
 *
 * Sidebar entry "输入" opening the input-statistics panel: today's
 * text/voice/other counts, characters, rough tokens, voice duration, active
 * sessions/time, 7/30-day trends, hourly and workspace/model breakdowns, plus
 * plugin voice-dictation usage.
 *
 * The composer dock entry provides local SenseVoice voice dictation; the
 * plugin voice-usage file stores only counts, duration, and transcript lengths.
 */
window.__ModuleLoader__.load({
  id: 'dsh-voice',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } = React

    const NS = 'dshVoice'
    const PANEL_ID = 'voice'
    const API = '/api/dsh.voice'

    const ANALYSIS_TOPIC_ORDER = ['debug', 'review', 'translate', 'plan', 'research', 'ops', 'explain', 'implement', 'summarize', 'polish', 'other']
    const ANALYSIS_FEATURE_ORDER = ['question', 'code', 'link', 'file', 'command']
    const ANALYSIS_LANGUAGE_ORDER = ['cjk', 'latin', 'mixed', 'none']
    const ANALYSIS_LENGTH_ORDER = ['short', 'medium', 'long']
    const SPEECH_API = '/api/dsh.voice/speech'

    const ZH = {
      'panel.title': '语音',
      'panel.subtitle': '本地语音输入与朗读输出',
      'view.label': '视图',
      'view.stats': '输入统计',
      'panel.privacyNote': '隐私：会话输入只聚合数量、时长与元数据，不保存或展示正文。',
      'analysis.title': '输入分析',
      'analysis.sub': '近 30 天 · 本地关键词启发式，仅保存聚合计数，不保存正文',
      'analysis.topics': '输入主题',
      'analysis.features': '输入特征',
      'analysis.languages': '语言构成',
      'analysis.lengths': '长度分布',
      'analysis.insights': '每日洞察',
      'analysis.streak': '当前连续输入',
      'analysis.streakHint': '近 30 天最长 {days} 天',
      'analysis.bestDay': '近 30 天最佳日',
      'analysis.bestDayHint': '{chars} 字符 · ~{tokens} tokens',
      'analysis.average': '活跃日均输入',
      'analysis.averageHint': '{count} 条/天 · 活跃 {days} 天',
      'analysis.peakHour': '高峰时段',
      'analysis.peakHourHint': '{count} 条',
      'analysis.maxChars': '最长单次输入',
      'analysis.maxCharsHint': '字符',
      'analysis.weekday': '星期分布',
      'analysis.note': '主题与特征由本地关键词规则判断（可多标签）；只保存聚合数量，不保存、不上传输入正文。',
      'analysis.empty': '还没有可分析的人类输入',
      'analysis.unit.count': '条',
      'analysis.unit.chars': '字符',
      'analysis.dayUnit': '天',
      'analysis.topic.debug': '排错 / 修复',
      'analysis.topic.review': '审查 / 优化',
      'analysis.topic.translate': '翻译',
      'analysis.topic.plan': '规划 / 设计',
      'analysis.topic.research': '调研 / 比较',
      'analysis.topic.ops': '部署 / 运维',
      'analysis.topic.explain': '解释 / 提问',
      'analysis.topic.implement': '实现 / 编写',
      'analysis.topic.summarize': '总结 / 摘要',
      'analysis.topic.polish': '润色 / 改写',
      'analysis.topic.other': '其他',
      'analysis.feature.question': '提问',
      'analysis.feature.code': '代码片段',
      'analysis.feature.link': '链接',
      'analysis.feature.file': '文件路径',
      'analysis.feature.command': '斜杠命令',
      'analysis.language.cjk': '中文为主',
      'analysis.language.latin': '英文为主',
      'analysis.language.mixed': '中英混合',
      'analysis.language.none': '无文本',
      'analysis.length.short': '短（<80 字）',
      'analysis.length.medium': '中（80–399 字）',
      'analysis.length.long': '长（≥400 字）',
      'analysis.weekday.0': '日',
      'analysis.weekday.1': '一',
      'analysis.weekday.2': '二',
      'analysis.weekday.3': '三',
      'analysis.weekday.4': '四',
      'analysis.weekday.5': '五',
      'analysis.weekday.6': '六',
      'composer.button': '输入',
      'composer.title': '输入',
      'composer.loading': '正在读取常用输入…',
      'composer.loadError': '加载失败：{message}',
      'composer.retry': '重试',
      'composer.empty': '还没有常用输入',
      'composer.emptyHint': '在左侧栏的「输入」主面板中添加或管理常用输入。',
      'composer.openPanel': '打开输入面板',
      'composer.note': '点击条目插入到当前输入框；输入框不可用时复制到剪贴板。',
      'composer.inserted': '已插入到输入框',
      'composer.copiedFallback': '插入失败，已复制到剪贴板',
      'composer.copyFailed': '复制失败，请在「输入」面板中打开该模板后复制',
      'voice.button': '语音输入',
      'voice.title': '语音输入',
      'voice.settingsTitle': '语音输入',
      'voice.settingsSub': '本地模型、下载源与存储位置',
      'voice.openSettings': '打开语音设置',
      'voice.settingsHint': '语音设置与语音记录在左侧「输入」页。',
      'voice.conflictSaved': '草稿已变化，转写已保存到「输入」页，可复制使用。',
      'voice.pendingTitle': '待复制转写',
      'voice.pendingSettingsHint': '草稿变化导致未能插入输入框；可复制后在对话输入框中粘贴。',
      'voice.dismiss': '忽略',
      'voice.lastNoticeTitle': '最近一次听写',
      'voice.refresh': '刷新',
      'voice.refreshTitle': '刷新状态',
      'voice.ariaStart': '开始语音输入',
      'voice.requesting': '正在请求麦克风权限…',
      'voice.recording': '正在听写…',
      'voice.transcribing': '正在识别…',
      'voice.stop': '停止听写',
      'voice.streaming': '边说边识别，停顿后自动写入输入框。',
      'voice.edited': '输入框被手动修改，已切换为逐段插入。',
      'voice.cancel': '取消',
      'voice.close': '关闭',
      'voice.retry': '重试',
      'voice.insert': '插入',
      'voice.copy': '复制',
      'voice.copied': '已复制到剪贴板',
      'voice.copyFailed': '复制失败，请手动选择文本复制',
      'voice.inserted': '已插入到输入框',
      'voice.insertFallback': '已复制到剪贴板（无法插入当前输入框）',
      'voice.conflict': '草稿已变化，请再次点击「插入」',
      'voice.empty': '没有识别到语音内容',
      'voice.loading': '正在读取语音能力…',
      'voice.loadError': '语音输入不可用：{message}',
      'voice.unavailable': '语音服务尚未就绪，请稍后重试。',
      'voice.permission': '没有拿到麦克风权限。请在浏览器站点设置中允许本页面使用麦克风（iPhone 还可在 设置 › Safari › 麦克风 中检查），然后重新点击麦克风。',
      'voice.permissionInApp': '当前像是内置浏览器：请改用 Safari 或 Chrome 打开本页面。',
      'voice.insecure': '当前页面不是 HTTPS，手机浏览器禁止使用麦克风；请用 https:// 地址打开本页面。',
      'voice.audioBlocked': '浏览器阻止了音频采集，请轻点麦克风后重试。',
      'voice.deviceMissing': '没有找到可用的麦克风。',
      'voice.unsupported': '当前浏览器不支持语音输入（需要 localhost/HTTPS 和 Web Audio）。',
      'voice.interrupted': '语音输入被中断。',
      'voice.tooLarge': '听写超过大小限制，请缩短后再试。',
      'voice.tooLong': '听写已达到最长 {seconds} 秒，已自动停止。',
      'voice.providerReady': '可用',
      'voice.providerUnprepared': '尚未下载模型',
      'voice.providerDownloading': '正在下载模型…',
      'voice.providerChecking': '正在检查…',
      'voice.providerLoading': '正在加载…',
      'voice.providerWaking': '正在唤醒…',
      'voice.providerCancelling': '正在取消…',
      'voice.providerCancelled': '已取消准备',
      'voice.providerFailed': '准备失败：{message}',
      'voice.prepare': '下载',
      'voice.prepareTitle': '下载本地模型',
      'voice.preparing': '正在准备…',
      'voice.cancelPrepare': '取消',
      'voice.cancelPrepareTitle': '取消准备',
      'voice.localEstimate': '约 {size}，预计 {minutes} 分钟',
      'voice.noProvider': '没有可用的语音识别器。',
      'voice.note': '点击对话输入框旁的麦克风图标开始或停止听写；语音在本机用 SenseVoice 模型边说边转写，停顿后自动写入输入框。模型配置、下载与语音统计见本页；本插件不保存音频或转写正文，只记录次数、时长和转写长度。',
      'voice.outputTitle': '语音输出',
      'voice.outputSub': '用浏览器系统语音朗读助手回复',
      'voice.outputReady': '浏览器语音合成可用 · {count} 个声音',
      'voice.outputUnsupported': '当前浏览器不支持语音合成（SpeechSynthesis）。',
      'voice.outputVoice': '声音',
      'voice.outputVoiceAuto': '自动',
      'voice.outputVoiceAutoTitle': '自动（跟随系统）',
      'voice.outputRate': '语速',
      'voice.outputPitch': '音调',
      'voice.outputSample': '试听',
      'voice.outputStop': '停止',
      'voice.outputRead': '朗读',
      'voice.outputReadStop': '停止朗读',
      'voice.outputLoading': '正在读取回复…',
      'voice.outputSampleText': '你好，我是 dsh-voice，现在用浏览器语音合成朗读这条示例。',
      'voice.outputEmpty': '这条回复没有可朗读的文本。',
      'voice.outputNote': '朗读使用浏览器内置语音合成，文本只在本机处理，不会上传；每条完成的助手回复下方都有朗读按钮。',
      'voice.outputError': '朗读失败：{message}',
      'voice.usageSummaryTitle': '语音使用',
      'voice.usageSummarySub': '今日语音输入与会话语音统计 · 会话日志无音频事件时采用本插件听写记录',
      'voice.usageCount': '今日语音输入',
      'voice.usageDuration': '今日语音时长',
      'voice.usageChars': '今日转写字符',
      'voice.usageTokens': '今日转写 Token（估算）',
      'voice.usageDictation': '插件听写记录：今日 {today} 次 · 近 7 天 {week} 次 · 近 30 天 {month} 次 · 累计 {total} 次',
      'voice.usageRange': '近 7 天 {week} 次 · 近 30 天 {month} 次',
      'voice.usageLoading': '正在读取语音使用统计…',
      'voice.configTitle': '模型配置',
      'voice.configProvider': '识别器',
      'voice.configId': '识别器 ID',
      'voice.configLanguages': '支持语言',
      'voice.configDisk': '预计磁盘',
      'voice.configMemory': '预计内存',
      'voice.configSources': '下载源',
      'voice.configRoot': '模型目录',
      'voice.start': '开始听写',
      'voice.locationLocal': '本机',
      'voice.downloadProgress': '已下载 {done} / {total}',
      'voice.cancelRecording': '取消听写',
      'voice.settings': '语音设置',
      'voice.ariaStop': '停止听写',
      'voice.ariaPending': '有未插入的转写，点击查看',
      'voice.ariaSetup': '语音输入设置',
      'voice.transcript': '转写文本',
      'voice.cancelledHidden': '页面被隐藏，听写已取消。',
      'voice.cancelledBlur': '窗口失去焦点，听写已取消。',
      'voice.ariaClosePanel': '关闭语音面板',
      'voice.pendingHint': '先插入或复制当前转写，再开始新的听写。',
      'voice.downloadSource': '下载源',
      'voice.downloadSourceAuto': '自动选择',
      'voice.deviceBusy': '麦克风被其他应用占用。',
      'voice.fail.invalidAudio': '语音格式或大小不符合要求。',
      'voice.fail.timeout': '语音识别超时。',
      'voice.fail.serviceError': '语音识别服务返回了错误。',
      'voice.fail.cancelled': '语音识别已取消。',
      'voice.fail.speechUnavailable': '语音服务尚未就绪，请稍后重试。',
      'voice.fail.unknown': '语音识别失败：{message}',
      'voice.usageTitle': '语音听写',
      'voice.usageSub': '本插件语音听写 · 会话日志无音频事件时用于“语音”统计',
      'voice.usageTotals': '今日 {today} 次 · 近 7 天 {week} 次 · 近 30 天 {month} 次 · 累计 {total} 次',
      'voice.usageToday': '今日 {count} 次 · 时长 {duration} · 转写 {chars} 字符 · ~{tokens} tokens',
      'voice.usageError': '语音使用记录读取失败：{message}',
      'voice.usageEmpty': '还没有语音听写记录',
      'voice.usageNote': '统计本插件语音听写的次数、时长与转写长度（不保存正文）；发送后的转写文本仍会被会话扫描计为文字输入。',
      'panel.back': '返回',
      'panel.backTitle': '返回会话',
      'panel.refresh': '刷新',
      'panel.refreshTitle': '刷新会话日志',
      'panel.loading': '正在读取会话日志…',
      'panel.loadError': '加载失败：{message}',
      'panel.retry': '重试',
      'panel.emptyMonth': '近 30 天没有用户输入记录',
      'panel.estimateNote': 'Token 估算：CJK 字符 ÷ {cjk} + 其他字符 ÷ {other}，向上取整；仅作粗略估算。',
      'panel.autoRefresh': '每 {seconds} 秒刷新',
      'panel.updatedAt': '{time} 更新',
      'panel.refreshing': '刷新中…',
      'panel.cacheNote': '缓存仅驻留内存',
      'panel.scanDetails': '详情',
      'panel.scanDetailsTitle': '扫描详情',
      'panel.scanFailedWarning': '有 {count} 个日志读取失败，当前数字可能不完整。',
      'panel.scanWarning': '扫描出现问题：{message}。当前数字可能不完整。',
      'panel.todayDate': '今日 {date} · {timeZone}',
      'panel.scan': '日志 {files} 个（其中跳过子代理 {skipped} 个）· 本次读取 {read} 个 · 缓存命中 {cached} 个',
      'panel.scanFailed': '读取失败 {count} 个',
      'type.label': '输入类型',
      'stats.inputTitle': '输入指标',
      'stats.inputScope': '随上方输入类型筛选',
      'stats.sessionTitle': '今日会话',
      'stats.sessionScope': '全部输入类型',
      'type.all': '全部',
      'type.text': '文字',
      'type.voice': '语音',
      'type.other': '其他',
      'stat.count.all': '今日输入条数',
      'stat.count.text': '今日文字输入',
      'stat.count.voice': '今日语音输入',
      'stat.count.other': '今日其他输入',
      'stat.chars.all': '今日字符数',
      'stat.chars.text': '今日文字字符',
      'stat.chars.voice': '今日转写字符',
      'stat.chars.other': '今日其他字符',
      'stat.tokens.all': '今日估算 Token',
      'stat.tokens.text': '今日文字 Token（估算）',
      'stat.tokens.voice': '今日转写 Token（估算）',
      'stat.tokens.other': '今日其他 Token（估算）',
      'stat.voiceDuration': '今日语音时长',
      'stat.voiceDurationHint': '来自本插件语音听写记录；会话日志有音频事件时以音频事件为准',
      'stat.sessions': '活跃会话',
      'stat.sessionsHint': '今日有用户输入的会话，与输入类型筛选无关',
      'stat.activeDuration': '会话活跃时长',
      'stat.activeDurationHint': '今日有输入会话的首末事件跨度之和（含等待与工具执行），是时长上限',
      'stat.avgChars': '平均 {value} 字符/条',
      'stat.voiceSummaryFoot': '时长 {duration} · 转写 {chars} 字符',
      'trend.title': '输入趋势',
      'trend.peak': '峰值 {value}',
      'trend.periodLabel': '趋势区间',
      'trend.metricLabel': '趋势指标',
      'trend.aria': '近 {days} 天输入趋势柱状图',
      'trend.tooltip.all': '{date} · {count} 条 · {chars} 字符 · ~{tokens} tokens · 语音 {voice} 条',
      'trend.tooltip.text': '{date} · {count} 条 · {chars} 字符 · ~{tokens} tokens',
      'trend.tooltip.voice': '{date} · {count} 条 · {duration} · 转写 {chars} 字符 · ~{tokens} tokens',
      'trend.tooltip.other': '{date} · {count} 条 · {chars} 字符 · ~{tokens} tokens',
      'trend.summary.all': '合计 {count} 条 · {chars} 字符 · ~{tokens} tokens · {sessions} 个活跃会话',
      'trend.summary.text': '文字合计 {count} 条 · {chars} 字符 · ~{tokens} tokens',
      'trend.summary.voice': '语音合计 {count} 条 · 时长 {duration} · 转写 {chars} 字符 · ~{tokens} tokens',
      'trend.summary.other': '其他合计 {count} 条 · {chars} 字符 · ~{tokens} tokens',
      'period.week': '7天',
      'period.weekTitle': '近 7 天',
      'period.month': '30天',
      'period.monthTitle': '近 30 天',
      'metric.count': '条数',
      'metric.chars': '字符',
      'metric.tokens': 'Tokens',
      'metric.duration': '时长',
      'hourly.title': '按小时分布',
      'hourly.sub': '{period} · {type}',
      'hourly.unit': '输入条数',
      'hourly.peak': '峰值 {value} 条',
      'hourly.tooltip': '{hour}:00–{hourNext}:00 · {count} 条',
      'breakdown.workspaceTitle': '按工作区（近 30 天）',
      'breakdown.modelTitle': '按模型（近 30 天）',
      'breakdown.allTypes': '全部输入类型',
      'breakdown.empty': '暂无数据',
      'breakdown.meta': '{chars} 字符 · ~{tokens} tokens',
      'breakdown.count': '{count} 条',
      'breakdown.sessions': '{count} 个会话',
      'breakdown.unknownModel': '未知模型',
      'duration.seconds': '{value} 秒',
      'duration.minutes': '{value} 分钟',
      'duration.hours': '{value} 小时',
      'duration.hm': '{hours} 小时 {minutes} 分',
      'unit.none': '—',
      'error.unknown': '未知错误',
    }

    const EN = {
      'panel.title': 'Voice',
      'panel.subtitle': 'Local voice input and read-aloud output',
      'view.label': 'Views',
      'view.stats': 'Input stats',
      'panel.privacyNote': 'Privacy: session inputs are aggregated as counts, durations and metadata only; text is never stored or shown.',
      'analysis.title': 'Input analysis',
      'analysis.sub': 'Last 30 days · local keyword heuristics, aggregate counts only, no input text stored',
      'analysis.topics': 'Input topics',
      'analysis.features': 'Input features',
      'analysis.languages': 'Language mix',
      'analysis.lengths': 'Length distribution',
      'analysis.insights': 'Daily insights',
      'analysis.streak': 'Current input streak',
      'analysis.streakHint': 'Best in last 30 days: {days} days',
      'analysis.bestDay': 'Best day (30 days)',
      'analysis.bestDayHint': '{chars} chars · ~{tokens} tokens',
      'analysis.average': 'Average per active day',
      'analysis.averageHint': '{count} inputs/day · {days} active days',
      'analysis.peakHour': 'Peak hour',
      'analysis.peakHourHint': '{count} inputs',
      'analysis.maxChars': 'Longest single input',
      'analysis.maxCharsHint': 'chars',
      'analysis.weekday': 'Weekday distribution',
      'analysis.note': 'Topics and features come from local keyword rules (multi-label); only aggregate counts are stored and no input text is saved or uploaded.',
      'analysis.empty': 'No human input to analyze yet',
      'analysis.unit.count': 'inputs',
      'analysis.unit.chars': 'chars',
      'analysis.dayUnit': 'days',
      'analysis.topic.debug': 'Debug / fix',
      'analysis.topic.review': 'Review / improve',
      'analysis.topic.translate': 'Translate',
      'analysis.topic.plan': 'Plan / design',
      'analysis.topic.research': 'Research / compare',
      'analysis.topic.ops': 'Deploy / ops',
      'analysis.topic.explain': 'Explain / ask',
      'analysis.topic.implement': 'Implement / write',
      'analysis.topic.summarize': 'Summarize',
      'analysis.topic.polish': 'Polish / rewrite',
      'analysis.topic.other': 'Other',
      'analysis.feature.question': 'Question',
      'analysis.feature.code': 'Code snippet',
      'analysis.feature.link': 'Link',
      'analysis.feature.file': 'File path',
      'analysis.feature.command': 'Slash command',
      'analysis.language.cjk': 'Mostly CJK',
      'analysis.language.latin': 'Mostly Latin',
      'analysis.language.mixed': 'Mixed CJK + Latin',
      'analysis.language.none': 'No text',
      'analysis.length.short': 'Short (<80 chars)',
      'analysis.length.medium': 'Medium (80–399 chars)',
      'analysis.length.long': 'Long (≥400 chars)',
      'analysis.weekday.0': 'Sun',
      'analysis.weekday.1': 'Mon',
      'analysis.weekday.2': 'Tue',
      'analysis.weekday.3': 'Wed',
      'analysis.weekday.4': 'Thu',
      'analysis.weekday.5': 'Fri',
      'analysis.weekday.6': 'Sat',
      'composer.button': 'Inputs',
      'composer.title': 'Inputs',
      'composer.loading': 'Loading snippets…',
      'composer.loadError': 'Load failed: {message}',
      'composer.retry': 'Retry',
      'composer.empty': 'No snippets yet',
      'composer.emptyHint': 'Add or manage snippets in the Inputs panel in the sidebar.',
      'composer.openPanel': 'Open Inputs',
      'composer.note': 'Click an item to insert it into the input box; if unavailable, it is copied to the clipboard.',
      'composer.inserted': 'Inserted into the input box',
      'composer.copiedFallback': 'Insert failed; copied to clipboard.',
      'composer.copyFailed': 'Copy failed; open the snippet in the Inputs panel and copy it there.',
      'voice.button': 'Voice input',
      'voice.title': 'Voice input',
      'voice.settingsTitle': 'Voice input',
      'voice.settingsSub': 'Local model, download source, and storage',
      'voice.openSettings': 'Open voice settings',
      'voice.settingsHint': 'Voice settings and voice records are on the Inputs page.',
      'voice.conflictSaved': 'The draft changed; the transcript was saved in the Inputs page for copying.',
      'voice.pendingTitle': 'Transcript to copy',
      'voice.pendingSettingsHint': 'It could not be inserted because the draft changed; copy it and paste into the composer.',
      'voice.dismiss': 'Dismiss',
      'voice.lastNoticeTitle': 'Last dictation',
      'voice.refresh': 'Refresh',
      'voice.refreshTitle': 'Refresh status',
      'voice.ariaStart': 'Start voice input',
      'voice.requesting': 'Requesting microphone permission…',
      'voice.recording': 'Listening…',
      'voice.transcribing': 'Transcribing…',
      'voice.stop': 'Stop dictation',
      'voice.streaming': 'Transcribing as you speak; phrases are inserted after each pause.',
      'voice.edited': 'The input box was edited; switching to phrase-by-phrase insertion.',
      'voice.cancel': 'Cancel',
      'voice.close': 'Close',
      'voice.retry': 'Retry',
      'voice.insert': 'Insert',
      'voice.copy': 'Copy',
      'voice.copied': 'Copied to clipboard',
      'voice.copyFailed': 'Copy failed; select the text and copy it manually.',
      'voice.inserted': 'Inserted into the input box',
      'voice.insertFallback': 'Copied to clipboard (could not insert into the input box)',
      'voice.conflict': 'The draft changed; click Insert again.',
      'voice.empty': 'No speech was recognized.',
      'voice.loading': 'Loading voice options…',
      'voice.loadError': 'Voice input unavailable: {message}',
      'voice.unavailable': 'The speech service is not ready yet. Try again shortly.',
      'voice.permission': 'Microphone permission was not granted. Allow this site to use the microphone in the browser settings (on iPhone check Settings › Safari › Microphone), then tap the mic again.',
      'voice.permissionInApp': 'This looks like an in-app browser: open the page in Safari or Chrome instead.',
      'voice.insecure': 'This page is not served over HTTPS, so mobile browsers block the microphone. Open it with an https:// address.',
      'voice.audioBlocked': 'The browser blocked audio capture. Tap the microphone again to retry.',
      'voice.deviceMissing': 'No microphone was found.',
      'voice.unsupported': 'This browser cannot take voice input (localhost/HTTPS and Web Audio are required).',
      'voice.interrupted': 'Voice input was interrupted.',
      'voice.tooLarge': 'The dictation exceeds the size limit; try shorter phrases.',
      'voice.tooLong': 'Dictation reached the {seconds}s limit and stopped automatically.',
      'voice.providerReady': 'Ready',
      'voice.providerUnprepared': 'Model not downloaded',
      'voice.providerDownloading': 'Downloading model…',
      'voice.providerChecking': 'Checking…',
      'voice.providerLoading': 'Loading…',
      'voice.providerWaking': 'Waking…',
      'voice.providerCancelling': 'Cancelling…',
      'voice.providerCancelled': 'Preparation cancelled',
      'voice.providerFailed': 'Preparation failed: {message}',
      'voice.prepare': 'Download',
      'voice.prepareTitle': 'Download local model',
      'voice.preparing': 'Preparing…',
      'voice.cancelPrepare': 'Cancel',
      'voice.cancelPrepareTitle': 'Cancel preparation',
      'voice.localEstimate': 'About {size}, expected {minutes} min',
      'voice.noProvider': 'No speech recognizer is available.',
      'voice.note': 'Click the microphone icon beside the composer to start or stop dictation; speech is transcribed locally with the SenseVoice model as you speak and phrases are inserted after each pause. Model setup, downloads, and voice stats live on this page. This plugin stores no audio or transcript text; it keeps only counts, duration, and transcript lengths.',
      'voice.outputTitle': 'Voice output',
      'voice.outputSub': 'Read assistant replies aloud with the browser speech synthesis',
      'voice.outputReady': 'Browser speech synthesis available · {count} voices',
      'voice.outputUnsupported': 'This browser does not support speech synthesis (SpeechSynthesis).',
      'voice.outputVoice': 'Voice',
      'voice.outputVoiceAuto': 'Auto',
      'voice.outputVoiceAutoTitle': 'Automatic (system default)',
      'voice.outputRate': 'Rate',
      'voice.outputPitch': 'Pitch',
      'voice.outputSample': 'Preview',
      'voice.outputStop': 'Stop',
      'voice.outputRead': 'Read aloud',
      'voice.outputReadStop': 'Stop reading',
      'voice.outputLoading': 'Reading reply…',
      'voice.outputSampleText': 'Hello, this is dsh-voice reading a sample with browser speech synthesis.',
      'voice.outputEmpty': 'This reply has no readable text.',
      'voice.outputNote': 'Read-aloud uses the browser built-in speech synthesis; text stays on this device and is not uploaded. Every finished assistant reply has a read-aloud button below it.',
      'voice.outputError': 'Read aloud failed: {message}',
      'voice.usageSummaryTitle': 'Voice usage',
      'voice.usageSummarySub': 'Today voice input and session voice metrics · plugin dictation fills the voice buckets when session logs have no audio events',
      'voice.usageCount': 'Voice inputs today',
      'voice.usageDuration': 'Voice duration today',
      'voice.usageChars': 'Transcript characters today',
      'voice.usageTokens': 'Transcript tokens today (est.)',
      'voice.usageDictation': 'Plugin dictation: today {today} · last 7 days {week} · last 30 days {month} · total {total}',
      'voice.usageRange': 'Last 7 days {week} · last 30 days {month}',
      'voice.usageLoading': 'Reading voice usage…',
      'voice.configTitle': 'Model configuration',
      'voice.configProvider': 'Recognizer',
      'voice.configId': 'Recognizer ID',
      'voice.configLanguages': 'Languages',
      'voice.configDisk': 'Estimated disk',
      'voice.configMemory': 'Estimated memory',
      'voice.configSources': 'Download sources',
      'voice.configRoot': 'Model directory',
      'voice.start': 'Start dictation',
      'voice.locationLocal': 'local',
      'voice.downloadProgress': 'Downloaded {done} / {total}',
      'voice.cancelRecording': 'Cancel dictation',
      'voice.settings': 'Voice settings',
      'voice.ariaStop': 'Stop dictation',
      'voice.ariaPending': 'Pending transcript; click to open',
      'voice.ariaSetup': 'Voice input settings',
      'voice.transcript': 'Transcript',
      'voice.cancelledHidden': 'The page was hidden; dictation was cancelled.',
      'voice.cancelledBlur': 'The window lost focus; dictation was cancelled.',
      'voice.ariaClosePanel': 'Close voice panel',
      'voice.pendingHint': 'Insert or copy the current transcript before starting a new dictation.',
      'voice.downloadSource': 'Download source',
      'voice.downloadSourceAuto': 'Automatic',
      'voice.deviceBusy': 'The microphone is in use by another application.',
      'voice.fail.invalidAudio': 'The speech format or size is not accepted.',
      'voice.fail.timeout': 'Voice recognition timed out.',
      'voice.fail.serviceError': 'The voice recognition service returned an error.',
      'voice.fail.cancelled': 'Voice recognition was cancelled.',
      'voice.fail.speechUnavailable': 'The speech service is not ready yet. Try again shortly.',
      'voice.fail.unknown': 'Voice transcription failed: {message}',
      'voice.usageTitle': 'Voice dictation',
      'voice.usageSub': 'Plugin voice dictation · used for the Voice stats when session logs have no audio events',
      'voice.usageTotals': 'Today {today} · last 7 days {week} · last 30 days {month} · total {total}',
      'voice.usageToday': 'Today {count} · duration {duration} · {chars} transcript chars · ~{tokens} tokens',
      'voice.usageError': 'Voice usage record failed to load: {message}',
      'voice.usageEmpty': 'No voice dictation recorded yet',
      'voice.usageNote': 'Counts plugin dictation sessions, duration, and transcript length (no transcript text). A sent transcript is still counted as text input by the session scanner.',
      'panel.back': 'Back',
      'panel.backTitle': 'Back to conversation',
      'panel.refresh': 'Refresh',
      'panel.refreshTitle': 'Refresh session logs',
      'panel.loading': 'Reading session logs…',
      'panel.loadError': 'Load failed: {message}',
      'panel.retry': 'Retry',
      'panel.emptyMonth': 'No user input in the last 30 days',
      'panel.estimateNote': 'Token estimate: CJK characters ÷ {cjk} + other characters ÷ {other}, rounded up; a rough estimate only.',
      'panel.autoRefresh': 'Refreshes every {seconds}s',
      'panel.updatedAt': 'Updated {time}',
      'panel.refreshing': 'Refreshing…',
      'panel.cacheNote': 'Cache lives in memory only',
      'panel.scanDetails': 'Details',
      'panel.scanDetailsTitle': 'Scan details',
      'panel.scanFailedWarning': '{count} log reads failed; these numbers may be incomplete.',
      'panel.scanWarning': 'Scan problem: {message}. These numbers may be incomplete.',
      'panel.todayDate': 'Today {date} · {timeZone}',
      'panel.scan': 'Logs {files} (of which {skipped} subagent logs skipped) · read now {read} · cache hits {cached}',
      'panel.scanFailed': '{count} failed reads',
      'type.label': 'Input type',
      'stats.inputTitle': 'Input metrics',
      'stats.inputScope': 'Follows the input-type filter above',
      'stats.sessionTitle': 'Sessions today',
      'stats.sessionScope': 'All input types',
      'type.all': 'All',
      'type.text': 'Text',
      'type.voice': 'Voice',
      'type.other': 'Other',
      'stat.count.all': 'Inputs today',
      'stat.count.text': 'Text inputs today',
      'stat.count.voice': 'Voice inputs today',
      'stat.count.other': 'Other inputs today',
      'stat.chars.all': 'Characters today',
      'stat.chars.text': 'Text characters today',
      'stat.chars.voice': 'Transcript characters today',
      'stat.chars.other': 'Other characters today',
      'stat.tokens.all': 'Estimated tokens today',
      'stat.tokens.text': 'Text tokens today (est.)',
      'stat.tokens.voice': 'Transcript tokens today (est.)',
      'stat.tokens.other': 'Other tokens today (est.)',
      'stat.voiceDuration': 'Voice duration today',
      'stat.voiceDurationHint': 'From plugin voice dictation records; session audio events take precedence when present',
      'stat.sessions': 'Active sessions',
      'stat.sessionsHint': 'Sessions with user input today; independent of the input-type filter',
      'stat.activeDuration': 'Session active time',
      'stat.activeDurationHint': 'Sum of first-to-last event spans for sessions with input today (includes waiting and tool time); an upper bound',
      'stat.avgChars': '{value} chars/input on average',
      'stat.voiceSummaryFoot': 'Duration {duration} · {chars} transcript chars',
      'trend.title': 'Input trend',
      'trend.peak': 'Peak {value}',
      'trend.periodLabel': 'Trend period',
      'trend.metricLabel': 'Trend metric',
      'trend.aria': 'Bar chart of input over the last {days} days',
      'trend.tooltip.all': '{date} · {count} inputs · {chars} chars · ~{tokens} tokens · {voice} voice',
      'trend.tooltip.text': '{date} · {count} inputs · {chars} chars · ~{tokens} tokens',
      'trend.tooltip.voice': '{date} · {count} inputs · {duration} · {chars} transcript chars · ~{tokens} tokens',
      'trend.tooltip.other': '{date} · {count} inputs · {chars} chars · ~{tokens} tokens',
      'trend.summary.all': '{count} inputs · {chars} chars · ~{tokens} tokens · {sessions} active sessions',
      'trend.summary.text': '{count} text inputs · {chars} chars · ~{tokens} tokens',
      'trend.summary.voice': '{count} voice inputs · {duration} · {chars} transcript chars · ~{tokens} tokens',
      'trend.summary.other': '{count} other inputs · {chars} chars · ~{tokens} tokens',
      'period.week': '7d',
      'period.weekTitle': 'Last 7 days',
      'period.month': '30d',
      'period.monthTitle': 'Last 30 days',
      'metric.count': 'Inputs',
      'metric.chars': 'Chars',
      'metric.tokens': 'Tokens',
      'metric.duration': 'Duration',
      'hourly.title': 'By hour',
      'hourly.sub': '{period} · {type}',
      'hourly.unit': 'Input count',
      'hourly.peak': 'Peak {value} inputs',
      'hourly.tooltip': '{hour}:00–{hourNext}:00 · {count} inputs',
      'breakdown.workspaceTitle': 'By workspace (30 days)',
      'breakdown.modelTitle': 'By model (30 days)',
      'breakdown.allTypes': 'All input types',
      'breakdown.empty': 'No data yet',
      'breakdown.meta': '{chars} chars · ~{tokens} tokens',
      'breakdown.count': '{count} inputs',
      'breakdown.sessions': '{count} sessions',
      'breakdown.unknownModel': 'Unknown model',
      'duration.seconds': '{value}s',
      'duration.minutes': '{value} min',
      'duration.hours': '{value} h',
      'duration.hm': '{hours} h {minutes} min',
      'unit.none': '—',
      'error.unknown': 'Unknown error',
    }

    const numberFormat = typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function'
      ? new Intl.NumberFormat()
      : null

    function pad2(value) {
      return String(value).padStart(2, '0')
    }

    function formatNumber(value) {
      const number = Number(value) || 0
      return numberFormat ? numberFormat.format(number) : String(number)
    }

    function interpolate(template, params) {
      if (!params) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => (
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
      ))
    }

    function makeTT(t) {
      return (key, params) => {
        const template = typeof t === 'function' ? t(key) : key
        return interpolate(typeof template === 'string' ? template : key, params)
      }
    }

    function formatDuration(milliseconds, tt) {
      const ms = Math.max(0, Number(milliseconds) || 0)
      const seconds = Math.round(ms / 1000)
      if (seconds < 60) return tt('duration.seconds', { value: seconds })
      const minutes = Math.floor(seconds / 60)
      if (minutes < 60) return tt('duration.minutes', { value: minutes })
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      return rest > 0
        ? tt('duration.hm', { hours, minutes: rest })
        : tt('duration.hours', { value: hours })
    }

    function formatMetricValue(metric, value, tt) {
      return metric === 'duration' ? formatDuration(value, tt) : formatNumber(value)
    }

    function formatTime(milliseconds) {
      const date = new Date(milliseconds)
      if (Number.isNaN(date.getTime())) return ''
      return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
    }

    function formatDateTime(milliseconds) {
      const date = new Date(milliseconds)
      if (Number.isNaN(date.getTime())) return ''
      return `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} `
        + `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
    }

    async function copyTextToClipboard(text) {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard
          && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        /* fall through to the legacy selected-textarea copy */
      }
      try {
        if (typeof document === 'undefined') return false
        const textarea = document.createElement('textarea')
        textarea.value = text
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.top = '-1000px'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        const ok = typeof document.execCommand === 'function' && document.execCommand('copy')
        textarea.remove()
        return Boolean(ok)
      } catch {
        return false
      }
    }

    function axisLabelIndices(length) {
      const indices = new Set()
      if (length <= 7) {
        for (let index = 0; index < length; index += 1) indices.add(index)
      } else if (length > 0) {
        for (let step = 0; step < 5; step += 1) {
          indices.add(Math.round((step / 4) * (length - 1)))
        }
      }
      return indices
    }

    function workspaceName(cwd) {
      if (typeof cwd !== 'string' || !cwd) return ''
      const trimmed = cwd.replace(/\/+$/, '')
      if (!trimmed) return cwd
      const index = trimmed.lastIndexOf('/')
      return index >= 0 ? trimmed.slice(index + 1) || trimmed : trimmed
    }

    function modelName(item, tt) {
      if (item.provider === 'unknown' && item.model === 'unknown') return tt('breakdown.unknownModel')
      return `${item.provider}/${item.model}`
    }

    /* ---------- icons ---------- */

    function Icon({ size = 16, children }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true',
      }, children)
    }

    function IconChart({ size = 16 }) {
      return h(Icon, { size },
        h('path', { d: 'M3 13V8.5M6.5 13V5.5M10 13V7M13.5 13V3' }))
    }

    function IconArrowBack({ size = 16 }) {
      return h(Icon, { size }, h('path', { d: 'M7 3.5 3.5 7 7 10.5' }), h('path', { d: 'M3.75 7h8.5' }))
    }

    function IconRefresh({ size = 16 }) {
      return h(Icon, { size },
        h('path', { d: 'M13 8a5 5 0 1 1-1.45-3.5' }),
        h('path', { d: 'M13.25 3.25v3.5h-3.5' }))
    }

    function IconChat({ size = 16 }) {
      return h(Icon, { size }, h('path', { d: 'M2.75 3.75h10.5v7.5H8l-3.1 2.4v-2.4H2.75z' }))
    }

    function IconText({ size = 16 }) {
      return h(Icon, { size }, h('path', { d: 'M3.5 4h9M3.5 8h9M3.5 12h5.5' }))
    }

    function IconTokens({ size = 16 }) {
      return h(Icon, { size }, h('path', { d: 'M8 2.5l1.5 4L13.5 8l-4 1.5L8 13.5 6.5 9.5 2.5 8l4-1.5z' }))
    }

    function IconUsers({ size = 16 }) {
      return h(Icon, { size },
        h('circle', { cx: 5.75, cy: 5.5, r: 2 }),
        h('path', { d: 'M2.5 12.5c.4-2 1.8-3 3.25-3s2.85 1 3.25 3' }),
        h('circle', { cx: 11, cy: 6, r: 1.5 }),
        h('path', { d: 'M10.25 9.9c1.2 0 2.1.6 2.5 2.3' }))
    }

    function IconClock({ size = 16 }) {
      return h(Icon, { size },
        h('circle', { cx: 8, cy: 8, r: 5.75 }),
        h('path', { d: 'M8 4.75V8l2.25 1.5' }))
    }

    function IconMic({ size = 16 }) {
      return h(Icon, { size },
        h('rect', { x: 5.75, y: 2.25, width: 4.5, height: 7.25, rx: 2.25 }),
        h('path', { d: 'M3.75 7.5a4.25 4.25 0 0 0 8.5 0' }),
        h('path', { d: 'M8 11.75v2.25M6 14h4' }))
    }

    function IconStop({ size = 16 }) {
      return h(Icon, { size }, h('rect', { x: 4, y: 4, width: 8, height: 8, rx: 1.5, fill: 'currentColor', stroke: 'none' }))
    }

    function IconSpeaker({ size = 16 }) {
      return h(Icon, { size },
        h('path', { d: 'M2.5 6h2.2L8 3.5v9L4.7 10H2.5z' }),
        h('path', { d: 'M10.2 5.6a3.2 3.2 0 0 1 0 4.8' }),
        h('path', { d: 'M12 3.8a5.8 5.8 0 0 1 0 8.4' }))
    }

    function IconPlus({ size = 16 }) {
      return h(Icon, { size }, h('path', { d: 'M8 3.25v9.5M3.25 8h9.5' }))
    }

    /* ---------- styles ---------- */

    const CSS = `
.dsin-root{container-type:inline-size;min-width:0;width:100%;height:100%;overflow-x:hidden;overflow-y:auto;box-sizing:border-box;background:var(--dsw-alias-bg-base,#fafafa);color:var(--dsw-alias-label-primary,#1a1a1a);font-size:14px;line-height:1.5;font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);-webkit-font-smoothing:antialiased}
.dsin-root *{box-sizing:border-box}
.dsin-title,.dsin-sub,.dsin-panel-title,.dsin-panel-sub,.dsin-voice-title,.dsin-voice-status,.dsin-voice-note,.dsin-note,.dsin-metric-title,.dsin-metric-scope,.dsin-panel-meta,.dsin-toolbar-meta{overflow-wrap:anywhere}
.dsin-page{max-width:calc(960px + 2 * clamp(24px, 4vw, 48px));margin:0 auto;padding:28px clamp(24px, 4vw, 48px) 48px;padding-top:max(28px, env(safe-area-inset-top));padding-left:max(clamp(24px, 4vw, 48px), env(safe-area-inset-left));padding-right:max(clamp(24px, 4vw, 48px), env(safe-area-inset-right));padding-bottom:max(48px, env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:16px}
.dsin-header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.dsin-heading{display:flex;align-items:center;gap:12px;min-width:0}
.dsin-logo{width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;flex:none;background:var(--dsw-alias-bg-layer-2,#f0f1f3);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsin-title-wrap{display:flex;flex-direction:column;gap:2px;min-width:0}
.dsin-title{font-size:21px;font-weight:650;letter-spacing:-.01em;color:var(--dsw-alias-label-primary,#1a1a1a);line-height:1.3;margin:0}
.dsin-sub{font-size:12.5px;color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dsin-head-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.dsin-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 12px;border:1px solid var(--dsw-alias-border-l1,#e2e2e2);border-radius:9px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#555);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,color .15s ease}
.dsin-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#f5f5f5);color:var(--dsw-alias-label-primary,#1a1a1a);border-color:var(--dsw-alias-border-l2,#d0d0d0)}
.dsin-btn:disabled{opacity:.55;cursor:default}
.dsin-btn-ghost{border-color:transparent;background:transparent}
.dsin-btn:focus-visible,.dsin-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}
.dsin-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.dsin-filter{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.dsin-filter-label{font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8a8a);white-space:nowrap}
.dsin-toolbar-meta{font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums}
.dsin-segmented{display:inline-flex;gap:2px;padding:4px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f0f1f3);border:1px solid transparent}
.dsin-tab{border:0;background:transparent;color:var(--dsw-alias-label-secondary,#6b6b6b);font:inherit;font-size:12.5px;font-weight:500;padding:6px 12px;border-radius:7px;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:6px;transition:background .15s ease,color .15s ease}
.dsin-tab:hover{color:var(--dsw-alias-label-primary,#1a1a1a)}
.dsin-tab[data-active="true"]{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);font-weight:600;box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-label-primary,#1a1a1a) 10%,transparent)}
.dsin-tab-count{font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8a8a8a);background:var(--dsw-alias-bg-layer-1,#fff);border-radius:999px;padding:1px 6px;line-height:1.4;font-variant-numeric:tabular-nums}
.dsin-tab[data-active="true"] .dsin-tab-count{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dsin-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:12px;align-items:stretch}
.dsin-stats-session{grid-template-columns:repeat(2,minmax(0,1fr));max-width:620px}
.dsin-metric-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:2px}
.dsin-metric-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dsin-metric-scope{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dsin-stat{position:relative;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px;padding:14px 16px 13px;display:flex;flex-direction:column;gap:5px;min-width:0}
.dsin-stat-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary,#6b6b6b);font-weight:500}
.dsin-stat-icon{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:7px;background:var(--dsw-alias-bg-layer-2,#f2f3f5);color:var(--dsw-alias-label-secondary,#6b6b6b);flex:none}
.dsin-stat-value{font-size:25px;font-weight:680;letter-spacing:-.02em;font-variant-numeric:tabular-nums;line-height:1.3;color:var(--dsw-alias-label-primary,#1a1a1a);overflow-wrap:anywhere;white-space:normal}
.dsin-stat-foot{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums;line-height:1.4;overflow-wrap:anywhere;white-space:normal}
.dsin-note{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);line-height:1.55}
.dsin-panels{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
.dsin-panel-wide{grid-column:span 2}
.dsin-panel{background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px;padding:14px 16px 13px;display:flex;flex-direction:column;gap:12px;min-width:0}
.dsin-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.dsin-panel-title{font-size:13.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1a1a1a);line-height:1.4}
.dsin-panel-sub{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);margin-top:2px}
.dsin-panel-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dsin-panel-meta{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums}
.dsin-chart{min-width:0}
.dsin-bars{display:flex;align-items:flex-end;gap:4px;height:170px;min-width:0}
.dsin-chart[data-dense="true"] .dsin-bars{gap:2px}
.dsin-chart-hourly .dsin-bars{height:110px}
.dsin-bar-col{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:flex-end;height:100%}
.dsin-bar-track{flex:1;display:flex;align-items:flex-end;border-bottom:1px solid var(--dsw-alias-border-l1,#e6e6e6);min-height:0}
.dsin-bar{width:100%;min-height:2px;border-radius:5px 5px 2px 2px;background:var(--dsw-alias-brand-primary,#4d6bfe);opacity:.72;transition:height .2s ease,opacity .15s ease}
.dsin-bar-col:hover .dsin-bar{opacity:1}
.dsin-bar-col[data-today="true"] .dsin-bar{opacity:1;box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 35%,transparent)}
.dsin-axis{display:flex;gap:4px;margin-top:5px;height:15px;min-width:0}
.dsin-chart[data-dense="true"] .dsin-axis{gap:2px}
.dsin-axis-label{flex:1;min-width:0;text-align:center;font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8a8a8a);white-space:nowrap;font-variant-numeric:tabular-nums}
.dsin-axis-label[data-today="true"]{color:var(--dsw-alias-label-primary,#1a1a1a);font-weight:600}
.dsin-breakdown{display:flex;flex-direction:column;gap:11px;max-height:320px;overflow:auto;padding-right:2px}
.dsin-breakdown-row{display:flex;flex-direction:column;gap:4px;min-width:0}
.dsin-breakdown-top{display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-width:0}
.dsin-breakdown-name{font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:11.5px;color:var(--dsw-alias-label-secondary,#666);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dsin-breakdown-value{font-size:11px;color:var(--dsw-alias-label-secondary,#666);font-variant-numeric:tabular-nums;white-space:nowrap;flex:none}
.dsin-breakdown-bar{height:5px;border-radius:99px;background:var(--dsw-alias-bg-layer-2,#f0f1f3);overflow:hidden}
.dsin-breakdown-bar>span{display:block;height:100%;border-radius:99px;background:var(--dsw-alias-brand-primary,#4d6bfe);opacity:.75}
.dsin-breakdown-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums}
.dsin-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:220px;padding:24px;text-align:center;color:var(--dsw-alias-label-secondary,#6b6b6b);background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px}
.dsin-empty-icon{display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-tertiary,#8a8a8a);font-size:18px}
.dsin-empty-inline{padding:18px 16px;text-align:center;font-size:12.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);background:var(--dsw-alias-bg-layer-1,#fff);border:1px dashed var(--dsw-alias-border-l1,#e6e6e6);border-radius:12px}
.dsin-skeleton{width:min(320px,80%);height:10px;border-radius:99px;background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2,#f0f1f3),var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-2,#f0f1f3));background-size:200% 100%;animation:dsin-shimmer 1.4s linear infinite}
@keyframes dsin-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
@media (prefers-reduced-motion: reduce){.dsin-skeleton{animation:none}.dsin-bar{transition:none}.dsin-icon-spin{animation:none}}
.dsin-warning{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);background:var(--dsw-alias-bg-layer-1,#fff);font-size:12.5px;line-height:1.5}
.dsin-warning[data-tone="warn"]{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d97706) 35%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d97706) 7%,transparent);color:var(--dsw-alias-state-warn-primary,#d97706)}
.dsin-warning[data-tone="error"]{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 35%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 7%,transparent);color:var(--dsw-alias-state-error-primary,#e5484d)}
.dsin-warning-text{min-width:0;overflow-wrap:anywhere}
.dsin-footer{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);line-height:1.55;padding-top:2px;overflow-wrap:anywhere}
.dsin-details{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dsin-details>summary{cursor:pointer}
.dsin-details-body{margin-top:4px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.dsin-icon-spin{display:inline-flex;animation:dsin-spin 1s linear infinite}
@keyframes dsin-spin{to{transform:rotate(360deg)}}
.dsin-viewtabs{display:flex;align-items:center;gap:10px;min-width:0}
.dsin-viewtabs .dsin-tab{padding:8px 16px;font-size:13px}
.dsin-view{display:flex;flex-direction:column;gap:16px;min-width:0}
.dsin-view[hidden]{display:none}
.dsin-btn-sm{height:30px;padding:0 10px;font-size:12px}
.dsin-btn-primary{border-color:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4d6bfe));background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4d6bfe));color:var(--dsw-alias-label-primary-foreground,#fff)}
.dsin-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4d6bfe)));color:var(--dsw-alias-label-primary-foreground,#fff)}
.dsin-btn-danger{color:var(--dsw-alias-state-error-primary,#e5484d);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 35%,transparent)}
.dsin-btn-danger:hover:not(:disabled){color:var(--dsw-alias-state-error-primary,#e5484d);border-color:var(--dsw-alias-state-error-primary,#e5484d);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 7%,transparent)}
.dsin-warning-inline{justify-content:flex-start}
.dsin-snippet-toolbar{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.dsin-snippet-list{display:flex;flex-direction:column;gap:12px;min-width:0}
.dsin-snippet-card{background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;min-width:0}
.dsin-snippet-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.dsin-snippet-title{font-size:14px;font-weight:650;color:var(--dsw-alias-label-primary,#1a1a1a);line-height:1.4;overflow-wrap:anywhere}
.dsin-snippet-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsin-snippet-tags{display:flex;flex-wrap:wrap;gap:6px}
.dsin-tag{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);background:var(--dsw-alias-bg-layer-2,#f0f1f3);font-size:11px;color:var(--dsw-alias-label-secondary,#6b6b6b)}
.dsin-snippet-content{white-space:pre-wrap;overflow-wrap:anywhere;max-height:180px;overflow:auto;background:var(--dsw-alias-bg-layer-2,#f0f1f3);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:10px;padding:10px 12px;font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,#555)}
.dsin-snippet-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.dsin-editor{background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.dsin-editor-title{font-size:13.5px;font-weight:650;color:var(--dsw-alias-label-primary,#1a1a1a)}
.dsin-field{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--dsw-alias-label-secondary,#6b6b6b);min-width:0}
.dsin-input,.dsin-textarea{width:100%;border:1px solid var(--dsw-alias-border-l1,#e2e2e2);border-radius:9px;background:var(--dsw-alias-bg-base,#fafafa);color:var(--dsw-alias-label-primary,#1a1a1a);font:inherit;font-size:13px;line-height:1.5;outline:0;padding:8px 10px;transition:border-color .15s ease,box-shadow .15s ease}
.dsin-textarea{resize:vertical;min-height:120px}
.dsin-input:focus,.dsin-textarea:focus{border-color:var(--dsw-alias-brand-primary,#4d6bfe);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary,#4d6bfe) 12%,transparent)}
.dsin-input::placeholder,.dsin-textarea::placeholder{color:var(--dsw-alias-label-tertiary,#9a9a9a)}
.dsin-input:disabled,.dsin-textarea:disabled{opacity:.6;cursor:default}
.dsin-field-hint{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dsin-form-error{font-size:12px;color:var(--dsw-alias-state-error-primary,#e5484d);overflow-wrap:anywhere}
.dsin-editor-actions{display:flex;flex-wrap:wrap;gap:8px}
.dsin-toast{position:sticky;bottom:12px;z-index:5;align-self:flex-start;padding:8px 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-secondary,#6b6b6b);font-size:12px;line-height:1.5;max-width:100%;overflow-wrap:anywhere}
.dsin-toast[data-tone="success"]{color:var(--dsw-alias-state-success-primary,#2fb344)}
.dsin-toast[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dsin-usage-top{display:flex;flex-wrap:wrap;gap:8px;min-width:0}
.dsin-usage-chip{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;padding:4px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);background:var(--dsw-alias-bg-layer-2,#f0f1f3);font-size:11.5px;color:var(--dsw-alias-label-secondary,#6b6b6b);max-width:100%}
.dsin-usage-count{color:var(--dsw-alias-label-tertiary,#8a8a8a);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsin-composer{display:flex;flex-direction:column;align-items:flex-start;gap:0;min-width:0;box-sizing:border-box;color:var(--dsw-alias-label-primary,#1a1a1a);font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);font-size:11.5px;line-height:1.4}
.dsin-composer-trigger{display:inline-flex;align-items:center;justify-content:center;gap:0;box-sizing:border-box;width:22px;height:22px;padding:0;border:1px solid var(--dsw-alias-border-l1,#e2e2e2);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#666);border-radius:999px;font:inherit;font-size:11.5px;line-height:1;cursor:pointer;white-space:nowrap;transition:background .15s ease,border-color .15s ease,color .15s ease}
.dsin-composer-trigger:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a);border-color:var(--dsw-alias-border-l2,#d0d0d0)}
.dsin-composer-trigger:focus-visible,.dsin-composer-item:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}
.dsin-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.dsin-composer[data-voice-busy="true"] .dsin-composer-trigger{border-color:var(--dsw-alias-state-error-primary,#e5484d);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dsin-composer[data-voice-pending="true"] .dsin-composer-trigger{border-color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsin-composer-menu{display:flex;flex-direction:column;gap:2px;box-sizing:border-box;overflow:auto;padding:6px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.18))}
.dsin-composer-menu[hidden]{display:none}
.dsin-composer-menu-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 2px 0 4px}
.dsin-composer-menu-head .dsin-btn{margin:0}
.dsin-composer-tabs{display:flex;align-items:center;gap:2px;padding:0 2px 4px;border-bottom:1px solid var(--dsw-alias-border-l1,#e6e6e6)}
.dsin-composer-tab{display:inline-flex;align-items:center;height:26px;padding:0 9px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.dsin-composer-tab:hover{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dsin-composer-tab.is-active{background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a);font-weight:600}
.dsin-composer-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:1px}
.dsin-voice-tab-dot{display:inline-block;width:6px;height:6px;margin-left:5px;border-radius:50%;background:var(--dsw-alias-state-error-primary,#e5484d);flex:0 0 auto}

.dsin-analysis-grid{display:grid;gap:12px 18px;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));margin:4px 0 10px}
.dsin-analysis-section{min-width:0}
.dsin-analysis-title{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary,#666);margin:6px 0}
.dsin-analysis-list{display:flex;flex-direction:column;gap:6px}
.dsin-analysis-row{min-width:0}
.dsin-analysis-row-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--dsw-alias-label-secondary,#666)}
.dsin-analysis-name{overflow-wrap:anywhere}
.dsin-analysis-value{flex:0 0 auto;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dsin-analysis-track{height:4px;margin-top:3px;border-radius:999px;background:var(--dsw-alias-bg-layer-2,#f0f1f3);overflow:hidden}
.dsin-analysis-fill{height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsin-analysis-chips{display:flex;flex-wrap:wrap;gap:6px}
.dsin-analysis-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:999px;font-size:11px;color:var(--dsw-alias-label-secondary,#666)}
.dsin-analysis-chip strong{font-weight:600;color:var(--dsw-alias-label-primary,#1a1a1a)}
.dsin-insights{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin:4px 0 10px}
.dsin-insight{min-width:0;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:9px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dsin-insight-label{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dsin-insight-value{font-size:14px;font-weight:600;margin-top:2px;overflow-wrap:anywhere}
.dsin-insight-hint{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);margin-top:2px;overflow-wrap:anywhere}
.dsin-composer-voice-view{padding-top:4px}
.dsin-voice-embedded{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0}
.dsin-composer-menu,.dsin-composer-menu *,.dsin-composer-toast,.dsin-composer-toast *{box-sizing:border-box}
.dsin-composer-menu .dsin-btn{align-self:flex-start;margin:2px 8px 4px}
.dsin-composer-menu-title{font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8a8a8a);padding:4px 8px 2px}
.dsin-composer-item{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;min-width:0;border:0;background:transparent;padding:6px 8px;border-radius:8px;font:inherit;color:var(--dsw-alias-label-primary,#1a1a1a);text-align:left;cursor:pointer}
.dsin-composer-item:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#f0f1f3)}
.dsin-composer-item:disabled{opacity:.55;cursor:default}
.dsin-composer-item-name{font-size:12.5px;font-weight:600;overflow-wrap:anywhere}
.dsin-composer-item-tags{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a);overflow-wrap:anywhere}
.dsin-composer-empty,.dsin-composer-note{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a);line-height:1.5;padding:4px 8px;overflow-wrap:anywhere}
.dsin-composer-note[data-tone="error"],.dsin-composer-error{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dsin-composer-toast{max-width:340px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#666);font-size:11.5px;line-height:1.5;overflow-wrap:anywhere;box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.18))}
.dsin-composer-toast[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dsin-voice{display:inline-flex;align-items:center;gap:4px;min-width:0;box-sizing:border-box}
.dsin-voice[data-has-pending="true"] .dsin-composer-trigger{border-color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsin-voice-panel{display:flex;flex-direction:column;gap:8px;box-sizing:border-box;overflow:auto;padding:10px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.18));font-family:var(--dsw-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif);font-size:12px;line-height:1.5}
.dsin-voice-panel:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}
.dsin-voice-panel .dsin-btn{align-self:flex-start}
.dsin-voice-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.dsin-voice-row-between{justify-content:space-between}
.dsin-voice-title{font-size:12.5px;font-weight:650}
.dsin-voice-status{font-size:11.5px;color:var(--dsw-alias-label-secondary,#666);line-height:1.5;overflow-wrap:anywhere}
.dsin-voice-note{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a8a);line-height:1.5;overflow-wrap:anywhere}
.dsin-voice-error{color:var(--dsw-alias-state-error-primary,#e5484d)}
.dsin-voice-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-error-primary,#e5484d);animation:dsin-voice-pulse 1.2s ease-in-out infinite;flex:0 0 auto}
.dsin-voice-elapsed{font-variant-numeric:tabular-nums;font-size:12px}
.dsin-voice-select{max-width:100%;min-width:0;border:1px solid var(--dsw-alias-border-l1,#e2e2e2);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1a1a1a);font:inherit;font-size:11.5px;padding:4px 6px}
.dsin-voice-provider-line{display:flex;align-items:center;gap:6px;min-width:0;font-size:11.5px;color:var(--dsw-alias-label-secondary,#666);overflow-wrap:anywhere}
.dsin-voice-config{margin:2px 0 4px;padding:8px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f0f1f3)}
.dsin-voice-config-title{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary,#666);margin-bottom:4px}
.dsin-voice-config-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:5px 12px;margin:0}
.dsin-voice-config-grid>div{min-width:0}
.dsin-voice-config-grid dt{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.dsin-voice-config-grid dd{margin:0;font-size:11px;color:var(--dsw-alias-label-primary,#1a1a1a);overflow-wrap:anywhere}
.dsin-voice-transcript{white-space:pre-wrap;overflow-wrap:anywhere;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1,#e6e6e6);border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f0f1f3);font-size:12px;line-height:1.5;max-height:120px;overflow:auto}
.dsin-voice-pending{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsin-voice-live{white-space:pre-wrap;overflow-wrap:anywhere;padding:6px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f0f1f3);font-size:12px;line-height:1.5;max-height:96px;overflow:auto}
.dsin-tts-action{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a8a);font:inherit;font-size:12px;line-height:1;cursor:pointer}
.dsin-tts-action:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#f0f1f3);color:var(--dsw-alias-label-primary,#1a1a1a)}
.dsin-tts-action:disabled{opacity:.55;cursor:default}
.dsin-tts-action[data-action-ongoing="true"]{color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsin-tts-bars{display:inline-flex;align-items:flex-end;gap:2px;height:12px}
.dsin-tts-bars i{display:block;width:2px;height:12px;border-radius:1px;background:currentColor;transform-origin:bottom;animation:dsin-tts-bar .8s ease-in-out infinite}
.dsin-tts-bars i:nth-child(2){animation-delay:.15s}
.dsin-tts-bars i:nth-child(3){animation-delay:.3s}
.dsin-tts-bars i:nth-child(4){animation-delay:.45s}
@keyframes dsin-tts-bar{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}
@keyframes dsin-voice-pulse{0%,100%{opacity:.35}50%{opacity:1}}
@media (prefers-reduced-motion: reduce){.dsin-voice-dot{animation:none;opacity:1}}

@container (max-width: 860px){
.dsin-panels{grid-template-columns:minmax(0,1fr)}
.dsin-panel-wide{grid-column:span 1}
.dsin-bars{height:140px}
.dsin-chart-hourly .dsin-bars{height:96px}
}
@container (max-width: 767px){
.dsin-page{padding-left:max(16px, env(safe-area-inset-left));padding-right:max(16px, env(safe-area-inset-right))}
}
@container (max-width: 520px){
.dsin-stats-session{grid-template-columns:repeat(2,minmax(0,1fr));max-width:none}
.dsin-snippet-head{flex-direction:column;gap:4px}
.dsin-snippet-meta{white-space:normal}
.dsin-analysis-grid{grid-template-columns:minmax(0,1fr)}
}
/* Touch and tablet controls: 40px+ hit areas, 16px form text against iOS zoom. */
@media (max-width: 1024px), (pointer: coarse){
.dsin-btn{height:auto;min-height:40px;padding:8px 14px;font-size:13px;line-height:1.35;white-space:normal;border-radius:10px;max-width:100%}
.dsin-btn-sm{height:auto;min-height:40px;padding:8px 12px;font-size:13px}
.dsin-tab{min-height:40px;padding:8px 14px}
.dsin-voice-select{min-height:40px;padding:8px 10px;font-size:16px;line-height:1.3;border-radius:10px}
.dsin-voice-row>input[type="range"]{flex:1 1 auto;min-width:0;height:40px;margin:0;max-width:100%;accent-color:var(--dsw-alias-brand-primary,#4d6bfe)}
.dsin-input,.dsin-textarea{font-size:16px;padding:10px 12px}
.dsin-input{min-height:44px}
.dsin-textarea{min-height:140px}
.dsin-details>summary{display:inline-flex;align-items:center;min-height:40px}
.dsin-composer-trigger{width:40px;height:40px;flex:none}
.dsin-tts-action{min-width:40px;min-height:40px;padding:0 10px;font-size:12.5px}
.dsin-composer-tab{min-height:40px;padding:0 12px;font-size:13px}
.dsin-composer-item{min-height:44px;padding:10px 8px}
.dsin-composer-menu,.dsin-voice-panel{max-width:calc(100vw - 24px);max-height:min(70vh,calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 24px))}
.dsin-composer-tabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
.dsin-composer-menu-head{flex-wrap:wrap}
}
@media (max-width: 767px){
.dsin-page{padding-top:max(20px, env(safe-area-inset-top));padding-bottom:calc(24px + env(safe-area-inset-bottom));padding-left:max(16px, env(safe-area-inset-left));padding-right:max(16px, env(safe-area-inset-right));gap:12px}
.dsin-header{gap:12px;align-items:flex-start}
.dsin-heading{width:100%;gap:10px}
.dsin-title-wrap{flex:1 1 auto}
.dsin-logo{width:38px;height:38px;border-radius:11px}
.dsin-title{font-size:20px;line-height:1.3}
.dsin-sub{font-size:12px;line-height:1.45}
.dsin-head-actions{width:100%;gap:8px}
.dsin-head-actions .dsin-btn{flex:1 1 0;min-width:0}
.dsin-view{gap:12px}
.dsin-panels{gap:12px}
.dsin-panel{gap:10px;padding:12px;border-radius:12px}
.dsin-panel-head{gap:8px}
.dsin-panel-sub{font-size:12px;line-height:1.45}
.dsin-panel-controls{gap:8px}
.dsin-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.dsin-stats-session{grid-template-columns:repeat(2,minmax(0,1fr));max-width:none;gap:10px}
.dsin-stat{padding:12px 12px 11px;border-radius:12px;gap:4px}
.dsin-stat-top{font-size:11.5px;gap:6px}
.dsin-stat-icon{width:22px;height:22px;border-radius:6px}
.dsin-stat-value{overflow:visible;text-overflow:clip;white-space:normal;overflow-wrap:anywhere;font-size:22px;line-height:1.3}
.dsin-stat-foot{overflow:visible;text-overflow:clip;white-space:normal;overflow-wrap:anywhere;font-size:11px;line-height:1.4}
.dsin-metric-head{gap:4px 10px}
.dsin-metric-scope{font-size:11.5px;line-height:1.45}
.dsin-voice-row{gap:8px;width:100%}
label.dsin-voice-row{flex-direction:column;align-items:stretch}
.dsin-voice-row>select,.dsin-voice-row>input[type="range"]{width:100%;min-width:0;max-width:100%}
.dsin-voice-row>.dsin-btn{flex:1 1 auto;justify-content:center}
.dsin-voice-provider-line{font-size:12px;line-height:1.45}
.dsin-voice-status,.dsin-voice-note,.dsin-note{font-size:12px;line-height:1.55}
.dsin-voice-note{font-size:11.5px}
.dsin-voice-config{padding:10px;margin:0}
.dsin-voice-config-title{font-size:12px;margin-bottom:6px}
.dsin-voice-config-grid{gap:8px 12px}
.dsin-voice-config-grid dt{font-size:11px;line-height:1.4}
.dsin-voice-config-grid dd{font-size:12px;line-height:1.45}
.dsin-voice-transcript,.dsin-voice-live{font-size:13px;line-height:1.55;padding:10px;max-height:160px}
.dsin-composer-toast{font-size:12.5px;line-height:1.5;padding:10px 12px}
.dsin-warning{gap:8px;padding:10px}
.dsin-warning .dsin-btn{flex:1 1 auto}
.dsin-empty{min-height:180px;padding:18px 12px}
.dsin-empty-inline{padding:14px 12px;font-size:12px;line-height:1.5}
.dsin-snippet-card,.dsin-editor{padding:12px;border-radius:12px;gap:10px}
.dsin-snippet-title{font-size:13.5px}
.dsin-snippet-meta{font-size:11px;line-height:1.4;white-space:normal;overflow-wrap:anywhere}
.dsin-snippet-actions{gap:8px}
.dsin-field{font-size:12.5px}
.dsin-toast{font-size:12.5px;padding:10px 12px}
.dsin-breakdown-name{white-space:normal;overflow-wrap:anywhere;text-overflow:clip}
.dsin-breakdown-value{white-space:normal}
.dsin-breakdown-meta{line-height:1.45}
.dsin-analysis-grid{grid-template-columns:minmax(0,1fr);gap:10px}
.dsin-insights{grid-template-columns:repeat(2,minmax(0,1fr))}
.dsin-footer{gap:6px 12px;line-height:1.55}
}
`

    function installStyles() {
      if (typeof document === 'undefined' || !document.head) return () => {}
      const style = document.createElement('style')
      style.setAttribute('data-dsh-voice', '')
      style.textContent = CSS
      document.head.appendChild(style)
      return () => {
        if (style.parentNode) style.parentNode.removeChild(style)
      }
    }

    /* ---------- data ---------- */

    function useInputStats(enabled) {
      const [state, setState] = useState({ status: 'idle', data: null, error: null })
      const mounted = useRef(true)
      const request = useRef(0)

      const load = useCallback(async () => {
        const requestId = request.current + 1
        request.current = requestId
        setState((previous) => ({
          ...previous,
          status: previous.data ? 'refreshing' : 'loading',
          error: null,
        }))
        try {
          const response = await fetch(API, {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { accept: 'application/json' },
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok) {
            const detail = payload && typeof payload.error === 'string' ? payload.error : ''
            throw new Error(detail ? `${detail} (HTTP ${response.status})` : `HTTP ${response.status}`)
          }
          if (!mounted.current || request.current !== requestId) return
          if (!payload || payload.ok === false) {
            throw new Error((payload && payload.error) || 'empty response')
          }
          setState({ status: 'ready', data: payload, error: null })
        } catch (error) {
          if (!mounted.current || request.current !== requestId) return
          setState((previous) => ({
            ...previous,
            status: previous.data ? 'ready' : 'error',
            error: error instanceof Error ? error.message : String(error),
          }))
        }
      }, [])

      useEffect(() => {
        if (!enabled) return undefined
        mounted.current = true
        void load()
        return () => {
          mounted.current = false
        }
      }, [enabled, load])

      const interval = state.data?.refreshIntervalMs ?? 30000
      useEffect(() => {
        if (!enabled) return undefined
        const timer = setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          void load()
        }, interval)
        return () => clearInterval(timer)
      }, [enabled, load, interval])

      return { state, load }
    }

    /* ---------- components ---------- */

    function Segmented({ options, value, onChange, label }) {
      return h('div', { className: 'dsin-segmented', role: 'group', 'aria-label': label },
        options.map((option) => h('button', {
          key: option.value,
          type: 'button',
          'aria-pressed': value === option.value,
          className: 'dsin-tab',
          'data-active': String(value === option.value),
          onClick: () => onChange(option.value),
          title: option.title,
        },
        h('span', null, option.label),
        option.count === undefined ? null : h('span', { className: 'dsin-tab-count' }, formatNumber(option.count)))))
    }

    function StatCard({ label, value, hint, icon, foot }) {
      return h('div', { className: 'dsin-stat', title: hint },
        h('div', { className: 'dsin-stat-top' },
          h('span', null, label),
          icon ? h('span', { className: 'dsin-stat-icon', 'aria-hidden': 'true' }, h(icon, { size: 15 })) : null),
        h('div', { className: 'dsin-stat-value' }, value),
        foot ? h('div', { className: 'dsin-stat-foot' }, foot) : null)
    }

    function statsForDay(day, type) {
      if (!day) return { count: 0, chars: 0, tokens: 0, durationMs: 0, voice: 0 }
      if (type === 'all') {
        return {
          count: day.count,
          chars: day.chars,
          tokens: day.tokens,
          durationMs: day.durationMs,
          voice: day.byType && day.byType.voice ? day.byType.voice.count : 0,
        }
      }
      const bucket = (day.byType && day.byType[type]) || { count: 0, chars: 0, tokens: 0, durationMs: 0 }
      return {
        count: bucket.count || 0,
        chars: bucket.chars || 0,
        tokens: bucket.tokens || 0,
        durationMs: bucket.durationMs || 0,
        voice: 0,
      }
    }

    function TrendChart({ series, valueOf, type, todayKey, tt }) {
      const values = series.map(valueOf)
      const max = Math.max(1, ...values)
      const dense = series.length > 10
      const labelIndices = axisLabelIndices(series.length)
      return h('div', {
        className: 'dsin-chart',
        'data-dense': String(dense),
        role: 'img',
        'aria-label': tt('trend.aria', { days: series.length }),
      },
      h('div', { className: 'dsin-bars' },
        series.map((day, index) => {
          const value = values[index]
          const height = value > 0 ? Math.max(3, (value / max) * 100) : 0
          const isToday = day.date === todayKey
          const stats = statsForDay(day, type)
          const title = tt(`trend.tooltip.${type}`, {
            date: day.date,
            count: formatNumber(stats.count),
            chars: formatNumber(stats.chars),
            tokens: formatNumber(stats.tokens),
            duration: formatDuration(stats.durationMs, tt),
            voice: formatNumber(stats.voice),
          })
          return h('div', {
            key: day.date,
            className: 'dsin-bar-col',
            'data-today': String(isToday),
            title,
          },
          h('div', { className: 'dsin-bar-track' },
            value > 0 ? h('div', { className: 'dsin-bar', style: { height: `${height}%` } }) : null))
        })),
      h('div', { className: 'dsin-axis' },
        series.map((day, index) => h('span', {
          key: `axis-${day.date}`,
          className: 'dsin-axis-label',
          'data-today': String(day.date === todayKey),
        }, labelIndices.has(index) ? day.date.slice(5) : '\u00a0'))))
    }

    function HourlyChart({ hours, tt }) {
      const values = Array.isArray(hours) && hours.length === 24 ? hours : new Array(24).fill(0)
      const max = Math.max(1, ...values)
      return h('div', {
        className: 'dsin-chart dsin-chart-hourly',
        role: 'img',
        'aria-label': tt('hourly.title'),
      },
      h('div', { className: 'dsin-bars' },
        values.map((value, hour) => {
          const height = value > 0 ? Math.max(3, (value / max) * 100) : 0
          return h('div', {
            key: hour,
            className: 'dsin-bar-col',
            title: tt('hourly.tooltip', {
              hour: pad2(hour),
              hourNext: pad2((hour + 1) % 24),
              count: formatNumber(value),
            }),
          },
          h('div', { className: 'dsin-bar-track' },
            value > 0 ? h('div', { className: 'dsin-bar', style: { height: `${height}%` } }) : null))
        })),
      h('div', { className: 'dsin-axis' },
        values.map((_, hour) => h('span', {
          key: `axis-${hour}`,
          className: 'dsin-axis-label',
        }, hour % 6 === 0 || hour === 23 ? pad2(hour) : '\u00a0'))))
    }

    function BreakdownList({ items, kind, tt }) {
      if (!items || items.length === 0) {
        return h('div', { className: 'dsin-empty-inline' }, tt('breakdown.empty'))
      }
      const max = Math.max(1, ...items.map((item) => item.count))
      return h('div', { className: 'dsin-breakdown' },
        items.map((item) => {
          const workspace = kind === 'workspace'
          const name = workspace ? workspaceName(item.cwd) : modelName(item, tt)
          const full = workspace ? item.cwd : name
          const meta = workspace
            ? `${tt('breakdown.meta', {
              chars: formatNumber(item.chars),
              tokens: formatNumber(item.tokens),
            })} · ${tt('breakdown.sessions', { count: formatNumber(item.sessions ?? 0) })}`
            : tt('breakdown.meta', {
              chars: formatNumber(item.chars),
              tokens: formatNumber(item.tokens),
            })
          return h('div', { key: full, className: 'dsin-breakdown-row' },
            h('div', { className: 'dsin-breakdown-top' },
              h('span', { className: 'dsin-breakdown-name', title: full }, name),
              h('span', { className: 'dsin-breakdown-value' }, tt('breakdown.count', { count: formatNumber(item.count) }))),
            h('div', { className: 'dsin-breakdown-bar' },
              h('span', { style: { width: `${Math.max(2, Math.round((item.count / max) * 100))}%` } })),
            h('div', { className: 'dsin-breakdown-meta' }, meta))
        }))
    }

    function AnalysisBars({ entries, total, labelFor, tt }) {
      if (!entries || entries.length === 0) return h('div', { className: 'dsin-empty-inline' }, tt('analysis.empty'))
      const max = Math.max(1, ...entries.map((entry) => entry.count))
      return h('div', { className: 'dsin-analysis-list' },
        entries.map((entry) => {
          const percent = total > 0 ? Math.round((entry.count / total) * 100) : 0
          const width = entry.count > 0 ? Math.max(4, Math.round((entry.count / max) * 100)) : 0
          return h('div', { key: entry.key, className: 'dsin-analysis-row' },
            h('div', { className: 'dsin-analysis-row-head' },
              h('span', { className: 'dsin-analysis-name' }, labelFor(entry.key)),
              h('span', { className: 'dsin-analysis-value' },
                `${formatNumber(entry.count)} · ${percent}%`)),
            h('div', { className: 'dsin-analysis-track' },
              h('div', { className: 'dsin-analysis-fill', style: { width: `${width}%` } })))
        }))
    }

    function AnalysisChips({ entries, labelFor }) {
      if (!entries || entries.length === 0) return null
      return h('div', { className: 'dsin-analysis-chips' },
        entries.map((entry) => h('span', { key: entry.key, className: 'dsin-analysis-chip' },
          h('span', null, labelFor(entry.key)),
          h('strong', null, formatNumber(entry.count)))))
    }

    function InsightCard({ label, value, hint }) {
      return h('div', { className: 'dsin-insight' },
        h('div', { className: 'dsin-insight-label' }, label),
        h('div', { className: 'dsin-insight-value' }, value),
        hint ? h('div', { className: 'dsin-insight-hint' }, hint) : null)
    }

    function StatsView({ t, stats }) {
      const language = t('panel.title')
      const tt = useMemo(() => makeTT(t), [t, language])
      const { state, load } = stats
      const { data, status, error } = state
      const [type, setType] = useState('all')
      const [period, setPeriod] = useState('week')
      const [metric, setMetric] = useState('count')

      const typeOptions = data ? [
        { value: 'all', label: tt('type.all'), count: data.today.count },
        { value: 'text', label: tt('type.text'), count: data.today.byType.text.count },
        { value: 'voice', label: tt('type.voice'), count: data.today.byType.voice.count },
        { value: 'other', label: tt('type.other'), count: data.today.byType.other.count },
      ] : []
      const periodOptions = [
        { value: 'week', label: tt('period.week'), title: tt('period.weekTitle') },
        { value: 'month', label: tt('period.month'), title: tt('period.monthTitle') },
      ]
      const metricOptions = type === 'voice'
        ? [
          { value: 'count', label: tt('metric.count') },
          { value: 'duration', label: tt('metric.duration') },
          { value: 'chars', label: tt('metric.chars') },
          { value: 'tokens', label: tt('metric.tokens') },
        ]
        : [
          { value: 'count', label: tt('metric.count') },
          { value: 'chars', label: tt('metric.chars') },
          { value: 'tokens', label: tt('metric.tokens') },
        ]
      const effectiveMetric = metricOptions.some((option) => option.value === metric) ? metric : 'count'

      if (!data) {
        if (status === 'error') {
          return h('div', { className: 'dsin-empty', role: 'alert' },
            h('span', { className: 'dsin-empty-icon', 'aria-hidden': 'true' }, '!'),
            h('span', null, tt('panel.loadError', { message: error ?? tt('error.unknown') })),
            h('button', { type: 'button', className: 'dsin-btn', onClick: () => void load() }, tt('panel.retry')))
        }
        return h('div', { className: 'dsin-empty', role: 'status' },
          h('span', null, tt('panel.loading')),
          h('div', { className: 'dsin-skeleton', 'aria-hidden': 'true' }))
      }

      const today = data.today
      const selected = type === 'all'
        ? { count: today.count, chars: today.chars, tokens: today.tokens, durationMs: today.durationMs }
        : today.byType[type] ?? { count: 0, chars: 0, tokens: 0, durationMs: 0 }
      const voiceToday = today.byType.voice ?? { count: 0, chars: 0, tokens: 0, durationMs: 0 }
      const inputCards = [
        {
          key: 'count',
          label: tt(`stat.count.${type}`),
          value: formatNumber(selected.count),
          icon: IconChat,
          foot: selected.count > 0
            ? tt('stat.avgChars', { value: formatNumber(Math.round(selected.chars / selected.count)) })
            : null,
        },
      ]
      if (type === 'voice') {
        inputCards.push({
          key: 'duration',
          label: tt('stat.voiceDuration'),
          value: formatDuration(selected.durationMs, tt),
          icon: IconMic,
          hint: tt('stat.voiceDurationHint'),
        })
        inputCards.push({
          key: 'chars',
          label: tt('stat.chars.voice'),
          value: formatNumber(selected.chars),
          icon: IconText,
        })
        inputCards.push({
          key: 'tokens',
          label: tt('stat.tokens.voice'),
          value: formatNumber(selected.tokens),
          icon: IconTokens,
        })
      } else {
        inputCards.push({
          key: 'chars',
          label: tt(`stat.chars.${type}`),
          value: formatNumber(selected.chars),
          icon: IconText,
        })
        inputCards.push({
          key: 'tokens',
          label: tt(`stat.tokens.${type}`),
          value: formatNumber(selected.tokens),
          icon: IconTokens,
        })
        if (type === 'all') {
          inputCards.push({
            key: 'voice',
            label: tt('stat.count.voice'),
            value: formatNumber(voiceToday.count),
            icon: IconMic,
            hint: tt('stat.voiceDurationHint'),
            foot: tt('stat.voiceSummaryFoot', {
              duration: formatDuration(voiceToday.durationMs, tt),
              chars: formatNumber(voiceToday.chars),
            }),
          })
        }
      }
      const sessionCards = [
        {
          key: 'sessions',
          label: tt('stat.sessions'),
          value: formatNumber(today.activeSessions),
          icon: IconUsers,
          hint: tt('stat.sessionsHint'),
        },
        {
          key: 'activeMs',
          label: tt('stat.activeDuration'),
          value: formatDuration(today.activeMs, tt),
          icon: IconClock,
          hint: tt('stat.activeDurationHint'),
        },
      ]

      const typeSummary = type === 'all' ? data[period] : data[period].byType[type]
      const series = data.trend[period] ?? []
      const valueOf = (day) => {
        if (type === 'all') {
          if (effectiveMetric === 'chars') return day.chars
          if (effectiveMetric === 'tokens') return day.tokens
          return day.count
        }
        const bucket = day.byType && day.byType[type] ? day.byType[type] : null
        const property = effectiveMetric === 'duration' ? 'durationMs' : effectiveMetric
        return bucket ? Number(bucket[property]) || 0 : 0
      }
      const trendValues = series.map(valueOf)
      const trendPeak = Math.max(0, ...trendValues)
      const hourlyValues = (data.hourly[period] && data.hourly[period][type]) || new Array(24).fill(0)
      const hourlyPeak = Math.max(0, ...hourlyValues)
      const summaryParams = {
        count: formatNumber(typeSummary.count),
        chars: formatNumber(typeSummary.chars),
        tokens: formatNumber(typeSummary.tokens),
        duration: formatDuration(typeSummary.durationMs, tt),
        sessions: formatNumber(data[period].activeSessions),
      }
      const scan = data.scan || {}
      const intervalSeconds = Math.max(1, Math.round((data.refreshIntervalMs ?? 30000) / 1000))

      const renderCard = (card) => h(StatCard, {
        key: card.key,
        label: card.label,
        value: card.value,
        hint: card.hint,
        icon: card.icon,
        foot: card.foot,
      })
      const inputHead = h('div', { className: 'dsin-metric-head' },
        h('div', { className: 'dsin-metric-title' }, tt('stats.inputTitle')),
        h('div', { className: 'dsin-metric-scope' }, tt('stats.inputScope')))
      const inputStats = h('div', { className: 'dsin-stats' }, inputCards.map(renderCard))
      const sessionHead = h('div', { className: 'dsin-metric-head' },
        h('div', { className: 'dsin-metric-title' }, tt('stats.sessionTitle')),
        h('div', { className: 'dsin-metric-scope' }, tt('stats.sessionScope')))
      const sessionStats = h('div', { className: 'dsin-stats dsin-stats-session' }, sessionCards.map(renderCard))

      const warningMessage = error
        ? tt('panel.scanWarning', { message: error })
        : data.error
          ? tt('panel.scanWarning', { message: data.error })
          : (Number(scan.failed) || 0) > 0
            ? tt('panel.scanFailedWarning', { count: formatNumber(scan.failed) })
            : null
      const warning = warningMessage
        ? h('div', { className: 'dsin-warning', role: 'alert', 'data-tone': error ? 'error' : 'warn' },
          h('span', { className: 'dsin-warning-text' }, warningMessage),
          h('button', { type: 'button', className: 'dsin-btn', onClick: () => void load() }, tt('panel.retry')))
        : null

      const toolbar = h('div', { className: 'dsin-toolbar' },
        h('div', { className: 'dsin-filter' },
          h('span', { className: 'dsin-filter-label' }, tt('type.label')),
          h(Segmented, {
            options: typeOptions,
            value: type,
            onChange: setType,
            label: tt('type.label'),
          })),
        h('div', { className: 'dsin-toolbar-meta' }, tt('panel.todayDate', { date: today.date, timeZone: data.timeZone })))

      const trendPanel = h('section', { className: 'dsin-panel' },
        h('div', { className: 'dsin-panel-head' },
          h('div', null,
            h('div', { className: 'dsin-panel-title' }, tt('trend.title')),
            h('div', { className: 'dsin-panel-sub' }, tt(`trend.summary.${type}`, summaryParams))),
          h('div', { className: 'dsin-panel-controls' },
            h(Segmented, {
              options: periodOptions,
              value: period,
              onChange: setPeriod,
              label: tt('trend.periodLabel'),
            }),
            h(Segmented, {
              options: metricOptions,
              value: effectiveMetric,
              onChange: setMetric,
              label: tt('trend.metricLabel'),
            }))),
        h('div', { className: 'dsin-panel-meta' },
          tt('trend.peak', { value: formatMetricValue(effectiveMetric, trendPeak, tt) })),
        h(TrendChart, {
          series,
          valueOf,
          type,
          todayKey: today.date,
          tt,
        }))

      const hourlyPanel = h('section', { className: 'dsin-panel dsin-panel-wide' },
        h('div', { className: 'dsin-panel-head' },
          h('div', null,
            h('div', { className: 'dsin-panel-title' }, tt('hourly.title')),
            h('div', { className: 'dsin-panel-sub' }, tt('hourly.sub', {
              period: tt(`period.${period}`),
              type: tt(`type.${type}`),
            }))),
          h('div', { className: 'dsin-panel-meta' },
            tt('hourly.unit'),
            ' · ',
            tt('hourly.peak', { value: formatNumber(hourlyPeak) }))),
        h(HourlyChart, { hours: hourlyValues, tt }))

      const voiceInputs = data.voiceInputs ?? null
      const pluginVoiceUsage = voiceInputs?.usage ?? { today: 0, week: 0, month: 0, total: 0 }
      const pluginVoiceToday = voiceInputs?.today ?? { count: 0, chars: 0, tokens: 0, durationMs: 0 }
      const pluginVoiceError = voiceInputs?.error ?? null
      const voiceInputsPanel = voiceInputs
        ? h('section', { className: 'dsin-panel dsin-panel-wide' },
          h('div', { className: 'dsin-panel-head' },
            h('div', null,
              h('div', { className: 'dsin-panel-title' }, tt('voice.usageTitle')),
              h('div', { className: 'dsin-panel-sub' }, tt('voice.usageSub'))),
            h('span', { className: 'dsin-panel-meta' }, tt('voice.usageTotals', {
              today: formatNumber(pluginVoiceUsage.today),
              week: formatNumber(pluginVoiceUsage.week),
              month: formatNumber(pluginVoiceUsage.month),
              total: formatNumber(pluginVoiceUsage.total),
            }))),
          pluginVoiceError
            ? h('div', { className: 'dsin-warning dsin-warning-inline', role: 'alert' },
              h('span', { className: 'dsin-warning-text' }, tt('voice.usageError', { message: pluginVoiceError })))
            : pluginVoiceUsage.total === 0
              ? h('div', { className: 'dsin-empty-inline' }, tt('voice.usageEmpty'))
              : h('div', { className: 'dsin-metric-scope' }, tt('voice.usageToday', {
                count: formatNumber(pluginVoiceToday.count),
                duration: formatDuration(pluginVoiceToday.durationMs, tt),
                chars: formatNumber(pluginVoiceToday.chars),
                tokens: formatNumber(pluginVoiceToday.tokens),
              })),
          h('div', { className: 'dsin-note' }, tt('voice.usageNote')))
        : null

      const monthAnalysis = data.analysis?.month ?? data.month?.analysis ?? null
      const insights = data.insights ?? null
      const toEntries = (bucket, order) => order
        .filter((key) => (bucket?.[key] ?? 0) > 0)
        .map((key) => ({ key, count: bucket[key] }))
        .sort((left, right) => right.count - left.count
          || order.indexOf(left.key) - order.indexOf(right.key))
      const topicEntries = monthAnalysis ? toEntries(monthAnalysis.topics, ANALYSIS_TOPIC_ORDER) : []
      const featureEntries = monthAnalysis ? toEntries(monthAnalysis.features, ANALYSIS_FEATURE_ORDER) : []
      const languageEntries = monthAnalysis ? toEntries(monthAnalysis.languages, ANALYSIS_LANGUAGE_ORDER) : []
      const lengthEntries = monthAnalysis ? toEntries(monthAnalysis.lengths, ANALYSIS_LENGTH_ORDER) : []
      const weekdayEntries = insights?.weekday
        ? insights.weekday.map((entry) => ({ key: String(entry.weekday), count: entry.count }))
        : []
      const insightCards = insights
        ? [
          {
            key: 'streak',
            label: tt('analysis.streak'),
            value: `${formatNumber(insights.currentStreak)} ${tt('analysis.dayUnit')}`,
            hint: tt('analysis.streakHint', { days: formatNumber(insights.longestStreak) }),
          },
          {
            key: 'bestDay',
            label: tt('analysis.bestDay'),
            value: insights.bestDay
              ? `${insights.bestDay.date.slice(5)} · ${formatNumber(insights.bestDay.count)} ${tt('analysis.unit.count')}`
              : '—',
            hint: insights.bestDay
              ? tt('analysis.bestDayHint', {
                chars: formatNumber(insights.bestDay.chars),
                tokens: formatNumber(insights.bestDay.tokens),
              })
              : null,
          },
          {
            key: 'average',
            label: tt('analysis.average'),
            value: `${formatNumber(Math.round(insights.averagePerActiveDay.chars))} ${tt('analysis.unit.chars')}`,
            hint: tt('analysis.averageHint', {
              count: formatNumber(Math.round(insights.averagePerActiveDay.count)),
              days: formatNumber(insights.activeDays),
            }),
          },
          {
            key: 'peakHour',
            label: tt('analysis.peakHour'),
            value: insights.peakHour?.hour === null || insights.peakHour?.hour === undefined
              ? '—'
              : `${String(insights.peakHour.hour).padStart(2, '0')}:00`,
            hint: tt('analysis.peakHourHint', { count: formatNumber(insights.peakHour?.count ?? 0) }),
          },
          {
            key: 'maxChars',
            label: tt('analysis.maxChars'),
            value: formatNumber(monthAnalysis?.maxChars ?? 0),
            hint: tt('analysis.maxCharsHint'),
          },
        ]
        : []
      const analysisPanel = monthAnalysis
        ? h('section', { className: 'dsin-panel dsin-panel-wide' },
          h('div', { className: 'dsin-panel-head' },
            h('div', null,
              h('div', { className: 'dsin-panel-title' }, tt('analysis.title')),
              h('div', { className: 'dsin-panel-sub' }, tt('analysis.sub')))),
          h('div', { className: 'dsin-analysis-grid' },
            h('div', { className: 'dsin-analysis-section' },
              h('div', { className: 'dsin-analysis-title' }, tt('analysis.topics')),
              h(AnalysisBars, {
                entries: topicEntries,
                total: data.month?.count ?? 0,
                labelFor: (key) => tt(`analysis.topic.${key}`),
                tt,
              })),
            h('div', { className: 'dsin-analysis-section' },
              h('div', { className: 'dsin-analysis-title' }, tt('analysis.features')),
              h(AnalysisBars, {
                entries: featureEntries,
                total: data.month?.count ?? 0,
                labelFor: (key) => tt(`analysis.feature.${key}`),
                tt,
              })),
            h('div', { className: 'dsin-analysis-section' },
              h('div', { className: 'dsin-analysis-title' }, tt('analysis.languages')),
              h(AnalysisChips, {
                entries: languageEntries,
                labelFor: (key) => tt(`analysis.language.${key}`),
              })),
            h('div', { className: 'dsin-analysis-section' },
              h('div', { className: 'dsin-analysis-title' }, tt('analysis.lengths')),
              h(AnalysisChips, {
                entries: lengthEntries,
                labelFor: (key) => tt(`analysis.length.${key}`),
              }))),
          insights ? h(React.Fragment, null,
            h('div', { className: 'dsin-analysis-title' }, tt('analysis.insights')),
            h('div', { className: 'dsin-insights' },
              insightCards.map((card) => h(InsightCard, { key: card.key, ...card }))),
            h('div', { className: 'dsin-analysis-section' },
              h('div', { className: 'dsin-analysis-title' }, tt('analysis.weekday')),
              h(AnalysisBars, {
                entries: weekdayEntries,
                total: data.month?.count ?? 0,
                labelFor: (key) => tt(`analysis.weekday.${key}`),
                tt,
              }))) : null,
          h('div', { className: 'dsin-note' }, tt('analysis.note')))
        : null

      const workspacePanel = h('section', { className: 'dsin-panel' },
        h('div', { className: 'dsin-panel-head' },
          h('div', null,
            h('div', { className: 'dsin-panel-title' }, tt('breakdown.workspaceTitle')),
            h('div', { className: 'dsin-panel-sub' }, tt('breakdown.allTypes')))),
        h(BreakdownList, { items: data.byWorkspace, kind: 'workspace', tt }))

      const modelPanel = h('section', { className: 'dsin-panel' },
        h('div', { className: 'dsin-panel-head' },
          h('div', null,
            h('div', { className: 'dsin-panel-title' }, tt('breakdown.modelTitle')),
            h('div', { className: 'dsin-panel-sub' }, tt('breakdown.allTypes')))),
        h(BreakdownList, { items: data.byModel, kind: 'model', tt }))

      const scanText = tt('panel.scan', {
        files: formatNumber(scan.files ?? 0),
        read: formatNumber(scan.read ?? 0),
        cached: formatNumber(scan.cached ?? 0),
        skipped: formatNumber(scan.skipped ?? 0),
      })
      const footer = h('footer', { className: 'dsin-footer' },
        h('span', null, `${tt('panel.autoRefresh', { seconds: intervalSeconds })} · `
          + tt('panel.updatedAt', { time: formatTime(data.generatedAt) })),
        h('span', null, tt('panel.cacheNote')),
        h('details', { className: 'dsin-details' },
          h('summary', { title: tt('panel.scanDetailsTitle'), 'aria-label': tt('panel.scanDetailsTitle') },
            tt('panel.scanDetails')),
          h('div', { className: 'dsin-details-body' },
            scanText,
            (Number(scan.failed) || 0) > 0
              ? ` · ${tt('panel.scanFailed', { count: formatNumber(scan.failed) })}`
              : null)))

      return h(React.Fragment, null,
        warning,
        toolbar,
        inputHead,
        inputStats,
        sessionHead,
        sessionStats,
        h('div', { className: 'dsin-note' }, tt('panel.estimateNote', {
          cjk: data.estimate.cjkCharsPerToken,
          other: data.estimate.otherCharsPerToken,
        })),
        h('div', { className: 'dsin-note' }, tt('panel.privacyNote')),
        data.month && data.month.count === 0 && !warningMessage
          ? h('div', { className: 'dsin-empty-inline' }, tt('panel.emptyMonth'))
          : null,
        trendPanel,
        h('div', { className: 'dsin-panels' },
          hourlyPanel,
          analysisPanel,
          voiceInputsPanel,
          workspacePanel,
          modelPanel),
        footer)
    }

    const voiceUi = (() => {
      let state = { pendingText: '', pendingSeconds: 0, lastNotice: null }
      const listeners = new Set()
      return {
        get: () => state,
        set(patch) {
          state = { ...state, ...patch }
          for (const listener of Array.from(listeners)) {
            try { listener(state) } catch { /* ignore */ }
          }
          return state
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    })()

    function useVoiceUi() {
      const [value, setValue] = useState(voiceUi.get())
      useEffect(() => {
        setValue(voiceUi.get())
        return voiceUi.subscribe(setValue)
      }, [])
      return value
    }

    function reportVoiceUsage(text, audioSeconds) {
      if (typeof text !== 'string' || text.trim() === '') return
      const seconds = Number(audioSeconds)
      void fetch(SPEECH_API, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          op: 'record',
          text,
          audioSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 0,
        }),
      }).catch(() => {})
    }

    const TTS_STORAGE_KEY = 'dsh-voice.tts'
    const TTS_SAMPLE_KEY = '__sample__'
    const TTS_DEFAULTS = Object.freeze({ voiceURI: '', rate: 1, pitch: 1 })

    function clampTtsNumber(value, min, max, fallback) {
      const number = Number(value)
      if (!Number.isFinite(number)) return fallback
      return Math.min(max, Math.max(min, Math.round(number * 10) / 10))
    }

    function readStoredTtsSettings() {
      const fallback = { ...TTS_DEFAULTS }
      try {
        if (typeof window === 'undefined' || !window.localStorage) return fallback
        const raw = window.localStorage.getItem(TTS_STORAGE_KEY)
        if (!raw) return fallback
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return fallback
        return {
          voiceURI: typeof parsed.voiceURI === 'string' ? parsed.voiceURI : '',
          rate: clampTtsNumber(parsed.rate, 0.5, 2, 1),
          pitch: clampTtsNumber(parsed.pitch, 0, 2, 1),
        }
      } catch {
        return fallback
      }
    }

    function speechSynth() {
      return typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null
    }

    const ttsState = (() => {
      const listeners = new Set()
      let state = {
        ...readStoredTtsSettings(),
        supported: typeof speechSynth()?.speak === 'function',
        voices: [],
        speakingKey: null,
        error: '',
      }
      function emit() {
        for (const listener of Array.from(listeners)) {
          try { listener(state) } catch { /* ignore */ }
        }
      }
      function set(patch) {
        state = { ...state, ...patch }
        emit()
        return state
      }
      function persist() {
        try {
          if (typeof window === 'undefined' || !window.localStorage) return
          window.localStorage.setItem(TTS_STORAGE_KEY, JSON.stringify({
            voiceURI: state.voiceURI, rate: state.rate, pitch: state.pitch,
          }))
        } catch { /* storage may be unavailable */ }
      }
      function save(patch) {
        const next = { ...state, ...patch }
        if (patch.rate !== undefined) next.rate = clampTtsNumber(patch.rate, 0.5, 2, 1)
        if (patch.pitch !== undefined) next.pitch = clampTtsNumber(patch.pitch, 0, 2, 1)
        if (patch.voiceURI !== undefined) next.voiceURI = typeof patch.voiceURI === 'string' ? patch.voiceURI : ''
        state = { ...state, voiceURI: next.voiceURI, rate: next.rate, pitch: next.pitch, error: '' }
        persist()
        emit()
        return state
      }
      function loadVoices() {
        const synth = speechSynth()
        if (!synth || typeof synth.speak !== 'function') {
          if (state.supported || state.voices.length > 0) set({ supported: false, voices: [] })
          return state.voices
        }
        const raw = typeof synth.getVoices === 'function' ? synth.getVoices() : []
        const voices = Array.from(raw || []).map((voice) => ({
          voiceURI: voice.voiceURI,
          name: voice.name,
          lang: voice.lang,
          default: Boolean(voice.default),
        }))
        const changed = !state.supported || state.voices.length !== voices.length
          || state.voices.some((voice, index) => voice.voiceURI !== voices[index]?.voiceURI)
        if (changed) set({ supported: true, voices })
        return voices
      }
      function speak(text, key) {
        const synth = speechSynth()
        const Ctor = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : undefined
        if (!synth || typeof synth.speak !== 'function' || typeof Ctor !== 'function') {
          set({ supported: false, error: '浏览器不支持语音合成' })
          return false
        }
        const clean = String(text ?? '').trim()
        if (!clean) {
          set({ error: '' })
          return false
        }
        try { synth.cancel() } catch { /* ignore */ }
        const utterance = new Ctor(clean)
        const chosen = (typeof synth.getVoices === 'function' ? synth.getVoices() : [])
          .find((voice) => voice.voiceURI === state.voiceURI)
        if (chosen) {
          utterance.voice = chosen
          utterance.lang = chosen.lang
        } else {
          utterance.lang = 'zh-CN'
        }
        utterance.rate = state.rate
        utterance.pitch = state.pitch
        utterance.onstart = () => set({ speakingKey: key, error: '' })
        utterance.onend = () => set({ speakingKey: state.speakingKey === key ? null : state.speakingKey })
        utterance.onerror = (event) => {
          const code = event && event.error ? String(event.error) : 'error'
          if (code !== 'canceled' && code !== 'interrupted') set({ error: code })
          set({ speakingKey: state.speakingKey === key ? null : state.speakingKey })
        }
        set({ speakingKey: key, error: '' })
        try {
          synth.speak(utterance)
        } catch (error) {
          set({ speakingKey: null, error: error instanceof Error ? error.message : String(error) })
          return false
        }
        return true
      }
      function stop() {
        const synth = speechSynth()
        try { synth?.cancel?.() } catch { /* ignore */ }
        set({ speakingKey: null })
      }
      function reset() {
        try {
          if (typeof window !== 'undefined' && window.localStorage) window.localStorage.removeItem(TTS_STORAGE_KEY)
        } catch { /* ignore */ }
        state = { ...TTS_DEFAULTS, supported: typeof speechSynth()?.speak === 'function', voices: [], speakingKey: null, error: '' }
        emit()
      }
      return { get: () => state, subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } }, save, loadVoices, speak, stop, reset }
    })()

    function useTtsState() {
      const [value, setValue] = useState(ttsState.get())
      useEffect(() => {
        setValue(ttsState.get())
        return ttsState.subscribe(setValue)
      }, [])
      return value
    }

    /** Strip Markdown constructs that should not be read aloud. */
    function speechTextFromMarkdown(markdown) {
      let text = String(markdown ?? '')
      text = text.replace(/```[\s\S]*?```/g, ' ')
      text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      text = text.replace(/<[^>]+>/g, ' ')
      text = text.replace(/`([^`]*)`/g, '$1')
      text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '')
      text = text.replace(/^\s{0,3}>\s?/gm, '')
      text = text.replace(/^\s{0,3}(?:[-*+])\s+/gm, '')
      text = text.replace(/^\s{0,3}\d+[.)]\s+/gm, '')
      text = text.replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
      text = text.replace(/\|/g, ' ')
      text = text.replace(/^\s*[-:|\s]+$/gm, ' ')
      return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    }

    function VoiceOutputCard({ t, tt }) {
      const language = t('panel.title')
      const tts = useTtsState()
      useEffect(() => {
        ttsState.loadVoices()
        const synth = speechSynth()
        if (synth && typeof synth.addEventListener === 'function') {
          const handler = () => ttsState.loadVoices()
          synth.addEventListener('voiceschanged', handler)
          return () => synth.removeEventListener('voiceschanged', handler)
        }
        return undefined
      }, [])
      const speakingSample = tts.speakingKey === TTS_SAMPLE_KEY
      return h('section', { className: 'dsin-panel dsin-voice-settings' },
        h('div', { className: 'dsin-panel-head' },
          h('div', null,
            h('div', { className: 'dsin-panel-title' }, tt('voice.outputTitle')),
            h('div', { className: 'dsin-panel-sub' }, tt('voice.outputSub')))),
        h('div', { className: `dsin-voice-provider-line${tts.supported ? '' : ' dsin-voice-error'}` },
          h('span', {
            className: 'dsin-voice-dot',
            'aria-hidden': 'true',
            style: {
              background: tts.supported ? 'var(--dsw-alias-state-success-primary,#2f9e44)' : 'var(--dsw-alias-label-tertiary,#8a8a8a)',
              animation: 'none',
            },
          }),
          h('span', null, tts.supported
            ? tt('voice.outputReady', { count: tts.voices.length })
            : tt('voice.outputUnsupported'))),
        tts.supported
          ? h(React.Fragment, null,
            h('label', { className: 'dsin-voice-row' },
              h('span', { className: 'dsin-voice-status' }, tt('voice.outputVoice')),
              h('select', {
                className: 'dsin-voice-select',
                value: tts.voiceURI,
                'aria-label': tt('voice.outputVoice'),
                title: tt('voice.outputVoice'),
                onChange: (event) => ttsState.save({ voiceURI: event.target.value }),
              },
              h('option', { value: '', title: tt('voice.outputVoiceAutoTitle') }, tt('voice.outputVoiceAuto')),
              tts.voices.map((voice) => h('option', {
                key: voice.voiceURI,
                value: voice.voiceURI,
              }, `${voice.name}${voice.lang ? ` · ${voice.lang}` : ''}`)))),
            h('label', { className: 'dsin-voice-row' },
              h('span', { className: 'dsin-voice-status' }, `${tt('voice.outputRate')} · ${tts.rate.toFixed(1)}x`),
              h('input', {
                type: 'range', min: '0.5', max: '2', step: '0.1',
                value: String(tts.rate),
                'aria-label': tt('voice.outputRate'),
                onChange: (event) => ttsState.save({ rate: event.target.value }),
              })),
            h('label', { className: 'dsin-voice-row' },
              h('span', { className: 'dsin-voice-status' }, `${tt('voice.outputPitch')} · ${tts.pitch.toFixed(1)}`),
              h('input', {
                type: 'range', min: '0', max: '2', step: '0.1',
                value: String(tts.pitch),
                'aria-label': tt('voice.outputPitch'),
                onChange: (event) => ttsState.save({ pitch: event.target.value }),
              })),
            h('div', { className: 'dsin-voice-row' },
              h('button', {
                type: 'button',
                className: 'dsin-btn dsin-btn-sm dsin-btn-primary',
                title: speakingSample ? tt('voice.outputStop') : tt('voice.outputSample'),
                onClick: () => {
                  if (speakingSample) ttsState.stop()
                  else ttsState.speak(tt('voice.outputSampleText'), TTS_SAMPLE_KEY)
                },
              }, speakingSample ? tt('voice.outputStop') : tt('voice.outputSample'))))
          : null,
        tts.error
          ? h('div', { className: 'dsin-voice-status dsin-voice-error', role: 'alert' },
            tt('voice.outputError', { message: tts.error }))
          : null,
        h('div', { className: 'dsin-voice-note' }, tt('voice.outputNote')))
    }

    function VoiceUsageCard({ tt, stats }) {
      const { state, load } = stats
      const { data, status, error } = state
      const title = h('div', { className: 'dsin-panel-head' },
        h('div', null,
          h('div', { className: 'dsin-panel-title' }, tt('voice.usageSummaryTitle')),
          h('div', { className: 'dsin-panel-sub' }, tt('voice.usageSummarySub'))))
      if (!data) {
        if (status === 'error') {
          return h('section', { className: 'dsin-panel dsin-voice-settings' },
            title,
            h('div', { className: 'dsin-voice-status dsin-voice-error', role: 'alert' },
              tt('panel.loadError', { message: error ?? tt('error.unknown') })),
            h('div', { className: 'dsin-voice-row' },
              h('button', { type: 'button', className: 'dsin-btn dsin-btn-sm', onClick: () => void load() }, tt('panel.retry'))))
        }
        return h('section', { className: 'dsin-panel dsin-voice-settings' },
          title,
          h('div', { className: 'dsin-voice-status', role: 'status' }, tt('voice.usageLoading')))
      }
      const voiceToday = data.today?.byType?.voice ?? { count: 0, chars: 0, tokens: 0, durationMs: 0 }
      const voiceWeek = data.week?.byType?.voice ?? voiceToday
      const voiceMonth = data.month?.byType?.voice ?? voiceToday
      const voiceInputs = data.voiceInputs ?? null
      const usage = voiceInputs?.usage ?? { today: 0, week: 0, month: 0, total: 0 }
      const card = (key, label, value, icon, hint) => h(StatCard, { key, label, value, icon, hint })
      return h('section', { className: 'dsin-panel dsin-panel-wide dsin-voice-settings' },
        title,
        h('div', { className: 'dsin-stats' },
          card('count', tt('voice.usageCount'), formatNumber(voiceToday.count), IconMic),
          card('duration', tt('voice.usageDuration'), formatDuration(voiceToday.durationMs, tt), IconClock),
          card('chars', tt('voice.usageChars'), formatNumber(voiceToday.chars), IconText),
          card('tokens', tt('voice.usageTokens'), formatNumber(voiceToday.tokens), IconTokens)),
        h('div', { className: 'dsin-voice-note' },
          tt('voice.usageDictation', {
            today: formatNumber(usage.today),
            week: formatNumber(usage.week),
            month: formatNumber(usage.month),
            total: formatNumber(usage.total),
          })),
        h('div', { className: 'dsin-voice-note' },
          tt('voice.usageRange', { week: formatNumber(voiceWeek.count), month: formatNumber(voiceMonth.count) })),
        voiceInputs?.error
          ? h('div', { className: 'dsin-voice-status dsin-voice-error', role: 'alert' },
            tt('voice.usageError', { message: voiceInputs.error }))
          : null)
    }

    function AssistantSpeakAction({ t, sessionId, messageId }) {
      const language = t('panel.title')
      const tt = useMemo(() => makeTT(t), [t, language])
      const tts = useTtsState()
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const active = tts.speakingKey === messageId
      useEffect(() => {
        ttsState.loadVoices()
        return () => {
          if (ttsState.get().speakingKey === messageId) ttsState.stop()
        }
      }, [messageId])
      async function toggle() {
        if (active) {
          ttsState.stop()
          return
        }
        if (busy) return
        setBusy(true)
        setError('')
        try {
          const response = await fetch(`${API}/message`, {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ op: 'message-text', sessionId, messageId }),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error((payload && payload.error) || `HTTP ${response.status}`)
          }
          const speech = speechTextFromMarkdown(payload.text)
          if (!speech) throw new Error(tt('voice.outputEmpty'))
          if (!ttsState.speak(speech, messageId)) throw new Error(tt('voice.outputUnsupported'))
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : String(caught))
        } finally {
          setBusy(false)
        }
      }
      const label = active
        ? tt('voice.outputReadStop')
        : busy ? tt('voice.outputLoading') : tt('voice.outputRead')
      return h('button', {
        type: 'button',
        className: 'dsin-tts-action',
        'data-action-ongoing': active ? 'true' : undefined,
        'aria-label': label,
        title: error ? tt('voice.outputError', { message: error }) : label,
        disabled: busy && !active,
        onClick: () => void toggle(),
      },
      h(IconSpeaker, { size: 15 }),
      active ? h('span', { className: 'dsin-tts-bars', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')) : null)
    }

    function ComposerQuickInputs({ t, inputActions, sessionId, useDocumentPortal, useInput, onOpenSettings }) {
      const language = t('panel.title')
      const tt = useMemo(() => makeTT(t), [t, language])
      const [notice, setNotice] = useState(null)
      const [voiceState, setVoiceState] = useState({ busy: false, pending: false, preparing: false, phase: '' })
      const [anchor, setAnchor] = useState(null)
      const noticeTimer = useRef(null)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const voiceControlRef = useRef(null)
      const handleVoiceState = useCallback((next) => {
        setVoiceState((previous) => (previous.busy === next.busy && previous.pending === next.pending
          && previous.preparing === next.preparing && previous.phase === next.phase
          ? previous
          : { busy: next.busy, pending: next.pending, preparing: next.preparing, phase: next.phase }))
      }, [])
      const usePortal = typeof useDocumentPortal === 'function' ? useDocumentPortal : useInlinePortal
      const Portal = usePortal()

      useEffect(() => () => {
        if (noticeTimer.current !== null) {
          clearTimeout(noticeTimer.current)
          noticeTimer.current = null
        }
      }, [])

      function measureAnchor() {
        if (typeof window === 'undefined' || !triggerRef.current) return null
        const rect = triggerRef.current.getBoundingClientRect()
        const margin = 12
        const gap = 8
        const available = Math.max(0, window.innerWidth - margin * 2)
        const width = Math.min(340, available)
        const maxLeft = Math.max(margin, window.innerWidth - width - margin)
        const left = Math.min(Math.max(margin, rect.left), maxLeft)
        const bottom = Math.max(margin, window.innerHeight - rect.top + gap)
        return { left, bottom, width }
      }

      useLayoutEffect(() => {
        if (!notice || typeof window === 'undefined') return undefined
        const update = () => setAnchor(measureAnchor())
        update()
        window.addEventListener('resize', update)
        window.addEventListener('scroll', update, true)
        return () => {
          window.removeEventListener('resize', update)
          window.removeEventListener('scroll', update, true)
        }
      }, [notice])

      function showNotice(text, tone = 'success') {
        if (noticeTimer.current !== null) {
          clearTimeout(noticeTimer.current)
          noticeTimer.current = null
        }
        setNotice({ text, tone })
        noticeTimer.current = setTimeout(() => {
          noticeTimer.current = null
          setNotice(null)
        }, tone === 'error' ? 6000 : 2600)
      }

      function keepEditorFocus(event) {
        event.preventDefault()
      }

      function openInputs() {
        if (typeof onOpenSettings !== 'function') return false
        setNotice(null)
        onOpenSettings()
        return true
      }

      function singleAction() {
        const control = voiceControlRef.current
        if (control?.busy) {
          if (control.phase === 'recording') control.stop?.()
          return
        }
        if (!control || control.pending || control.preparing || !control.ready) {
          if (!openInputs()) showNotice(tt('voice.settingsHint'), 'status')
          return
        }
        if (typeof control.start === 'function') control.start()
      }

      function handleTriggerClick() {
        singleAction()
      }

      const toastStyle = anchor ? {
        position: 'fixed',
        left: `${anchor.left}px`,
        bottom: `${anchor.bottom}px`,
        maxWidth: `${anchor.width}px`,
        zIndex: 1000,
      } : null

      const toast = notice && anchor
        ? h('div', {
          className: 'dsin-composer-toast',
          'data-tone': notice.tone,
          role: notice.tone === 'error' ? 'alert' : 'status',
          style: toastStyle,
        }, notice.text)
        : null

      const activeVoiceText = voiceState.phase === 'requesting'
        ? tt('voice.requesting')
        : voiceState.phase === 'transcribing'
          ? tt('voice.transcribing')
          : voiceState.busy
            ? tt('voice.recording')
            : ''
      const triggerStatus = activeVoiceText
        || (voiceState.pending ? tt('voice.ariaPending') : '')
        || (voiceState.preparing ? tt('voice.preparing') : '')
      const triggerLabel = voiceState.phase === 'recording'
        ? tt('voice.stop')
        : triggerStatus || tt('voice.ariaStart')

      return h('div', {
        className: 'dsin-composer',
        ref: rootRef,
        'data-voice-busy': voiceState.busy ? 'true' : undefined,
        'data-voice-pending': voiceState.pending ? 'true' : undefined,
      },
      h(ComposerVoicePanel, {
        t,
        inputActions,
        sessionId,
        useInput,
        controlRef: voiceControlRef,
        active: true,
        onNotice: showNotice,
        onStateChange: handleVoiceState,
      }),
      h('button', {
        ref: triggerRef,
        type: 'button',
        className: 'dsin-composer-trigger',
        'data-composer-trigger': 'true',
        'aria-label': triggerLabel,
        'aria-busy': voiceState.busy ? 'true' : undefined,
        title: triggerLabel,
        onMouseDown: keepEditorFocus,
        onClick: handleTriggerClick,
      },
      voiceState.phase === 'recording'
        ? h(IconStop, { size: 14 })
        : voiceState.busy
          ? h('span', { className: 'dsin-voice-dot', 'aria-hidden': 'true' })
          : h(IconMic, { size: 14 })),
      h('span', {
        className: 'dsin-sr-only',
        role: 'status',
        'aria-live': 'polite',
      }, triggerStatus),
      h(Portal, null, toast))
    }


    function voiceRecordingError(kind) {
      const error = new Error(kind)
      error.voiceKind = kind
      return error
    }

    function encodeWave(samples) {
      const bytes = new Uint8Array(44 + samples.length * 2)
      const view = new DataView(bytes.buffer)
      const text = (at, value) => {
        for (let index = 0; index < value.length; index += 1) bytes[at + index] = value.charCodeAt(index)
      }
      text(0, 'RIFF')
      view.setUint32(4, bytes.length - 8, true)
      text(8, 'WAVE')
      text(12, 'fmt ')
      view.setUint32(16, 16, true)
      view.setUint16(20, 1, true)
      view.setUint16(22, 1, true)
      view.setUint32(24, 16000, true)
      view.setUint32(28, 32000, true)
      view.setUint16(32, 2, true)
      view.setUint16(34, 16, true)
      text(36, 'data')
      view.setUint32(40, samples.length * 2, true)
      for (let index = 0; index < samples.length; index += 1) {
        const value = Math.max(-1, Math.min(1, samples[index]))
        view.setInt16(44 + index * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true)
      }
      return bytes
    }

    function audioToBase64(bytes) {
      let text = ''
      for (let index = 0; index < bytes.length; index += 8192) {
        text += String.fromCharCode(...bytes.subarray(index, index + 8192))
      }
      return btoa(text)
    }

    function formatVoiceBytes(value) {
      const number = Number(value)
      if (!Number.isFinite(number) || number <= 0) return '—'
      if (number >= 1_000_000_000) return `${(number / 1_000_000_000).toFixed(1)} GB`
      if (number >= 1_000_000) return `${(number / 1_000_000).toFixed(1)} MB`
      if (number >= 1_000) return `${Math.round(number / 1_000)} KB`
      return `${Math.round(number)} B`
    }

    function formatVoiceElapsed(ms) {
      const total = Math.max(0, Math.floor(ms / 1000))
      return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
    }

    function voicePhaseText(provider, tt) {
      const prep = provider?.preparation ?? { phase: 'ready' }
      switch (prep.phase) {
        case 'ready':
        case 'standby':
          return tt('voice.providerReady')
        case 'waking':
          return tt('voice.providerWaking')
        case 'unprepared':
          return tt('voice.providerUnprepared')
        case 'downloading': {
          const progress = prep.completedBytes !== undefined || prep.totalBytes !== undefined
            ? ` · ${tt('voice.downloadProgress', {
              done: formatVoiceBytes(prep.completedBytes ?? 0),
              total: formatVoiceBytes(prep.totalBytes ?? 0),
            })}`
            : ''
          return `${tt('voice.providerDownloading')}${progress}`
        }
        case 'checking':
          return tt('voice.providerChecking')
        case 'loading':
          return tt('voice.providerLoading')
        case 'cancelling':
          return tt('voice.providerCancelling')
        case 'cancelled':
          return tt('voice.providerCancelled')
        case 'unavailable':
          return tt('voice.providerFailed', { message: prep.reason ?? '' })
        case 'failed': {
          const detail = prep.download
            ? [
              prep.download.reason,
              prep.download.resource,
              prep.download.source,
              Number.isFinite(prep.download.status) ? String(prep.download.status) : '',
              prep.download.code,
            ].filter(Boolean).join(' · ')
            : ''
          const message = [prep.message, detail].filter(Boolean).join(' · ')
          return tt('voice.providerFailed', { message })
        }
        default:
          return String(prep.phase ?? '')
      }
    }

    function isVoiceProviderRecordable(provider) {
      const phase = provider?.preparation?.phase ?? 'ready'
      return phase === 'ready' || phase === 'standby' || phase === 'waking'
    }

    function isVoicePreparationActive(provider) {
      const phase = provider?.preparation?.phase
      return phase === 'downloading' || phase === 'checking' || phase === 'loading'
        || phase === 'waking' || phase === 'cancelling'
    }

    function createVoiceCapture({ onUtterance, onPartial, onError } = {}) {
      const SAMPLE_RATE = 16000
      const FRAME_SAMPLES = 320 // 20 ms at 16 kHz
      const PRE_ROLL_FRAMES = 15 // 300 ms kept before speech onset
      const END_SILENCE_FRAMES = 28 // 560 ms of silence closes an utterance
      const MIN_VOICED_FRAMES = 10 // 200 ms of speech is the shortest utterance
      const MAX_UTTERANCE_SECONDS = 15
      const PARTIAL_INTERVAL_MS = 700
      let stream = null
      let context = null
      let source = null
      let processor = null
      let sink = null
      const lifetime = new AbortController()
      let disposed = false
      let releasePromise = null
      let resample = (samples) => samples
      let frame = new Float32Array(FRAME_SAMPLES)
      let frameLength = 0
      let preRoll = []
      let utterance = []
      let inSpeech = false
      let silenceFrames = 0
      let voicedFrames = 0
      let noiseFloor = 0.005
      let partialAt = 0
      let utteranceId = 0
      let openUtteranceId = null

      function createResampler(inputRate) {
        const ratio = inputRate / SAMPLE_RATE
        if (ratio === 1) return (samples) => samples
        let pending = new Float32Array(0)
        let position = 0
        return (samples) => {
          const merged = new Float32Array(pending.length + samples.length)
          merged.set(pending)
          merged.set(samples, pending.length)
          if (merged.length < 2) {
            pending = merged
            return new Float32Array(0)
          }
          const output = []
          let pos = position
          while (pos < merged.length - 1) {
            const index = Math.floor(pos)
            const fraction = pos - index
            output.push(merged[index] * (1 - fraction) + merged[index + 1] * fraction)
            pos += ratio
          }
          const consumed = Math.floor(pos)
          pending = merged.slice(consumed)
          position = pos - consumed
          return Float32Array.from(output)
        }
      }

      function concatFrames(frames) {
        let total = 0
        for (const part of frames) total += part.length
        const output = new Float32Array(total)
        let offset = 0
        for (const part of frames) {
          output.set(part, offset)
          offset += part.length
        }
        return output
      }

      function emitPartial() {
        partialAt = Date.now()
        if (typeof onPartial !== 'function') return
        try {
          onPartial({ samples: concatFrames(utterance), utteranceId: openUtteranceId })
        } catch { /* ignore */ }
      }

      function finishUtterance() {
        const frames = utterance
        const id = openUtteranceId
        const voiced = voicedFrames
        inSpeech = false
        utterance = []
        silenceFrames = 0
        voicedFrames = 0
        openUtteranceId = null
        partialAt = 0
        preRoll = []
        if (voiced < MIN_VOICED_FRAMES || typeof onUtterance !== 'function') return
        try {
          onUtterance({ samples: concatFrames(frames), utteranceId: id })
        } catch { /* ignore */ }
      }

      function processFrame(samples) {
        let sum = 0
        for (let index = 0; index < samples.length; index += 1) sum += samples[index] * samples[index]
        const energy = Math.sqrt(sum / samples.length)
        if (!inSpeech) {
          noiseFloor = Math.min(0.05, Math.max(0.0008, noiseFloor * 0.995 + energy * 0.005))
          preRoll.push(samples)
          if (preRoll.length > PRE_ROLL_FRAMES) preRoll.shift()
          if (energy > Math.max(0.006, noiseFloor * 2.8)) {
            inSpeech = true
            utteranceId += 1
            openUtteranceId = utteranceId
            utterance = preRoll.slice()
            preRoll = []
            silenceFrames = 0
            voicedFrames = 1
            partialAt = Date.now()
          }
          return
        }
        utterance.push(samples)
        const threshold = Math.max(0.006, noiseFloor * 2.8)
        if (energy > threshold * 0.55) {
          silenceFrames = 0
          voicedFrames += 1
        } else {
          silenceFrames += 1
        }
        const elapsedMs = utterance.length * 20
        if (Date.now() - partialAt >= PARTIAL_INTERVAL_MS && voicedFrames >= MIN_VOICED_FRAMES) emitPartial()
        if (silenceFrames >= END_SILENCE_FRAMES || elapsedMs >= MAX_UTTERANCE_SECONDS * 1000) finishUtterance()
      }

      function pushSamples(samples) {
        let offset = 0
        while (offset < samples.length) {
          const take = Math.min(FRAME_SAMPLES - frameLength, samples.length - offset)
          frame.set(samples.subarray(offset, offset + take), frameLength)
          frameLength += take
          offset += take
          if (frameLength === FRAME_SAMPLES) {
            const completed = frame
            frame = new Float32Array(FRAME_SAMPLES)
            frameLength = 0
            processFrame(completed)
          }
        }
      }

      async function release() {
        if (releasePromise) return releasePromise
        releasePromise = (async () => {
          try { processor?.disconnect?.() } catch { /* ignore */ }
          try { source?.disconnect?.() } catch { /* ignore */ }
          try { sink?.disconnect?.() } catch { /* ignore */ }
          processor = null
          source = null
          sink = null
          const currentContext = context
          context = null
          if (currentContext && typeof currentContext.close === 'function') {
            try { await currentContext.close() } catch { /* ignore */ }
          }
          const current = stream
          stream = null
          if (current) {
            try {
              current.getTracks().forEach((track) => { track.stop() })
            } catch { /* ignore */ }
          }
        })()
        return releasePromise
      }

      function mediaFailure(error) {
        const name = error && typeof error.name === 'string' ? error.name : ''
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
          return voiceRecordingError('permission')
        }
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
          return voiceRecordingError('deviceMissing')
        }
        if (name === 'NotReadableError' || name === 'TrackStartError') return voiceRecordingError('deviceBusy')
        return voiceRecordingError('unsupported')
      }

      async function start() {
        if (disposed) throw voiceRecordingError('cancelled')
        const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
        const AudioContextCtor = typeof window !== 'undefined'
          ? (window.AudioContext || window.webkitAudioContext)
          : undefined
        if (typeof window !== 'undefined' && window.isSecureContext === false) {
          throw voiceRecordingError('insecure')
        }
        if (!media || typeof media.getUserMedia !== 'function' || typeof AudioContextCtor !== 'function') {
          throw voiceRecordingError('unsupported')
        }
        // Request the microphone first, synchronously inside the click gesture, so
        // mobile Safari sees an untouched user activation. The audio context is
        // created and unlocked right after the request has been issued, still in
        // the same synchronous gesture block.
        let pendingRequest
        try {
          pendingRequest = media.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          })
        } catch (error) {
          await release()
          throw mediaFailure(error)
        }
        let createdContext
        try {
          createdContext = new AudioContextCtor()
        } catch {
          createdContext = new AudioContextCtor({ sampleRate: SAMPLE_RATE })
        }
        context = createdContext
        if (typeof createdContext.resume === 'function') {
          try {
            const resumed = createdContext.resume()
            if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
          } catch { /* ignore */ }
        }
        let acquired
        try {
          acquired = await pendingRequest
        } catch (error) {
          if (error && (error.name === 'OverconstrainedError' || error.name === 'TypeError')) {
            try {
              acquired = await media.getUserMedia({ audio: true })
            } catch (retryError) {
              await release()
              throw mediaFailure(retryError)
            }
          } else {
            await release()
            throw mediaFailure(error)
          }
        }
        if (disposed || lifetime.signal.aborted) {
          try { acquired.getTracks().forEach((track) => { track.stop() }) } catch { /* ignore */ }
          await release()
          throw voiceRecordingError('cancelled')
        }
        stream = acquired
        try {
          for (const track of stream.getAudioTracks ? stream.getAudioTracks() : []) {
            if (typeof track.addEventListener === 'function') {
              track.addEventListener('ended', () => {
                if (!disposed && !lifetime.signal.aborted) {
                  try { onError?.(voiceRecordingError('interrupted')) } catch { /* ignore */ }
                }
              }, { once: true, signal: lifetime.signal })
            }
          }
          if (context.state === 'suspended' && typeof context.resume === 'function') {
            try { await context.resume() } catch { /* ignore */ }
          }
          if (context.state === 'suspended') {
            await release()
            throw voiceRecordingError('audioBlocked')
          }
          const inputRate = Number(context.sampleRate) > 0 ? Number(context.sampleRate) : SAMPLE_RATE
          resample = createResampler(inputRate)
          source = context.createMediaStreamSource(stream)
          processor = context.createScriptProcessor(2048, 1, 1)
          sink = context.createGain()
          if (sink && sink.gain) sink.gain.value = 0
          processor.onaudioprocess = (event) => {
            if (disposed || lifetime.signal.aborted) return
            try {
              const input = event.inputBuffer.getChannelData(0)
              const samples = resample(input)
              if (samples.length > 0) pushSamples(samples)
            } catch { /* ignore */ }
          }
          source.connect(processor)
          processor.connect(sink)
          sink.connect(context.destination)
        } catch (error) {
          await release()
          if (error && error.voiceKind) throw error
          throw voiceRecordingError('unsupported')
        }
      }

      async function stop() {
        if (disposed) throw voiceRecordingError('cancelled')
        if (inSpeech) finishUtterance()
        await release()
      }

      function dispose() {
        disposed = true
        try { lifetime.abort() } catch { /* ignore */ }
        void release()
      }

      return { start, stop, dispose }
    }

    /** POST one speech operation (prepare/cancel/record) to the Host route. */
    async function postSpeechOp(body) {
      const response = await fetch(SPEECH_API, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload || payload.ok === false) {
        const failure = new Error((payload && payload.error) || `HTTP ${response.status}`)
        failure.speechCode = payload && typeof payload.code === 'string' ? payload.code : ''
        throw failure
      }
      return payload
    }

    function useSpeechCatalog(enabled = true) {
      const [state, setState] = useState({ status: 'loading', data: null, error: null })
      const mounted = useRef(true)
      const request = useRef(0)
      const abort = useRef(null)
      const inFlight = useRef(false)

      const load = useCallback(async (options = {}) => {
        if (options.quiet && inFlight.current) return null
        try { abort.current?.abort?.() } catch { /* ignore */ }
        const controller = new AbortController()
        abort.current = controller
        const requestId = request.current + 1
        request.current = requestId
        inFlight.current = true
        if (!options.quiet) {
          setState((previous) => ({
            ...previous,
            status: previous.data ? 'ready' : 'loading',
            error: null,
          }))
        }
        try {
          const response = await fetch(SPEECH_API, {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { accept: 'application/json' },
            signal: controller.signal,
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok) {
            const detail = payload && typeof payload.error === 'string' ? payload.error : ''
            throw new Error(detail ? `${detail} (HTTP ${response.status})` : `HTTP ${response.status}`)
          }
          if (!mounted.current || request.current !== requestId) return null
          if (!payload || payload.ok === false) {
            throw new Error((payload && payload.error) || 'empty response')
          }
          setState({ status: 'ready', data: payload, error: null })
          return payload
        } catch (error) {
          if (controller.signal.aborted) return null
          if (!mounted.current || request.current !== requestId) return null
          const message = error instanceof Error ? error.message : String(error)
          setState((previous) => ({ status: previous.data ? 'ready' : 'error', data: previous.data, error: message }))
          return null
        } finally {
          if (request.current === requestId) inFlight.current = false
        }
      }, [])

      const replace = useCallback((payload) => {
        if (!mounted.current || !payload || payload.ok === false) return
        setState({ status: 'ready', data: payload, error: null })
      }, [])

      useEffect(() => {
        mounted.current = true
        if (enabled) void load()
        return () => {
          mounted.current = false
          try { abort.current?.abort?.() } catch { /* ignore */ }
        }
      }, [enabled, load])

      return { state, load, replace }
    }

    /**
     * Join two dictated fragments; Latin text gets a separating space at a
     * phrase boundary, CJK text stays continuous.
     */
    function joinDictated(left, right) {
      if (!left) return right ?? ''
      if (!right) return left
      const word = /[A-Za-z0-9]/
      return word.test(left[left.length - 1]) && word.test(right[0]) ? `${left} ${right}` : `${left}${right}`
    }

    const selectInputDraft = (state) => (state && typeof state.draft === 'string' ? state.draft : '')
    function useNoInputDraft() { return '' }

    function ComposerVoicePanel({ t, inputActions, sessionId, controlRef, onNotice, active, onStateChange, useInput }) {
      const language = t('panel.title')
      const tt = useMemo(() => makeTT(t), [t, language])
      const catalog = useSpeechCatalog(Boolean(active))
      const readInputDraft = typeof useInput === 'function' ? useInput : useNoInputDraft
      const inputDraft = readInputDraft(selectInputDraft) || ''
      const draftRef = useRef('')
      draftRef.current = inputDraft
      const shared = useVoiceUi()
      const pendingText = shared.pendingText
      const [phase, setPhase] = useState('idle')
      const recordingRef = useRef(null)
      const sessionRef = useRef(null)
      const generationRef = useRef(0)
      const autoStopTimer = useRef(null)
      const stoppingRef = useRef(false)
      const mountedRef = useRef(true)
      const autoStoppedRef = useRef(false)

      function announce(text, tone = 'status') {
        voiceUi.set({ lastNotice: { text, tone } })
        if (typeof onNotice === 'function') onNotice(text, tone)
      }

      const data = catalog.state.data
      const providers = data?.providers ?? []
      const chosenProvider = providers.find((provider) => provider.location === 'host-local') ?? providers[0]
      const recordable = Boolean(chosenProvider && isVoiceProviderRecordable(chosenProvider))
      const activePreparation = providers.some((provider) => isVoicePreparationActive(provider))
      const activePhase = phase === 'requesting' || phase === 'recording' || phase === 'transcribing'

      useEffect(() => {
        if (!active || !activePreparation) return undefined
        const timer = setInterval(() => { void catalog.load({ quiet: true }) }, 1500)
        return () => clearInterval(timer)
      }, [active, activePreparation, catalog.load])

      useEffect(() => {
        mountedRef.current = true
        return () => {
          mountedRef.current = false
          generationRef.current += 1
          if (autoStopTimer.current !== null) clearTimeout(autoStopTimer.current)
          autoStopTimer.current = null
          const session = sessionRef.current
          sessionRef.current = null
          if (session) {
            session.finalQueue = []
            session.partial = null
            try { session.controller.abort() } catch { /* ignore */ }
          }
          try { recordingRef.current?.dispose?.() } catch { /* ignore */ }
          recordingRef.current = null
          stoppingRef.current = false
        }
      }, [])

      useEffect(() => {
        setPhase('idle')
        generationRef.current += 1
        if (autoStopTimer.current !== null) clearTimeout(autoStopTimer.current)
        autoStopTimer.current = null
        const session = sessionRef.current
        sessionRef.current = null
        if (session) {
          session.finalQueue = []
          session.partial = null
          try { session.controller.abort() } catch { /* ignore */ }
        }
        try { recordingRef.current?.dispose?.() } catch { /* ignore */ }
        recordingRef.current = null
        stoppingRef.current = false
        autoStoppedRef.current = false
      }, [sessionId])

      function clearRecordingTimers() {
        if (autoStopTimer.current !== null) {
          clearTimeout(autoStopTimer.current)
          autoStopTimer.current = null
        }
      }

      function showNotice(text, tone = 'success') {
        if (typeof onNotice === 'function') onNotice(text, tone)
      }

      function cancelVoice() {
        generationRef.current += 1
        clearRecordingTimers()
        const session = sessionRef.current
        sessionRef.current = null
        if (session) {
          session.finalQueue = []
          session.partial = null
          session.tail = ''
          try { session.controller.abort() } catch { /* ignore */ }
          if (session.live && draftRef.current === session.lastDraft
            && inputActions && typeof inputActions.setDraft === 'function') {
            try { inputActions.setDraft(session.committed) } catch { /* ignore */ }
          }
          recordSessionUsage(session)
        }
        try { recordingRef.current?.dispose?.() } catch { /* ignore */ }
        recordingRef.current = null
        stoppingRef.current = false
        autoStoppedRef.current = false
        setPhase('idle')
      }

      useEffect(() => {
        if (typeof document === 'undefined') return undefined
        if (phase !== 'requesting' && phase !== 'recording') return undefined
        const handler = () => {
          if (document.visibilityState === 'hidden' || document.hidden) {
            cancelVoice()
            announce(tt('voice.cancelledHidden'))
          }
        }
        document.addEventListener('visibilitychange', handler)
        return () => document.removeEventListener('visibilitychange', handler)
      }, [phase])

      useEffect(() => {
        if (phase !== 'recording' || typeof window === 'undefined') return undefined
        const handler = () => {
          cancelVoice()
          announce(tt('voice.cancelledBlur'))
        }
        window.addEventListener('blur', handler)
        return () => window.removeEventListener('blur', handler)
      }, [phase])

      function makeSession(generation) {
        return {
          generation,
          live: false,
          committed: '',
          dictated: '',
          tail: '',
          openId: null,
          droppedIds: new Set(),
          finalQueue: [],
          partial: null,
          busy: false,
          stopping: false,
          failed: null,
          conflict: false,
          seconds: 0,
          recorded: false,
          controller: new AbortController(),
          prevDraft: '',
          lastDraft: '',
        }
      }

      function recordSessionUsage(session, text = session?.dictated) {
        if (!session || session.recorded) return
        if (typeof text !== 'string' || text.trim() === '') return
        session.recorded = true
        reportVoiceUsage(text, session.seconds)
      }

      function recordingErrorMessage(error) {
        const kind = error && error.voiceKind ? error.voiceKind : ''
        switch (kind) {
          case 'permission': {
            const base = tt('voice.permission')
            const ua = typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string' ? navigator.userAgent : ''
            const inApp = /MicroMessenger|QQ\/|MQQBrowser|Weibo|AlipayClient|DingTalk|wxwork/i.test(ua)
            return inApp ? `${base} ${tt('voice.permissionInApp')}` : base
          }
          case 'insecure': return tt('voice.insecure')
          case 'audioBlocked': return tt('voice.audioBlocked')
          case 'deviceMissing': return tt('voice.deviceMissing')
          case 'deviceBusy': return tt('voice.deviceBusy')
          case 'unsupported': return tt('voice.unsupported')
          case 'interrupted': return tt('voice.interrupted')
          case 'tooLarge': return tt('voice.tooLarge')
          case 'empty': return tt('voice.empty')
          default: return tt('voice.fail.unknown', { message: error instanceof Error ? error.message : String(error) })
        }
      }

      function failRecording(error) {
        clearRecordingTimers()
        recordingRef.current = null
        const session = sessionRef.current
        sessionRef.current = null
        if (session) {
          session.failed = error || new Error('voice input ended')
          session.finalQueue = []
          session.partial = null
          try { session.controller.abort() } catch { /* ignore */ }
        }
        stoppingRef.current = false
        if (error && error.voiceKind === 'cancelled') {
          setPhase('idle')
          return
        }
        setPhase('feedback')
        announce(recordingErrorMessage(error), 'error')
      }

      function speechFailureMessage(error) {
        const code = error && error.speechCode ? error.speechCode : ''
        switch (code) {
          case 'invalid-audio': return tt('voice.fail.invalidAudio')
          case 'timeout': return tt('voice.fail.timeout')
          case 'service-error': return tt('voice.fail.serviceError')
          case 'cancelled': return tt('voice.fail.cancelled')
          case 'speech-unavailable': return tt('voice.fail.speechUnavailable')
          default: {
            const detail = error instanceof Error ? error.message : String(error)
            return tt('voice.fail.unknown', { message: detail })
          }
        }
      }

      /**
       * A final transcription failed: stop listening, keep the fragments that
       * were already committed to the input box, and report the failure.
       */
      function failSession(session, error) {
        if (!session || session.failed) return
        session.failed = error
        session.finalQueue = []
        session.partial = null
        session.tail = ''
        try { recordingRef.current?.dispose?.() } catch { /* ignore */ }
        recordingRef.current = null
        try { session.controller.abort() } catch { /* ignore */ }
        clearRecordingTimers()
        if (session.live && inputActions && typeof inputActions.setDraft === 'function'
          && draftRef.current === session.lastDraft) {
          try { inputActions.setDraft(session.committed) } catch { /* ignore */ }
          session.lastDraft = session.committed
        }
        stoppingRef.current = false
        recordSessionUsage(session)
        if (!mountedRef.current || session.generation !== generationRef.current) return
        setPhase('feedback')
        announce(speechFailureMessage(error), 'error')
      }

      async function transcribeSamples(session, samples) {
        const response = await fetch(SPEECH_API, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            op: 'transcribe',
            audioBase64: audioToBase64(encodeWave(samples)),
            providerId: chosenProvider?.id,
            language: data?.selection?.language,
          }),
          signal: session.controller.signal,
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok || !payload || payload.ok === false) {
          const failure = new Error((payload && payload.error) || `HTTP ${response.status}`)
          failure.speechCode = payload && typeof payload.code === 'string' ? payload.code : ''
          throw failure
        }
        return payload
      }

      function sessionDrained(session) {
        return !session.busy && session.finalQueue.length === 0 && session.openId === null
      }

      function settleDrain(session) {
        if (!sessionDrained(session)) return
        const waiters = session.drainWaiters ?? []
        session.drainWaiters = []
        for (const resolve of waiters) {
          try { resolve() } catch { /* ignore */ }
        }
      }

      function handleInsertionConflict(session, piece) {
        if (!session || session.conflict) return
        session.conflict = true
        session.finalQueue = []
        session.partial = null
        session.tail = ''
        try { recordingRef.current?.dispose?.() } catch { /* ignore */ }
        recordingRef.current = null
        try { session.controller.abort() } catch { /* ignore */ }
        clearRecordingTimers()
        stoppingRef.current = false
        recordSessionUsage(session)
        if (!mountedRef.current || session.generation !== generationRef.current) return
        voiceUi.set({ pendingText: piece, pendingSeconds: session.seconds })
        setPhase('feedback')
        announce(tt('voice.conflictSaved'), 'status')
      }

      function handleManualEdit(session) {
        if (!session || !session.live) return
        session.live = false
        const staleId = session.openId
        if (staleId !== null) session.droppedIds.add(staleId)
        session.openId = null
        session.partial = null
        session.tail = ''
        session.committed = ''
        session.prevDraft = draftRef.current
        session.lastDraft = draftRef.current
        showNotice(tt('voice.edited'), 'status')
      }

      function syncLiveDraft(session) {
        if (!session.live || !inputActions || typeof inputActions.setDraft !== 'function') return
        const combined = joinDictated(session.committed, session.tail)
        const current = draftRef.current
        if (current !== session.lastDraft && current !== session.prevDraft) {
          handleManualEdit(session)
          return
        }
        session.prevDraft = current
        session.lastDraft = combined
        try { inputActions.setDraft(combined) } catch { /* ignore */ }
      }

      function appendDictated(session, text) {
        const clean = typeof text === 'string' ? text.trim() : ''
        session.tail = ''
        if (!clean) {
          if (session.live) syncLiveDraft(session)
            return
        }
        if (session.live) {
          session.dictated = joinDictated(session.dictated, clean)
          session.committed = joinDictated(session.committed, clean)
          syncLiveDraft(session)
            return
        }
        const previous = session.committed || draftRef.current
        const joined = joinDictated(previous, clean)
        const piece = joined.slice(previous.length)
        let inserted = false
        if (inputActions && typeof inputActions.insertText === 'function'
          && typeof inputActions.captureInsertion === 'function') {
          try {
            const span = inputActions.captureInsertion()
            inserted = inputActions.insertText(piece, span) === true
          } catch { inserted = false }
        }
        if (!inserted) {
          handleInsertionConflict(session, piece)
          return
        }
        session.dictated = joinDictated(session.dictated, clean)
        session.committed = joined
      }

      async function pumpSession(session) {
        if (!session || session.busy) return
        if (session.generation !== generationRef.current || !mountedRef.current) {
          settleDrain(session)
          return
        }
        if (session.failed || session.conflict) {
          settleDrain(session)
          return
        }
        if (session.finalQueue.length > 0) {
          const job = session.finalQueue.shift()
          session.busy = true
          try {
            const payload = await transcribeSamples(session, job.samples)
            if (session.generation !== generationRef.current || !mountedRef.current
              || session.failed || session.conflict) return
            const seconds = Number(payload.audioSeconds)
            session.seconds += Number.isFinite(seconds) && seconds > 0 ? seconds : job.samples.length / 16000
            appendDictated(session, payload.text)
          } catch (error) {
            if (!session.controller.signal.aborted && session.generation === generationRef.current
              && mountedRef.current && !session.failed && !session.conflict) {
              failSession(session, error)
            }
          } finally {
            session.busy = false
            settleDrain(session)
            if (!session.failed && !session.conflict && session.generation === generationRef.current) {
              void pumpSession(session)
            }
          }
          return
        }
        if (session.partial && session.openId !== null && session.partial.utteranceId === session.openId) {
          const job = session.partial
          session.partial = null
          session.busy = true
          try {
            const payload = await transcribeSamples(session, job.samples)
            if (session.generation === generationRef.current && mountedRef.current
              && session.openId === job.utteranceId && !session.failed && !session.conflict
              && !session.controller.signal.aborted) {
              session.tail = typeof payload.text === 'string' ? payload.text.trim() : ''
              if (session.live) syncLiveDraft(session)
                  }
          } catch {
            /* a failed partial does not end the dictation */
          } finally {
            session.busy = false
            settleDrain(session)
            if (!session.failed && !session.conflict && session.generation === generationRef.current) {
              void pumpSession(session)
            }
          }
          return
        }
        settleDrain(session)
      }

      async function startRecording() {
        if (activePhase || stoppingRef.current) return
        if (pendingText) {
          setPhase('feedback')
          announce(tt('voice.pendingHint'), 'status')
          return
        }
        if (!data || !data.available) return
        if (!chosenProvider || !isVoiceProviderRecordable(chosenProvider)) return
        const generation = generationRef.current + 1
        generationRef.current = generation
        stoppingRef.current = false
        autoStoppedRef.current = false
        const maxSeconds = Number(data.maxDurationSeconds) > 0 ? Number(data.maxDurationSeconds) : 120
        clearRecordingTimers()
        setPhase('requesting')
        voiceUi.set({ lastNotice: null })
        const session = makeSession(generation)
        session.drainWaiters = []
        session.live = typeof useInput === 'function'
          && Boolean(inputActions && typeof inputActions.setDraft === 'function')
          && draftRef.current === ''
        session.prevDraft = draftRef.current
        session.lastDraft = draftRef.current
        sessionRef.current = session
        const capture = createVoiceCapture({
          onPartial: ({ samples, utteranceId }) => {
            if (session.generation !== generationRef.current || session.failed || session.conflict) return
            session.openId = utteranceId
            if (session.droppedIds.has(utteranceId)) return
            session.partial = { utteranceId, samples }
            void pumpSession(session)
          },
          onUtterance: ({ samples, utteranceId }) => {
            if (session.generation !== generationRef.current || session.failed || session.conflict) return
            if (session.openId === utteranceId) session.openId = null
            session.partial = null
            if (session.droppedIds.has(utteranceId)) return
            session.finalQueue.push({ utteranceId, samples })
            void pumpSession(session)
          },
          onError: (error) => {
            if (!mountedRef.current || generationRef.current !== generation || session.stopping) return
            try { capture.dispose() } catch { /* ignore */ }
            if (recordingRef.current === capture) recordingRef.current = null
            failRecording(error)
          },
        })
        recordingRef.current = capture
        try {
          await capture.start()
        } catch (error) {
          try { capture.dispose() } catch { /* ignore */ }
          if (recordingRef.current === capture) recordingRef.current = null
          session.finalQueue = []
          session.partial = null
          try { session.controller.abort() } catch { /* ignore */ }
          sessionRef.current = null
          if (!mountedRef.current || generationRef.current !== generation) return
          failRecording(error)
          return
        }
        if (!mountedRef.current || generationRef.current !== generation) {
          try { capture.dispose() } catch { /* ignore */ }
          return
        }
        setPhase('recording')
        autoStopTimer.current = setTimeout(() => {
          autoStoppedRef.current = true
          void stopRecording({ auto: true })
        }, maxSeconds * 1000)
      }

      async function stopRecording(options = {}) {
        const session = sessionRef.current
        const capture = recordingRef.current
        if (!session || stoppingRef.current) return
        if (session.failed || session.conflict) return
        stoppingRef.current = true
        session.stopping = true
        const generation = generationRef.current
        const maxSeconds = Number(data?.maxDurationSeconds) > 0 ? Number(data.maxDurationSeconds) : 120
        const autoStopped = autoStoppedRef.current || Boolean(options.auto)
        autoStoppedRef.current = autoStopped
        clearRecordingTimers()
        setPhase('transcribing')
        try {
          if (capture) await capture.stop()
        } catch { /* the capture may already be released */ }
        if (recordingRef.current === capture) recordingRef.current = null
        await new Promise((resolve) => {
          session.drainWaiters.push(resolve)
          settleDrain(session)
        })
        stoppingRef.current = false
        session.stopping = false
        if (!mountedRef.current || generationRef.current !== generation) return
        if (session.failed || session.conflict) return
        recordSessionUsage(session)
        sessionRef.current = null
        const hadText = session.dictated.trim() !== '' || joinDictated(session.committed, session.tail).trim() !== ''
        if (hadText) {
          setPhase('idle')
          announce(autoStopped
            ? `${tt('voice.inserted')} · ${tt('voice.tooLong', { seconds: maxSeconds })}`
            : tt('voice.inserted'), 'success')
        } else {
          setPhase('feedback')
          announce(autoStopped
            ? `${tt('voice.empty')} · ${tt('voice.tooLong', { seconds: maxSeconds })}`
            : tt('voice.empty'), 'status')
        }
      }

      useEffect(() => {
        if (typeof onStateChange === 'function') {
          onStateChange({
            busy: activePhase,
            pending: Boolean(pendingText),
            preparing: activePreparation,
            phase,
          })
        }
      }, [activePhase, activePreparation, pendingText, phase, onStateChange])

      useEffect(() => {
        if (!controlRef) return undefined
        controlRef.current = {
          busy: activePhase,
          pending: Boolean(pendingText),
          preparing: activePreparation,
          ready: Boolean(chosenProvider && isVoiceProviderRecordable(chosenProvider)),
          phase,
          start: () => { void startRecording() },
          stop: () => { if (phase === 'recording') void stopRecording() },
          cancel: cancelVoice,
        }
        return () => { controlRef.current = null }
      }, [activePhase, activePreparation, pendingText, phase, chosenProvider, data, controlRef])

      return null
    }


    function VoiceSettingsCard({ t, tt }) {
      const catalog = useSpeechCatalog(true)
      const shared = useVoiceUi()
      const [downloadSource, setDownloadSource] = useState('')
      const [preparing, setPreparing] = useState(false)
      const [actionError, setActionError] = useState('')
      const mounted = useRef(true)
      const data = catalog.state.data
      const providers = data?.providers ?? []
      const chosenProvider = providers.find((provider) => provider.location === 'host-local') ?? providers[0]
      const activePreparation = providers.some((provider) => isVoicePreparationActive(provider))

      useEffect(() => {
        mounted.current = true
        return () => { mounted.current = false }
      }, [])

      useEffect(() => {
        if (!preparing) return
        if (catalog.state.error) {
          setPreparing(false)
          return
        }
        if (activePreparation) return
        const phaseName = chosenProvider?.preparation?.phase
        if (phaseName === 'ready' || phaseName === 'standby' || phaseName === 'failed'
          || phaseName === 'unavailable' || phaseName === 'cancelled') {
          setPreparing(false)
        }
      }, [activePreparation, catalog.state.error, chosenProvider, preparing])

      useEffect(() => {
        if (!preparing && !activePreparation) return undefined
        const timer = setInterval(() => { void catalog.load({ quiet: true }) }, 1500)
        return () => clearInterval(timer)
      }, [activePreparation, catalog.load, preparing])

      async function prepareProvider() {
        if (!chosenProvider || preparing) return
        setPreparing(true)
        setActionError('')
        try {
          const payload = await postSpeechOp({
            op: 'prepare',
            providerId: chosenProvider.id,
            ...(downloadSource ? { downloadSource } : {}),
          })
          if (!mounted.current) return
          if (payload && payload.ok && Array.isArray(payload.providers)) catalog.replace(payload)
        } catch (error) {
          if (!mounted.current) return
          setPreparing(false)
          setActionError(tt('voice.fail.unknown', { message: error instanceof Error ? error.message : String(error) }))
        }
      }

      async function cancelPreparation() {
        if (!chosenProvider) return
        setActionError('')
        try {
          const payload = await postSpeechOp({ op: 'cancel-prepare', providerId: chosenProvider.id })
          if (mounted.current && payload && payload.ok && Array.isArray(payload.providers)) catalog.replace(payload)
        } catch {
          /* refresh will show the current state */
        }
        if (mounted.current) setPreparing(false)
        void catalog.load({ quiet: true })
      }

      async function copyPendingTranscript() {
        const text = shared.pendingText
        if (!text) return
        const ok = await copyTextToClipboard(text)
        if (!mounted.current) return
        if (!ok) {
          setActionError(tt('voice.copyFailed'))
          return
        }
        reportVoiceUsage(text, shared.pendingSeconds)
        voiceUi.set({ pendingText: '', pendingSeconds: 0, lastNotice: { text: tt('voice.copied'), tone: 'success' } })
        setActionError('')
      }

      function dismissPendingTranscript() {
        voiceUi.set({ pendingText: '', pendingSeconds: 0 })
        setActionError('')
      }

      function renderPending() {
        if (!shared.pendingText) return null
        return h('div', { className: 'dsin-voice-pending', role: 'region', 'aria-label': tt('voice.transcript') },
          h('div', { className: 'dsin-voice-config-title' }, tt('voice.pendingTitle')),
          h('div', { className: 'dsin-voice-transcript' }, shared.pendingText),
          h('div', { className: 'dsin-voice-row' },
            h('button', {
              type: 'button',
              className: 'dsin-btn dsin-btn-sm dsin-btn-primary',
              onClick: () => void copyPendingTranscript(),
            }, tt('voice.copy')),
            h('button', {
              type: 'button',
              className: 'dsin-btn dsin-btn-sm',
              onClick: dismissPendingTranscript,
            }, tt('voice.dismiss'))),
          h('span', { className: 'dsin-voice-note' }, tt('voice.pendingSettingsHint')))
      }

      function renderLastNotice() {
        if (!shared.lastNotice || !shared.lastNotice.text) return null
        const error = shared.lastNotice.tone === 'error'
        return h('div', {
          className: `dsin-voice-status${error ? ' dsin-voice-error' : ''}`,
          role: error ? 'alert' : 'status',
          'aria-live': 'polite',
        }, `${tt('voice.lastNoticeTitle')} · ${shared.lastNotice.text}`)
      }

      function renderBody() {
        if (!data) {
          if (catalog.state.error) {
            return h(React.Fragment, null,
              h('div', { className: 'dsin-voice-status dsin-voice-error', role: 'alert' },
                tt('voice.loadError', { message: catalog.state.error })),
              h('div', { className: 'dsin-voice-row' },
                h('button', {
                  type: 'button',
                  className: 'dsin-btn dsin-btn-sm',
                  onClick: () => void catalog.load(),
                }, tt('voice.retry'))))
          }
          return h('div', { className: 'dsin-voice-status', role: 'status' }, tt('voice.loading'))
        }
        if (!data.available) {
          return h(React.Fragment, null,
            h('div', { className: 'dsin-voice-status dsin-voice-error', role: 'alert' }, tt('voice.unavailable')),
            h('div', { className: 'dsin-voice-row' },
              h('button', {
                type: 'button',
                className: 'dsin-btn dsin-btn-sm',
                onClick: () => void catalog.load(),
              }, tt('voice.retry'))))
        }
        if (providers.length === 0) {
          return h(React.Fragment, null,
            h('div', { className: 'dsin-voice-status dsin-voice-error', role: 'alert' }, tt('voice.noProvider')),
            h('div', { className: 'dsin-voice-row' },
              h('button', {
                type: 'button',
                className: 'dsin-btn dsin-btn-sm',
                onClick: () => void catalog.load(),
              }, tt('voice.retry'))))
        }
        const chosen = chosenProvider
        const status = voicePhaseText(chosen, tt)
        const phaseName = chosen?.preparation?.phase ?? 'ready'
        const isLocal = chosen?.location === 'host-local'
        const canPrepare = isLocal && ['unprepared', 'cancelled', 'failed'].includes(phaseName)
        const isPreparing = isVoicePreparationActive(chosen)
        const estimate = chosen?.setupEstimate
        const downloadSources = Array.isArray(chosen?.downloadSources) ? chosen.downloadSources : []
        const statusError = phaseName === 'failed' || phaseName === 'unavailable'
        return h(React.Fragment, null,
          h('div', { className: `dsin-voice-provider-line${statusError ? ' dsin-voice-error' : ''}` },
            h('span', {
              className: 'dsin-voice-dot',
              'aria-hidden': 'true',
              style: {
                background: isVoiceProviderRecordable(chosen) ? 'var(--dsw-alias-state-success-primary,#2f9e44)' : 'var(--dsw-alias-label-tertiary,#8a8a8a)',
                animation: 'none',
              },
            }),
            h('span', null, status)),
          h('div', { className: 'dsin-voice-config' },
            h('div', { className: 'dsin-voice-config-title' }, tt('voice.configTitle')),
            h('dl', { className: 'dsin-voice-config-grid' },
              h('div', null, h('dt', null, tt('voice.configProvider')),
                h('dd', null, `${chosen.name} · ${tt('voice.locationLocal')}`)),
              h('div', null, h('dt', null, tt('voice.configId')), h('dd', null, chosen.id)),
              h('div', null, h('dt', null, tt('voice.configLanguages')),
                h('dd', null, (chosen.languages ?? []).join(' / ') || '—')),
              estimate ? h('div', null, h('dt', null, tt('voice.configDisk')),
                h('dd', null, formatVoiceBytes(estimate.recommendedDiskBytes))) : null,
              estimate ? h('div', null, h('dt', null, tt('voice.configMemory')),
                h('dd', null, formatVoiceBytes(estimate.expectedMemoryBytes))) : null,
              downloadSources.length > 0 ? h('div', null, h('dt', null, tt('voice.configSources')),
                h('dd', null, downloadSources.join(' / '))) : null,
              data.modelRoot ? h('div', null, h('dt', null, tt('voice.configRoot')),
                h('dd', null, data.modelRoot)) : null)),
          estimate && canPrepare && isLocal
            ? h('div', { className: 'dsin-voice-note' }, tt('voice.localEstimate', {
              size: formatVoiceBytes(estimate.recommendedDiskBytes),
              minutes: `${estimate.minimumMinutes ?? 1}-${estimate.maximumMinutes ?? 10}`,
            }))
            : null,
          isLocal && canPrepare && downloadSources.length > 1
            ? h('label', { className: 'dsin-voice-row' },
              h('span', { className: 'dsin-voice-status' }, tt('voice.downloadSource')),
              h('select', {
                className: 'dsin-voice-select',
                value: downloadSource,
                disabled: preparing,
                'aria-label': tt('voice.downloadSource'),
                onChange: (event) => setDownloadSource(event.target.value),
              },
                h('option', { value: '' }, tt('voice.downloadSourceAuto')),
                downloadSources.map((source) => h('option', { key: source, value: source }, source))))
            : null,
          actionError
            ? h('div', { className: 'dsin-voice-status dsin-voice-error', role: 'alert' }, actionError)
            : null,
          h('div', { className: 'dsin-voice-row' },
            canPrepare
              ? h('button', {
                type: 'button',
                className: 'dsin-btn dsin-btn-sm dsin-btn-primary',
                title: tt('voice.prepareTitle'),
                'aria-label': tt('voice.prepareTitle'),
                disabled: preparing,
                onClick: () => void prepareProvider(),
              }, preparing ? tt('voice.preparing') : tt('voice.prepare'))
              : null,
            isPreparing
              ? h('button', {
                type: 'button',
                className: 'dsin-btn dsin-btn-sm',
                title: tt('voice.cancelPrepareTitle'),
                'aria-label': tt('voice.cancelPrepareTitle'),
                disabled: phaseName === 'cancelling',
                onClick: () => void cancelPreparation(),
              }, tt('voice.cancelPrepare'))
              : null))
      }

      return h('section', { className: 'dsin-panel dsin-voice-settings' },
        h('div', { className: 'dsin-panel-head' },
          h('div', null,
            h('div', { className: 'dsin-panel-title' }, tt('voice.settingsTitle')),
            h('div', { className: 'dsin-panel-sub' }, tt('voice.settingsSub'))),
          h('div', { className: 'dsin-panel-controls' },
            h('button', {
              type: 'button',
              className: 'dsin-btn dsin-btn-sm',
              title: tt('voice.refreshTitle'),
              'aria-label': tt('voice.refreshTitle'),
              disabled: catalog.state.status === 'loading',
              onClick: () => void catalog.load(),
            }, tt('voice.refresh')))),
        renderBody(),
        renderPending(),
        renderLastNotice(),
        catalog.state.error && data
          ? h('div', { className: 'dsin-voice-status dsin-voice-error', role: 'alert' },
            tt('voice.loadError', { message: catalog.state.error }))
          : null,
        data && data.available ? h('div', { className: 'dsin-voice-note' }, tt('voice.note')) : null)
    }

    function Panel({ t, onBack }) {
      const language = t('panel.title')
      const tt = useMemo(() => makeTT(t), [t, language])
      const stats = useInputStats(true)
      const refreshing = stats.state.status === 'loading' || stats.state.status === 'refreshing'
      const header = h('header', { className: 'dsin-header' },
        h('div', { className: 'dsin-heading' },
          h('div', { className: 'dsin-logo', 'aria-hidden': 'true' }, h(IconMic, { size: 22 })),
          h('div', { className: 'dsin-title-wrap' },
            h('h2', { className: 'dsin-title' }, tt('panel.title')),
            h('div', { className: 'dsin-sub' }, tt('panel.subtitle')))),
        h('div', { className: 'dsin-head-actions' },
          onBack ? h('button', {
            type: 'button', className: 'dsin-btn dsin-btn-ghost',
            title: tt('panel.backTitle'),
            'aria-label': tt('panel.backTitle'),
            onClick: onBack,
          }, h(IconArrowBack, { size: 14 }), tt('panel.back')) : null,
          h('button', {
            type: 'button',
            className: 'dsin-btn',
            title: tt('panel.refreshTitle'),
            'aria-label': tt('panel.refreshTitle'),
            disabled: refreshing,
            'aria-busy': refreshing ? 'true' : 'false',
            onClick: () => void stats.load(),
          },
          h('span', { className: refreshing ? 'dsin-icon-spin' : undefined, 'aria-hidden': 'true' },
            h(IconRefresh, { size: 14 })),
          refreshing ? tt('panel.refreshing') : tt('panel.refresh'))))
      return h('div', { className: 'dsin-root' },
        h('div', { className: 'dsin-page' },
          header,
          h('div', { className: 'dsin-view' },
            h(VoiceSettingsCard, { t, tt }),
            h(VoiceOutputCard, { t, tt }),
            h(VoiceUsageCard, { tt, stats }))))
    }

    return {
      name: 'dsh-voice',
      inject: ['slots', 'locale'],
      /** Shared composer↔voice-page state; exposed for tests to reset between cases. */
      voiceUi,
      ttsState,
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'dsh-voice: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => installStyles(), 'dsh-voice: styles')

        let layout
        try {
          layout = typeof ctx.get === 'function' ? ctx.get('layout') : undefined
        } catch {
          layout = undefined
        }
        const canGoBack = Boolean(layout && typeof layout.selectPanel === 'function')
        const goBack = () => {
          if (!canGoBack) return
          try {
            layout.selectPanel(null)
          } catch {
            /* Conversation is always registered */
          }
        }
        const openInputsPanel = () => {
          if (!canGoBack) return
          try {
            layout.selectPanel(PANEL_ID)
          } catch {
            /* The Inputs panel is registered by this plugin; ignore a transient miss */
          }
        }
        ctx.effect(
          () => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 21,
            label: () => t('panel.title'),
            locale: NS,
          }, ({ size }) => h(IconMic, { size: typeof size === 'number' ? size : 16 }))),
          'dsh-voice: sidebar entry',
        )

        ctx.effect(
          () => ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
            locale: NS,
          }, (props) => h(Panel, {
            ...props,
            t,
            onBack: canGoBack ? goBack : undefined,
          }))),
          'dsh-voice: main panel',
        )

        ctx.effect(
          () => ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
            name: 'conversation.composer.dock',
            id: 'dsh-voice-entry',
            order: 2,
            label: () => t('voice.button'),
          }, (props) => h(ComposerQuickInputs, {
            ...props,
            t,
            onOpenSettings: canGoBack ? openInputsPanel : undefined,
          }))),
          'dsh-voice: composer voice input',
        )

        ctx.effect(
          () => ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
            name: 'conversation.chat.assistant-actions',
            id: 'dsh-voice-read-aloud',
            order: 21,
            locale: NS,
          }, (props) => h(AssistantSpeakAction, { ...props, t }))),
          'dsh-voice: assistant read aloud',
        )

      },
    }
  },
})
