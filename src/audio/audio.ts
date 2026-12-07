import { getSetting, settingEmitter } from "../data/settings.ts"
import { TILE_SIZE } from "../utils/constants.ts"

export type Bus = "music" | "sfx" | "ambience" | "voice"

/**
 * Where a sound comes from: a world position (attenuated and panned around
 * the listener) or nothing for interface sounds.
 */
export type SoundPlace = { x: number; y: number } | null

export const HEARING_RANGE = TILE_SIZE * 26

const MUSIC_LEVEL = 1.1
const SOUND_LEVEL = 1

/**
 * The WebAudio graph shared by the music, ambience, effects and voices.
 * Created lazily and resumed on the first key press or click (browsers
 * keep audio suspended until then). Everything is a no-op without
 * WebAudio (tests).
 */
class AudioEngine {
  public readonly listener = { x: 0, y: 0 }
  private _context: AudioContext | null = null
  private _master: GainNode | null = null
  private _compressor: DynamicsCompressorNode | null = null
  private readonly _buses = new Map<Bus, GainNode>()
  private _noise: AudioBuffer | null = null
  private _unlocked = false

  public get context(): AudioContext | null {
    if (this._context) return this._context
    if (typeof AudioContext === "undefined") return null
    const context = new AudioContext({ latencyHint: "interactive" })
    this._context = context
    this._compressor = context.createDynamicsCompressor()
    this._compressor.threshold.value = -14
    this._compressor.ratio.value = 4
    this._master = context.createGain()
    this._master.gain.value = 0.9
    this._compressor.connect(this._master).connect(context.destination)
    for (const bus of ["music", "sfx", "ambience", "voice"] as Bus[]) {
      const gain = context.createGain()
      gain.connect(this._compressor)
      this._buses.set(bus, gain)
    }
    this._applySettings()
    settingEmitter.on("music", this._applySettings, this)
    settingEmitter.on("musicVolume", this._applySettings, this)
    settingEmitter.on("sound", this._applySettings, this)
    settingEmitter.on("soundVolume", this._applySettings, this)
    this._unlock()
    return context
  }

  public get running(): boolean {
    return this._context?.state === "running"
  }

  public bus(name: Bus): GainNode | null {
    if (!this.context) return null
    return this._buses.get(name) ?? null
  }

  /**
   * Two seconds of white noise, looped or sliced by noisy sounds.
   */
  public get noise(): AudioBuffer | null {
    const context = this.context
    if (!context) return null
    if (!this._noise) {
      const length = context.sampleRate * 2
      this._noise = context.createBuffer(1, length, context.sampleRate)
      const data = this._noise.getChannelData(0)
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    }
    return this._noise
  }

  /**
   * Volume (0-1) and stereo pan of a sound at `place` for the listener, or
   * null when out of earshot.
   */
  public spatial(
    place: SoundPlace,
    range = HEARING_RANGE,
  ): { gain: number; pan: number } | null {
    if (!place) return { gain: 1, pan: 0 }
    const dx = place.x - this.listener.x
    const dy = place.y - this.listener.y
    const distance = Math.hypot(dx, dy)
    if (distance >= range) return null
    const near = 1 - distance / range
    return {
      gain: near * near,
      pan: Math.max(-0.9, Math.min(0.9, dx / (range * 0.6))),
    }
  }

  /**
   * An input node routed to `bus`, placed at `place` with `volume`, that
   * disconnects itself after `seconds`. Null when silent or unheard.
   */
  public output(
    bus: Bus,
    place: SoundPlace,
    volume: number,
    seconds: number,
    range?: number,
  ): AudioNode | null {
    const context = this.context
    const target = this.bus(bus)
    if (!context || !target || !this.running) return null
    const spatial = this.spatial(place, range)
    if (!spatial || spatial.gain * volume < 0.005) return null
    const gain = context.createGain()
    gain.gain.value = spatial.gain * volume
    const panner = context.createStereoPanner()
    panner.pan.value = spatial.pan
    gain.connect(panner).connect(target)
    window.setTimeout(
      () => {
        gain.disconnect()
        panner.disconnect()
      },
      (seconds + 0.2) * 1000,
    )
    return gain
  }

  private _applySettings(): void {
    const context = this._context
    if (!context) return
    const now = context.currentTime
    const music = getSetting("music") ? getSetting("musicVolume") : 0
    const sound = getSetting("sound") ? getSetting("soundVolume") : 0
    this._buses
      .get("music")
      ?.gain.setTargetAtTime(music * MUSIC_LEVEL, now, 0.1)
    for (const bus of ["sfx", "ambience", "voice"] as Bus[]) {
      this._buses.get(bus)?.gain.setTargetAtTime(sound * SOUND_LEVEL, now, 0.1)
    }
  }

  private _unlock(): void {
    if (this._unlocked) return
    this._unlocked = true
    const resume = () => {
      if (this._context?.state === "suspended") void this._context.resume()
    }
    for (const type of ["pointerdown", "keydown", "touchstart"]) {
      window.addEventListener(type, resume, { capture: true })
    }
    document.addEventListener("visibilitychange", () => {
      if (!this._context) return
      if (document.hidden) void this._context.suspend()
      else void this._context.resume()
    })
    resume()
  }
}

export const audio = new AudioEngine()

export function midiToHz(key: number): number {
  return 440 * 2 ** ((key - 69) / 12)
}
