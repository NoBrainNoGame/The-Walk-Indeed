import {
  AnimatedSprite,
  Assets,
  Container,
  Point,
  type PointData,
  type Spritesheet,
  type Ticker,
} from "pixi.js"
import Entity from "../core/Entity.ts"
import { type ActionName, actions } from "../data/actions.ts"
import { type SpriteName, spritesheetUrl } from "../data/sprites.ts"
import type Survival from "../scenes/Survival.ts"
import {
  ACTION_DURATION_MS,
  CHARACTER_COLLISION_OFFSET_Y,
  HIT_FLASH_MS,
  IDLE_FRAME,
  SOUND_RADIUS_PER_VOLUME,
  TILE_SIZE,
  WALK_ANIMATION_SPEED,
  WINDOW_CLIMB_SPEED,
} from "../utils/constants.ts"
import { Direction } from "../utils/enums.ts"
import { angleToDirection, vectorAngle } from "../utils/math.ts"
import { moveWithCollisions } from "./collision.ts"
import { Ground } from "./generation.ts"
import { LEVEL_OFFSET, levelOf } from "./levels.ts"

const HIT_TINT = 0xff4444

export type Gait = "walk" | "walk-noarm" | "walk-noleg" | "crawl"
export type Pose = "lying" | "agony" | "dead" | "dead-headless"

const POSE_SPEED: Record<Pose, number> = {
  lying: 0,
  agony: 0.06,
  dead: 0,
  "dead-headless": 0,
}

export default abstract class Character extends Entity {
  public readonly container = new Container({ cullable: true })
  public readonly position = new Point()
  public readonly velocity = new Point()
  public direction = Direction.DOWN

  /**
   * Angle in degrees the character is facing, used to aim attacks.
   */
  public facingAngle = 90

  public abstract speed: number
  public abstract maxHealth: number
  public abstract health: number

  /**
   * In a survivor's line of sight; out of sight, the character stays drawn at
   * its last seen place while `memoryMs` runs out.
   */
  public seen = true
  public memoryMs = 0

  protected _sprite!: AnimatedSprite
  protected _spritesheet!: Spritesheet
  private _gait: Gait = "walk"
  private _pose: Pose | null = null
  private _onStairs = false
  private _currentAction: ActionName = "idle"
  private _actionRemainingMs = 0
  private _flashRemainingMs = 0

  public constructor(
    protected readonly _world: Survival,
    public readonly spriteName: SpriteName,
    initialPosition: PointData,
  ) {
    super()
    this.position.copyFrom(initialPosition)
  }

  public get currentAction(): ActionName {
    return this._currentAction
  }

  public get gait(): Gait {
    return this._gait
  }

  public get pose(): Pose | null {
    return this._pose
  }

  /**
   * Texture of the character's current look, used to leave a corpse behind.
   */
  public get frameTexture() {
    return this._sprite?.texture ?? null
  }

  public get spritesheet(): Spritesheet | null {
    return this._spritesheet ?? null
  }

  public get soundRadius(): number {
    return actions[this._currentAction].soundVolume * SOUND_RADIUS_PER_VOLUME
  }

  /**
   * Tint applied when the character is not flashing.
   */
  protected get _baseTint(): number {
    return 0xffffff
  }

  public override async onSetup(): Promise<void> {
    this._spritesheet = await Assets.load<Spritesheet>(
      spritesheetUrl(this.spriteName),
    )

    this._sprite = new AnimatedSprite({
      textures: this._textures(),
      autoUpdate: false,
      animationSpeed: WALK_ANIMATION_SPEED,
      anchor: 0.5,
    })
    this._sprite.currentFrame = IDLE_FRAME
    this._sprite.tint = this._baseTint

    this.container.addChild(this._sprite)
    this._syncContainer()

    this._world.characterStage.addChild(this.container)
  }

  public override onUpdate(ticker: Ticker): void {
    this._sprite.update(ticker)

    if (this._actionRemainingMs > 0) this._actionRemainingMs -= ticker.deltaMS

    if (this._flashRemainingMs > 0) {
      this._flashRemainingMs -= ticker.deltaMS
      if (this._flashRemainingMs <= 0) this.refreshTint()
    }
  }

  public override onDestroy(): void {
    this.container.destroy({ children: true })
  }

  /**
   * Performs a noisy action for a short time; it overrides walk/idle.
   */
  public perform(action: ActionName, durationMs = ACTION_DURATION_MS): void {
    this._actionRemainingMs = durationMs
    this._setAction(action)
  }

  public flash(): void {
    this._flashRemainingMs = HIT_FLASH_MS
    if (this._sprite) this._sprite.tint = HIT_TINT
  }

  public refreshTint(): void {
    if (this._sprite && this._flashRemainingMs <= 0)
      this._sprite.tint = this._baseTint
  }

  public lookAt(target: PointData): void {
    this.facingAngle = vectorAngle({
      x: target.x - this.position.x,
      y: target.y - this.position.y,
    })
    this._face(angleToDirection(this.facingAngle))
  }

  public faceAngle(angle: number): void {
    this.facingAngle = ((angle % 360) + 360) % 360
    this._face(angleToDirection(this.facingAngle))
  }

  /**
   * Moves along `velocity`, sliding along the terrain's obstacles.
   * Returns true when an obstacle blocked part of the move.
   */
  protected move(ticker: Ticker): boolean {
    const climbing = this._onBrokenWindow()
    const step =
      this.speed * ticker.deltaTime * (climbing ? WINDOW_CLIMB_SPEED : 1)
    const moving = this.velocity.x !== 0 || this.velocity.y !== 0

    const blocked =
      moving &&
      moveWithCollisions(
        this.position,
        this.velocity.x * step,
        this.velocity.y * step,
        this._solidTest(climbing),
      )

    if (moving) this._takeStairs()

    if (moving && this._pose === null) {
      this.facingAngle = vectorAngle(this.velocity)
      this._face(angleToDirection(this.facingAngle))
      if (!this._sprite.playing) this._sprite.play()
    } else if (this._sprite.playing && this._pose === null) {
      this._sprite.gotoAndStop(IDLE_FRAME)
    }

    if (this._actionRemainingMs <= 0) this._setAction(moving ? "walk" : "idle")

    this._syncContainer()

    return blocked
  }

  /**
   * Can climb through a broken window: only on both legs.
   */
  public get canClimb(): boolean {
    return this._gait === "walk" || this._gait === "walk-noarm"
  }

  private _onBrokenWindow(): boolean {
    return (
      this._world.terrain.groundTile(
        Math.floor(this.position.x / TILE_SIZE),
        Math.floor(
          (this.position.y + CHARACTER_COLLISION_OFFSET_Y) / TILE_SIZE,
        ),
      ) === Ground.BrokenWindow
    )
  }

  private _solidTest(climbing: boolean) {
    const terrain = this._world.terrain
    return climbing || this.canClimb
      ? terrain.isSolidAt
      : terrain.isSolidAtGrounded
  }

  /**
   * Stepping onto stairs leads to the same spot on the other floor.
   */
  private _takeStairs(): void {
    const onStairs =
      this._world.terrain.groundTile(
        Math.floor(this.position.x / TILE_SIZE),
        Math.floor(
          (this.position.y + CHARACTER_COLLISION_OFFSET_Y) / TILE_SIZE,
        ),
      ) === Ground.Stairs
    if (onStairs && !this._onStairs) {
      this.position.x +=
        levelOf(this.position.x) > 0 ? -LEVEL_OFFSET : LEVEL_OFFSET
    }
    this._onStairs = onStairs
  }

  /**
   * On their feet (or crawling): takes room that others cannot enter.
   */
  public get isStanding(): boolean {
    return this._pose === null && !this.isDestroyed
  }

  /**
   * Pushes the character by `dx, dy` (not through obstacles), used to keep
   * characters from overlapping.
   */
  public nudge(dx: number, dy: number): void {
    moveWithCollisions(
      this.position,
      dx,
      dy,
      this._solidTest(this._onBrokenWindow()),
    )
    this._syncContainer()
  }

  /**
   * Walking style: missing limbs or crawling on the ground.
   */
  public setGait(gait: Gait): void {
    if (gait === this._gait) return
    this._gait = gait
    this._refreshTextures()
  }

  /**
   * Shows the character on the ground (`null` to stand up again).
   */
  public setPose(pose: Pose | null): void {
    if (pose === this._pose) return
    this._pose = pose
    if (pose) {
      this.velocity.set(0, 0)
      this._actionRemainingMs = 0
      this._setAction("idle")
    }
    this._refreshTextures()
    this._syncContainer()
  }

  protected _syncContainer(): void {
    if (!this.seen) return
    this.container.position.copyFrom(this.position)
    this.container.zIndex = this.position.y
  }

  private _setAction(action: ActionName): void {
    if (action === this._currentAction) return
    this._currentAction = action
    this.emit("actionChange", action)
  }

  private _textures() {
    const name = this._pose ?? `${this._gait}-${this.direction}`
    const animation = this._spritesheet.animations[name]
    if (!animation) throw new Error(`Missing ${name} animation`)
    return animation
  }

  private _refreshTextures(): void {
    if (!this._sprite) return
    this._sprite.textures = this._textures()
    if (this._pose) {
      const speed = POSE_SPEED[this._pose]
      this._sprite.animationSpeed = speed
      if (speed > 0) this._sprite.play()
      else this._sprite.gotoAndStop(0)
    } else {
      this._sprite.animationSpeed = WALK_ANIMATION_SPEED
      this._sprite.gotoAndStop(IDLE_FRAME)
    }
  }

  private _face(direction: Direction): void {
    if (direction === this.direction) return
    this.direction = direction
    if (this._sprite && this._pose === null) {
      const playing = this._sprite.playing
      this._sprite.textures = this._textures()
      if (playing) this._sprite.play()
    }
  }
}
