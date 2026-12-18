import {
  type BitmapText,
  Container,
  type FederatedPointerEvent,
  Graphics,
  type Ticker,
} from "pixi.js"
import { jev } from "../ai/jev.ts"
import { strangerPrompt } from "../ai/lines.ts"
import { llm } from "../ai/llm.ts"
import {
  blendWithRules,
  parseJudgement,
  type RecruitContext,
  type RecruitJudgement,
  recruitPrompt,
  rulesJudgement,
  type TranscriptLine,
} from "../ai/recruit.ts"
import { sfx } from "../audio/sfx.ts"
import { voices } from "../audio/voice.ts"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import { backgrounds } from "../data/backgrounds.ts"
import { type ItemStacks, items } from "../data/items.ts"
import {
  type LineKey,
  lineKeys,
  type VoiceName,
  voiceLines,
  voiceOf,
} from "../data/voices.ts"
import type Survival from "../scenes/Survival.ts"
import { HUNGRY_THRESHOLD, MAX_TROOP_SIZE } from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import {
  type Answer,
  answerTrust,
  baseTrust,
  type Question,
  type QuestionId,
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
const MAX_OPTIONS = 7

const QUESTION_LINES: Record<QuestionId, LineKey> = {
  walkers: "askWalkers",
  people: "askPeople",
  why: "askWhy",
}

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
  private _tips = 0
  private _voice: VoiceName = "drifter"
  private _transcript: TranscriptLine[] = []
  private _judgement: RecruitJudgement | null = null
  private _judging = 0
  private _joinOption: Option | null = null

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
    this._tips = 0
    this._voice = voiceOf(stranger.preset.sprite, stranger.hostile)
    this._transcript = []
    this._judgement = null
    this._judging++
    voices.preload(this._voice, lineKeys)
    speaker.lookAt(stranger.position)
    stranger.lookAt(speaker.position)
    speaker.velocity.set(0, 0)
    stranger.velocity.set(0, 0)
    this._container.visible = true
    sfx.open()
    if (stranger.talked) {
      this._outcome([stranger.trust < 0 ? "againCold" : "again", "whatNow"])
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
    this._ask("greet")
  }

  public close(): void {
    if (this._container.visible) sfx.close()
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
    if (input.isActionJustPressed(GameAction.Cancel)) this._leave()
    else if (input.isActionJustPressed(GameAction.MoveUp)) {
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
    voices.stop()
    this._container.destroy({ children: true })
  }

  /**
   * The stranger says `keys` (voiced) and the dialogue shows them.
   */
  private _say(keys: LineKey[], options: Option[]): void {
    const lines = keys.map((key) => ({
      key,
      text: voiceLines[this._voice][key],
    }))
    void voices.say(this._voice, lines)
    const said = lines.map((line) => line.text).join(" ")
    this._transcript.push({ by: "stranger", text: said })
    this._show(`"${said}"`, options)
  }

  /**
   * A minor line written by the local model in the stranger's character
   * (murmured, no recording), the same choices staying open.
   */
  private _improvise(topic: "chat" | "advice", options: Option[]): void {
    const stranger = this._stranger
    if (!stranger) return
    this._show("...", options)
    void llm
      .say(
        strangerPrompt(
          {
            name: stranger.preset.displayName,
            job: backgrounds[
              stranger.preset.background
            ].displayName.toLowerCase(),
            temperament: stranger.temperament,
            description: stranger.preset.description,
            trust: stranger.trust,
          },
          topic,
        ),
      )
      .then((line) => {
        if (this._stranger !== stranger || !this.isOpen) return
        if (!line) {
          this._say([this._tips % 2 === 0 ? "tipA" : "tipB"], options)
          return
        }
        voices.murmur(this._voice, line)
        this._transcript.push({ by: "stranger", text: line })
        this._show(`"${line}"`, options)
      })
  }

  private _ask(reaction: LineKey): void {
    const question = this._questions[this._step]
    if (!question) return
    this._say(
      [reaction, QUESTION_LINES[question.id]],
      [
        ...question.answers.map((answer) => ({
          text: answer.text,
          enabled: true,
          choose: () => this._answer(question, answer),
        })),
      ],
    )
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
    this._transcript.push({
      by: "troop",
      text: answer.text,
      note: caught
        ? "a lie, and the stranger saw through it"
        : answer.honest
          ? "true"
          : "a lie, believed",
    })
    this._judge()
    if (question.id === "people") {
      this._claimedKills =
        (answer.honest && this._scene.humanKills > 0) || caught
    }
    const reaction: LineKey = caught
      ? "lie"
      : trust >= 10
        ? "good"
        : trust < 0
          ? "doubt"
          : "okay"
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
      this._say(
        [reaction, "dismiss"],
        [
          {
            text: "Back off",
            enabled: true,
            choose: () => {
              this._scene.makeHostile(stranger)
              stranger.innocent = false
              this.close()
            },
          },
        ],
      )
      return
    }
    this._outcome([reaction, "whatNow"])
  }

  private _outcome(lines: LineKey[]): void {
    const speaker = this._speaker
    const stranger = this._stranger
    if (!speaker || !stranger) return
    const options: Option[] = []
    const troopSize = this._scene.survivors.length
    const full = troopSize >= MAX_TROOP_SIZE
    const join: Option = {
      text: "",
      enabled: !stranger.recruitRefused && !full && stranger.trust >= 0,
      choose: () => this._recruit(this._chance()),
    }
    this._joinOption = join
    this._labelJoin()
    options.push(join)
    if (!this._judgement) this._judge()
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
      text: "Who are you?",
      enabled: true,
      choose: () => this._outcome(["who"]),
    })
    options.push({
      text: "Any advice?",
      enabled: stranger.trust >= 0,
      choose: () => {
        const tip = this._tips++
        if (tip >= 2 && llm.isReady) this._improvise("advice", options)
        else this._outcome([tip % 2 === 0 ? "tipA" : "tipB"])
      },
    })
    if (llm.isReady) {
      options.push({
        text: "Small talk",
        enabled: true,
        choose: () => this._improvise("chat", options),
      })
    }
    options.push({
      text: "Attack",
      enabled: true,
      choose: () => {
        void voices.say(this._voice, [
          { key: "attacked", text: voiceLines[this._voice].attacked },
        ])
        this._scene.makeHostile(stranger)
        this.close()
      },
    })
    options.push({ text: "Leave", enabled: true, choose: () => this._leave() })
    this._say(lines, options)
  }

  private _leave(): void {
    if (this._stranger && (this._stranger.trust ?? 0) >= 0) {
      void voices.say(this._voice, [
        { key: "bye", text: voiceLines[this._voice].bye },
      ])
    }
    this.close()
  }

  /**
   * The chance the stranger joins: the latest judgement (Jev, the local
   * model or the rules), the rules while none came back.
   */
  private _chance(): number {
    return this._judgement?.chance ?? this._context()?.rulesChance ?? 0
  }

  private _labelJoin(): void {
    const join = this._joinOption
    const stranger = this._stranger
    if (!join || !stranger) return
    const full = this._scene.survivors.length >= MAX_TROOP_SIZE
    const judge = this._judgement
    const by =
      judge?.by === "jev"
        ? " JEV"
        : judge?.by === "llm"
          ? " AI"
          : judge
            ? ""
            : "..."
    join.text = stranger.recruitRefused
      ? "Join us (refused)"
      : full
        ? "Join us (troop full)"
        : `Join us (${Math.round(this._chance() * 100)}%${by})`
  }

  /**
   * Asks for a fresh chance after every exchange: Jev first, else the
   * local model (kept close to the rules), else the rules alone.
   */
  private _judge(): void {
    const context = this._context()
    if (!context) return
    const token = ++this._judging
    const stranger = this._stranger
    void (async () => {
      let judgement: RecruitJudgement = rulesJudgement(context)
      const decided = await jev.recruitChance(context)
      if (decided) judgement = { ...decided, by: "jev" }
      else if (llm.isReady) {
        const answer = await llm.say(recruitPrompt(context), 24)
        const parsed = answer ? parseJudgement(answer) : null
        if (parsed) {
          judgement = {
            chance: blendWithRules(context.rulesChance, parsed.chance),
            reason: parsed.reason,
            by: "llm",
          }
        }
      }
      if (token !== this._judging || this._stranger !== stranger) return
      this._judgement = judgement
      this._labelJoin()
      if (this.isOpen) this._refresh()
    })()
  }

  private _context(): RecruitContext | null {
    const speaker = this._speaker
    const stranger = this._stranger
    if (!speaker || !stranger) return null
    const scene = this._scene
    const troop = scene.survivors.filter((member) => member.isAlive)
    const bag = speaker.bag
    const count = (property: "nutrition" | "healing") =>
      bag
        .entries()
        .filter(([name]) => (items[name][property] ?? 0) > 0)
        .reduce((sum, [, amount]) => sum + amount, 0)
    const job = (survivor: Survivor) =>
      backgrounds[survivor.preset.background].displayName.toLowerCase()
    const characteristics = speaker.preset.characteristics
    return {
      stranger: {
        name: stranger.preset.displayName,
        job: job(stranger),
        temperament: stranger.temperament,
        description: stranger.preset.description,
        trust: stranger.trust,
      },
      speaker: {
        name: speaker.preset.displayName,
        job: job(speaker),
        diplomacy: characteristics.diplomacy,
        leadership: characteristics.leadership,
        charisma: characteristics.charisma,
      },
      troop: {
        size: scene.survivors.length,
        max: MAX_TROOP_SIZE,
        wounded: troop.filter(
          (member) => member.health < member.maxHealth * 0.6,
        ).length,
        hungry: troop.filter((member) => member.satiety < HUNGRY_THRESHOLD)
          .length,
        food: count("nutrition"),
        ammo: bag.count("pistolAmmo"),
        medical: count("healing"),
        camp: scene.camp.center !== null,
        walkersKilled: scene.kills,
        peopleKilled: scene.humanKills,
        minutesSurvived: Math.round(scene.time / 60_000),
      },
      transcript: this._transcript,
      rulesChance: recruitChance(
        stranger.trust,
        characteristics,
        scene.survivors.length,
      ),
    }
  }

  private _recruit(chance: number): void {
    const stranger = this._stranger
    if (!stranger) return
    if (Math.random() < chance) {
      this._say(
        ["joinYes"],
        [
          {
            text: "Welcome to the troop",
            enabled: true,
            choose: () => {
              this._scene.recruit(stranger)
              sfx.good()
              this.close()
            },
          },
        ],
      )
      return
    }
    this._transcript.push({ by: "troop", text: "Join us." })
    stranger.recruitRefused = true
    stranger.trust -= 10
    this._outcome(["joinNo"])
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
    sfx.pickup()
    this._outcome(["deal"])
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
    if (!option?.enabled) return
    sfx.click()
    option.choose()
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
