import { audio, type Bus, HEARING_RANGE, type SoundPlace } from "./audio.ts"

type Wave = OscillatorType

function voice(
  place: SoundPlace,
  volume: number,
  seconds: number,
  bus: Bus = "sfx",
  range?: number,
): { context: AudioContext; out: AudioNode; time: number } | null {
  const context = audio.context
  if (!context) return null
  const out = audio.output(bus, place, volume, seconds, range)
  if (!out) return null
  return { context, out, time: context.currentTime + 0.005 }
}

function tone(
  context: AudioContext,
  out: AudioNode,
  wave: Wave,
  from: number,
  to: number,
  time: number,
  length: number,
  level: number,
  attack = 0.004,
): void {
  const osc = context.createOscillator()
  osc.type = wave
  osc.frequency.setValueAtTime(from, time)
  if (to !== from) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), time + length)
  }
  const gain = context.createGain()
  gain.gain.setValueAtTime(0, time)
  gain.gain.linearRampToValueAtTime(level, time + attack)
  gain.gain.exponentialRampToValueAtTime(0.0008, time + length)
  osc.connect(gain).connect(out)
  osc.start(time)
  osc.stop(time + length + 0.02)
}

function noise(
  context: AudioContext,
  out: AudioNode,
  type: BiquadFilterType,
  from: number,
  to: number,
  q: number,
  time: number,
  length: number,
  level: number,
  attack = 0.002,
): void {
  const buffer = audio.noise
  if (!buffer) return
  const source = context.createBufferSource()
  source.buffer = buffer
  const filter = context.createBiquadFilter()
  filter.type = type
  filter.Q.value = q
  filter.frequency.setValueAtTime(from, time)
  if (to !== from) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(20, to),
      time + length,
    )
  }
  const gain = context.createGain()
  gain.gain.setValueAtTime(0, time)
  gain.gain.linearRampToValueAtTime(level, time + attack)
  gain.gain.exponentialRampToValueAtTime(0.0008, time + length)
  source.connect(filter).connect(gain).connect(out)
  source.start(time, Math.random() * 1.6)
  source.stop(time + length + 0.02)
}

/**
 * A vowel-like cry: a buzzing source through two formant filters, gliding
 * in pitch (groans, screams, horse neighs).
 */
function cry(
  context: AudioContext,
  out: AudioNode,
  time: number,
  length: number,
  pitch: [number, number, number],
  formants: [number, number],
  level: number,
  wobble = 0,
): void {
  const source = context.createOscillator()
  source.type = "sawtooth"
  source.frequency.setValueAtTime(pitch[0], time)
  source.frequency.linearRampToValueAtTime(pitch[1], time + length * 0.35)
  source.frequency.linearRampToValueAtTime(pitch[2], time + length)
  if (wobble > 0) {
    const lfo = context.createOscillator()
    lfo.frequency.value = 5 + Math.random() * 4
    const depth = context.createGain()
    depth.gain.value = wobble
    lfo.connect(depth).connect(source.frequency)
    lfo.start(time)
    lfo.stop(time + length + 0.05)
  }
  const gain = context.createGain()
  gain.gain.setValueAtTime(0, time)
  gain.gain.linearRampToValueAtTime(level, time + length * 0.2)
  gain.gain.setValueAtTime(level, time + length * 0.6)
  gain.gain.exponentialRampToValueAtTime(0.0008, time + length)
  for (const [index, frequency] of formants.entries()) {
    const filter = context.createBiquadFilter()
    filter.type = "bandpass"
    filter.frequency.value = frequency
    filter.Q.value = 6
    const mix = context.createGain()
    mix.gain.value = index === 0 ? 1.4 : 0.8
    source.connect(filter).connect(mix).connect(gain)
  }
  gain.connect(out)
  source.start(time)
  source.stop(time + length + 0.05)
}

const throttle = new Map<string, number>()

/**
 * Whether a sound of `kind` may play now (at most one per `ms`), so a
 * horde does not stack a hundred groans in the same frame.
 */
function allowed(kind: string, ms: number): boolean {
  const now = performance.now()
  if ((throttle.get(kind) ?? 0) > now) return false
  throttle.set(kind, now + ms)
  return true
}

const vary = (value: number, spread = 0.1) =>
  value * (1 + (Math.random() * 2 - 1) * spread)

/**
 * Synthesized sound effects (no samples): each call builds a short-lived
 * WebAudio graph placed in the world around the listener.
 */
export const sfx = {
  shot(place: SoundPlace, heavy = false): void {
    const v = voice(place, 1, 1.2, "sfx", HEARING_RANGE * 2)
    if (!v) return
    const { context, out, time } = v
    noise(context, out, "lowpass", 9000, 600, 0.7, time, 0.32, 0.9)
    noise(context, out, "bandpass", 2400, 900, 1.2, time, 0.09, 0.8)
    tone(context, out, "sine", heavy ? 120 : 160, 40, time, 0.22, 0.9)
    noise(context, out, "lowpass", 1200, 300, 0.5, time + 0.05, 0.9, 0.18, 0.04)
  },

  bow(place: SoundPlace): void {
    const v = voice(place, 0.5, 0.3)
    if (!v) return
    tone(v.context, v.out, "triangle", vary(420), 180, v.time, 0.12, 0.5)
    noise(v.context, v.out, "highpass", 2600, 1800, 1.2, v.time, 0.06, 0.25)
  },

  dryFire(place: SoundPlace): void {
    const v = voice(place, 0.6, 0.1)
    if (!v) return
    noise(v.context, v.out, "highpass", 3500, 3500, 1, v.time, 0.03, 0.5)
    tone(v.context, v.out, "square", 1800, 1200, v.time, 0.02, 0.1)
  },

  swing(place: SoundPlace, heavy = false): void {
    const v = voice(place, heavy ? 0.7 : 0.5, 0.35)
    if (!v) return
    const from = vary(heavy ? 700 : 1300)
    noise(
      v.context,
      v.out,
      "bandpass",
      from,
      from * 2.4,
      2.5,
      v.time,
      0.22,
      0.6,
      0.08,
    )
  },

  hit(place: SoundPlace, gore = false): void {
    const v = voice(place, 0.8, 0.5)
    if (!v) return
    const { context, out, time } = v
    tone(context, out, "sine", vary(140), 50, time, 0.14, 0.8)
    noise(context, out, "lowpass", 1800, 300, 1, time, 0.12, 0.7)
    if (gore) {
      noise(context, out, "bandpass", 900, 350, 3, time + 0.02, 0.35, 0.6)
      noise(context, out, "highpass", 2500, 1200, 0.8, time + 0.04, 0.25, 0.25)
    }
  },

  headBurst(place: SoundPlace): void {
    const v = voice(place, 0.9, 0.6)
    if (!v) return
    const { context, out, time } = v
    tone(context, out, "sine", 220, 40, time, 0.18, 0.7)
    noise(context, out, "lowpass", 3000, 200, 1.2, time, 0.45, 0.8)
    for (let i = 0; i < 4; i++) {
      const at = time + 0.06 + i * vary(0.05, 0.5)
      noise(context, out, "bandpass", vary(1400, 0.4), 500, 4, at, 0.08, 0.35)
    }
  },

  groan(place: SoundPlace, angry = false): void {
    if (!allowed(angry ? "growl" : "groan", angry ? 260 : 700)) return
    const length = vary(angry ? 0.9 : 1.6, 0.25)
    const v = voice(place, angry ? 0.55 : 0.35, length)
    if (!v) return
    const base = vary(angry ? 120 : 85, 0.2)
    cry(
      v.context,
      v.out,
      v.time,
      length,
      [base, base * (angry ? 1.4 : 1.1), base * 0.7],
      angry ? [620, 1100] : [420, 800],
      0.5,
      angry ? 12 : 6,
    )
    noise(v.context, v.out, "bandpass", 700, 400, 1, v.time, length, 0.12, 0.2)
  },

  bite(place: SoundPlace): void {
    const v = voice(place, 0.9, 0.5)
    if (!v) return
    const { context, out, time } = v
    noise(context, out, "bandpass", 2200, 800, 2, time, 0.08, 0.8)
    noise(context, out, "bandpass", 900, 300, 2, time + 0.05, 0.3, 0.6)
    tone(context, out, "square", 300, 90, time, 0.06, 0.15)
  },

  scream(place: SoundPlace, high = false): void {
    if (!allowed("scream", 400)) return
    const length = vary(0.7, 0.2)
    const v = voice(place, 0.6, length)
    if (!v) return
    const base = vary(high ? 420 : 260, 0.1)
    cry(
      v.context,
      v.out,
      v.time,
      length,
      [base, base * 1.25, base * 0.8],
      [850, 1250],
      0.45,
      18,
    )
  },

  death(place: SoundPlace): void {
    const v = voice(place, 0.7, 1.4)
    if (!v) return
    cry(v.context, v.out, v.time, 1.2, [240, 200, 90], [700, 1100], 0.4, 8)
    tone(v.context, v.out, "sine", 90, 40, v.time + 0.9, 0.3, 0.5)
  },

  glass(place: SoundPlace): void {
    const v = voice(place, 0.8, 0.9, "sfx", HEARING_RANGE * 1.3)
    if (!v) return
    const { context, out, time } = v
    noise(context, out, "highpass", 4000, 2500, 0.8, time, 0.35, 0.7)
    for (let i = 0; i < 7; i++) {
      const at = time + 0.02 + Math.random() * 0.45
      tone(context, out, "triangle", vary(3600, 0.35), 3000, at, 0.08, 0.12)
    }
  },

  thud(place: SoundPlace): void {
    const v = voice(place, 0.6, 0.4)
    if (!v) return
    tone(v.context, v.out, "sine", 110, 45, v.time, 0.25, 0.8)
    noise(v.context, v.out, "lowpass", 600, 150, 1, v.time, 0.2, 0.5)
  },

  search(place: SoundPlace): void {
    if (!allowed("search", 220)) return
    const v = voice(place, 0.35, 0.4)
    if (!v) return
    for (let i = 0; i < 3; i++) {
      const at = v.time + i * vary(0.09, 0.3)
      noise(
        v.context,
        v.out,
        "bandpass",
        vary(3000, 0.3),
        1800,
        1.5,
        at,
        0.07,
        0.5,
      )
    }
  },

  hammer(place: SoundPlace): void {
    if (!allowed("hammer", 180)) return
    const v = voice(place, 0.55, 0.3)
    if (!v) return
    tone(v.context, v.out, "triangle", vary(900, 0.15), 600, v.time, 0.08, 0.5)
    noise(v.context, v.out, "bandpass", 2500, 2000, 3, v.time, 0.05, 0.5)
    tone(v.context, v.out, "sine", 180, 90, v.time, 0.1, 0.4)
  },

  crack(place: SoundPlace): void {
    if (!allowed("crack", 180)) return
    const v = voice(place, 0.6, 0.6)
    if (!v) return
    const { context, out, time } = v
    noise(
      context,
      out,
      "bandpass",
      vary(500, 0.2),
      1400,
      2,
      time,
      0.35,
      0.5,
      0.05,
    )
    for (let i = 0; i < 3; i++) {
      const at = time + 0.1 + i * vary(0.07, 0.4)
      noise(context, out, "highpass", 1800, 1800, 1, at, 0.03, 0.6)
    }
  },

  collapse(place: SoundPlace): void {
    const v = voice(place, 0.9, 1.4)
    if (!v) return
    const { context, out, time } = v
    noise(context, out, "lowpass", 2500, 120, 0.8, time, 1.2, 0.8)
    tone(context, out, "sine", 90, 35, time, 0.6, 0.8)
    for (let i = 0; i < 6; i++) {
      const at = time + 0.05 + Math.random() * 0.7
      noise(context, out, "bandpass", vary(1500, 0.5), 600, 3, at, 0.06, 0.4)
    }
  },

  eat(place: SoundPlace): void {
    const v = voice(place, 0.5, 0.8)
    if (!v) return
    for (let i = 0; i < 4; i++) {
      const at = v.time + i * vary(0.16, 0.2)
      noise(
        v.context,
        v.out,
        "bandpass",
        vary(2600, 0.3),
        1500,
        2.5,
        at,
        0.06,
        0.5,
      )
    }
  },

  bandage(place: SoundPlace): void {
    const v = voice(place, 0.45, 0.6)
    if (!v) return
    noise(v.context, v.out, "highpass", 2500, 5000, 1, v.time, 0.25, 0.4, 0.05)
    noise(
      v.context,
      v.out,
      "highpass",
      3000,
      6000,
      1,
      v.time + 0.3,
      0.2,
      0.3,
      0.03,
    )
  },

  pickup(): void {
    if (!allowed("pickup", 90)) return
    const v = voice(null, 0.25, 0.25)
    if (!v) return
    tone(v.context, v.out, "square", 660, 660, v.time, 0.06, 0.15)
    tone(v.context, v.out, "square", 990, 990, v.time + 0.06, 0.1, 0.15)
  },

  click(): void {
    const v = voice(null, 0.25, 0.1)
    if (!v) return
    tone(v.context, v.out, "square", 1200, 800, v.time, 0.04, 0.2)
  },

  hover(): void {
    if (!allowed("hover", 40)) return
    const v = voice(null, 0.12, 0.05)
    if (!v) return
    tone(v.context, v.out, "square", 1800, 1800, v.time, 0.02, 0.12)
  },

  open(): void {
    const v = voice(null, 0.25, 0.2)
    if (!v) return
    tone(v.context, v.out, "square", 440, 880, v.time, 0.12, 0.15)
  },

  close(): void {
    const v = voice(null, 0.25, 0.2)
    if (!v) return
    tone(v.context, v.out, "square", 880, 440, v.time, 0.12, 0.15)
  },

  alert(): void {
    if (!allowed("alert", 1500)) return
    const v = voice(null, 0.3, 0.6)
    if (!v) return
    tone(v.context, v.out, "square", 520, 520, v.time, 0.12, 0.18)
    tone(v.context, v.out, "square", 390, 390, v.time + 0.15, 0.25, 0.18)
  },

  good(): void {
    const v = voice(null, 0.3, 0.6)
    if (!v) return
    for (const [index, key] of [523, 659, 784].entries()) {
      tone(
        v.context,
        v.out,
        "square",
        key,
        key,
        v.time + index * 0.08,
        0.18,
        0.14,
      )
    }
  },

  blip(pitch = 1): void {
    if (!allowed("blip", 45)) return
    const v = voice(null, 0.12, 0.05)
    if (!v) return
    tone(
      v.context,
      v.out,
      "square",
      520 * pitch,
      520 * pitch,
      v.time,
      0.03,
      0.15,
    )
  },

  step(place: SoundPlace, run = false): void {
    const v = voice(place, run ? 0.22 : 0.12, 0.1)
    if (!v) return
    noise(
      v.context,
      v.out,
      "lowpass",
      vary(900, 0.3),
      300,
      1,
      v.time,
      0.06,
      0.6,
    )
  },

  crash(place: SoundPlace, strength = 1): void {
    const v = voice(place, Math.min(1, 0.4 + strength * 0.6), 1.2)
    if (!v) return
    const { context, out, time } = v
    tone(context, out, "sine", 110, 35, time, 0.4, 0.9)
    noise(context, out, "lowpass", 5000, 400, 0.7, time, 0.7, 0.9)
    for (let i = 0; i < 5; i++) {
      const at = time + 0.03 + Math.random() * 0.5
      tone(context, out, "triangle", vary(2400, 0.4), 1800, at, 0.12, 0.12)
    }
  },

  door(place: SoundPlace): void {
    const v = voice(place, 0.5, 0.4)
    if (!v) return
    tone(v.context, v.out, "square", 140, 90, v.time, 0.08, 0.3)
    noise(v.context, v.out, "lowpass", 1200, 300, 1, v.time, 0.12, 0.5)
  },

  neigh(place: SoundPlace): void {
    const v = voice(place, 0.6, 1.3)
    if (!v) return
    cry(v.context, v.out, v.time, 1.1, [700, 900, 300], [900, 1600], 0.4, 40)
  },

  bell(place: SoundPlace): void {
    const v = voice(place, 0.4, 0.8)
    if (!v) return
    tone(v.context, v.out, "sine", 2400, 2400, v.time, 0.6, 0.3)
    tone(v.context, v.out, "sine", 3100, 3100, v.time, 0.4, 0.15)
  },

  horn(place: SoundPlace): void {
    const v = voice(place, 0.7, 0.5)
    if (!v) return
    tone(v.context, v.out, "sawtooth", 390, 390, v.time, 0.4, 0.15, 0.02)
    tone(v.context, v.out, "sawtooth", 490, 490, v.time, 0.4, 0.12, 0.02)
  },

  skid(place: SoundPlace, amount: number): void {
    if (!allowed("skid", 90)) return
    const v = voice(place, 0.25 * amount, 0.2)
    if (!v) return
    noise(
      v.context,
      v.out,
      "bandpass",
      vary(2600, 0.1),
      2200,
      6,
      v.time,
      0.15,
      0.6,
      0.02,
    )
  },
}

/**
 * A motor running as long as someone drives: its pitch and roughness
 * follow the speed and throttle (horses and bikes have none).
 */
export class EngineSound {
  private _nodes: {
    osc: OscillatorNode
    sub: OscillatorNode
    filter: BiquadFilterNode
    gain: GainNode
    panner: StereoPannerNode
  } | null = null

  public constructor(
    private readonly _idleHz: number,
    private readonly _level: number,
  ) {}

  public update(place: SoundPlace, speedRatio: number, throttle: number): void {
    const context = audio.context
    const bus = audio.bus("sfx")
    if (!context || !bus || !audio.running) return
    if (!this._nodes) {
      const osc = context.createOscillator()
      osc.type = "sawtooth"
      const sub = context.createOscillator()
      sub.type = "square"
      const filter = context.createBiquadFilter()
      filter.type = "lowpass"
      filter.Q.value = 3
      const gain = context.createGain()
      gain.gain.value = 0
      const panner = context.createStereoPanner()
      osc.connect(filter)
      sub.connect(filter)
      filter.connect(gain).connect(panner).connect(bus)
      osc.start()
      sub.start()
      this._nodes = { osc, sub, filter, gain, panner }
    }
    const { osc, sub, filter, gain, panner } = this._nodes
    const spatial = audio.spatial(place)
    const now = context.currentTime
    const hz = this._idleHz * (1 + speedRatio * 2.2 + throttle * 0.3)
    osc.frequency.setTargetAtTime(hz, now, 0.06)
    sub.frequency.setTargetAtTime(hz / 2, now, 0.06)
    filter.frequency.setTargetAtTime(
      300 + 900 * throttle + 700 * speedRatio,
      now,
      0.08,
    )
    const level = spatial
      ? spatial.gain * this._level * (0.6 + 0.4 * throttle)
      : 0
    gain.gain.setTargetAtTime(level, now, 0.08)
    panner.pan.setTargetAtTime(spatial?.pan ?? 0, now, 0.08)
  }

  public stop(): void {
    const nodes = this._nodes
    const context = audio.context
    if (!nodes || !context) return
    this._nodes = null
    const now = context.currentTime
    nodes.gain.gain.setTargetAtTime(0, now, 0.15)
    nodes.osc.stop(now + 0.8)
    nodes.sub.stop(now + 0.8)
    window.setTimeout(() => nodes.panner.disconnect(), 1000)
  }
}
