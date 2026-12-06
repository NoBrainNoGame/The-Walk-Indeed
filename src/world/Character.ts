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
import type Survival from "../scenes/Survival.ts"
import {
  IDLE_FRAME,
  SOUND_RADIUS_PER_VOLUME,
  WALK_ANIMATION_SPEED,
} from "../utils/constants.ts"
import { Direction } from "../utils/enums.ts"
import { angleToDirection, vectorAngle } from "../utils/math.ts"

export type CharacterSprite = "human" | "zombie"

export default abstract class Character extends Entity {
  public readonly container = new Container({ cullable: true })
  public readonly position = new Point()
  public readonly velocity = new Point()
  public direction = Direction.DOWN
  public abstract speed: number

  protected _sprite!: AnimatedSprite
  private _spritesheet!: Spritesheet
  private _currentAction: ActionName = "idle"

  public constructor(
    protected readonly _world: Survival,
    private readonly _spriteName: CharacterSprite,
    initialPosition: PointData,
  ) {
    super()
    this.position.copyFrom(initialPosition)
  }

  public get currentAction(): ActionName {
    return this._currentAction
  }

  public set currentAction(value: ActionName) {
    if (value === this._currentAction) return
    this._currentAction = value
    this.emit("actionChange", value)
  }

  public get soundRadius(): number {
    return actions[this._currentAction].soundVolume * SOUND_RADIUS_PER_VOLUME
  }

  public override async onSetup(): Promise<void> {
    this._spritesheet = await Assets.load<Spritesheet>(
      `/assets/${this._spriteName}.json`,
    )

    this._sprite = new AnimatedSprite({
      textures: this._animation(this.direction),
      autoUpdate: false,
      animationSpeed: WALK_ANIMATION_SPEED,
      anchor: 0.5,
    })
    this._sprite.currentFrame = IDLE_FRAME

    this.container.addChild(this._sprite)
    this.container.position.copyFrom(this.position)
    this.container.zIndex = this.position.y

    this._world.characterStage.addChild(this.container)
  }

  public override onUpdate(ticker: Ticker): void {
    this._sprite.update(ticker)
  }

  public override onDestroy(): void {
    this.container.destroy({ children: true })
  }

  protected move(ticker: Ticker): void {
    const step = this.speed * ticker.deltaTime

    this.position.x += this.velocity.x * step
    this.position.y += this.velocity.y * step

    if (this.velocity.x === 0 && this.velocity.y === 0) {
      this._idle()
    } else {
      this._face(angleToDirection(vectorAngle(this.velocity)))
      this._walk()
    }

    this.container.position.copyFrom(this.position)
    this.container.zIndex = this.position.y
  }

  private _animation(direction: Direction) {
    const animation = this._spritesheet.animations[`walk-${direction}`]
    if (!animation) throw new Error(`Missing walk-${direction} animation`)
    return animation
  }

  private _face(direction: Direction): void {
    if (direction === this.direction) return
    this.direction = direction
    this._sprite.textures = this._animation(direction)
  }

  private _walk(): void {
    if (!this._sprite.playing) this._sprite.play()
    this.currentAction = "walk"
  }

  private _idle(): void {
    if (this.currentAction === "idle") return
    this._sprite.gotoAndStop(IDLE_FRAME)
    this.currentAction = "idle"
  }
}
