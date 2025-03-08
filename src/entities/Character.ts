import {
  AnimatedSprite,
  Assets,
  Text,
  Point,
  Spritesheet,
  type Ticker,
  TextStyle,
} from "pixi.js"
import { Direction, DirectionAngle } from "../utils/enums"
import { angleBetween, angleToDirection } from "../utils/math"
import Scene from "../utils/Scene.ts"
import { ActionName, actions } from "../lists/actions.ts"
import Sprite from "../components/Sprite.ts"
import ContainerEntity from "./ContainerEntity.ts"

export type CharacterOptions = {
  onSpriteInit?: (this: Character, sprite: AnimatedSprite) => void
}

export default abstract class Character extends ContainerEntity {
  protected _spriteSheet!: Spritesheet
  protected _animatedSprite!: AnimatedSprite
  protected _actionBubble!: Sprite
  protected _actionBubbleText!: Text
  protected _currentAction: ActionName = "idle"

  public speed = 1
  public direction = Direction.DOWN
  public position = new Point()
  public velocity = new Point()

  public constructor(
    public readonly spritePath: `/${string}.json`,
    protected _options: CharacterOptions,
  ) {
    super()
  }

  public get currentAction(): ActionName {
    return this._currentAction
  }

  public set currentAction(value: ActionName) {
    this._currentAction = value

    if (this.isOnViewport) this._actionBubbleText.text = value

    this.emit("actionChange", value)
  }

  public get soundVolume(): number {
    const action = actions[this._currentAction]

    return action.soundVolume
  }

  public get soundRadius(): number {
    return this.soundVolume * 48 * 5
  }

  public get options(): CharacterOptions {
    return this._options
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    // Chargement des assets
    this._spriteSheet = await Assets.load(`/assets${this.spritePath}`)

    // Création de l'indicateur d'action
    this._actionBubbleText = new Text({
      x: 8,
      y: 9,
      width: 300, //37,
      height: 12,
      style: new TextStyle({
        fill: 0x000000,
      }),
    })

    this._actionBubble = new Sprite(
      this._container,
      "/action-bubble.png",
      (sprite) => {
        sprite.visible = false
        sprite.anchor.set(0)
        sprite.position.set(35, -20)
        sprite.addChild(this._actionBubbleText)
      },
    )

    this.addChild(this._actionBubble)

    // Then
    this.lookAt(DirectionAngle.DOWN)
  }

  public onUpdate(ticker: Ticker): void {
    this._animatedSprite.update(ticker)
    this._container.zIndex = this.position.y
  }

  public onDestroy(): void {
    this._actionBubbleText.destroy()
    this._animatedSprite.destroy()
    this._spriteSheet.destroy(true)
    this._container.destroy(true)
  }

  public async onEnterViewport(): Promise<void> {
    console.log("enter")
    Scene.getScene("survival").characterStage.addChild(this._container)
  }

  public onExitViewport(): void {
    console.log("exit")
    Scene.getScene("survival").characterStage.removeChild(this._container)
  }

  public updateMovement() {
    this.position.x += this.velocity.x * this.speed
    this.position.y += this.velocity.y * this.speed

    if (this.velocity.y === 0 && this.velocity.x === 0) {
      this.idling()
    } else {
      this.lookAt(angleBetween(new Point(), this.velocity))
      this.walk()
    }

    this._container.position.copyFrom(this.position)

    Scene.getScene("survival").characterStage.toGlobal(
      this.position,
      this.globalPosition,
    )
  }

  public walk() {
    if (!this._animatedSprite) throw new Error("animatedSprite not loaded")

    this._animatedSprite.animationSpeed = 8 / 60
    this._animatedSprite.loop = true
    this._animatedSprite.play()

    this.currentAction = "walk"
  }

  public idling() {
    if (!this._animatedSprite) throw new Error("animatedSprite not loaded")

    this._animatedSprite.stop()
    this._animatedSprite.currentFrame = 1

    this.currentAction = "idle"
  }

  public lookAt(angle: number) {
    const direction = angleToDirection(angle)

    if (direction === this.direction && this._animatedSprite) return

    this.direction = direction

    if (this._animatedSprite) {
      this._animatedSprite.destroy()
    }

    this._animatedSprite = new AnimatedSprite(
      this._spriteSheet.animations[`walk-${direction}`],
      false,
    )

    this.idling()

    this._options.onSpriteInit?.call(this, this._animatedSprite)

    this._container.addChild(this._animatedSprite)
  }
}
