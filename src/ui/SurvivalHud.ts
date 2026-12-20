import {
  Assets,
  type BitmapText,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  type Spritesheet,
  Texture,
  type Ticker,
} from "pixi.js"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import { backgrounds } from "../data/backgrounds.ts"
import { type ItemName, items } from "../data/items.ts"
import { knowledges } from "../data/knowledges.ts"
import { orderKinds } from "../data/orders.ts"
import { structureCatalog, structureNames } from "../data/structures.ts"
import { weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import {
  HUNGRY_THRESHOLD,
  INTERACT_RANGE,
  LESSON_DURATION_MS,
  TOAST_DURATION_MS,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { memberColor } from "../world/PlanMarkers.ts"
import type Survivor from "../world/Survivor.ts"
import Button from "./Button.ts"
import { palette } from "./palette.ts"
import { PIXEL_FONT_SIZE, pixelText } from "./pixelFont.ts"

const SCALE = 2
const LINE = PIXEL_FONT_SIZE * SCALE + 4
const MARGIN = 12
const CARD_WIDTH = 380
const CARD_HEIGHT = 132
const BAR_WIDTH = 200
const BAR_HEIGHT = 10
const TROOP_WIDTH = 300
const TROOP_ROW = 40

/**
 * Right edge and bottom of the troop list, for what is laid out below it.
 */
export function troopListBottom(members: number): number {
  return MARGIN + 44 + members * (TROOP_ROW + 4)
}

export const HUD_MARGIN = MARGIN
const CELL = 40
const INVENTORY_COLUMNS = 6
const MAX_TOASTS = 5
const FOOD_COLOR = 0xd89a3a

const CONTROLS: [string, string][] = [
  ["ZQSD", "move"],
  ["E", "attack"],
  ["R", "weapon"],
  ["F", "search"],
  ["A", "eat"],
  ["C", "care"],
  ["W X", "switch"],
  ["V", "auto"],
  ["B", "build"],
  ["M", "map"],
  ["TAB", "plan"],
]

type Toast = { container: Container; remainingMs: number }

/**
 * Title-screen styled HUD: framed plum panels with red accents, the
 * incarnated survivor's card (portrait, health, food, weapon), troop cards,
 * an inventory grid, key caps, toasts and scanlines.
 */
export default class SurvivalHud extends Entity {
  private readonly _container = new Container({ label: "hud" })
  private readonly _frames = new Graphics()
  private readonly _bars = new Graphics()
  private readonly _portrait = new Sprite()
  private readonly _name = this._text(0, 0)
  private readonly _nameShadow = this._text(0, 0)
  private readonly _background = this._text(0, 0)
  private readonly _healthValue = this._text(0, 0)
  private readonly _foodValue = this._text(0, 0)
  private readonly _weapon = this._text(0, 0)
  private readonly _status = this._text(0, 0)
  private readonly _statTexts = [0, 1, 2, 3].map(() => this._text(0, 0))
  private readonly _statsFrame = new Graphics()
  private readonly _troop = new Container({ label: "troop" })
  private readonly _inventory = new Container({ label: "inventory" })
  private readonly _hint = this._text(0, 0, 0.5)
  private readonly _hintFrame = new Graphics()
  private readonly _controls = new Container({ label: "controls" })
  private readonly _buildBar = new Container({ label: "build bar" })
  private _buildKey = ""
  private readonly _toastLayer = new Container({ label: "toasts" })
  private readonly _toasts: Toast[] = []
  private readonly _scanlines = new Graphics({ label: "scanlines" })
  private readonly _gameOver = new Container({
    label: "game over",
    visible: false,
  })
  private readonly _iconSprites: Record<string, Sprite> = {}
  private _icons!: Spritesheet
  private _barsKey = ""
  private _inventoryKey = ""
  private _troopKey = ""
  private _layoutKey = ""
  private _blinkMs = 0

  public constructor(private readonly _scene: Survival) {
    super()
  }

  public override async onSetup(): Promise<void> {
    this._icons = await Assets.load<Spritesheet>("/assets/ui/icons.json")

    this._nameShadow.tint = palette.titleShadow
    this._name.tint = palette.title
    this._background.tint = palette.muted
    for (const text of this._statTexts) text.tint = palette.idle
    const seed = this._statTexts[3]
    if (seed) seed.tint = palette.muted
    this._hint.tint = palette.active
    this._status.tint = palette.title
    this._portrait.scale.set(2)

    this._container.addChild(
      this._frames,
      this._bars,
      this._portrait,
      this._nameShadow,
      this._name,
      this._background,
      this._healthValue,
      this._foodValue,
      this._weapon,
      this._status,
      this._statsFrame,
      ...this._statTexts,
      this._troop,
      this._inventory,
      this._hintFrame,
      this._hint,
      this._controls,
      this._buildBar,
      this._toastLayer,
      this._scanlines,
      this._gameOver,
    )
    for (const name of ["heart", "food", "clock", "skull", "zombie"]) {
      this._iconSprites[name] = this._iconSprite(name)
    }
    this._buildControls()
    this._scene.container.addChild(this._container)
  }

  public override onUpdate(ticker: Ticker): void {
    const { width, height } = pixi.screen
    const scene = this._scene
    const survivor = scene.selectedSurvivor

    this._layout(width, height)
    this._blinkMs = (this._blinkMs + ticker.deltaMS) % 1000

    this._showStats(width)

    this._showTroop(width)
    this._showSurvivor(survivor, width, height)
    this._updateToasts(ticker.deltaMS, height)
    this._showBuildBar(width, height)

    if (
      this._gameOver.visible &&
      (input.isActionJustPressed(GameAction.Select) ||
        input.isActionJustPressed(GameAction.Action))
    ) {
      scene.backToTitle()
    }
  }

  public override onDestroy(): void {
    this._container.destroy({ children: true })
  }

  public toast(message: string): void {
    const container = new Container()
    const text = pixelText({ text: `> ${message}`, scale: SCALE })
    text.tint = palette.idle
    text.position.set(8, 3)
    const frame = new Graphics()
      .rect(0, 0, text.width + 16, LINE + 4)
      .fill({ color: palette.panel, alpha: 0.85 })
      .rect(0, 0, 3, LINE + 4)
      .fill(palette.title)
    container.addChild(frame, text)
    container.x = MARGIN
    this._toasts.push({ container, remainingMs: TOAST_DURATION_MS })
    this._toastLayer.addChild(container)

    while (this._toasts.length > MAX_TOASTS) {
      this._toasts.shift()?.container.destroy({ children: true })
    }
  }

  public showGameOver(): void {
    const { width, height } = pixi.screen
    const scene = this._scene

    this._gameOver.removeChildren()
    this._gameOver.addChild(
      new Graphics()
        .rect(0, 0, width, height)
        .fill({ color: palette.outline, alpha: 0.8 }),
      pixelText({
        text: "GAME OVER",
        anchor: 0.5,
        position: { x: width / 2 + 6, y: height / 2 - 74 },
        scale: 8,
        tint: palette.titleShadow,
      }),
      pixelText({
        text: "GAME OVER",
        anchor: 0.5,
        position: { x: width / 2, y: height / 2 - 80 },
        scale: 8,
        tint: palette.title,
      }),
      pixelText({
        text: `SURVIVED ${formatTime(scene.time)} · ${scene.kills} ZOMBIES KILLED · SEED ${scene.terrain.seed}`,
        anchor: 0.5,
        position: { x: width / 2, y: height / 2 + 4 },
        scale: SCALE,
        tint: palette.idle,
      }),
    )
    this._gameOver.visible = true

    this.addChild(
      new Button(
        this._gameOver,
        {
          text: "> BACK TO TITLE",
          anchor: 0.5,
          position: { x: width / 2, y: height / 2 + 80 },
          scale: 3,
        },
        () => scene.backToTitle(),
      ),
    )
  }

  private _showStats(width: number): void {
    const scene = this._scene
    const values = [
      formatTime(scene.time),
      String(scene.kills),
      String(scene.zombies.length),
      `SEED ${scene.terrain.seed}`,
    ]
    const icons = ["clock", "skull", "zombie", null]
    let x = width - MARGIN
    for (let i = values.length - 1; i >= 0; i--) {
      const text = this._statTexts[i]
      if (!text) continue
      setText(text, values[i] ?? "")
      x -= text.width
      text.position.set(x, MARGIN + 10)
      const icon = icons[i] ? this._iconSprites[icons[i] ?? ""] : null
      if (icon) {
        x -= 22
        icon.position.set(x, MARGIN + 8)
      }
      x -= 18
    }
    this._statsFrame
      .clear()
      .rect(x + 4, MARGIN, width - MARGIN - x - 4 + 8, 36)
      .fill({ color: palette.panel, alpha: 0.85 })
      .rect(x + 4, MARGIN + 34, width - MARGIN - x - 4 + 8, 2)
      .fill(palette.title)
  }

  private _layout(width: number, height: number): void {
    const key = `${width}x${height}`
    if (key === this._layoutKey) return
    this._layoutKey = key

    this._scanlines.clear()
    for (let y = 0; y < height; y += 4) this._scanlines.rect(0, y + 2, width, 2)
    this._scanlines.fill({ color: 0x000000, alpha: 0.12 })

    this._controls.position.set(
      Math.round((width - this._controls.width) / 2),
      height - MARGIN - 26,
    )
    this._barsKey = ""
    this._troopKey = ""
    this._inventoryKey = ""
  }

  private _showTroop(width: number): void {
    const scene = this._scene
    const lines = scene.survivors.map(troopLine)
    const key = `${width}|${lines.join("|")}|${scene.survivors
      .map((s) => `${Math.ceil(s.health)}${s.selected}`)
      .join(",")}`
    if (key === this._troopKey) return
    this._troopKey = key

    for (const child of this._troop.removeChildren()) {
      child.destroy({ children: true })
    }
    const x = width - MARGIN - TROOP_WIDTH
    const top = MARGIN + 44

    scene.survivors.forEach((survivor, index) => {
      const row = new Container()
      row.position.set(x, top + index * (TROOP_ROW + 4))
      const color = memberColor(index)
      const frame = new Graphics()
        .rect(0, 0, TROOP_WIDTH, TROOP_ROW)
        .fill({ color: palette.panel, alpha: 0.85 })
        .rect(0, 0, TROOP_WIDTH, TROOP_ROW)
        .stroke({
          color: survivor.selected ? palette.active : palette.plum,
          width: 2,
          alignment: 1,
        })
        .rect(0, 0, 4, TROOP_ROW)
        .fill(color)
      row.addChild(frame)
      const face = this._face(survivor)
      if (face) {
        const portrait = new Sprite(face)
        portrait.position.set(8, 6)
        if (!survivor.isAlive) portrait.tint = palette.muted
        row.addChild(portrait)
      }
      const name = pixelText({
        text: `${survivor.selected ? "> " : ""}${lines[index] ?? ""}`,
        scale: SCALE,
      })
      name.tint = survivor.canAct ? color : palette.muted
      name.position.set(48, 4)
      const bar = new Graphics()
      segmentBar(
        bar,
        48,
        26,
        TROOP_WIDTH - 60,
        6,
        survivor.health / survivor.maxHealth,
        healthColor(survivor.health / survivor.maxHealth),
      )
      row.addChild(name, bar)
      this._troop.addChild(row)
    })
  }

  private _showSurvivor(
    survivor: Survivor | null,
    width: number,
    height: number,
  ): void {
    const paused = this._scene.paused
    const visible = survivor !== null && !paused
    this._controls.visible = !paused
    for (const display of [
      this._frames,
      this._bars,
      this._portrait,
      this._name,
      this._nameShadow,
      this._background,
      this._healthValue,
      this._foodValue,
      this._weapon,
      this._status,
      this._inventory,
    ]) {
      display.visible = visible
    }
    if (this._weaponIcon) this._weaponIcon.visible = visible
    for (const name of ["heart", "food"]) {
      const icon = this._iconSprites[name]
      if (icon) icon.visible = visible
    }

    const hint = paused
      ? ""
      : survivor
        ? this._hintText(survivor)
        : this._scene.troopAuto
          ? "TROOP IN AUTO MODE · V TAKE CONTROL · TAB PLAN"
          : ""
    this._showHint(hint, width, height)

    if (!survivor) return

    const background = backgrounds[survivor.preset.background].displayName
    const name = survivor.preset.displayName.toUpperCase()
    setText(this._name, name)
    setText(this._nameShadow, name)
    setText(this._background, background.toUpperCase())
    setText(this._healthValue, String(Math.ceil(survivor.health)))
    setText(this._foodValue, String(Math.ceil(survivor.satiety)))
    this._foodValue.tint =
      survivor.satiety <= HUNGRY_THRESHOLD ? palette.title : palette.idle

    const weapon = weapons[survivor.weapon]
    const ammo = survivor.ammo
    setText(
      this._weapon,
      `${weapon.displayName.toUpperCase()}${ammo === null ? "" : ` x${ammo}`}`,
    )

    const status = statusLines(survivor, this._scene.time)
    setText(this._status, status.map((line) => `! ${line}`).join("\n"))

    const face = this._face(survivor, true)
    if (face) this._portrait.texture = face
    this._portrait.tint = survivor.isAlive ? 0xffffff : palette.muted

    this._drawCard(survivor)
    this._showInventory(survivor, width, height)
  }

  private _drawCard(survivor: Survivor): void {
    const health = Math.ceil((survivor.health / survivor.maxHealth) * 20)
    const food = Math.ceil(survivor.satiety / 5)
    const weapon = survivor.weapon
    const key = `${health}|${food}|${weapon}`
    if (key === this._barsKey) return
    this._barsKey = key

    const x = MARGIN
    const y = MARGIN
    const frames = this._frames.clear()
    panel(frames, x, y, CARD_WIDTH, CARD_HEIGHT)
    frames
      .rect(x + 10, y + 10, 72, 72)
      .fill(palette.outline)
      .rect(x + 10, y + 10, 72, 72)
      .stroke({ color: palette.title, width: 2, alignment: 1 })

    this._portrait.position.set(x + 10 + 4, y + 10 + 6)
    this._nameShadow.position.set(x + 96 + 2, y + 10 + 2)
    this._name.position.set(x + 96, y + 10)
    this._background.position.set(x + 96, y + 10 + LINE)

    const barX = x + 120
    const heart = this._iconSprites.heart
    const foodIcon = this._iconSprites.food
    heart?.position.set(x + 96, y + 62)
    foodIcon?.position.set(x + 96, y + 84)
    this._healthValue.position.set(barX + BAR_WIDTH + 10, y + 60)
    this._foodValue.position.set(barX + BAR_WIDTH + 10, y + 82)

    const bars = this._bars.clear()
    segmentBar(
      bars,
      barX,
      y + 66,
      BAR_WIDTH,
      BAR_HEIGHT,
      health / 20,
      healthColor(health / 20),
    )
    segmentBar(bars, barX, y + 88, BAR_WIDTH, BAR_HEIGHT, food / 20, FOOD_COLOR)

    const weaponIcon = this._icon(weapon)
    if (weaponIcon) {
      this._weaponIcon?.destroy()
      this._weaponIcon = new Sprite(weaponIcon)
      this._weaponIcon.position.set(x + 10, y + 92)
      this._weaponIcon.scale.set(2)
      this._container.addChildAt(
        this._weaponIcon,
        this._container.getChildIndex(this._weapon),
      )
    }
    this._weapon.position.set(x + 48, y + 104)
    this._weapon.tint = palette.active
    this._status.position.set(x + 4, y + CARD_HEIGHT + 10)
  }

  private _weaponIcon: Sprite | null = null

  private _showInventory(
    survivor: Survivor,
    width: number,
    height: number,
  ): void {
    const inventory = survivor.inventory
    const bag = survivor.bag
    const entries = bag.entries()
    const key = `${width}x${height}|${survivor.weapon}|${inventory.weight}|${bag.size}|${entries
      .map(([name, count]) => `${name}${count}`)
      .join(",")}`
    if (key === this._inventoryKey) return
    this._inventoryKey = key

    for (const child of this._inventory.removeChildren()) {
      child.destroy({ children: true })
    }

    const rows = Math.max(1, Math.ceil(entries.length / INVENTORY_COLUMNS))
    const panelWidth = INVENTORY_COLUMNS * CELL + 16
    const panelHeight = rows * CELL + 52
    const x = width - MARGIN - panelWidth
    const y = height - MARGIN - 40 - panelHeight

    const frame = new Graphics()
    panel(frame, 0, 0, panelWidth, panelHeight)
    this._inventory.position.set(x, y)
    this._inventory.addChild(frame)

    const title = pixelText({
      text: bag.size > 1 ? `BAG x${bag.size}` : "BAG",
      scale: SCALE,
    })
    title.tint = palette.title
    title.position.set(8, 6)
    const weight = pixelText({
      text: `${inventory.weight.toFixed(1)}/${inventory.maxWeight} KG`,
      scale: SCALE,
      anchor: { x: 1, y: 0 },
    })
    weight.tint = palette.muted
    weight.position.set(panelWidth - 8, 6)
    const load = new Graphics()
    segmentBar(
      load,
      8,
      30,
      panelWidth - 16,
      4,
      inventory.weight / inventory.maxWeight,
      inventory.weight / inventory.maxWeight > 0.85
        ? palette.title
        : palette.muted,
    )
    this._inventory.addChild(title, weight, load)

    entries.forEach(([name, count], index) => {
      const cellX = 8 + (index % INVENTORY_COLUMNS) * CELL
      const cellY = 42 + Math.floor(index / INVENTORY_COLUMNS) * CELL
      const cell = new Graphics()
        .rect(cellX, cellY, CELL - 4, CELL - 4)
        .fill(palette.outline)
        .rect(cellX, cellY, CELL - 4, CELL - 4)
        .stroke({
          color: survivor.weapon === name ? palette.active : palette.plum,
          width: 2,
          alignment: 1,
        })
      this._inventory.addChild(cell)
      const texture = this._icon(name)
      if (texture) {
        const icon = new Sprite(texture)
        icon.scale.set(2)
        icon.position.set(cellX + 2, cellY + 2)
        this._inventory.addChild(icon)
      }
      if (count > 1) {
        const label = pixelText({
          text: String(count),
          scale: 1,
          anchor: { x: 1, y: 1 },
        })
        label.tint = palette.active
        label.position.set(cellX + CELL - 5, cellY + CELL - 4)
        this._inventory.addChild(label)
      }
    })
  }

  private _showHint(hint: string, width: number, height: number): void {
    const blink = this._blinkMs < 600 ? "> " : "  "
    setText(this._hint, hint ? `${blink}${hint}` : "")
    this._hintFrame.clear()
    if (!hint) return
    const y = height - MARGIN - 76
    this._hint.position.set(width / 2, y)
    const half = Math.ceil(this._hint.width / 2) + 12
    this._hintFrame
      .rect(width / 2 - half, y - 6, half * 2, LINE + 8)
      .fill({ color: palette.panel, alpha: 0.85 })
      .rect(width / 2 - half, y - 6, half * 2, LINE + 8)
      .stroke({ color: palette.active, width: 2, alignment: 1 })
  }

  private _hintText(survivor: Survivor): string {
    if (!survivor.canAct) return ""
    if (survivor.vehicle) {
      const vehicle = survivor.vehicle
      const fuel =
        vehicle.definition.tank > 0
          ? ` · FUEL ${Math.round(vehicle.fuel)} L`
          : ""
      return `F GET OFF${fuel}`
    }

    const progress = survivor.searchProgress
    if (progress !== null) return `SEARCHING... ${Math.floor(progress * 100)}%`
    const salvage = survivor.salvageProgress
    if (salvage !== null) {
      return `TAKING APART... ${Math.floor(salvage * 100)}%`
    }

    const vehicle = this._scene.vehicleHint(survivor)
    if (vehicle) return vehicle

    const terrain = this._scene.terrain
    const spot = terrain.findContainer(survivor.position, INTERACT_RANGE)
    if (spot) {
      return terrain.isOpened(spot.tx, spot.ty)
        ? `F SEARCH THE ${spot.kind.toUpperCase()} AGAIN`
        : `F SEARCH THE ${spot.kind.toUpperCase()}`
    }

    return ""
  }

  /**
   * Structures the leader can place, with their cost; click to pick one.
   */
  private _showBuildBar(width: number, height: number): void {
    const scene = this._scene
    const builder = scene.leader
    const mode = scene.paused || scene.isGameOver ? null : scene.buildMode
    this._buildBar.visible = mode !== null
    if (!mode) return

    const bag = builder?.inventory
    const key = `${mode}|${width}|${bag?.count("planks")}|${bag?.count("nails")}|${bag?.count("scrap")}`
    if (key === this._buildKey) return
    this._buildKey = key
    for (const child of this._buildBar.removeChildren()) {
      child.destroy({ children: true })
    }

    const sheet = scene.terrain.sheet
    const entryWidth = 128
    const entryHeight = 104
    let x = 0
    for (const name of structureNames) {
      const definition = structureCatalog[name]
      const entry = new Container({ x })
      const selected = name === mode
      const frame = new Graphics()
      panel(frame, 0, 0, entryWidth, entryHeight)
      if (selected) {
        frame
          .rect(2, 2, entryWidth - 4, entryHeight - 4)
          .stroke({ color: palette.active, width: 2, alignment: 1 })
      }
      entry.addChild(frame)

      const texture =
        sheet.textures[`tiles-${definition.frame}`] ??
        sheet.animations[definition.frame]?.[0]
      if (texture) {
        const icon = new Sprite(texture)
        icon.anchor.set(0.5, 1)
        icon.position.set(entryWidth / 2, 46)
        entry.addChild(icon)
      }

      const title = pixelText({
        text: definition.displayName.toUpperCase(),
        scale: SCALE,
        anchor: { x: 0.5, y: 0 },
        position: { x: entryWidth / 2, y: 50 },
      })
      title.tint = selected ? palette.active : palette.title
      entry.addChild(title)

      const missing = Object.entries(definition.cost).some(
        ([item, count]) =>
          (builder?.bag.count(item as ItemName) ?? 0) < (count ?? 0),
      )
      const cost = pixelText({
        text: Object.entries(definition.cost)
          .map(
            ([item, count]) =>
              `${count} ${items[item as ItemName].displayName}`,
          )
          .join("\n")
          .toUpperCase(),
        scale: 1,
        anchor: { x: 0.5, y: 0 },
        position: { x: entryWidth / 2, y: 50 + LINE },
        style: { lineHeight: PIXEL_FONT_SIZE + 2 },
      })
      cost.tint = missing ? palette.muted : palette.good
      entry.addChild(cost)

      entry.eventMode = "static"
      entry.cursor = "pointer"
      entry.on("pointertap", () => scene.setBuildMode(name))
      this._buildBar.addChild(entry)
      x += entryWidth + 8
    }

    const hint = pixelText({
      text: "CLICK: PLACE  -  DRAG: LINE / ENCLOSURE  -  R: CYCLE  -  RIGHT CLICK: CANCEL",
      scale: SCALE,
      anchor: { x: 0.5, y: 1 },
      position: { x: (x - 8) / 2, y: -6 },
    })
    hint.tint = palette.active
    this._buildBar.addChild(hint)
    this._buildBar.position.set(
      Math.round((width - x + 8) / 2),
      height - MARGIN - 26 - entryHeight - 14,
    )
  }

  private _buildControls(): void {
    let x = 0
    for (const [keys, label] of CONTROLS) {
      const key = pixelText({ text: keys, scale: SCALE })
      key.tint = palette.active
      const capWidth = key.width + 12
      const cap = new Graphics()
        .rect(x, 2, capWidth, LINE + 4)
        .fill(palette.titleShadow)
        .rect(x, 0, capWidth, LINE + 2)
        .fill(palette.panel)
        .rect(x, 0, capWidth, LINE + 2)
        .stroke({ color: palette.muted, width: 2, alignment: 1 })
      key.position.set(x + 6, 2)
      const text = pixelText({ text: label.toUpperCase(), scale: SCALE })
      text.tint = palette.muted
      text.position.set(x + capWidth + 6, 2)
      this._controls.addChild(cap, key, text)
      x += capWidth + 12 + text.width + 18
    }
  }

  private _updateToasts(deltaMs: number, height: number): void {
    let y = height - MARGIN - LINE * 2 - 56
    for (let i = this._toasts.length - 1; i >= 0; i--) {
      const toast = this._toasts[i]
      if (!toast) continue
      toast.remainingMs -= deltaMs
      if (toast.remainingMs <= 0) {
        toast.container.destroy({ children: true })
        this._toasts.splice(i, 1)
        continue
      }
      toast.container.y = y
      toast.container.alpha = Math.min(1, toast.remainingMs / 500)
      y -= LINE + 8
    }
  }

  private _icon(name: string): Texture | null {
    return this._icons?.textures[`icons-${name}`] ?? null
  }

  private _iconSprite(name: string): Sprite {
    const sprite = new Sprite(this._icon(name) ?? Texture.EMPTY)
    this._container.addChildAt(
      sprite,
      this._container.getChildIndex(this._toastLayer),
    )
    return sprite
  }

  private readonly _faces = new Map<string, Texture>()

  /**
   * Head and shoulders of the survivor's sheet, used as a portrait.
   */
  private _face(survivor: Survivor, large = false): Texture | null {
    const key = `${survivor.spriteName}${large}`
    const cached = this._faces.get(key)
    if (cached) return cached
    const frame = survivor.spritesheet?.animations["walk-down"]?.[1]
    if (!frame) return null
    const height = large ? 30 : 28
    const texture = new Texture({
      source: frame.source,
      frame: new Rectangle(frame.frame.x + 8, frame.frame.y + 2, 32, height),
    })
    this._faces.set(key, texture)
    return texture
  }

  private _text(x: number, y: number, anchorX = 0): BitmapText {
    return pixelText({
      text: "",
      position: { x, y },
      anchor: { x: anchorX, y: 0 },
      scale: SCALE,
      style: { lineHeight: LINE },
    })
  }
}

function panel(
  graphics: Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  graphics
    .rect(x + 4, y + 4, width, height)
    .fill({ color: palette.outline, alpha: 0.6 })
    .rect(x, y, width, height)
    .fill({ color: palette.panel, alpha: 0.9 })
    .rect(x, y, width, height)
    .stroke({ color: palette.title, width: 2, alignment: 1 })
    .rect(x + 4, y + 4, width - 8, height - 8)
    .stroke({ color: palette.plum, width: 2, alignment: 1 })
}

function segmentBar(
  graphics: Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  ratio: number,
  color: number,
): void {
  const segments = 20
  const segment = width / segments
  const filled = Math.round(Math.max(0, Math.min(1, ratio)) * segments)
  graphics
    .rect(x - 2, y - 2, width + 4, height + 4)
    .fill(palette.outline)
    .rect(x, y, width, height)
    .fill(palette.titleShadow)
  for (let i = 0; i < filled; i++) {
    graphics
      .rect(Math.round(x + i * segment), y, Math.ceil(segment) - 2, height)
      .fill(color)
  }
}

function healthColor(ratio: number): number {
  return ratio > 0.6 ? palette.good : ratio > 0.3 ? palette.active : 0xc0182a
}

function setText(text: BitmapText, value: string): void {
  if (text.text !== value) text.text = value
}

function troopLine(survivor: Survivor): string {
  const first = (survivor.preset.displayName.split(" ")[0] ?? "").toUpperCase()
  if (survivor.condition === "dead") return `${first} DEAD`
  if (survivor.condition === "fainted") return `${first} FAINTED`

  const tasks = survivor.plan.length
  if (survivor.selected) {
    if (tasks === 0) return `${first} · YOU`
    return `${first} · ${tasks} TASKS ${survivor.tasksPaused ? "PAUSED" : ""}`
  }

  const lesson = survivor.knowledges.lesson
  const activity = survivor.isPanicking
    ? "PANIC!"
    : survivor.autoTarget
      ? "FIGHTING"
      : tasks > 0
        ? `${tasks} TASKS`
        : lesson
          ? `LEARNS ${knowledges[lesson.knowledge].displayName} ${Math.floor((lesson.elapsedMs / LESSON_DURATION_MS) * 100)}%`
          : survivor.order.kind === "none"
            ? survivor.preferences.behaviour
            : orderKinds[survivor.order.kind]
  return `${first} · ${activity.toUpperCase()}`
}

function statusLines(survivor: Survivor, now: number): string[] {
  const lines: string[] = []
  const infection = survivor.infection

  if (survivor.condition === "dead") {
    lines.push(
      survivor.riseAt === null
        ? "DEAD"
        : `DEAD · RISES IN ${formatTime(survivor.riseAt - now)}`,
    )
    return lines
  }

  if (infection && survivor.condition === "fainted") {
    lines.push(`FAINTED · RISES IN ${formatTime(infection.riseAt - now)}`)
  } else if (infection) {
    lines.push(
      `BITTEN (${infection.zone.toUpperCase()}) · FAINTS IN ${formatTime(infection.faintAt - now)}`,
    )
  }

  if (survivor.hemorrhage) {
    lines.push(
      `${survivor.hemorrhage.slow ? "SLOW BLEEDING" : "HEMORRHAGE"} · ${formatTime(survivor.hemorrhage.deadline - now)}`,
    )
  }

  if (survivor.satiety === 0) lines.push("STARVING!")
  else if (survivor.satiety <= HUNGRY_THRESHOLD) lines.push("HUNGRY")

  if (survivor.lostLimbs.length > 0) {
    lines.push(`LOST ${survivor.lostLimbs.join(", ").toUpperCase()}`)
  }

  return lines
}

function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`
}
