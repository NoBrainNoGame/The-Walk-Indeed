import { Container, Graphics } from "pixi.js"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import { weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import { GameAction } from "../utils/enums.ts"
import type Survivor from "../world/Survivor.ts"
import Button from "./Button.ts"
import { PIXEL_FONT_SIZE, pixelText } from "./pixelFont.ts"

const HUD_SCALE = 2

const CONTROLS = "ZQSD move · E attack · R switch weapon · F3 debug"

export default class SurvivalHud extends Entity {
  private readonly _container = new Container({ label: "hud" })
  private readonly _status = pixelText({
    position: { x: 16, y: 16 },
    scale: HUD_SCALE,
    style: { lineHeight: PIXEL_FONT_SIZE * HUD_SCALE + 4 },
  })
  private readonly _controls = pixelText({
    text: CONTROLS,
    scale: HUD_SCALE,
    tint: 0xa89cb8,
  })
  private readonly _gameOver = new Container({
    label: "game over",
    visible: false,
  })

  public constructor(private readonly _scene: Survival) {
    super()
  }

  public override async onSetup(): Promise<void> {
    this._controls.text = `${CONTROLS} · Seed ${this._scene.terrain.seed}`
    this._container.addChild(this._status, this._controls, this._gameOver)
    this._scene.container.addChild(this._container)
  }

  public override onUpdate(): void {
    this._controls.position.set(16, pixi.screen.height - 36)

    const text = this._statusText()
    if (text !== this._status.text) this._status.text = text

    if (
      this._gameOver.visible &&
      input.isActionJustPressed(GameAction.Select)
    ) {
      this._scene.backToTitle()
    }
  }

  public override onDestroy(): void {
    this._container.destroy({ children: true })
  }

  public showGameOver(): void {
    const { width, height } = pixi.screen

    this._gameOver.removeChildren()
    this._gameOver.addChild(
      new Graphics().rect(0, 0, width, height).fill({ color: 0, alpha: 0.7 }),
      pixelText({
        text: "Game Over",
        anchor: 0.5,
        position: { x: width / 2, y: height / 2 - 80 },
        scale: 6,
        tint: 0xc0182a,
      }),
      pixelText({
        text: `Survived ${formatTime(this._scene.time)} · ${this._scene.kills} zombies killed · Seed ${this._scene.terrain.seed}`,
        anchor: 0.5,
        position: { x: width / 2, y: height / 2 },
        scale: HUD_SCALE,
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
        () => this._scene.backToTitle(),
      ),
    )
  }

  private _statusText(): string {
    const scene = this._scene
    const lines = [
      `Time ${formatTime(scene.time)}   Kills ${scene.kills}   Zombies ${scene.zombies.length}`,
    ]

    const survivor = scene.selectedSurvivor
    if (survivor) lines.push(...survivorLines(survivor, scene.time))

    return lines.join("\n")
  }
}

function survivorLines(survivor: Survivor, now: number): string[] {
  const weapon = weapons[survivor.weapon]
  const ammo = survivor.ammo.get(survivor.weapon)
  const lines = [
    `${survivor.preset.displayName}   HP ${Math.ceil(survivor.health)}/${survivor.maxHealth}`,
    `Weapon ${weapon.displayName}${ammo === undefined ? "" : ` (${ammo})`}`,
  ]

  const infection = survivor.infection

  if (survivor.condition === "dead") {
    lines.push(
      survivor.riseAt === null
        ? "Dead"
        : `Dead · rises in ${formatTime(survivor.riseAt - now)}`,
    )
  } else if (infection && survivor.condition === "fainted") {
    lines.push(`Fainted · rises in ${formatTime(infection.riseAt - now)}`)
  } else if (infection) {
    lines.push(
      `Bitten (${infection.zone}) · faints in ${formatTime(infection.faintAt - now)}`,
    )
  }

  return lines
}

function formatTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`
}
