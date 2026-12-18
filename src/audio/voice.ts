import { type LineKey, type VoiceName, voicePitch } from "../data/voices.ts"
import { audio } from "./audio.ts"

const buffers = new Map<string, Promise<AudioBuffer | null>>()
const BLIP_SECONDS = 0.07

function load(voice: VoiceName, key: LineKey): Promise<AudioBuffer | null> {
  const url = `/assets/voices/${voice}-${key}.mp3`
  let buffer = buffers.get(url)
  if (!buffer) {
    buffer = (async () => {
      const context = audio.context
      if (!context) return null
      try {
        const response = await fetch(url)
        if (!response.ok) return null
        return await context.decodeAudioData(await response.arrayBuffer())
      } catch {
        return null
      }
    })()
    buffers.set(url, buffer)
  }
  return buffer
}

/**
 * Stranger lines: the ElevenLabs recording when there is one, else a
 * retro murmur of blips at the voice's pitch, one per syllable or so.
 * A new line cuts the one playing.
 */
class Voices {
  private _sources: AudioScheduledSourceNode[] = []
  private _token = 0

  public preload(voice: VoiceName, keys: readonly LineKey[]): void {
    for (const key of keys) void load(voice, key)
  }

  public async say(
    voice: VoiceName,
    lines: readonly { key: LineKey; text: string }[],
  ): Promise<void> {
    this.stop()
    const token = ++this._token
    const context = audio.context
    const bus = audio.bus("voice")
    if (!context || !bus) return
    const buffers = await Promise.all(
      lines.map((line) => load(voice, line.key)),
    )
    if (token !== this._token) return
    let time = context.currentTime + 0.05
    lines.forEach((line, index) => {
      const buffer = buffers[index]
      if (buffer) {
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(bus)
        source.start(time)
        this._sources.push(source)
        time += buffer.duration + 0.15
      } else time = this._murmur(context, bus, voice, line.text, time) + 0.2
    })
  }

  /**
   * A line without recording (written by the local model): only the retro
   * murmur, at `volume`.
   */
  public murmur(voice: VoiceName, text: string, volume = 1): void {
    const context = audio.context
    const bus = audio.bus("voice")
    if (!context || !bus) return
    this.stop()
    const gain = context.createGain()
    gain.gain.value = volume
    gain.connect(bus)
    this._murmur(context, gain, voice, text, context.currentTime + 0.05)
  }

  public stop(): void {
    this._token++
    for (const source of this._sources) {
      try {
        source.stop()
      } catch {}
    }
    this._sources = []
  }

  private _murmur(
    context: AudioContext,
    out: AudioNode,
    voice: VoiceName,
    text: string,
    start: number,
  ): number {
    const pitch = 220 * voicePitch[voice]
    let time = start
    const words = text.split(/\s+/).filter(Boolean)
    for (const word of words) {
      const syllables = Math.max(1, Math.round(word.length / 3))
      for (let i = 0; i < syllables; i++) {
        const osc = context.createOscillator()
        osc.type = "square"
        osc.frequency.value = pitch * (0.85 + Math.random() * 0.35)
        const gain = context.createGain()
        gain.gain.setValueAtTime(0, time)
        gain.gain.linearRampToValueAtTime(0.06, time + 0.01)
        gain.gain.linearRampToValueAtTime(0, time + BLIP_SECONDS)
        osc.connect(gain).connect(out)
        osc.start(time)
        osc.stop(time + BLIP_SECONDS + 0.01)
        this._sources.push(osc)
        time += BLIP_SECONDS + 0.015
      }
      time += /[.!?]$/.test(word) ? 0.25 : 0.06
    }
    return time
  }
}

export const voices = new Voices()
