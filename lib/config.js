/**
 * Plugin configuration schema for dsh-voice. Cordis validates the row's
 * `config` through this Standard Schema and applies the defaults below.
 */
import Schema from '@deepseek-ai/schemastery'

export const Config = Schema.object({
  sessionsRoot: Schema.string().default('').description(
    'Session log root. Empty uses $DSH_HOME/sessions (or ~/.dsh/sessions). Supports a leading ~/ .',
  ),
  voiceDataFile: Schema.string().default('').description(
    'Voice-usage JSON file. Empty uses $DSH_HOME/plugin-data/dsh-voice/voice-usage.json. Supports a leading ~/ .',
  ),
  timeZone: Schema.string().default('').description(
    'IANA time zone for per-day and per-hour buckets. Empty uses the Host system zone.',
  ),
  cjkCharsPerToken: Schema.number().min(0.1).default(1.5).description(
    'Rough token-estimate divisor for CJK code points. Not a tokenizer.',
  ),
  otherCharsPerToken: Schema.number().min(0.1).default(4).description(
    'Rough token-estimate divisor for non-CJK code points. Not a tokenizer.',
  ),
  refreshIntervalMs: Schema.number().step(1).min(5000).default(30000).description(
    'How often an open panel refreshes, in milliseconds.',
  ),
  scanConcurrency: Schema.number().step(1).min(1).max(8).default(2).description(
    'How many changed session logs are read in parallel while rescanning.',
  ),
})
