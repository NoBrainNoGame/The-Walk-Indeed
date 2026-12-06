import {
  type BitmapText,
  Container,
  type FederatedPointerEvent,
  Graphics,
  type Ticker,
} from "pixi.js"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import { backgrounds } from "../data/backgrounds.ts"
import { type ItemStacks, items } from "../data/items.ts"
import type Survival from "../scenes/Survival.ts"
import { MAX_TROOP_SIZE } from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import {
  type Answer,
  answerTrust,
  baseTrust,
  type Question,
  questions,
  recruitChance,
  type TradeOffer,
  tradeOffer,
} from "../world/diplomacy.ts"
import type Survivor from "../world/Survivor.ts"
import { palette } from "./palette.ts"
import { PIXEL_FONT_SIZE, pixelText } from "./pixelFont.ts"

const SCALE = 2
const LINE = PIXEL_FONT_SIZE * SCALE + 6
const WIDTH = 620
const PADDING = 18
const MAX_OPTIONS = 5

type Option = { text: string; enabled: boolean; choose: () => void }

/**
 * Talking with a stranger (the world waits): the three emblematic
 * questions, answered honestly or not, build its trust; then recruit,
 * trade, attack or leave.
 */
export default class Dialogue extends Entity {
  private readonly _container = new Container({
    label: "dialogue",
    visible: false,
  })
  private readonly _frame = new Graphics()
  private readonly _title = this._text(palette.title)
  private readonly _subtitle = this._text(palette.muted)
  private readonly _speech = this._text(palette.idle)
  private readonly _trust = new Graphics()
  private readonly _trustText = this._text(palette.muted)
  private readonly _rows: BitmapText[] = []
  private _options: Option[] = []
  private _cursor = 0
  private _speaker: Survivor | null = null
  private _stranger: Survivor | null = null
  private _questions: Question[] = []
  private _step = 0
  private _claimedKills = false
  private _traded = false

  public constructor(private readonly _scene: Survival) {
    super()
  }

  public get isOpen(): boolean {
    return this._container.visible
  }

  public override async onSetup(): Promise<void> {
    this._speech.style.wordWrap = true
    this._speech.style.wordWrapWidth = WIDTH - PADDING * 2
    this._container.eventMode = "static"
    this._frame.eventMode = "static"
    this._frame.on("pointertap", (event: FederatedPointerEvent) =>
      event.stopPropagation(),
    )
    this._container.addChild(
      this._frame,
      this._trust,
      this._title,
      this._subtitle,
      this._speech,
      this._trustText,
    )
    for (let i = 0; i < MAX_OPTIONS; i++) {
      const row = this._text(palette.idle)
      row.eventMode = "static"
      row.cursor = "pointer"
      row.on("pointerover", () => {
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

  public open(speaker: Survivor, stranger: Survivor): void {
    this._speaker = speaker
    this._stranger = stranger
    this._traded = false
    this._cursor = 0
    speaker.lookAt(stranger.position)
    stranger.lookAt(speaker.position)
    speaker.velocity.set(0, 0)
    stranger.velocity.set(0, 0)
    this._container.visible = true
    if (stranger.talked) {
      this._outcome(stranger.trust < 0 ? "What now?" : "Good to see you again.")
      return
    }
    stranger.trust = baseTrust(
      stranger.temperament,
      speaker.preset.characteristics,
    )
    this._questions = questions({
      walkers: this._scene.kills,
      people: this._scene.humanKills,
    })
    this._step = 0
    this._claimedKills = false
    this._ask("Hold it right there.")
  }

  public close(): void {
    this._container.visible = false
    this._speaker = null
    this._stranger = null
  }

  public override onUpdate(_ticker: Ticker): void {
    if (!this.isOpen) return
    const stranger = this._stranger
    if (!stranger?.canAct || stranger.hostile) {
      this.close()
      return
    }
    const count = this._options.length
    if (input.isActionJustPressed(GameAction.Cancel)) this.close()
    else if (input.isActionJustPressed(GameAction.MoveUp)) {
      this._cursor = (this._cursor - 1 + count) % count
    } else if (input.isActionJustPressed(GameAction.MoveDown)) {
      this._cursor = (this._cursor + 1) % count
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

  private _ask(reaction: string): void {
    const question = this._questions[this._step]
    if (!question) return
    this._show(`"${reaction} ${question.text}"`, [
      ...question.answers.map((answer) => ({
        text: answer.text,
        enabled: true,
        choose: () => this._answer(question, answer),
      })),
    ])
  }

  private _answer(question: Question, answer: Answer): void {
    const speaker = this._speaker
    const stranger = this._stranger
    if (!speaker || !stranger) return
    const { trust, caught } = answerTrust(
      answer,
      stranger.preset.characteristics,
      speaker.preset.characteristics,
      Math.random(),
    )
    stranger.trust += trust
    if (question.id === "people") {
      this._claimedKills =
        (answer.honest && this._scene.humanKills > 0) || caught
    }
    const reaction = caught
      ? "You're lying."
      : trust >= 10
        ? "Good."
        : trust < 0
          ? "Hm."
          : "Okay."
    this._step++
    if (this._questions[this._step]?.id === "why" && !this._claimedKills) {
      this._step++
    }
    if (this._step < this._questions.length) {
      this._ask(reaction)
      return
    }
    stranger.talked = true
    if (stranger.trust < -30) {
      this._show(`"${reaction} Get out of here. Now."`, [
        {
          text: "Leave",
          enabled: true,
          choose: () => {
            this._scene.makeHostile(stranger)
            stranger.innocent = false
            this.close()
          },
        },
      ])
      return
    }
    this._outcome(`${reaction} So what do you want?`)
  }

  private _outcome(line: string): void {
    const speaker = this._speaker
    const stranger = this._stranger
    if (!speaker || !stranger) return
    const options: Option[] = []
    const troopSize = this._scene.survivors.length
    const chance = recruitChance(
      stranger.trust,
      speaker.preset.characteristics,
      troopSize,
    )
    const full = troopSize >= MAX_TROOP_SIZE
    options.push({
      text: stranger.recruitRefused
        ? "Join us (refused)"
        : full
          ? "Join us (troop full)"
          : `Join us (${Math.round(chance * 100)}%)`,
      enabled: !stranger.recruitRefused && !full && stranger.trust >= 0,
      choose: () => this._recruit(chance),
    })
    const offer =
      stranger.trust >= 0 && !this._traded
        ? tradeOffer(
            stacks(stranger),
            stacks(speaker),
            stranger.trust,
            speaker.preset.characteristics.diplomacy,
          )
        : null
    options.push({
      text: offer ? `Trade: ${describe(offer)}` : "Trade (nothing to offer)",
      enabled: offer !== null,
      choose: () => offer && this._trade(offer),
    })
    options.push({
      text: "Attack",
      enabled: true,
      choose: () => {
        this._scene.makeHostile(stranger)
        this.close()
      },
    })
    options.push({ text: "Leave", enabled: true, choose: () => this.close() })
    this._show(`"${line}"`, options)
  }

  private _recruit(chance: number): void {
    const stranger = this._stranger
    if (!stranger) return
    if (Math.random() < chance) {
      this._scene.recruit(stranger)
      this.close()
      return
    }
    stranger.recruitRefused = true
    stranger.trust -= 10
    this._outcome("I'm better off on my own.")
  }

  private _trade(offer: TradeOffer): void {
    const speaker = this._speaker
    const stranger = this._stranger
    if (!speaker || !stranger) return
    const [give, giveCount] = offer.give
    const [want, wantCount] = offer.want
    speaker.inventory.remove(want, wantCount)
    stranger.inventory.add(want, wantCount)
    const removed = stranger.inventory.remove(give, giveCount)
    const added = speaker.inventory.add(give, removed)
    if (added < removed) stranger.inventory.add(give, removed - added)
    stranger.trust += 5
    this._traded = true
    this._outcome("Deal. Anything else?")
  }

  private _show(speech: string, options: Option[]): void {
    this._speech.text = speech
    this._options = options
    this._cursor = Math.min(this._cursor, options.length - 1)
    const first = options.findIndex((option) => option.enabled)
    if (!options[this._cursor]?.enabled && first !== -1) this._cursor = first
    this._refresh()
  }

  private _choose(): void {
    const option = this._options[this._cursor]
    if (option?.enabled) option.choose()
  }

  private _refresh(): void {
    const stranger = this._stranger
    if (!stranger) return
    const { width, height } = pixi.screen
    const background = backgrounds[stranger.preset.background].displayName
    this._title.text = stranger.preset.displayName.toUpperCase()
    this._subtitle.text =
      `${background} · ${stranger.temperament}`.toUpperCase()
    this._trustText.text = `TRUST ${stranger.trust}`

    const x = PADDING
    let y = PADDING
    this._title.position.set(x, y)
    y += LINE
    this._subtitle.position.set(x, y)
    y += LINE + 6
    this._speech.position.set(x, y)
    y += this._speech.height + 12
    this._rows.forEach((row, index) => {
      const option = this._options[index]
      row.visible = option !== undefined
      if (!option) return
      const active = index === this._cursor
      row.text = `${active ? ">" : " "} ${index + 1}. ${option.text}`
      row.tint = !option.enabled
        ? palette.muted
        : active
          ? palette.active
          : palette.idle
      row.position.set(x, y)
      y += LINE
    })
    const panelHeight = y + PADDING
    this._trustText.position.set(WIDTH - PADDING - 150, PADDING)
    const share = Math.max(0, Math.min(1, (stranger.trust + 50) / 150))
    this._trust
      .clear()
      .rect(WIDTH - PADDING - 150, PADDING + LINE, 150, 8)
      .fill(palette.outline)
      .rect(WIDTH - PADDING - 150, PADDING + LINE, 150 * share, 8)
      .fill(stranger.trust < 0 ? palette.title : palette.good)

    this._frame
      .clear()
      .rect(4, 4, WIDTH, panelHeight)
      .fill({ color: palette.outline, alpha: 0.6 })
      .rect(0, 0, WIDTH, panelHeight)
      .fill({ color: palette.panel, alpha: 0.95 })
      .rect(0, 0, WIDTH, panelHeight)
      .stroke({ color: palette.title, width: 2, alignment: 1 })
      .rect(4, 4, WIDTH - 8, panelHeight - 8)
      .stroke({ color: palette.plum, width: 2, alignment: 1 })
    this._container.position.set(
      Math.round((width - WIDTH) / 2),
      Math.round(height - panelHeight - 90),
    )
  }

  private _text(tint: number): BitmapText {
    const text = pixelText({ text: "", scale: SCALE })
    text.tint = tint
    return text
  }
}

function stacks(survivor: Survivor): ItemStacks {
  return Object.fromEntries(survivor.inventory.entries())
}

function describe(offer: TradeOffer): string {
  const [give, giveCount] = offer.give
  const [want, wantCount] = offer.want
  return `${giveCount} ${items[give].displayName} for ${wantCount} ${items[want].displayName}`
}
