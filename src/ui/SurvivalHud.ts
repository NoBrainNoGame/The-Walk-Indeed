import { type BitmapText, Container, Graphics, type Ticker } from "pixi.js"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import { backgrounds } from "../data/backgrounds.ts"
import { items } from "../data/items.ts"
import { knowledges } from "../data/knowledges.ts"
import { orderKinds } from "../data/orders.ts"
import { weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import {
  HUNGRY_THRESHOLD,
  INTERACT_RANGE,
  LESSON_DURATION_MS,
  TOAST_DURATION_MS,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { amputationChance } from "../world/medical.ts"
import type Survivor from "../world/Survivor.ts"
import Button from "./Button.ts"
import { PIXEL_FONT_SIZE, pixelText } from "./pixelFont.ts"

const SCALE = 2
const LINE = PIXEL_FONT_SIZE * SCALE + 4
const MARGIN = 16
const BAR_WIDTH = 160
const BAR_HEIGHT = 14
const MAX_TOASTS = 5

const WHITE = 0xffffff
const MUTED = 0xa89cb8
const WARNING = 0xffd23c
const DANGER = 0xe0404a
const HEALTH_COLOR = 0xc0182a
const FOOD_COLOR = 0xd89a3a
const DARK = 0x140a10

const CONTROLS =
  "ZQSD move · E/click attack · R weapon · F search · A eat · C care · W/X switch · V auto · Tab plan"

type Toast = { text: BitmapText; remainingMs: number }

export default class SurvivalHud extends Entity {
  private readonly _container = new Container({ label: "hud" })
  private readonly _bars = new Graphics()
  private readonly _name = this._text({ x: MARGIN, y: MARGIN })
  private readonly _healthLabel = this._text({
    x: MARGIN,
    y: MARGIN + LINE,
    text: "HP",
  })
  private readonly _foodLabel = this._text({
    x: MARGIN,
    y: MARGIN + LINE * 2,
    text: "Food",
  })
  private readonly _healthValue = this._text({
    x: MARGIN + 80 + BAR_WIDTH + 8,
    y: MARGIN + LINE,
  })
  private readonly _foodValue = this._text({
    x: MARGIN + 80 + BAR_WIDTH + 8,
    y: MARGIN + LINE * 2,
  })
  private readonly _weapon = this._text({ x: MARGIN, y: MARGIN + LINE * 3 })
  private readonly _status = this._text({ x: MARGIN, y: MARGIN + LINE * 4 })
  private readonly _stats = this._text({ x: 0, y: MARGIN, anchorX: 1 })
  private readonly _troop = this._text({ x: 0, y: MARGIN + LINE, anchorX: 1 })
  private readonly _inventory = this._text({ x: 0, y: 0, anchorX: 1 })
  private readonly _hint = this._text({ x: 0, y: 0, anchorX: 0.5 })
  private readonly _controls = this._text({ x: MARGIN, y: 0 })
  private readonly _toastLayer = new Container({ label: "toasts" })
  private readonly _toasts: Toast[] = []
  private readonly _gameOver = new Container({
    label: "game over",
    visible: false,
  })
  private _barsKey = ""

  public constructor(private readonly _scene: Survival) {
    super()
  }

  public override async onSetup(): Promise<void> {
    this._controls.text = CONTROLS
    this._controls.tint = MUTED
    this._healthLabel.tint = MUTED
    this._foodLabel.tint = MUTED
    this._stats.tint = MUTED
    this._hint.tint = WARNING

    this._container.addChild(
      this._bars,
      this._name,
      this._healthLabel,
      this._foodLabel,
      this._healthValue,
      this._foodValue,
      this._weapon,
      this._status,
      this._stats,
      this._troop,
      this._inventory,
      this._hint,
      this._controls,
      this._toastLayer,
      this._gameOver,
    )
    this._scene.container.addChild(this._container)
  }

  public override onUpdate(ticker: Ticker): void {
    const { width, height } = pixi.screen
    const scene = this._scene
    const survivor = scene.selectedSurvivor

    this._controls.position.set(MARGIN, height - MARGIN - LINE + 4)
    this._stats.position.x = width - MARGIN
    this._troop.position.x = width - MARGIN
    this._inventory.position.set(
      width - MARGIN,
      MARGIN + LINE * (scene.survivors.length + 2),
    )
    this._hint.position.set(width / 2, height / 2 + 48)

    setText(
      this._stats,
      `Time ${formatTime(scene.time)}   Kills ${scene.kills}   Zombies ${scene.zombies.length}   Seed ${scene.terrain.seed}`,
    )
    setText(this._troop, scene.survivors.map(troopLine).join("\n"))

    this._showSurvivor(survivor)
    this._updateToasts(ticker.deltaMS, height)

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
    const text = this._text({ x: MARGIN, y: 0, text: message })
    this._toasts.push({ text, remainingMs: TOAST_DURATION_MS })
    this._toastLayer.addChild(text)

    while (this._toasts.length > MAX_TOASTS)
      this._toasts.shift()?.text.destroy()
  }

  public showGameOver(): void {
    const { width, height } = pixi.screen
    const scene = this._scene

    this._gameOver.removeChildren()
    this._gameOver.addChild(
      new Graphics().rect(0, 0, width, height).fill({ color: 0, alpha: 0.7 }),
      pixelText({
        text: "Game Over",
        anchor: 0.5,
        position: { x: width / 2, y: height / 2 - 80 },
        scale: 6,
        tint: HEALTH_COLOR,
      }),
      pixelText({
        text: `Survived ${formatTime(scene.time)} · ${scene.kills} zombies killed · Seed ${scene.terrain.seed}`,
        anchor: 0.5,
        position: { x: width / 2, y: height / 2 },
        scale: SCALE,
      }),
    )
    this._gameOver.visible = true

    this.addChild(
      new Button(
        this._gameOver,
        {
          text: "Back to title (Enter)",
          anchor: 0.5,
          position: { x: width / 2, y: height / 2 + 80 },
          scale: 3,
        },
        () => scene.backToTitle(),
      ),
    )
  }

  private _showSurvivor(survivor: Survivor | null): void {
    const visible = survivor !== null
    for (const text of [
      this._name,
      this._healthLabel,
      this._foodLabel,
      this._healthValue,
      this._foodValue,
      this._weapon,
      this._status,
      this._inventory,
    ]) {
      text.visible = visible
    }
    this._bars.visible = visible

    if (!survivor) {
      setText(
        this._hint,
        this._scene.troopAuto
          ? "Troop in auto mode · V: take control · Tab: plan"
          : "",
      )
      return
    }

    const background = backgrounds[survivor.preset.background].displayName
    setText(this._name, `${survivor.preset.displayName} · ${background}`)
    setText(this._healthValue, String(Math.ceil(survivor.health)))
    setText(this._foodValue, String(Math.ceil(survivor.satiety)))
    this._foodValue.tint = survivor.satiety <= HUNGRY_THRESHOLD ? DANGER : WHITE

    const weapon = weapons[survivor.weapon]
    const ammo = survivor.ammo
    setText(
      this._weapon,
      `${weapon.displayName}${ammo === null ? "" : ` · ${ammo} ammo`}`,
    )

    const status = statusLines(survivor, this._scene.time)
    setText(this._status, status.join("\n"))
    this._status.tint = status.length > 0 ? DANGER : WHITE

    const inventory = survivor.inventory
    setText(
      this._inventory,
      [
        `Bag ${inventory.weight.toFixed(1)}/${inventory.maxWeight} kg`,
        ...inventory
          .entries()
          .map(
            ([name, count]) =>
              `${items[name].displayName}${count > 1 ? ` x${count}` : ""}`,
          ),
      ].join("\n"),
    )

    setText(this._hint, this._hintText(survivor))
    this._drawBars(survivor)
  }

  private _hintText(survivor: Survivor): string {
    if (!survivor.canAct) return ""

    const amputation = survivor.amputationTimeLeft
    if (amputation !== null) {
      const chance = Math.round(
        amputationChance(survivor.medicalTraining) * 100,
      )
      return `C: amputate the bitten limb (${chance}%) · ${formatTime(amputation)} left`
    }

    const progress = survivor.searchProgress
    if (progress !== null) return `Searching... ${Math.floor(progress * 100)}%`

    const terrain = this._scene.terrain
    const spot = terrain.findContainer(survivor.position, INTERACT_RANGE)
    if (spot) {
      return terrain.isOpened(spot.tx, spot.ty)
        ? `F: search the ${spot.kind} again`
        : `F: search the ${spot.kind}`
    }

    return ""
  }

  private _drawBars(survivor: Survivor): void {
    const health = Math.ceil((survivor.health / survivor.maxHealth) * 20)
    const food = Math.ceil(survivor.satiety / 5)
    const key = `${health}|${food}`
    if (key === this._barsKey) return
    this._barsKey = key

    const x = MARGIN + 80
    const bars = this._bars.clear()
    drawBar(bars, x, MARGIN + LINE + 2, health / 20, HEALTH_COLOR)
    drawBar(bars, x, MARGIN + LINE * 2 + 2, food / 20, FOOD_COLOR)
  }

  private _updateToasts(deltaMs: number, height: number): void {
    let y = height - MARGIN - LINE * 2
    for (let i = this._toasts.length - 1; i >= 0; i--) {
      const toast = this._toasts[i]
      if (!toast) continue
      toast.remainingMs -= deltaMs
      if (toast.remainingMs <= 0) {
        toast.text.destroy()
        this._toasts.splice(i, 1)
        continue
      }
      toast.text.position.y = y
      toast.text.alpha = Math.min(1, toast.remainingMs / 500)
      y -= LINE
    }
  }

  private _text(options: {
    x: number
    y: number
    text?: string
    anchorX?: number
  }): BitmapText {
    return pixelText({
      text: options.text ?? "",
      position: { x: options.x, y: options.y },
      anchor: { x: options.anchorX ?? 0, y: 0 },
      scale: SCALE,
      style: {
        lineHeight: LINE,
        align: options.anchorX === 1 ? "right" : "left",
      },
    })
  }
}

function drawBar(
  graphics: Graphics,
  x: number,
  y: number,
  ratio: number,
  color: number,
): void {
  graphics
    .rect(x - 2, y - 2, BAR_WIDTH + 4, BAR_HEIGHT + 4)
    .fill(DARK)
    .rect(x, y, BAR_WIDTH, BAR_HEIGHT)
    .fill(0x3a2a30)
  const segments = Math.round(ratio * 20)
  const segment = BAR_WIDTH / 20
  for (let i = 0; i < segments; i++) {
    graphics.rect(x + i * segment, y, segment - 2, BAR_HEIGHT).fill(color)
  }
}

function setText(text: BitmapText, value: string): void {
  if (text.text !== value) text.text = value
}

function troopLine(survivor: Survivor): string {
  const state =
    survivor.condition === "dead"
      ? "dead"
      : survivor.condition === "fainted"
        ? "fainted"
        : `${Math.ceil(survivor.health)} HP`
  const name = `${survivor.selected ? "> " : ""}${survivor.preset.displayName} ${state}`
  if (!survivor.canAct) return name

  const tasks = survivor.plan.length
  if (survivor.selected) {
    if (tasks === 0) return name
    return `${name} · ${tasks} tasks ${survivor.tasksPaused ? "paused" : "running"}`
  }

  const lesson = survivor.knowledges.lesson
  const activity = survivor.isPanicking
    ? "PANIC"
    : survivor.autoTarget
      ? "fighting"
      : tasks > 0
        ? `${tasks} tasks`
        : lesson
          ? `learning ${knowledges[lesson.knowledge].displayName} ${Math.floor((lesson.elapsedMs / LESSON_DURATION_MS) * 100)}%`
          : survivor.order.kind === "none"
            ? survivor.preferences.behaviour
            : orderKinds[survivor.order.kind]
  return `${name} · ${activity}`
}

function statusLines(survivor: Survivor, now: number): string[] {
  const lines: string[] = []
  const infection = survivor.infection

  if (survivor.condition === "dead") {
    lines.push(
      survivor.riseAt === null
        ? "Dead"
        : `Dead · rises in ${formatTime(survivor.riseAt - now)}`,
    )
    return lines
  }

  if (infection && survivor.condition === "fainted") {
    lines.push(`Fainted · rises in ${formatTime(infection.riseAt - now)}`)
  } else if (infection) {
    lines.push(
      `Bitten (${infection.zone}) · faints in ${formatTime(infection.faintAt - now)}`,
    )
  }

  if (survivor.hemorrhage) {
    lines.push(
      `${survivor.hemorrhage.slow ? "Slow bleeding" : "Hemorrhage"} · ${formatTime(survivor.hemorrhage.deadline - now)}`,
    )
  }

  if (survivor.satiety === 0) lines.push("Starving!")
  else if (survivor.satiety <= HUNGRY_THRESHOLD) lines.push("Hungry")

  if (survivor.lostLimbs.length > 0) {
    lines.push(`Lost: ${survivor.lostLimbs.join(", ")}`)
  }

  return lines
}

function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`
}
