import {
  type BitmapText,
  Container,
  type FederatedPointerEvent,
  Graphics,
  type Ticker,
} from "pixi.js"
import { sfx } from "../audio/sfx.ts"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import type Survival from "../scenes/Survival.ts"
import { GameAction } from "../utils/enums.ts"
import { palette } from "./palette.ts"
import { PIXEL_FONT_SIZE, pixelText } from "./pixelFont.ts"

const SCALE = 2
const LINE = PIXEL_FONT_SIZE * SCALE + 6
const WIDTH = 560
const PADDING = 18
const MAX_OPTIONS = 8

export type DelegationOption = {
  text: string
  color: number
  choose: () => void
}

/**
 * Asked when the incarnated survivor cannot do an action that others can
 * (the world waits): give the order to one of them, track what is missing
 * as a quest, or forget it.
 */
export default class Delegation extends Entity {
  private readonly _container = new Container({
    label: "delegation",
    visible: false,
  })
  private readonly _frame = new Graphics()
  private readonly _title = this._text(palette.title)
  private readonly _reason = this._text(palette.muted)
  private readonly _rows: BitmapText[] = []
  private _options: DelegationOption[] = []
  private _cursor = 0
  private _fresh = false
  private _onClose: (() => void) | null = null

  public constructor(private readonly _scene: Survival) {
    super()
  }

  public get isOpen(): boolean {
    return this._container.visible
  }

  public override async onSetup(): Promise<void> {
    this._container.eventMode = "static"
    this._frame.eventMode = "static"
    this._frame.on("pointertap", (event: FederatedPointerEvent) =>
      event.stopPropagation(),
    )
    this._container.addChild(this._frame, this._title, this._reason)
    for (let i = 0; i < MAX_OPTIONS; i++) {
      const row = this._text(palette.idle)
      row.eventMode = "static"
      row.cursor = "pointer"
      row.on("pointerover", () => {
        if (this._cursor !== i) sfx.hover()
        this._cursor = i
        this._refresh()
      })
      row.on("pointertap", (event: FederatedPointerEvent) => {
        event.stopPropagation()
        this._cursor = i
        this._choose()
      })
      this._rows.push(row)
      this._container.addChild(row)
    }
    this._scene.container.addChild(this._container)
  }

  public open(
    title: string,
    reason: string,
    options: DelegationOption[],
    onClose: () => void,
  ): void {
    this._title.text = title.toUpperCase()
    this._reason.text = reason.toUpperCase()
    this._options = options.slice(0, MAX_OPTIONS)
    this._cursor = 0
    this._fresh = true
    this._onClose = onClose
    this._container.visible = true
    sfx.open()
    this._refresh()
  }

  public close(): void {
    if (!this._container.visible) return
    sfx.close()
    this._container.visible = false
    const onClose = this._onClose
    this._onClose = null
    onClose?.()
  }

  public override onUpdate(_ticker: Ticker): void {
    if (!this.isOpen) return
    if (this._fresh) {
      this._fresh = false
      return
    }
    const count = this._options.length
    if (
      input.isActionJustPressed(GameAction.Cancel) ||
      input.isActionJustPressed(GameAction.Menu)
    ) {
      this.close()
      return
    }
    if (input.isActionJustPressed(GameAction.MoveUp)) {
      this._cursor = (this._cursor - 1 + count) % count
      sfx.hover()
    } else if (input.isActionJustPressed(GameAction.MoveDown)) {
      this._cursor = (this._cursor + 1) % count
      sfx.hover()
    } else if (
      input.isActionJustPressed(GameAction.Select) ||
      input.isActionJustPressed(GameAction.Action)
    ) {
      this._choose()
      return
    }
    this._refresh()
  }

  public override onDestroy(): void {
    this._container.destroy({ children: true })
  }

  private _choose(): void {
    const option = this._options[this._cursor]
    if (!option) return
    sfx.click()
    this.close()
    option.choose()
  }

  private _refresh(): void {
    const { width, height } = pixi.screen
    const x = PADDING
    let y = PADDING
    this._title.position.set(x, y)
    y += LINE
    this._reason.position.set(x, y)
    y += LINE + 6
    this._rows.forEach((row, index) => {
      const option = this._options[index]
      row.visible = option !== undefined
      if (!option) return
      const active = index === this._cursor
      row.text = `${active ? ">" : " "} ${option.text.toUpperCase()}`
      row.tint = active ? palette.active : option.color
      row.position.set(x, y)
      y += LINE
    })
    const panelWidth = Math.max(
      WIDTH,
      this._title.width + PADDING * 2,
      this._reason.width + PADDING * 2,
      ...this._rows.map((row) => (row.visible ? row.width + PADDING * 2 : 0)),
    )
    const panelHeight = y + PADDING
    this._frame
      .clear()
      .rect(4, 4, panelWidth, panelHeight)
      .fill({ color: palette.outline, alpha: 0.6 })
      .rect(0, 0, panelWidth, panelHeight)
      .fill({ color: palette.panel, alpha: 0.95 })
      .rect(0, 0, panelWidth, panelHeight)
      .stroke({ color: palette.title, width: 2, alignment: 1 })
      .rect(4, 4, panelWidth - 8, panelHeight - 8)
      .stroke({ color: palette.plum, width: 2, alignment: 1 })
    this._container.position.set(
      Math.round((width - panelWidth) / 2),
      Math.round((height - panelHeight) / 2),
    )
  }

  private _text(tint: number): BitmapText {
    const text = pixelText({ text: "", scale: SCALE })
    text.tint = tint
    return text
  }
}
