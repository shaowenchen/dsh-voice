#!/usr/bin/env node
/** dsh-voice — standalone CLI for the plugin-owned voice dictation usage. */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { createVoiceUsageStore } from '../lib/voice-usage.js'

const HELP = `dsh-voice — 打印本插件的语音听写使用统计（不读取正文）

用法:
  dsh-voice [选项]

选项:
  --voice-file <文件>  语音使用记录 JSON（默认 $DSH_HOME/plugin-data/dsh-voice/voice-usage.json）
  --timezone <IANA>    按日/小时分桶时区（默认本机时区）
  --json               输出 JSON
  --help               显示本帮助

统计口径:
  每次听写会话在停止、取消或因失败结束且已有确认文本时记录一次：次数、音频时长、转写字符与
  粗估 Token、本地小时。不保存音频或转写正文。`

function parseArgs(argv) {
  const args = { voiceFile: '', timeZone: '', json: false, help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') args.help = true
    else if (arg === '--json') args.json = true
    else if (arg === '--voice-file') args.voiceFile = argv[++index] ?? ''
    else if (arg === '--timezone') args.timeZone = argv[++index] ?? ''
    else if (arg.startsWith('--voice-file=')) args.voiceFile = arg.slice('--voice-file='.length)
    else if (arg.startsWith('--timezone=')) args.timeZone = arg.slice('--timezone='.length)
    else throw new Error(`未知参数: ${arg}`)
  }
  return args
}

function dshHome() {
  return process.env.DSH_HOME && process.env.DSH_HOME.trim()
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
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

const args = parseArgs(process.argv.slice(2))
if (args.help) {
  console.log(HELP)
  process.exit(0)
}

try {
  const store = createVoiceUsageStore({
    voiceDataFile: args.voiceFile || join(dshHome(), 'plugin-data', 'dsh-voice', 'voice-usage.json'),
    timeZone: args.timeZone,
  })
  const summary = await store.summary()
  if (args.json) {
    console.log(JSON.stringify(summary, null, 2))
    process.exit(0)
  }
  console.log(`dsh-voice 语音听写使用统计 · ${store.timeZone}`)
  console.log(`今日 ${formatNumber(summary.usage.today)} 次 · 近 7 天 ${formatNumber(summary.usage.week)} 次 · 近 30 天 ${formatNumber(summary.usage.month)} 次 · 累计 ${formatNumber(summary.usage.total)} 次`)
  console.log(`今日: ${formatNumber(summary.today.count)} 次 · 时长 ${formatDuration(summary.today.durationMs)} · 转写 ${formatNumber(summary.today.chars)} 字符 · ~${formatNumber(summary.today.tokens)} tokens`)
  console.log(`近 7 天: ${formatNumber(summary.week.count)} 次 · 时长 ${formatDuration(summary.week.durationMs)} · 转写 ${formatNumber(summary.week.chars)} 字符`)
  console.log(`近 30 天: ${formatNumber(summary.month.count)} 次 · 时长 ${formatDuration(summary.month.durationMs)} · 转写 ${formatNumber(summary.month.chars)} 字符`)
} catch (error) {
  console.error(`dsh-voice: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
