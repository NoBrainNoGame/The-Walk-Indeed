import {
  AnimatedSprite,
  Assets,
  type BitmapText,
  Container,
  Graphics,
  Sprite,
  type Spritesheet,
  Texture,
  type Ticker,
} from "pixi.js"
import Entity from "../core/Entity.ts"
import type Survival from "../scenes/Survival.ts"
import { pixelText } from "../ui/pixelFont.ts"
import {
  BLOOD_PARTICLE_MS,
  BLOOD_PARTICLES_PER_HIT,
  CORPSE_FADE_MS,
  CORPSE_LIFETIME_MS,
  CORPSE_MAX,
  FLOATING_TEXT_MS,
  NOISE_WAVE_MS,
} from "../utils/constants.ts"
import { randomInRange } from "../utils/random.ts"
import type Character from "./Character.ts"

const BLOOD_COLORS = [0xc0182a, 0x8a0f1e, 0x52162c]
const SPLINTER_COLORS = [0x8a6444, 0xa27a52, 0x5e4230]
const HEAD_OFFSET = -12

type Decal = { sprite: Sprite; bornAt: number }
type Particle = {
  sprite: Sprite
  vx: number
  vy: number
  remainingMs: number
}
type Floating = { text: BitmapText; remainingMs: number }
type Wave = {
  graphics: Graphics
  x: number
  y: number
  radius: number
  color: number
  elapsedMs: number
  durationMs: number
}

const SKID_MAX = 300
const SKID_LIFETIME_MS = 8000

const NOISE_MERGE_DISTANCE = 40
const NOISE_OPEN_MS = 350

/**
 * Gore and feedback in the world: corpses and blood decals on the floor,
 * head explosions, blood particles, muzzle flashes and floating texts.
 */
export default class Effects extends Entity {
  /**
   * Between the floor effects and the characters.
   */
  public readonly groundStage = new Container({ label: "corpses" })

  /**
   * Above the characters, under the fog.
   */
  public readonly airStage = new Container({ label: "effects" })

  private _gore!: Spritesheet
  private readonly _decals: Decal[] = []
  private readonly _particles: Particle[] = []
  private readonly _floating: Floating[] = []
  private readonly _animations: AnimatedSprite[] = []
  private readonly _waves: Wave[] = []
  private readonly _skids: Decal[] = []
  private _alerts = 0
  private _alertsAt = 0

  /**
   * Above the fog: noise waves (the player must see what draws the horde).
   */
  public readonly noiseStage = new Container({ label: "noise" })

  public constructor(private readonly _world: Survival) {
    super()
  }

  public override async onSetup(): Promise<void> {
    this._gore = await Assets.load<Spritesheet>("/assets/fx/gore.json")
  }

  public override onUpdate(ticker: Ticker): void {
    const now = this._world.time

    for (let i = this._decals.length - 1; i >= 0; i--) {
      const decal = this._decals[i]
      if (!decal) continue
      const age = now - decal.bornAt
      if (age < CORPSE_LIFETIME_MS) continue
      decal.sprite.alpha = 1 - (age - CORPSE_LIFETIME_MS) / CORPSE_FADE_MS
      if (decal.sprite.alpha <= 0) this._removeDecal(i)
    }

    while (this._skids.length > 0) {
      const skid = this._skids[0]
      if (!skid || now - skid.bornAt < SKID_LIFETIME_MS) break
      skid.sprite.destroy()
      this._skids.shift()
    }

    for (let i = this._particles.length - 1; i >= 0; i--) {
      const particle = this._particles[i]
      if (!particle) continue
      particle.remainingMs -= ticker.deltaMS
      particle.sprite.x += particle.vx * ticker.deltaTime
      particle.sprite.y += particle.vy * ticker.deltaTime
      particle.vx *= 0.88
      particle.vy = particle.vy * 0.88 + 0.12 * ticker.deltaTime
      particle.sprite.alpha = Math.max(
        0,
        particle.remainingMs / BLOOD_PARTICLE_MS,
      )
      if (particle.remainingMs <= 0) {
        particle.sprite.destroy()
        this._particles.splice(i, 1)
      }
    }

    for (let i = this._floating.length - 1; i >= 0; i--) {
      const floating = this._floating[i]
      if (!floating) continue
      floating.remainingMs -= ticker.deltaMS
      floating.text.y -= 0.6 * ticker.deltaTime
      floating.text.alpha = Math.min(1, floating.remainingMs / 300)
      if (floating.remainingMs <= 0) {
        floating.text.destroy()
        this._floating.splice(i, 1)
      }
    }

    this._updateWaves(ticker.deltaMS)

    for (let i = this._animations.length - 1; i >= 0; i--) {
      this._animations[i]?.update(ticker)
    }
  }

  public override onDestroy(): void {
    this.groundStage.destroy({ children: true })
    this.airStage.destroy({ children: true })
    this.noiseStage.destroy({ children: true })
  }

  /**
   * How far a noise at `x, y` carries: one thin dotted ring that opens to
   * `radius` and fades. Repeated noises from the same spot (footsteps,
   * work, an engine) refresh the same ring instead of stacking new ones.
   */
  public noiseWave(x: number, y: number, radius: number, color: number): void {
    for (const wave of this._waves) {
      if (Math.hypot(wave.x - x, wave.y - y) > NOISE_MERGE_DISTANCE) continue
      wave.x = x
      wave.y = y
      wave.graphics.position.set(Math.round(x), Math.round(y))
      if (radius >= wave.radius || wave.elapsedMs > wave.durationMs / 2) {
        wave.radius = Math.max(radius, wave.radius * 0.9)
        wave.color = color
      }
      wave.elapsedMs = Math.min(wave.elapsedMs, NOISE_OPEN_MS)
      return
    }
    const graphics = new Graphics()
    graphics.position.set(Math.round(x), Math.round(y))
    this.noiseStage.addChild(graphics)
    this._waves.push({
      graphics,
      x,
      y,
      radius,
      color,
      elapsedMs: 0,
      durationMs: NOISE_WAVE_MS,
    })
  }

  private _updateWaves(deltaMs: number): void {
    for (let i = this._waves.length - 1; i >= 0; i--) {
      const wave = this._waves[i]
      if (!wave) continue
      wave.elapsedMs += deltaMs
      if (wave.elapsedMs >= wave.durationMs) {
        wave.graphics.destroy()
        this._waves.splice(i, 1)
        continue
      }
      const open = Math.min(1, wave.elapsedMs / NOISE_OPEN_MS)
      const radius = Math.max(2, wave.radius * (1 - (1 - open) ** 3))
      const fade = 1 - wave.elapsedMs / wave.durationMs
      const alpha = 0.55 * fade
      const dashes = Math.max(12, Math.min(72, Math.round(radius / 10)))
      const graphics = wave.graphics.clear()
      const spin = wave.elapsedMs / 4000
      for (let dash = 0; dash < dashes; dash++) {
        const from = ((dash + spin) / dashes) * Math.PI * 2
        const to = from + (Math.PI / dashes) * 0.9
        graphics
          .moveTo(Math.cos(from) * radius, Math.sin(from) * radius)
          .arc(0, 0, radius, from, to)
      }
      graphics.stroke({ color: wave.color, width: 2, alpha })
    }
  }

  /**
   * A short "!" over a zombie that just noticed the troop.
   */
  public alert(x: number, y: number): void {
    const now = this._world.time
    if (now - this._alertsAt > 600) {
      this._alertsAt = now
      this._alerts = 0
    }
    if (++this._alerts > 4) return
    this.floatingText("!", x, y + HEAD_OFFSET * 2, 0xff3b4e)
  }

  /**
   * Leaves the character's body on the floor, in its current dead pose.
   */
  public addCorpse(character: Character): void {
    const texture = character.frameTexture
    if (!texture) return
    const sprite = new Sprite({ texture, anchor: 0.5, cullable: true })
    sprite.position.copyFrom(character.position)
    this._addDecal(sprite)
  }

  public splat(x: number, y: number): void {
    if (!this.isSetup) return
    const frames = this._gore.animations.splat
    const texture = frames?.[Math.floor(Math.random() * frames.length)]
    if (!texture) return
    const sprite = new Sprite({ texture, anchor: 0.5, cullable: true })
    sprite.position.set(x + randomInRange(-6, 6), y + randomInRange(0, 8))
    sprite.angle = Math.floor(Math.random() * 4) * 90
    this._addDecal(sprite)
  }

  public splinters(x: number, y: number): void {
    this.blood(x, y - 10, x, y + 10, SPLINTER_COLORS)
  }

  /**
   * A bullet going through a body: blood bursts out of the back, along
   * the bullet's direction (`dx`, `dy`), and splashes the ground behind.
   */
  public exitWound(x: number, y: number, dx: number, dy: number): void {
    this.blood(x, y, x - dx, y - dy)
    this.blood(x + dx * 6, y + dy * 6, x - dx * 2, y - dy * 2)
    this.splat(x + dx * 18, y + dy * 18)
  }

  public blood(
    x: number,
    y: number,
    fromX: number,
    fromY: number,
    colors: readonly number[] = BLOOD_COLORS,
  ): void {
    const dx = x - fromX
    const dy = y - fromY
    const length = Math.hypot(dx, dy) || 1

    for (let i = 0; i < BLOOD_PARTICLES_PER_HIT; i++) {
      const speed = randomInRange(1.5, 4)
      const spread = randomInRange(-0.8, 0.8)
      const cos = Math.cos(spread)
      const sin = Math.sin(spread)
      const ux = dx / length
      const uy = dy / length
      const sprite = new Sprite(Texture.WHITE)
      const size = Math.random() < 0.3 ? 4 : 2
      sprite.width = size
      sprite.height = size
      sprite.tint = colors[i % colors.length] ?? 0xc0182a
      sprite.position.set(Math.round(x), Math.round(y + HEAD_OFFSET / 2))
      this.airStage.addChild(sprite)
      this._particles.push({
        sprite,
        vx: (ux * cos - uy * sin) * speed,
        vy: (ux * sin + uy * cos) * speed - 1,
        remainingMs: BLOOD_PARTICLE_MS * randomInRange(0.6, 1),
      })
    }
  }

  public headExplosion(x: number, y: number): void {
    this._play("head-explode", x, y + HEAD_OFFSET, 0.35)
    this.blood(x, y, x, y + 10)
    this.blood(x, y, x + 6, y)
    this.blood(x, y, x - 6, y)
    this.splat(x, y)
  }

  public muzzleFlash(x: number, y: number, angle: number): void {
    const radians = (angle * Math.PI) / 180
    const sprite = this._play(
      "muzzle",
      x + Math.cos(radians) * 16,
      y + Math.sin(radians) * 16 - 4,
      0.4,
    )
    if (sprite) sprite.angle = angle
  }

  public floatingText(
    message: string,
    x: number,
    y: number,
    color = 0xb8aec8,
  ): void {
    const text = pixelText({ text: message, scale: 2, anchor: 0.5 })
    text.tint = color
    text.position.set(Math.round(x), Math.round(y - 36))
    this.airStage.addChild(text)
    this._floating.push({ text, remainingMs: FLOATING_TEXT_MS })
  }

  private _play(
    name: string,
    x: number,
    y: number,
    speed: number,
  ): AnimatedSprite | null {
    if (!this.isSetup) return null
    const textures = this._gore.animations[name]
    if (!textures) return null
    const sprite = new AnimatedSprite({
      textures,
      autoUpdate: false,
      animationSpeed: speed,
      loop: false,
      anchor: 0.5,
    })
    sprite.position.set(Math.round(x), Math.round(y))
    sprite.onComplete = () => {
      const index = this._animations.indexOf(sprite)
      if (index !== -1) this._animations.splice(index, 1)
      queueMicrotask(() => sprite.destroy())
    }
    this.airStage.addChild(sprite)
    this._animations.push(sprite)
    sprite.play()
    return sprite
  }

  /**
   * A dark tire mark on the floor, fading after a while.
   */
  public skidMark(x: number, y: number): void {
    const sprite = new Sprite({ texture: Texture.WHITE, anchor: 0.5 })
    sprite.tint = 0x15101c
    sprite.alpha = 0.55
    sprite.width = 4
    sprite.height = 4
    sprite.position.set(Math.round(x), Math.round(y))
    this.groundStage.addChildAt(sprite, 0)
    this._skids.push({ sprite, bornAt: this._world.time })
    if (this._skids.length > SKID_MAX) this._skids.shift()?.sprite.destroy()
  }

  private _addDecal(sprite: Sprite): void {
    this.groundStage.addChild(sprite)
    this._decals.push({ sprite, bornAt: this._world.time })
    if (this._decals.length > CORPSE_MAX) this._removeDecal(0)
  }

  private _removeDecal(index: number): void {
    const [decal] = this._decals.splice(index, 1)
    decal?.sprite.destroy()
  }
}
