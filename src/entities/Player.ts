import { Graphics, Point, Ticker } from "pixi.js"
import { OutlineFilter } from "pixi-filters"
import { App } from "../core/app"
import Character, { CharacterOptions } from "./Character"
import Scene from "../utils/Scene.ts"

export type PlayerOptions = CharacterOptions & {
  initialPosition: Point
}

export default class Player extends Character {
  private _selected = false
  private _soundVisualizer!: Graphics

  public override speed = 2

  public constructor(spritePath: `/${string}.json`, options: PlayerOptions) {
    super(spritePath, {
      ...options,
      onSpriteInit: (sprite) => {
        sprite.eventMode = "static"
        sprite.cursor = "pointer"

        sprite.on("pointertap", () => {
          this.selected = true
        })

        options.onSpriteInit?.call(this, sprite)
      },
    })
  }

  public get selected(): boolean {
    return this._selected
  }

  public set selected(value: boolean) {
    this._selected = value
  }

  public override get options(): PlayerOptions {
    return this._options as PlayerOptions
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this._container.label = "player"

    this._soundVisualizer = new Graphics()

    Scene.getScene("survival").floorEffectsStage.addChild(this._soundVisualizer)

    this.on("actionChange", () => {
      this._soundVisualizer
        .clear()
        .circle(24, 24, this.soundRadius)
        .fill({ color: 0xff0000, alpha: 0.1 })

      this._actionBubble.sprite.visible = true
      // this._currentAction !== "idle" && this._currentAction !== "walk"
    })

    this.position.copyFrom(this.options.initialPosition)
  }

  public override onUpdate(ticker: Ticker): void {
    super.onUpdate(ticker)

    if (this._selected) {
      const appEntity = this.getFirstParent(App, true)
      this.velocity = appEntity.moveInput.clone()
      this.updateMovement()

      this._animatedSprite.filters = [
        new OutlineFilter({
          thickness: 2,
          color: 0xff0000,
        }),
      ]
    } else {
      this._animatedSprite.filters = []
    }

    this._container!.position.copyFrom(this.position)
  }

  public override onDestroy(): void {
    super.onDestroy()

    this._soundVisualizer.destroy()
  }

  public override updateMovement() {
    super.updateMovement()

    this._soundVisualizer.position.copyFrom(this.position)
  }
}
