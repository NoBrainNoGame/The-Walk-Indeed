import {
  Assets,
  type Container,
  type PointData,
  Sprite,
  type Texture,
} from "pixi.js"

import Entity from "../core/Entity.ts"

export type ToggleOptions = {
  value: boolean
  onTexture: string
  offTexture: string
  position?: PointData
  scale?: number
  onToggle: (value: boolean) => void
}

export default class Toggle extends Entity {
  private _value: boolean
  private _sprite!: Sprite
  private _onTexture!: Texture
  private _offTexture!: Texture

  public constructor(
    private readonly _parent: Container,
    private readonly _options: ToggleOptions,
  ) {
    super()
    this._value = _options.value
  }

  public get value(): boolean {
    return this._value
  }

  public set value(value: boolean) {
    this._value = value
    this._sprite.texture = value ? this._onTexture : this._offTexture
  }

  public override async onSetup(): Promise<void> {
    ;[this._onTexture, this._offTexture] = await Promise.all([
      Assets.load<Texture>(this._options.onTexture),
      Assets.load<Texture>(this._options.offTexture),
    ])

    this._sprite = new Sprite({
      texture: this._value ? this._onTexture : this._offTexture,
      anchor: 0.5,
      eventMode: "static",
      cursor: "pointer",
      position: this._options.position ?? { x: 0, y: 0 },
      scale: this._options.scale ?? 1,
    })

    this._sprite.on("pointertap", () => {
      this.value = !this._value
      this._options.onToggle(this._value)
    })

    this._parent.addChild(this._sprite)
  }

  public override onDestroy(): void {
    this._sprite.destroy()
  }
}
