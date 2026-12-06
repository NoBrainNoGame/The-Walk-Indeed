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
  HIT_FLASH_MS,
  IDLE_FRAME,
  SOUND_RADIUS_PER_VOLUME,
  WALK_ANIMATION_SPEED,
} from "../utils/constants.ts"
import { Direction } from "../utils/enums.ts"
import { angleToDirection, vectorAngle } from "../utils/math.ts"
import { moveWithCollisions } from "./collision.ts"

const HIT_TINT = 0xff4444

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
  private _spritesheet!: Spritesheet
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
      textures: this._animation(this.direction),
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
    const step = this.speed * ticker.deltaTime
    const moving = this.velocity.x !== 0 || this.velocity.y !== 0

    const blocked =
      moving &&
      moveWithCollisions(
        this.position,
        this.velocity.x * step,
        this.velocity.y * step,
        this._world.terrain.isSolidAt,
      )

    if (moving) {
      this.facingAngle = vectorAngle(this.velocity)
      this._face(angleToDirection(this.facingAngle))
      if (!this._sprite.playing) this._sprite.play()
    } else if (this._sprite.playing) {
      this._sprite.gotoAndStop(IDLE_FRAME)
    }

    if (this._actionRemainingMs <= 0) this._setAction(moving ? "walk" : "idle")

    this._syncContainer()

    return blocked
  }

  /**
   * Shows the character lying on the ground (fainted or dead).
   */
  protected lieDown(): void {
    this.velocity.set(0, 0)
    this._sprite.gotoAndStop(IDLE_FRAME)
    this._sprite.rotation = Math.PI / 2
    this._actionRemainingMs = 0
    this._setAction("idle")
    this._syncContainer()
  }

  private _syncContainer(): void {
    if (!this.seen) return
    this.container.position.copyFrom(this.position)
    this.container.zIndex = this.position.y
  }

  private _setAction(action: ActionName): void {
    if (action === this._currentAction) return
    this._currentAction = action
    this.emit("actionChange", action)
  }

  private _animation(direction: Direction) {
    const animation = this._spritesheet.animations[`walk-${direction}`]
    if (!animation) throw new Error(`Missing walk-${direction} animation`)
    return animation
  }

  private _face(direction: Direction): void {
    if (direction === this.direction) return
    this.direction = direction
    if (this._sprite) this._sprite.textures = this._animation(direction)
  }
}
