import { type Container, Text, type TextOptions } from "pixi.js"
import Entity from "../core/Entity.ts"

export default class Button extends Entity {
  private _text!: Text

  public constructor(
    private readonly _parent: Container,
    private readonly _options: TextOptions,
    private readonly _onClick: () => void,
  ) {
    super()
  }

  public override async onSetup(): Promise<void> {
    this._text = new Text(this._options)
    this._text.eventMode = "static"
    this._text.cursor = "pointer"
    this._text.on("pointertap", this._onClick)
    this._text.on("pointerover", () => this._text.scale.set(1.1))
    this._text.on("pointerout", () => this._text.scale.set(1))

    this._parent.addChild(this._text)
  }

  public override onDestroy(): void {
    this._text.destroy()
  }
}
