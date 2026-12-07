import { audio } from "./audio.ts"
import { sfx } from "./sfx.ts"

/**
 * The world's background: wind gusts, crickets, a crow now and then, and
 * distant moans that come more often the more dead roam around.
 */
class Ambience {
  private _wind: {
    source: AudioBufferSourceNode
    filter: BiquadFilterNode
    gain: GainNode
  } | null = null
  private _cricketMs = 2000
  private _crowMs = 15000
  private _moanMs = 4000
  private _gustMs = 0

  public start(): void {
    const context = audio.context
    const bus = audio.bus("ambience")
    const buffer = audio.noise
    if (!context || !bus || !buffer || this._wind) return
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = "bandpass"
    filter.frequency.value = 350
    filter.Q.value = 0.7
    const gain = context.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(bus)
    source.start()
    gain.gain.setTargetAtTime(0.1, context.currentTime, 2)
    this._wind = { source, filter, gain }
  }

  public stop(): void {
    const context = audio.context
    const wind = this._wind
    if (!context || !wind) return
    this._wind = null
    wind.gain.gain.setTargetAtTime(0, context.currentTime, 0.4)
    wind.source.stop(context.currentTime + 2)
  }

  /**
   * `deltaMs` of world time with `dead` zombies within earshot of the
   * listener.
   */
  public update(deltaMs: number, dead: number): void {
    const context = audio.context
    if (!context || !this._wind || !audio.running) return
    const now = context.currentTime
    this._gustMs -= deltaMs
    if (this._gustMs <= 0) {
      this._gustMs = 2500 + Math.random() * 5000
      const strength = Math.random()
      this._wind.filter.frequency.setTargetAtTime(
        250 + strength * 500,
        now,
        1.2,
      )
      this._wind.gain.gain.setTargetAtTime(0.05 + strength * 0.11, now, 1.5)
    }

    const listener = audio.listener
    const around = (distance: number) => {
      const angle = Math.random() * Math.PI * 2
      return {
        x: listener.x + Math.cos(angle) * distance,
        y: listener.y + Math.sin(angle) * distance,
      }
    }

    this._cricketMs -= deltaMs
    if (this._cricketMs <= 0) {
      this._cricketMs = 400 + Math.random() * (dead > 4 ? 6000 : 1600)
      this._cricket(context)
    }

    this._crowMs -= deltaMs
    if (this._crowMs <= 0) {
      this._crowMs = 18000 + Math.random() * 30000
      this._crow(context)
    }

    this._moanMs -= deltaMs
    if (this._moanMs <= 0) {
      this._moanMs = 9000 / (1 + dead * 0.5) + Math.random() * 6000
      if (dead > 0 || Math.random() < 0.35)
        sfx.groan(around(300 + Math.random() * 400))
    }
  }

  private _cricket(context: AudioContext): void {
    const bus = audio.bus("ambience")
    if (!bus) return
    const time = context.currentTime + 0.01
    const pan = context.createStereoPanner()
    pan.pan.value = Math.random() * 1.6 - 0.8
    pan.connect(bus)
    const pitch = 4200 + Math.random() * 600
    const chirps = 2 + Math.floor(Math.random() * 3)
    for (let i = 0; i < chirps; i++) {
      const at = time + i * 0.07
      const osc = context.createOscillator()
      osc.frequency.value = pitch
      const gain = context.createGain()
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.012, at + 0.01)
      gain.gain.linearRampToValueAtTime(0, at + 0.04)
      osc.connect(gain).connect(pan)
      osc.start(at)
      osc.stop(at + 0.05)
    }
    window.setTimeout(() => pan.disconnect(), 800)
  }

  private _crow(context: AudioContext): void {
    const bus = audio.bus("ambience")
    if (!bus) return
    const pan = context.createStereoPanner()
    pan.pan.value = Math.random() * 1.6 - 0.8
    pan.connect(bus)
    const time = context.currentTime + 0.01
    const caws = 2 + Math.floor(Math.random() * 2)
    for (let i = 0; i < caws; i++) {
      const at = time + i * 0.38
      const osc = context.createOscillator()
      osc.type = "sawtooth"
      osc.frequency.setValueAtTime(620, at)
      osc.frequency.linearRampToValueAtTime(480, at + 0.22)
      const filter = context.createBiquadFilter()
      filter.type = "bandpass"
      filter.frequency.value = 1300
      filter.Q.value = 3
      const gain = context.createGain()
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.05, at + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25)
      osc.connect(filter).connect(gain).connect(pan)
      osc.start(at)
      osc.stop(at + 0.27)
    }
    window.setTimeout(() => pan.disconnect(), 2000)
  }
}

export const ambience = new Ambience()
