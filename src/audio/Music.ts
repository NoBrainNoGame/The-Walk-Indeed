import { audio, midiToHz } from "./audio.ts"
import {
  THEME_DRUM_STEPS,
  THEME_STEPS,
  THEME_TEMPO,
  type ThemeNote,
  themeBass,
  themeHat,
  themeKick,
  themeLead,
} from "./theme.ts"

export type MusicMode = "title" | "game"

const STEP_SECONDS = 60 / THEME_TEMPO / 4
const LOOKAHEAD_SECONDS = 0.15
const TICK_MS = 25
const STEPS_PER_BAR = 16
const LEAD_TRANSPOSE = 12
const BASS_TRANSPOSE = -12
const PAD_LENGTH = 8
const INTRO_BARS = 6

function byStep(notes: readonly ThemeNote[], steps: number): ThemeNote[][] {
  const table: ThemeNote[][] = Array.from({ length: steps }, () => [])
  for (const note of notes) table[note[0] % steps]?.push(note)
  return table
}

const lead = byStep(themeLead, THEME_STEPS)
const bass = byStep(themeBass, THEME_STEPS)
const kick = byStep(themeKick, THEME_DRUM_STEPS)
const hat = byStep(themeHat, THEME_DRUM_STEPS)

/**
 * Root key of each bar of the theme (its lowest note), for the pad chords.
 */
const roots: number[] = Array.from(
  { length: THEME_STEPS / STEPS_PER_BAR },
  (_, bar) => {
    let lowest = Number.POSITIVE_INFINITY
    for (const note of themeLead) {
      if (Math.floor(note[0] / STEPS_PER_BAR) === bar) {
        lowest = Math.min(lowest, note[1])
      }
    }
    return Number.isFinite(lowest) ? lowest : 31
  },
)

type Layers = {
  lead: GainNode
  pad: GainNode
  bass: GainNode
  drums: GainNode
  delay: GainNode
  out: GainNode
}

type Variation = {
  sparkle: number
  fills: boolean
  snare: boolean
  rests: boolean
}

function smooth(level: number, from: number, width = 0.15): number {
  return Math.max(0, Math.min(1, (level - from) / width))
}

/**
 * The theme (notes from the FL Studio project), played live by WebAudio
 * synths on a look-ahead sequencer tied to the audio clock: it loops
 * seamlessly and never repeats exactly (each loop rolls variations). On
 * the title screen the whole arrangement plays; in game its layers follow
 * the danger (`intensity`): a calm pad and a sparse, dark arpeggio, then
 * the bass, the drums and a bright lead as threats close in.
 */
class Music {
  private _mode: MusicMode | null = null
  private _timer = 0
  private _step = 0
  private _loop = 0
  private _next = 0
  private _level = 0.2
  private _target = 0.2
  private _layers: Layers | null = null
  private _variation: Variation = {
    sparkle: 0,
    fills: false,
    snare: false,
    rests: false,
  }

  public get mode(): MusicMode | null {
    return this._mode
  }

  public get intensity(): number {
    return this._level
  }

  public play(mode: MusicMode): void {
    const context = audio.context
    if (!context) return
    if (this._mode === mode) return
    const restart = this._mode === null
    this._mode = mode
    const layers = this._layers ?? this._build(context)
    layers.out.gain.cancelScheduledValues(context.currentTime)
    layers.out.gain.setTargetAtTime(1, context.currentTime, 0.4)
    if (mode === "title") this._level = this._target = 0.85
    if (restart) {
      this._step = 0
      this._loop = 0
      this._next = context.currentTime + 0.1
      this._roll()
    }
    if (!this._timer) {
      this._timer = window.setInterval(() => this._tick(), TICK_MS)
    }
  }

  public stop(fadeSeconds = 1): void {
    const context = audio.context
    this._mode = null
    if (!context || !this._layers) return
    const gain = this._layers.out.gain
    gain.cancelScheduledValues(context.currentTime)
    gain.setTargetAtTime(0, context.currentTime, fadeSeconds / 4)
    window.clearInterval(this._timer)
    this._timer = 0
  }

  /**
   * Danger level 0 (calm) to 1 (fight for your life) the in-game music
   * follows: it rises quickly and settles slowly.
   */
  public setIntensity(level: number): void {
    this._target = Math.max(0, Math.min(1, level))
  }

  private _build(context: AudioContext): Layers {
    const out = context.createGain()
    out.gain.value = 0
    const bus = audio.bus("music")
    if (bus) out.connect(bus)
    const layer = () => {
      const gain = context.createGain()
      gain.connect(out)
      return gain
    }
    const delay = context.createGain()
    const echo = context.createDelay(1)
    echo.delayTime.value = STEP_SECONDS * 3
    const feedback = context.createGain()
    feedback.gain.value = 0.38
    const tone = context.createBiquadFilter()
    tone.type = "lowpass"
    tone.frequency.value = 2200
    delay.gain.value = 0.3
    delay.connect(echo).connect(tone).connect(feedback).connect(echo)
    tone.connect(out)
    this._layers = {
      lead: layer(),
      pad: layer(),
      bass: layer(),
      drums: layer(),
      delay,
      out,
    }
    this._layers.lead.connect(delay)
    return this._layers
  }

  private _roll(): void {
    const loop = this._loop
    this._variation = {
      sparkle: loop === 0 ? 0 : Math.random() * 0.35,
      fills: loop > 0 && Math.random() < 0.6,
      snare: loop > 0 && Math.random() < 0.5,
      rests: Math.random() < 0.5,
    }
  }

  private _tick(): void {
    const context = audio.context
    const layers = this._layers
    if (!context || !layers || !this._mode) return
    const rate = this._target > this._level ? 0.04 : 0.006
    this._level += (this._target - this._level) * rate
    if (!audio.running) {
      this._next = context.currentTime + 0.05
      return
    }
    if (this._next < context.currentTime - 0.2) {
      this._next = context.currentTime + 0.05
    }
    while (this._next < context.currentTime + LOOKAHEAD_SECONDS) {
      this._schedule(context, layers, this._step, this._next)
      this._next += STEP_SECONDS
      this._step++
      if (this._step >= THEME_STEPS) {
        this._step = 0
        this._loop++
        this._roll()
      }
    }
  }

  private _schedule(
    context: AudioContext,
    layers: Layers,
    step: number,
    time: number,
  ): void {
    const title = this._mode === "title"
    const level = this._level
    const bar = Math.floor(step / STEPS_PER_BAR)
    const intro = title && this._loop === 0 && bar < INTRO_BARS
    const variation = this._variation

    if (step % STEPS_PER_BAR === 0) {
      const leadLevel = title ? 1 : 0.55 + 0.45 * level
      const bassLevel = intro ? 0 : title ? 1 : smooth(level, 0.3)
      const drumLevel = intro ? 0 : title ? 1 : smooth(level, 0.5)
      layers.lead.gain.setTargetAtTime(leadLevel, time, 0.3)
      layers.bass.gain.setTargetAtTime(bassLevel, time, 0.3)
      layers.drums.gain.setTargetAtTime(drumLevel, time, 0.3)
      layers.pad.gain.setTargetAtTime(title ? 0.7 : 1 - level * 0.3, time, 1)
    }

    if (step % PAD_LENGTH === 0 && (!title || intro || bar % 2 === 0)) {
      const root = roots[bar] ?? 31
      this._pad(context, layers.pad, time, root, PAD_LENGTH * STEP_SECONDS)
    }

    const cutoff = intro
      ? 400 + 2600 * ((step + 1) / (INTRO_BARS * STEPS_PER_BAR))
      : title
        ? 3000
        : 450 + 3200 * level ** 1.5
    const calm = !title && level < 0.25
    for (const note of lead[step] ?? []) {
      const long = note[2] >= STEPS_PER_BAR
      if (long) {
        this._pad(context, layers.pad, time, note[1], note[2] * STEP_SECONDS)
        continue
      }
      if (!title) {
        const accent = step % 8 === 0
        const keep = accent ? 1 : 0.2 + 0.8 * level
        if (Math.random() > keep) continue
        if (calm && variation.rests && bar % 4 === 3) continue
      }
      const sparkle = Math.random() < variation.sparkle * (title ? 1 : level)
      this._lead(
        context,
        layers.lead,
        time,
        note[1] + LEAD_TRANSPOSE + (sparkle ? 12 : 0),
        note[2] * STEP_SECONDS,
        note[3],
        cutoff,
      )
    }

    for (const note of bass[step] ?? []) {
      this._bass(
        context,
        layers.bass,
        time,
        note[1] + BASS_TRANSPOSE,
        note[2] * STEP_SECONDS,
        note[3],
      )
    }

    const drumStep = step % THEME_DRUM_STEPS
    const fullDrums = title || level > 0.7
    for (const note of kick[drumStep] ?? []) {
      this._kick(context, layers.drums, time, note[3])
    }
    for (const note of hat[drumStep] ?? []) {
      this._hat(context, layers.drums, time, note[3], false)
      if (variation.snare && fullDrums) {
        this._snare(context, layers.drums, time, note[3] * 0.8)
      }
    }
    if (fullDrums && step % 4 === 2) {
      this._hat(context, layers.drums, time, 0.35, step % 16 === 14)
    }
    const phraseEnd = bar % 4 === 3 && step % STEPS_PER_BAR >= 12
    if (variation.fills && fullDrums && phraseEnd && step % 2 === 0) {
      this._snare(context, layers.drums, time, 0.3 + (step % 4) * 0.1)
    }
  }

  private _lead(
    context: AudioContext,
    out: AudioNode,
    time: number,
    key: number,
    length: number,
    velocity: number,
    cutoff: number,
  ): void {
    const frequency = midiToHz(key)
    const end = time + length * 1.8 + 0.05
    const saw = context.createOscillator()
    saw.type = "sawtooth"
    saw.frequency.value = frequency
    const square = context.createOscillator()
    square.type = "square"
    square.frequency.value = frequency
    square.detune.value = 9
    const filter = context.createBiquadFilter()
    filter.type = "lowpass"
    filter.Q.value = 5
    filter.frequency.setValueAtTime(Math.min(12000, cutoff * 2.6), time)
    filter.frequency.exponentialRampToValueAtTime(cutoff, time + 0.14)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(0.1 * velocity, time + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0008, end)
    saw.connect(filter)
    square.connect(filter)
    filter.connect(gain).connect(out)
    saw.start(time)
    square.start(time)
    saw.stop(end)
    square.stop(end)
  }

  private _pad(
    context: AudioContext,
    out: AudioNode,
    time: number,
    root: number,
    length: number,
  ): void {
    const end = time + length + 1.4
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(0.03, time + Math.min(0.8, length / 2))
    gain.gain.setValueAtTime(0.03, time + length)
    gain.gain.exponentialRampToValueAtTime(0.0005, end)
    const filter = context.createBiquadFilter()
    filter.type = "lowpass"
    filter.frequency.value = 900
    filter.connect(gain).connect(out)
    const base = (root % 12) + 48
    for (const [offset, detune] of [
      [0, -8],
      [3, 6],
      [7, -4],
      [12, 8],
    ] as const) {
      const osc = context.createOscillator()
      osc.type = "sawtooth"
      osc.frequency.value = midiToHz(base + offset)
      osc.detune.value = detune
      osc.connect(filter)
      osc.start(time)
      osc.stop(end)
    }
  }

  private _bass(
    context: AudioContext,
    out: AudioNode,
    time: number,
    key: number,
    length: number,
    velocity: number,
  ): void {
    const frequency = midiToHz(key)
    const end = time + length + 0.08
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(0.32 * velocity, time + 0.01)
    gain.gain.setTargetAtTime(0.2 * velocity, time + 0.02, 0.1)
    gain.gain.setTargetAtTime(0, time + length, 0.025)
    const filter = context.createBiquadFilter()
    filter.type = "lowpass"
    filter.frequency.value = 520
    filter.connect(gain).connect(out)
    const sine = context.createOscillator()
    sine.frequency.value = frequency
    const body = context.createOscillator()
    body.type = "triangle"
    body.frequency.value = frequency * 2
    const bodyGain = context.createGain()
    bodyGain.gain.value = 0.35
    sine.connect(filter)
    body.connect(bodyGain).connect(filter)
    sine.start(time)
    body.start(time)
    sine.stop(end)
    body.stop(end)
  }

  private _kick(
    context: AudioContext,
    out: AudioNode,
    time: number,
    velocity: number,
  ): void {
    const osc = context.createOscillator()
    osc.frequency.setValueAtTime(155, time)
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.11)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.75 * velocity, time)
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.32)
    osc.connect(gain).connect(out)
    osc.start(time)
    osc.stop(time + 0.34)
  }

  private _hat(
    context: AudioContext,
    out: AudioNode,
    time: number,
    velocity: number,
    open: boolean,
  ): void {
    const noise = audio.noise
    if (!noise) return
    const source = context.createBufferSource()
    source.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = "highpass"
    filter.frequency.value = 7200
    const length = open ? 0.22 : 0.045
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.16 * velocity, time)
    gain.gain.exponentialRampToValueAtTime(0.001, time + length)
    source.connect(filter).connect(gain).connect(out)
    source.start(time, Math.random() * 1.5)
    source.stop(time + length + 0.02)
  }

  private _snare(
    context: AudioContext,
    out: AudioNode,
    time: number,
    velocity: number,
  ): void {
    const noise = audio.noise
    if (!noise) return
    const source = context.createBufferSource()
    source.buffer = noise
    const filter = context.createBiquadFilter()
    filter.type = "bandpass"
    filter.frequency.value = 1900
    filter.Q.value = 0.8
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.32 * velocity, time)
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16)
    source.connect(filter).connect(gain).connect(out)
    source.start(time, Math.random() * 1.5)
    source.stop(time + 0.18)
    const tone = context.createOscillator()
    tone.type = "triangle"
    tone.frequency.setValueAtTime(220, time)
    tone.frequency.exponentialRampToValueAtTime(150, time + 0.08)
    const toneGain = context.createGain()
    toneGain.gain.setValueAtTime(0.2 * velocity, time)
    toneGain.gain.exponentialRampToValueAtTime(0.001, time + 0.1)
    tone.connect(toneGain).connect(out)
    tone.start(time)
    tone.stop(time + 0.12)
  }
}

export const music = new Music()
