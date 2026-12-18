import {
  AnimatedSprite,
  Assets,
  type BitmapText,
  Container,
  Graphics,
  type Spritesheet,
  type Ticker,
} from "pixi.js"
import { ambience } from "../audio/Ambience.ts"
import { music } from "../audio/Music.ts"
import { sfx } from "../audio/sfx.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import Scene from "../core/Scene.ts"
import { getSetting, setSetting, settingEmitter } from "../data/settings.ts"
import {
  civilianZombieSprites,
  spritesheetUrl,
  survivorSprites,
  type ZombieSprite,
} from "../data/sprites.ts"
import { pixelText } from "../ui/pixelFont.ts"
import {
  TITLE_BLINK_MS,
  TITLE_MENU_LINE,
  TITLE_PIXEL_HEIGHT,
  TITLE_WINDOW_FLICKER_MS,
  TITLE_ZOMBIE_COUNT,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import {
  randomEntry,
  randomInRange,
  randomIntInRange,
} from "../utils/random.ts"
import {
  clearSave,
  type GameSave,
  loadSave,
  setStartOptions,
} from "../world/save.ts"

const SKY = [0x0b0716, 0x120a22, 0x1c0d2a, 0x2a1030, 0x3b1230, 0x52162c]
const MOON = 0xf0dcb0
const MOON_SHADE = 0xc9b48c
const FAR_BUILDINGS = 0x1d1128
const NEAR_BUILDINGS = 0x0f0814
const WINDOW_LIT = 0xf2c45a
const WINDOW_DIM = 0x3a2a30
const SIDEWALK = 0x2a2232
const ROAD = 0x17131c
const LANE = 0x5a4a3a
const TITLE = 0xc0182a
const TITLE_SHADOW = 0x3a0610
const MENU_IDLE = 0xb8aec8
const MENU_ACTIVE = 0xffd23c
const MUTED = 0x7a6c8c

type MenuItem = {
  id: string
  label: () => string
  activate: () => void
  text: BitmapText
}

type Walker = {
  sprite: AnimatedSprite
  speed: number
}

type Skyline = {
  container: Container
  width: number
  speed: number
}

type LitWindow = { x: number; y: number; lit: boolean }

export default class TitleScreen extends Scene {
  private readonly _world = new Container({ label: "title-world" })
  private readonly _scanlines = new Graphics({ label: "scanlines" })
  private readonly _sheets = new Map<ZombieSprite, Spritesheet>()
  private readonly _walkers: Walker[] = []
  private readonly _skylines: Skyline[] = []
  private readonly _windows: LitWindow[] = []
  private readonly _windowGraphics = new Graphics()
  private _menu: MenuItem[] = []
  private _cursor!: BitmapText
  private _selected = 0
  private _menuScale = 1
  private _pixel = 2
  private _width = 0
  private _height = 0
  private _clock = 0
  private _flickerCooldown = 0
  private readonly _save: GameSave | null = loadSave()
  private _seed = ""
  private readonly _onKeyDown = (event: KeyboardEvent) => {
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1]
    const seedIndex = this._menu.findIndex((item) => item.id === "seed")
    if (digit !== undefined) {
      if (this._seed.length < 9) this._seed += digit
      this._select(seedIndex)
    } else if (event.code === "Backspace" && this._selected === seedIndex) {
      this._seed = this._seed.slice(0, -1)
    } else return
    this._refreshLabels()
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = "title-screen"

    music.play("title")
    ambience.stop()
    settingEmitter.on("music", this._onMusicChange, this)
    settingEmitter.on("sound", this._onMusicChange, this)
    settingEmitter.on("aiTalk", this._onMusicChange, this)
    window.addEventListener("keydown", this._onKeyDown)

    const names: ZombieSprite[] = [
      ...civilianZombieSprites,
      ...survivorSprites.map((name) => `${name}-zombie` as const),
    ]
    await Promise.all(
      names.map(async (name) => {
        this._sheets.set(
          name,
          await Assets.load<Spritesheet>(spritesheetUrl(name)),
        )
      }),
    )

    this.container.addChild(this._world, this._scanlines)
    this._layout()
    pixi.renderer.on("resize", this._layout, this)
  }

  public override onUpdate(ticker: Ticker): void {
    this._clock += ticker.deltaMS

    for (const skyline of this._skylines) {
      skyline.container.x -= skyline.speed * ticker.deltaTime
      if (skyline.container.x <= -skyline.width) {
        skyline.container.x += skyline.width
      }
    }

    for (const walker of this._walkers) {
      walker.sprite.update(ticker)
      walker.sprite.x += walker.speed * ticker.deltaTime
      if (walker.speed > 0 && walker.sprite.x > this._width + 16) {
        walker.sprite.x = -16
      } else if (walker.speed < 0 && walker.sprite.x < -16) {
        walker.sprite.x = this._width + 16
      }
    }

    this._flickerCooldown -= ticker.deltaMS
    if (this._flickerCooldown <= 0) {
      this._flickerCooldown = TITLE_WINDOW_FLICKER_MS
      this._flickerWindows()
    }

    this._cursor.visible = Math.floor(this._clock / TITLE_BLINK_MS) % 2 === 0

    if (input.isActionJustPressed(GameAction.MoveUp)) this._move(-1)
    if (input.isActionJustPressed(GameAction.MoveDown)) this._move(1)
    if (
      input.isActionJustPressed(GameAction.Select) ||
      input.isActionJustPressed(GameAction.Action)
    ) {
      sfx.click()
      this._menu[this._selected]?.activate()
    }
  }

  public override onDestroy(): void {
    pixi.renderer.off("resize", this._layout, this)
    this._windowGraphics.destroy()
    settingEmitter.off("music", this._onMusicChange, this)
    settingEmitter.off("sound", this._onMusicChange, this)
    settingEmitter.off("aiTalk", this._onMusicChange, this)
    window.removeEventListener("keydown", this._onKeyDown)
    super.onDestroy()
  }

  private _layout(): void {
    const { width, height } = pixi.screen

    this._pixel = Math.max(2, Math.floor(height / TITLE_PIXEL_HEIGHT))
    this._width = Math.ceil(width / this._pixel)
    this._height = Math.ceil(height / this._pixel)

    for (const child of this._world.removeChildren()) {
      child.destroy({ children: true })
    }
    this._walkers.length = 0
    this._skylines.length = 0
    this._windows.length = 0
    this._world.scale.set(this._pixel)

    const horizon = this._height - 40

    this._world.addChild(this._drawSky(horizon), this._drawMoon())
    this._addSkyline(horizon - 4, FAR_BUILDINGS, 0.06, false)
    this._addSkyline(horizon, NEAR_BUILDINGS, 0.15, true)
    this._world.addChild(this._drawStreet(horizon))
    this._addWalkers(horizon)
    this._addTexts()
    this._drawScanlines(width, height)
    this._flickerWindows()
  }

  private _drawSky(horizon: number): Graphics {
    const sky = new Graphics()
    const band = Math.ceil(horizon / SKY.length)

    SKY.forEach((color, index) => {
      sky.rect(0, index * band, this._width, band).fill(color)
    })

    for (let index = 1; index < SKY.length; index++) {
      const y = index * band
      const color = SKY[index] ?? 0
      for (let x = 0; x < this._width; x += 2) {
        sky.rect(x, y - 1, 1, 1).fill(color)
        sky.rect(x + 1, y - 2, 1, 1).fill(color)
      }
    }

    for (let i = 0; i < this._width / 4; i++) {
      const x = randomIntInRange(0, this._width)
      const y = randomIntInRange(0, horizon * 0.6)
      sky.rect(x, y, 1, 1).fill(i % 5 === 0 ? 0xffffff : 0x8a7aa8)
    }

    return sky
  }

  private _drawMoon(): Graphics {
    const moon = new Graphics()
    const radius = 12
    const cx = this._width - 26
    const cy = 20

    for (let y = -radius - 3; y <= radius + 3; y++) {
      for (let x = -radius - 3; x <= radius + 3; x++) {
        const distance = Math.hypot(x, y)
        if (distance <= radius) {
          const shaded = x + y > radius * 0.6
          moon.rect(cx + x, cy + y, 1, 1).fill(shaded ? MOON_SHADE : MOON)
        } else if (distance <= radius + 3 && (x + y) % 2 === 0) {
          moon.rect(cx + x, cy + y, 1, 1).fill({ color: MOON, alpha: 0.15 })
        }
      }
    }

    for (const [x, y, size] of [
      [-4, -3, 3],
      [3, 2, 2],
      [-1, 5, 2],
    ] as const) {
      moon.rect(cx + x, cy + y, size, size).fill(MOON_SHADE)
    }

    return moon
  }

  private _addSkyline(
    base: number,
    color: number,
    speed: number,
    withWindows: boolean,
  ): void {
    const width = Math.max(this._width, 160)
    const container = new Container()
    const shape = new Graphics()

    let x = 0
    while (x < width) {
      const buildingWidth = Math.min(randomIntInRange(10, 26), width - x)
      const buildingHeight = randomIntInRange(14, withWindows ? 46 : 60)
      const top = base - buildingHeight

      shape.rect(x, top, buildingWidth, buildingHeight + 1).fill(color)
      if (buildingWidth > 14 && Math.random() < 0.4) {
        shape.rect(x + 3, top - 4, 2, 4).fill(color)
      }

      if (withWindows) {
        for (let wy = top + 3; wy < base - 4; wy += 5) {
          for (let wx = x + 2; wx < x + buildingWidth - 2; wx += 4) {
            if (Math.random() < 0.55) {
              this._windows.push({ x: wx, y: wy, lit: Math.random() < 0.3 })
            }
          }
        }
      }

      x += buildingWidth + randomIntInRange(0, 3)
    }

    for (const offset of [0, width]) {
      const copy = new Graphics(shape.context)
      copy.x = offset
      container.addChild(copy)
      if (withWindows) {
        const windows = new Graphics(this._windowGraphics.context)
        windows.x = offset
        container.addChild(windows)
      }
    }

    this._skylines.push({ container, width, speed })
    this._world.addChild(container)
  }

  private _flickerWindows(): void {
    for (const lit of this._windows) {
      if (Math.random() < 0.04) lit.lit = !lit.lit
    }

    const graphics = this._windowGraphics
    graphics.clear()
    for (const { x, y, lit } of this._windows) {
      graphics.rect(x, y, 2, 2).fill(lit ? WINDOW_LIT : WINDOW_DIM)
    }
  }

  private _drawStreet(horizon: number): Graphics {
    const street = new Graphics()
      .rect(0, horizon, this._width, 4)
      .fill(SIDEWALK)
      .rect(0, horizon + 4, this._width, this._height - horizon - 4)
      .fill(ROAD)

    for (let x = 0; x < this._width; x += 8) {
      street.rect(x, horizon, 1, 4).fill(ROAD)
    }

    const lane = horizon + Math.floor((this._height - horizon) / 2) + 2
    for (let x = 2; x < this._width; x += 12) {
      street.rect(x, lane, 6, 1).fill(LANE)
    }

    return street
  }

  private _addWalkers(horizon: number): void {
    const lanes = new Container({ sortableChildren: true })

    for (let i = 0; i < TITLE_ZOMBIE_COUNT; i++) {
      const sheet = this._sheets.get(randomEntry([...this._sheets.keys()]))
      if (!sheet) continue

      const goingRight = Math.random() < 0.5
      const textures = sheet.animations[goingRight ? "walk-right" : "walk-left"]
      if (!textures) continue

      const sprite = new AnimatedSprite({
        textures,
        autoUpdate: false,
        animationSpeed: randomInRange(0.05, 0.09),
        anchor: { x: 0.5, y: 1 },
        scale: 0.5,
      })
      sprite.gotoAndPlay(randomIntInRange(0, textures.length))
      sprite.position.set(
        randomIntInRange(0, this._width),
        randomIntInRange(horizon + 12, this._height - 12),
      )
      sprite.zIndex = sprite.y

      const speed = randomInRange(0.05, 0.12)
      this._walkers.push({ sprite, speed: goingRight ? speed : -speed })
      lanes.addChild(sprite)
    }

    this._world.addChild(lanes)
  }

  private _addTexts(): void {
    const center = Math.round(this._width / 2)
    const title = "THE WALK, INDEED"
    const titleScale = Math.max(
      1,
      Math.min(4, Math.floor((this._width * 0.9) / (title.length * 6))),
    )
    const titleY = Math.round(this._height * 0.27)

    const shadow = pixelText({
      text: title,
      anchor: 0.5,
      scale: titleScale,
      tint: TITLE_SHADOW,
      position: { x: center + titleScale, y: titleY + titleScale },
    })
    const heading = pixelText({
      text: title,
      anchor: 0.5,
      scale: titleScale,
      tint: TITLE,
      position: { x: center, y: titleY },
    })
    const subtitle = pixelText({
      text: "A ZOMBIE SURVIVAL GAME",
      anchor: 0.5,
      tint: MUTED,
      position: { x: center, y: titleY + 6 * titleScale + 4 },
    })

    this._world.addChild(shadow, heading, subtitle)

    const save = this._save
    const items: Omit<MenuItem, "text">[] = []
    if (save) {
      items.push({
        id: "continue",
        label: () => `CONTINUE  ${formatClock(save.time)}`,
        activate: () => {
          setStartOptions({ kind: "continue", save })
          this.switchScene("survival")
        },
      })
    }
    items.push(
      {
        id: "new",
        label: () => "NEW GAME",
        activate: () => {
          const seed = Number.parseInt(this._seed, 10)
          clearSave()
          setStartOptions({
            kind: "new",
            seed: Number.isFinite(seed) ? seed : null,
          })
          this.switchScene("survival")
        },
      },
      {
        id: "seed",
        label: () =>
          this._seed
            ? `SEED: ${this._seed}`
            : this._menu[this._selected]?.id === "seed"
              ? "SEED: TYPE DIGITS"
              : "SEED: RANDOM",
        activate: () => {
          this._seed = ""
          this._refreshLabels()
        },
      },
      {
        id: "music",
        label: () => `MUSIC: ${getSetting("music") ? "ON" : "OFF"}`,
        activate: () => setSetting("music", !getSetting("music")),
      },
      {
        id: "sound",
        label: () => `SOUND: ${getSetting("sound") ? "ON" : "OFF"}`,
        activate: () => setSetting("sound", !getSetting("sound")),
      },
      {
        id: "aiTalk",
        label: () => `AI TALK: ${getSetting("aiTalk") ? "ON" : "OFF"}`,
        activate: () => setSetting("aiTalk", !getSetting("aiTalk")),
      },
    )
    const top = titleY + 6 * titleScale + 16
    const bottom = this._height - 14 - (this._width < 256 ? 18 : 0)
    const fits = (scale: number) =>
      6 * TITLE_MENU_LINE * scale <= (bottom - top) * 0.6
    const menuScale = fits(2) ? 2 : 1
    this._menuScale = menuScale
    const lineHeight = TITLE_MENU_LINE * menuScale
    const menuY = Math.round(
      (top + bottom - (items.length - 1) * lineHeight) / 2,
    )
    this._menu = items.map((item, index) => {
      const text = pixelText({
        text: item.label(),
        anchor: { x: 0, y: 0.5 },
        scale: menuScale,
        position: {
          x: center - 5 * 6 * menuScale,
          y: menuY + index * lineHeight,
        },
      })
      text.eventMode = "static"
      text.cursor = "pointer"
      text.on("pointerover", () => this._select(index))
      text.on("pointertap", () => {
        this._select(index)
        sfx.click()
        item.activate()
      })
      this._world.addChild(text)
      return { ...item, text }
    })

    this._cursor = pixelText({
      text: ">",
      anchor: { x: 0, y: 0.5 },
      scale: menuScale,
      tint: MENU_ACTIVE,
    })
    this._world.addChild(this._cursor)

    const hintLines: string[] = []
    for (const part of ["Z/S CHOOSE", "ENTER/E SELECT", "0-9 SEED"]) {
      const last = hintLines.length - 1
      const joined = `${hintLines[last]}  ·  ${part}`
      if (last >= 0 && joined.length * 6 <= this._width - 4) {
        hintLines[last] = joined
      } else hintLines.push(part)
    }
    hintLines.forEach((line, index) => {
      this._world.addChild(
        pixelText({
          text: line,
          anchor: { x: 0.5, y: 1 },
          tint: MUTED,
          position: {
            x: center,
            y: this._height - 2 - (hintLines.length - 1 - index) * 9,
          },
        }),
      )
    })

    this._select(this._selected)
  }

  private _drawScanlines(width: number, height: number): void {
    this._scanlines.clear()
    const thickness = Math.max(1, Math.floor(this._pixel / 2))
    for (let y = 0; y < height; y += this._pixel) {
      this._scanlines.rect(0, y + this._pixel - thickness, width, thickness)
    }
    this._scanlines.fill({ color: 0x000000, alpha: 0.22 })
  }

  private _move(step: number): void {
    const count = this._menu.length
    this._select((this._selected + step + count) % count)
  }

  private _select(index: number): void {
    if (index !== this._selected) sfx.hover()
    this._selected = index
    this._refreshLabels()
    this._menu.forEach((item, i) => {
      item.text.tint = i === index ? MENU_ACTIVE : MENU_IDLE
    })

    const selected = this._menu[index]
    if (!selected) return

    this._cursor.position.set(
      selected.text.x - 8 * this._menuScale,
      selected.text.y,
    )
    this._clock = 0
  }

  private _onMusicChange(): void {
    this._refreshLabels()
  }

  private _refreshLabels(): void {
    for (const item of this._menu) item.text.text = item.label()
  }
}

function formatClock(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}
