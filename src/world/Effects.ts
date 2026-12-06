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
  radius: number
  color: number
  elapsedMs: number
  durationMs: number
}

const WAVE_RINGS = 3
const WAVE_RING_DELAY = 0.16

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
   * A ring spreading from `x, y` to `radius`, fading out.
   */
  public noiseWave(x: number, y: number, radius: number, color: number): void {
    const graphics = new Graphics()
    graphics.position.set(Math.round(x), Math.round(y))
    this.noiseStage.addChild(graphics)
    const durationMs =
      NOISE_WAVE_MS * Math.min(3, Math.max(1, Math.sqrt(radius / 360)))
    this._waves.push({ graphics, radius, color, elapsedMs: 0, durationMs })
  }

  private _updateWaves(deltaMs: number): void {
    for (let i = this._waves.length - 1; i >= 0; i--) {
      const wave = this._waves[i]
      if (!wave) continue
      wave.elapsedMs += deltaMs
      const t = wave.elapsedMs / wave.durationMs
      const last = 1 + WAVE_RING_DELAY * (WAVE_RINGS - 1)
      if (t >= last) {
        wave.graphics.destroy()
        this._waves.splice(i, 1)
        continue
      }
      const graphics = wave.graphics.clear()
      for (let ring = 0; ring < WAVE_RINGS; ring++) {
        const local = t - ring * WAVE_RING_DELAY
        if (local <= 0 || local >= 1) continue
        const eased = 1 - (1 - local) ** 2
        const radius = Math.max(2, Math.round(wave.radius * eased))
        const alpha = (1 - local) * (ring === 0 ? 0.85 : 0.5)
        graphics
          .circle(0, 0, radius)
          .stroke({ color: wave.color, width: ring === 0 ? 4 : 2, alpha })
        if (ring === 0) {
          graphics
            .circle(0, 0, radius)
            .fill({ color: wave.color, alpha: alpha * 0.1 })
        }
      }
    }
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
