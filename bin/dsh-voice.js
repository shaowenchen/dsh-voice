#!/usr/bin/env node
/**
 * dsh-voice — standalone CLI for the same metadata aggregation as the panel.
 *
 * Reads DSH session logs and prints per-day input metrics only. Input text is
 * never read into the cache or printed. Run `dsh-voice --help` for options.
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { collectStats } from '../lib/core.js'
import { createVoiceUsageStore } from '../lib/voice-usage.js'

const HELP = `dsh-voice — 统计 DSH 会话日志中的用户输入元数据

用法:
  dsh-voice [选项]

选项:
  --root <目录>        会话日志根目录（默认 $DSH_HOME/sessions 或 ~/.dsh/sessions）
  --timezone <IANA>    按日/小时分桶时区（默认本机时区）
  --voice-file <文件>  语音使用记录 JSON（默认 $DSH_HOME/plugin-data/dsh-voice/voice-usage.json）
  --days <7|30>        趋势表展示天数（默认 7）
  --json               输出 JSON（与面板 API 相同结构）
  --force              忽略进程内缓存，重新读取全部日志（一次性 CLI 通常无影响）
  --help               显示本帮助

口径:
  只统计 user/message（source.kind=user）等用户输入事件；排除子代理/侧会话。
  当前日志没有语音事件时，语音条数/时长/转写字符使用本插件的语音听写记录（voice-usage.json）；有会话语音事件时以事件为准。
  Token 为粗估：CJK 字符 ÷ 1.5 + 其他字符 ÷ 4，向上取整，不是分词器结果。`

function parseArgs(argv) {
  const args = { root: '', timeZone: '', voiceFile: '', days: 7, json: false, force: false, help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') args.help = true
    else if (arg === '--json') args.json = true
    else if (arg === '--force') args.force = true
    else if (arg === '--root') args.root = argv[++index] ?? ''
    else if (arg === '--timezone') args.timeZone = argv[++index] ?? ''
    else if (arg === '--voice-file') args.voiceFile = argv[++index] ?? ''
    else if (arg === '--days') {
      const value = Number(argv[++index])
      if (value !== 7 && value !== 30) throw new Error('--days 只能是 7 或 30')
      args.days = value
    } else if (arg.startsWith('--root=')) args.root = arg.slice('--root='.length)
    else if (arg.startsWith('--timezone=')) args.timeZone = arg.slice('--timezone='.length)
    else if (arg.startsWith('--voice-file=')) args.voiceFile = arg.slice('--voice-file='.length)
    else if (arg.startsWith('--days=')) {
      const value = Number(arg.slice('--days='.length))
      if (value !== 7 && value !== 30) throw new Error('--days 只能是 7 或 30')
      args.days = value
    } else {
      throw new Error(`未知参数: ${arg}`)
    }
  }
  return args
}

function dshHome() {
  return process.env.DSH_HOME && process.env.DSH_HOME.trim()
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
}

function defaultRoot() {
  return join(dshHome(), 'sessions')
}

function defaultVoiceFile() {
  return join(dshHome(), 'plugin-data', 'dsh-voice', 'voice-usage.json')
}

function formatNumber(value) {
  return new Intl.NumberFormat('zh-CN').format(Number(value) || 0)
}

function formatDuration(milliseconds) {
  const ms = Math.max(0, Number(milliseconds) || 0)
  if (ms < 60_000) return `${Math.round(ms / 1000)} 秒`
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest > 0 ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
}

function line(label, summary) {
  const voice = summary.byType.voice
  return `${label}: ${formatNumber(summary.count)} 条`
    + `（文字 ${formatNumber(summary.byType.text.count)} / 语音 ${formatNumber(voice.count)} / 其他 ${formatNumber(summary.byType.other.count)}）`
    + ` · ${formatNumber(summary.chars)} 字符 · ~${formatNumber(summary.tokens)} tokens`
    + ` · 语音时长 ${formatDuration(voice.durationMs)}`
    + ` · 活跃会话 ${formatNumber(summary.activeSessions)}`
    + ` · 活跃时长 ${formatDuration(summary.activeMs)}`
}

function printTable(days) {
  const rows = days.map((day) => ({
    date: day.date,
    count: day.count,
    chars: day.chars,
    tokens: day.tokens,
    voice: day.byType.voice.count,
    voiceDuration: day.byType.voice.durationMs,
  }))
  const headers = ['日期', '条数', '字符', '~Tokens', '语音条数', '语音时长']
  const widths = headers.map((header, index) => {
    const cells = rows.map((row) => {
      const value = [row.date, row.count, row.chars, row.tokens, row.voice, formatDuration(row.voiceDuration)][index]
      return index === 0 ? String(value) : formatNumber(value)
    })
    return Math.max(header.length, ...cells.map((cell) => cell.length))
  })
  const render = (cells) => cells.map((cell, index) => String(cell).padEnd(widths[index])).join('  ')
  console.log(render(headers))
  console.log(widths.map((width) => '-'.repeat(width)).join('  '))
  for (const row of rows) {
    console.log(render([
      row.date, formatNumber(row.count), formatNumber(row.chars), formatNumber(row.tokens),
      formatNumber(row.voice), formatDuration(row.voiceDuration),
    ]))
  }
}

function printBreakdown(title, entries, renderName) {
  if (!entries.length) return
  console.log(`\n${title}`)
  for (const entry of entries.slice(0, 8)) {
    const extra = typeof entry.sessions === 'number' ? ` · ${formatNumber(entry.sessions)} 个会话` : ''
    console.log(`  ${renderName(entry)}  ${formatNumber(entry.count)} 条 · ${formatNumber(entry.chars)} 字符 · ~${formatNumber(entry.tokens)} tokens${extra}`)
  }
}

const args = parseArgs(process.argv.slice(2))
if (args.help) {
  console.log(HELP)
  process.exit(0)
}

try {
  const now = Date.now()
  const { payload } = await collectStats({
    sessionsRoot: args.root || defaultRoot(),
    timeZone: args.timeZone,
    now,
    force: args.force,
  })
  try {
    const voiceStore = createVoiceUsageStore({
      voiceDataFile: args.voiceFile || defaultVoiceFile(),
      timeZone: args.timeZone,
    })
    await voiceStore.attachSummary(payload, now)
  } catch (error) {
    payload.voiceInputs = {
      available: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }

  if (args.json) {
    console.log(JSON.stringify(payload, null, 2))
    process.exit(0)
  }
  if (payload.error) console.error(`警告: ${payload.error}`)
  console.log(`输入统计 · ${payload.timeZone} · ${new Date(payload.generatedAt).toLocaleString('zh-CN', { hour12: false })}`)
  console.log(`扫描: ${payload.scan?.files ?? 0} 个日志文件，读取 ${payload.scan?.read ?? 0}，缓存 ${payload.scan?.cached ?? 0}，跳过子代理 ${payload.scan?.skipped ?? 0}，失败 ${payload.scan?.failed ?? 0}`)
  console.log('')
  console.log(line('今日', payload.today))
  console.log(line('近 7 天', payload.week))
  console.log(line('近 30 天', payload.month))
  console.log('')
  printTable(args.days === 30 ? payload.trend.month : payload.trend.week)
  printBreakdown('按工作区（近 30 天）', payload.byWorkspace, (entry) => entry.cwd)
  printBreakdown('按模型（近 30 天）', payload.byModel, (entry) => `${entry.provider}/${entry.model}`)
  console.log('')
  const topicLabels = {
    debug: '排错/修复', review: '审查/优化', translate: '翻译', plan: '规划/设计',
    research: '调研/比较', ops: '部署/运维', explain: '解释/提问', implement: '实现/编写',
    summarize: '总结/摘要', polish: '润色/改写', other: '其他',
  }
  const monthAnalysis = payload.analysis?.month
  if (monthAnalysis) {
    const topics = Object.entries(monthAnalysis.topics)
      .filter(([, count]) => count > 0)
      .sort((left, right) => right[1] - left[1])
      .slice(0, 6)
    if (topics.length > 0) {
      console.log(`输入主题（近 30 天）: ${topics.map(([key, count]) => `${topicLabels[key] ?? key} ${formatNumber(count)}`).join(' · ')}`)
    }
    console.log(`输入语言: 中文 ${formatNumber(monthAnalysis.languages.cjk)} · 英文 ${formatNumber(monthAnalysis.languages.latin)} · 混合 ${formatNumber(monthAnalysis.languages.mixed)} · 无文本 ${formatNumber(monthAnalysis.languages.none)}`)
    console.log(`输入长度: 短 ${formatNumber(monthAnalysis.lengths.short)} · 中 ${formatNumber(monthAnalysis.lengths.medium)} · 长 ${formatNumber(monthAnalysis.lengths.long)} · 最长单次 ${formatNumber(monthAnalysis.maxChars)} 字符`)
  }
  if (payload.insights) {
    const insights = payload.insights
    console.log(`输入洞察: 连续 ${formatNumber(insights.currentStreak)} 天（最长 ${formatNumber(insights.longestStreak)} 天） · 活跃 ${formatNumber(insights.activeDays)} 天 · 最佳日 ${insights.bestDay?.date ?? '—'} · 高峰 ${insights.peakHour?.hour === null || insights.peakHour?.hour === undefined ? '—' : `${String(insights.peakHour.hour).padStart(2, '0')}:00`}`)
  }
  const voiceUsage = payload.voiceInputs?.usage
  if (payload.voiceInputs?.error) console.error(`警告: 语音使用记录读取失败: ${payload.voiceInputs.error}`)
  if (voiceUsage && voiceUsage.total > 0) {
    console.log(`插件语音听写: 今日 ${formatNumber(voiceUsage.today)} 次 · 近 7 天 ${formatNumber(voiceUsage.week)} 次 · 近 30 天 ${formatNumber(voiceUsage.month)} 次 · 累计 ${formatNumber(voiceUsage.total)} 次`)
  }
  console.log('')
  console.log(`Token 估算: CJK 字符 ÷ ${payload.estimate.cjkCharsPerToken} + 其他字符 ÷ ${payload.estimate.otherCharsPerToken}，向上取整；仅为粗估。`)
  console.log('隐私: 输入统计只聚合数量与长度，不保存、不打印输入正文；语音使用记录只保存次数、时长和转写长度。')
  if (payload.today.byType.voice.count === 0 && payload.month.byType.voice.count === 0) {
    console.log('说明: 当前日志中没有语音输入事件，也没有本插件语音听写记录（语音统计为 0）；遇到 audio/voice 内容、附件或事件时会自动统计。')
  }
} catch (error) {
  console.error(`dsh-voice: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
