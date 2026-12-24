/**
 * Voice input support for dsh-voice.
 *
 * Host helpers for the Inputs speech route: validates the canonical WAV,
 * exposes the speech catalog, preparation, and transcription operations.
 * The bundle patch in cordis.patch.yml activates the DSH speech-to-text
 * registry and its local SenseVoice recognizer, so the Inputs plugin can offer
 * local voice dictation without the official voice-input UI bundle.
 * Audio is validated here, transcribed by the local provider, and never
 * written to disk.
 */
/** Maximum decoded WAV bytes accepted by the plugin route. */
export const SPEECH_MAX_AUDIO_BYTES = 4 * 1024 * 1024
/** Maximum recording seconds accepted by the plugin route. */
export const SPEECH_MAX_DURATION_SECONDS = 120
/** Error whose status and code the HTTP route can report. */
export class SpeechRequestError extends Error {
  constructor(message, { status = 400, code = 'invalid-request', cause } = {}) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'SpeechRequestError'
    this.status = status
    this.code = code
  }
}

/**
 * Validate a canonical 16 kHz mono PCM16 WAV recording.
 * @param audio - Decoded wire bytes.
 * @param maxDurationSeconds - Maximum admitted duration.
 * @returns Duration in seconds.
 */
export function validateWave(audio, maxDurationSeconds = SPEECH_MAX_DURATION_SECONDS) {
  const data = Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength)
  if (data.length < 46 || data.toString('ascii', 0, 4) !== 'RIFF'
    || data.toString('ascii', 8, 12) !== 'WAVE' || data.toString('ascii', 12, 16) !== 'fmt '
    || data.readUInt32LE(16) !== 16 || data.readUInt16LE(20) !== 1 || data.readUInt16LE(22) !== 1
    || data.readUInt32LE(24) !== 16000 || data.readUInt32LE(28) !== 32000
    || data.readUInt16LE(32) !== 2 || data.readUInt16LE(34) !== 16
    || data.toString('ascii', 36, 40) !== 'data' || data.readUInt32LE(4) !== data.length - 8
    || data.readUInt32LE(40) !== data.length - 44 || (data.length - 44) % 2 !== 0) {
    throw new SpeechRequestError('Audio must be a canonical 16 kHz mono PCM16 WAV recording', {
      code: 'invalid-audio',
    })
  }
  const seconds = (data.length - 44) / 32000
  if (seconds > maxDurationSeconds) {
    throw new SpeechRequestError(`Audio exceeds ${maxDurationSeconds} seconds`, { code: 'invalid-audio' })
  }
  if (seconds <= 0) {
    throw new SpeechRequestError('Audio is empty', { code: 'invalid-audio' })
  }
  return seconds
}

/** @returns The current speech service, or undefined when unavailable. */
export function getSpeechService(ctx) {
  try {
    return typeof ctx.get === 'function' ? ctx.get('speechToText') : undefined
  } catch {
    return undefined
  }
}

/** Build the JSON-safe catalog returned to the browser. */
export function speechCatalog(speech, { maxAudioBytes = SPEECH_MAX_AUDIO_BYTES, maxDurationSeconds = SPEECH_MAX_DURATION_SECONDS, modelRoot = null } = {}) {
  if (!speech) {
    return {
      ok: true,
      available: false,
      providers: [],
      selection: null,
      maxAudioBytes,
      maxDurationSeconds,
      modelRoot,
    }
  }
  const snapshot = speech.snapshot()
  return {
    ok: true,
    available: true,
    providers: snapshot.providers,
    selection: snapshot.selection,
    maxAudioBytes,
    maxDurationSeconds,
    modelRoot,
  }
}

/** Find one provider in the current catalog, failing with a useful message. */
function requireProvider(speech, providerId) {
  const providers = speech.listProviders()
  if (!providers.some((provider) => provider.id === providerId)) {
    throw new SpeechRequestError(`Speech provider is unavailable: ${providerId}`, {
      status: 404,
      code: 'provider-unavailable',
    })
  }
}

/**
 * Start or join provider preparation (for example a local model download).
 * @returns The refreshed catalog.
 */
export function prepareSpeech(speech, body, limits) {
  const providerId = typeof body.providerId === 'string' ? body.providerId : ''
  if (!providerId) throw new SpeechRequestError('providerId is required')
  requireProvider(speech, providerId)
  const options = typeof body.downloadSource === 'string' && body.downloadSource
    ? { downloadSource: body.downloadSource }
    : undefined
  speech.prepare(providerId, options)
  return speechCatalog(speech, limits)
}

/** Cancel provider preparation. */
export async function cancelSpeechPreparation(speech, body, limits) {
  const providerId = typeof body.providerId === 'string' ? body.providerId : ''
  if (!providerId) throw new SpeechRequestError('providerId is required')
  requireProvider(speech, providerId)
  await speech.cancelPreparation(providerId)
  return speechCatalog(speech, limits)
}

/**
 * Validate and transcribe one base64 WAV recording.
 * @returns { text, audioSeconds, inferenceSeconds, providerId, mimeType }
 */
export async function transcribeSpeech(speech, body, signal, limits) {
  if (!speech) {
    throw new SpeechRequestError('Speech service is not available', {
      status: 503,
      code: 'speech-unavailable',
    })
  }
  const encoded = body.audioBase64
  if (typeof encoded !== 'string' || encoded.length === 0) {
    throw new SpeechRequestError('audioBase64 is required', { code: 'invalid-audio' })
  }
  if (encoded.length > Math.ceil(limits.maxAudioBytes / 3) * 4) {
    throw new SpeechRequestError('Audio exceeds the configured byte limit', { code: 'invalid-audio' })
  }
  let audio
  try {
    audio = Buffer.from(encoded, 'base64')
  } catch {
    throw new SpeechRequestError('Audio is not valid base64', { code: 'invalid-audio' })
  }
  if (audio.toString('base64') !== encoded) {
    throw new SpeechRequestError('Audio must use canonical base64 encoding', { code: 'invalid-audio' })
  }
  if (audio.length > limits.maxAudioBytes) {
    throw new SpeechRequestError('Audio exceeds the configured byte limit', { code: 'invalid-audio' })
  }
  const audioSeconds = validateWave(audio, limits.maxDurationSeconds)
  let spec
  try {
    spec = speech.resolve({
      audio,
      ...(typeof body.providerId === 'string' && body.providerId ? { providerId: body.providerId } : {}),
      ...(typeof body.language === 'string' && body.language ? { language: body.language } : {}),
    })
  } catch (error) {
    throw new SpeechRequestError(error instanceof Error ? error.message : String(error), {
      status: 400,
      code: 'provider-unavailable',
      cause: error,
    })
  }
  try {
    const transcript = await speech.transcribe(spec, signal)
    return {
      text: typeof transcript?.text === 'string' ? transcript.text : '',
      audioSeconds: Number.isFinite(transcript?.audioSeconds) ? transcript.audioSeconds : audioSeconds,
      inferenceSeconds: Number.isFinite(transcript?.inferenceSeconds) ? transcript.inferenceSeconds : 0,
      providerId: spec.provider.info.id,
      mimeType: 'audio/wav',
    }
  } catch (error) {
    if (signal && signal.aborted) {
      throw new SpeechRequestError('Transcription was cancelled', { status: 499, code: 'cancelled', cause: error })
    }
    const code = typeof error?.code === 'string' ? error.code : 'transcription-failed'
    const message = error instanceof Error ? error.message : String(error)
    throw new SpeechRequestError(message, { status: 502, code, cause: error })
  }
}
