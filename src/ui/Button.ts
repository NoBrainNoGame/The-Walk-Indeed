import type { BitmapText, Container, TextOptions } from "pixi.js"
import Entity from "../core/Entity.ts"
import { pixelText } from "./pixelFont.ts"

const IDLE_TINT = 0xffffff
const HOVER_TINT = 0xffd23c

export default class Button extends Entity {
  private _text!: BitmapText

  public constructor(
    private readonly _parent: Container,
    private readonly _options: TextOptions & { scale?: number },
    private readonly _onClick: () => void,
  ) {
    super()
  }

  public override async onSetup(): Promise<void> {
    this._text = pixelText(this._options)
    this._text.eventMode = "static"
    this._text.cursor = "pointer"
    this._text.on("pointertap", this._onClick)
    this._text.on("pointerover", () => {
      this._text.tint = HOVER_TINT
    })
    this._text.on("pointerout", () => {
      this._text.tint = IDLE_TINT
    })

    this._parent.addChild(this._text)
  }

  public override onDestroy(): void {
    this._text.destroy()
  }
}
