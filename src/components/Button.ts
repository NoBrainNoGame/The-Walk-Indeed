import { Container, Text, TextOptions } from "pixi.js"
import Entity from "../entities/Entity.ts"

export default class Button extends Entity {
  // private _bg: NineSliceSprite
  private _text!: Text

  public constructor(
    private _container: Container,
    private _options: TextOptions,
    private _onClick: (this: Button) => unknown,
  ) {
    super()
  }

  public async onSetup() {
    this._text = new Text(this._options)

    this._text.eventMode = "static"
    this._text.cursor = "pointer"

    this._container.addChild(this._text)

    this._text.on("pointertap", this._onClick.bind(this))
    this._text.on("pointerover", () => this._text.scale.set(1.1))
    this._text.on("pointerout", () => this._text.scale.set(1))
  }

  public onUpdate(): void {}

  public onDestroy(): void {
    this._text.removeAllListeners()
    this._text.destroy()
  }
}
