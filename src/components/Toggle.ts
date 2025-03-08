import { Container, PointData, Sprite as PixiSprite } from "pixi.js"
import Sprite from "./Sprite.ts"
import Entity from "../entities/Entity.ts"

export default class Toggle extends Entity {
  private _onSprite!: Sprite
  private _offSprite!: Sprite

  public constructor(
    private _container: Container,
    private _initialValue: boolean,
    private _onTexture: `/${string}.png`,
    private _offTexture: `/${string}.png`,
    private _onToggle: (this: Toggle, value: boolean) => unknown,
    private _options?: {
      position?: PointData
      onSpriteInit?: (this: Toggle, sprite: PixiSprite) => unknown
      offSpriteInit?: (this: Toggle, sprite: PixiSprite) => unknown
    },
  ) {
    super()
  }

  public async onSetup() {
    this._onSprite = new Sprite(this._container, this._onTexture, (sprite) => {
      sprite.eventMode = "static"
      sprite.cursor = "pointer"
      sprite.visible = this._initialValue
      sprite.anchor.set(0.5)

      if (this._options?.position) {
        sprite.position.copyFrom(this._options.position)
      }

      this._options?.onSpriteInit?.call(this, sprite)

      sprite.on("pointertap", () => {
        this._onToggle(false)
        sprite.visible = false
        if (this._offSprite.sprite) this._offSprite.sprite.visible = true
      })
    })

    this._offSprite = new Sprite(
      this._container,
      this._offTexture,
      (sprite) => {
        sprite.eventMode = "static"
        sprite.cursor = "pointer"
        sprite.visible = !this._initialValue
        sprite.anchor.set(0.5)

        if (this._options?.position) {
          sprite.position.copyFrom(this._options.position)
        }

        this._options?.offSpriteInit?.call(this, sprite)

        sprite.on("pointertap", () => {
          this._onToggle(true)
          sprite.visible = false
          if (this._onSprite.sprite) this._onSprite.sprite.visible = true
        })
      },
    )

    if (this._options?.position) {
      this._onSprite.globalPosition.copyFrom(this._options.position)
      this._offSprite.globalPosition.copyFrom(this._options.position)
    }

    this.addChild(this._onSprite, this._offSprite)
  }

  public onUpdate(): void {}

  public onDestroy(): void {}
}
