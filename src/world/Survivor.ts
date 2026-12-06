import {
  Assets,
  Container,
  Graphics,
  type PointData,
  Sprite,
  Text,
  type Texture,
  type Ticker,
} from "pixi.js"
import { OutlineFilter } from "pixi-filters"
import { input } from "../core/input.ts"
import type { ActionName } from "../data/actions.ts"
import { backgrounds } from "../data/backgrounds.ts"
import {
  type CharacterName,
  type CharacterPreset,
  characters,
} from "../data/characters.ts"
import type { KnowledgeName } from "../data/knowledges.ts"
import type Survival from "../scenes/Survival.ts"
import { LESSON_FOLLOW_DISTANCE, SURVIVOR_SPEED } from "../utils/constants.ts"
import { dist } from "../utils/math.ts"
import Character from "./Character.ts"
import Knowledges, { type LessonRefusal } from "./Knowledges.ts"

const selectionFilter = new OutlineFilter({ thickness: 2, color: 0xff0000 })

export default class Survivor extends Character {
  public override speed = SURVIVOR_SPEED
  public readonly preset: CharacterPreset
  public readonly knowledges: Knowledges

  private _selected = false
  private _teacher: Survivor | null = null
  private readonly _soundVisualizer = new Graphics({ cullable: true })
  private readonly _actionBubble = new Container({
    position: { x: 11, y: -44 },
    visible: false,
  })
  private readonly _actionBubbleText = new Text({
    position: { x: 8, y: 9 },
    style: { fill: 0x000000, fontSize: 12 },
  })

  public constructor(
    world: Survival,
    presetName: CharacterName,
    initialPosition: PointData,
  ) {
    super(world, "human", initialPosition)
    this.preset = characters[presetName]
    this.knowledges = new Knowledges(
      backgrounds[this.preset.background].knowledges,
    )
  }

  /**
   * Starts learning `knowledge` from `teacher`; time only counts while the
   * student stays close to the teacher.
   */
  public startLesson(
    knowledge: KnowledgeName,
    teacher: Survivor,
  ): LessonRefusal | null {
    const refusal = this.knowledges.startLesson(knowledge, teacher.knowledges)
    if (refusal === null) this._teacher = teacher
    return refusal
  }

  public cancelLesson(): void {
    this.knowledges.cancelLesson()
    this._teacher = null
  }

  public get selected(): boolean {
    return this._selected
  }

  public set selected(value: boolean) {
    this._selected = value
    if (this._sprite) this._sprite.filters = value ? [selectionFilter] : []
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = this.preset.displayName

    this._sprite.eventMode = "static"
    this._sprite.cursor = "pointer"
    this._sprite.on("pointertap", () => this._world.select(this))
    this.selected = this._selected

    this._actionBubble.addChild(
      new Sprite(await Assets.load<Texture>("/assets/action-bubble.png")),
      this._actionBubbleText,
    )
    this.container.addChild(this._actionBubble)

    this._soundVisualizer.position.copyFrom(this.position)
    this._world.debugStage.addChild(this._soundVisualizer)

    this.on("actionChange", this._onActionChange, this)
  }

  public override onUpdate(ticker: Ticker): void {
    super.onUpdate(ticker)

    if (this._selected) this.velocity.copyFrom(input.movement)
    else this.velocity.set(0, 0)

    this.move(ticker)
    this._followLesson(ticker)

    this._soundVisualizer.position.copyFrom(this.position)
  }

  public override onDestroy(): void {
    super.onDestroy()
    this._soundVisualizer.destroy()
  }

  private _followLesson(ticker: Ticker): void {
    const teacher = this._teacher
    if (!teacher) return

    if (teacher.isDestroyed) {
      this.cancelLesson()
      return
    }

    if (dist(this.position, teacher.position) > LESSON_FOLLOW_DISTANCE) return

    const learned = this.knowledges.followLesson(ticker.deltaMS)

    if (learned) {
      this._teacher = null
      this.emit("knowledgeLearned", learned)
    }
  }

  private _onActionChange(action: ActionName): void {
    this._soundVisualizer
      .clear()
      .circle(0, 0, this.soundRadius)
      .fill({ color: 0xff0000, alpha: 0.1 })

    this._actionBubbleText.text = action
    this._actionBubble.visible = true
  }
}
