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
import { characteristics } from "../data/characteristics.ts"
import { type KnowledgeName, knowledges } from "../data/knowledges.ts"
import {
  attitudes,
  behaviours,
  controlPolicies,
  fleeThresholds,
  type OrderKind,
  orderKinds,
  watchDirections,
} from "../data/orders.ts"
import type Survival from "../scenes/Survival.ts"
import { LESSON_DURATION_MS, PLAN_MAX_ACTIONS } from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { memberColor } from "../world/PlanMarkers.ts"
import type Survivor from "../world/Survivor.ts"
import type { SurvivorTask } from "../world/Survivor.ts"
import { palette } from "./palette.ts"
import { PIXEL_FONT_SIZE, pixelText } from "./pixelFont.ts"

const SCALE = 2
const LINE = PIXEL_FONT_SIZE * SCALE + 4
const PANEL_WIDTH = 660
const PANEL_MARGIN = 12
const LABEL_WIDTH = 220
const MAX_ROWS = 11

const WHITE = palette.idle
const MUTED = palette.muted
const HIGHLIGHT = palette.active

type Row = {
  label: string
  value: string
  cycle: (step: number) => void
}

type LessonOption = { knowledge: KnowledgeName; teacher: Survivor }

const orderCycle = Object.keys(orderKinds) as OrderKind[]

/**
 * Planning menu (Tab / Start): pauses the game, keeps the world visible and
 * sets each survivor's order, auto-mode preferences and plan (next actions
 * picked with the mouse in the world).
 */
export default class Planner extends Entity {
  private readonly _container = new Container({
    label: "planner",
    visible: false,
  })
  private readonly _background = new Graphics()
  private readonly _title = this._text(HIGHLIGHT)
  private readonly _labels: BitmapText[] = []
  private readonly _values: BitmapText[] = []
  private readonly _details = this._text(MUTED)
  private readonly _help = this._text(MUTED)
  private _memberIndex = 0
  private _cursor = 0
  private _rows: Row[] = []

  public constructor(private readonly _scene: Survival) {
    super()
  }

  public override async onSetup(): Promise<void> {
    this._container.eventMode = "static"
    this._background.eventMode = "static"
    this._background.on("pointertap", (event: FederatedPointerEvent) =>
      event.stopPropagation(),
    )
    this._container.addChild(
      this._background,
      this._title,
      this._details,
      this._help,
    )

    for (let i = 0; i < MAX_ROWS; i++) {
      const label = this._text(MUTED)
      const value = this._text(WHITE)
      value.eventMode = "static"
      value.cursor = "pointer"
      value.on("pointertap", (event: FederatedPointerEvent) => {
        event.stopPropagation()
        this._cursor = i
        this._rows[i]?.cycle(event.button === 2 ? -1 : 1)
        this._refresh()
      })
      this._labels.push(label)
      this._values.push(value)
      this._container.addChild(label, value)
    }

    this._title.text = "PLANNING · PAUSED"
    this._help.text = [
      "Click a zombie: attack · furniture: search",
      "ground: go there · survivor: plan for them",
      "Z/S row · Q/D change · W/X member · Tab resume",
    ].join("\n")

    this._scene.container.addChild(this._container)
  }

  public override onUpdate(_ticker: Ticker): void {
    if (!this._container.visible) return

    if (input.isActionJustPressed(GameAction.Cancel)) {
      this._scene.setPaused(false)
      return
    }

    const rows = this._rows.length
    if (input.isActionJustPressed(GameAction.MoveUp)) {
      this._cursor = (this._cursor - 1 + rows) % rows
    }
    if (input.isActionJustPressed(GameAction.MoveDown)) {
      this._cursor = (this._cursor + 1) % rows
    }
    if (input.isActionJustPressed(GameAction.MoveLeft)) this._cycle(-1)
    if (
      input.isActionJustPressed(GameAction.MoveRight) ||
      input.isActionJustPressed(GameAction.Action) ||
      input.isActionJustPressed(GameAction.Select)
    ) {
      this._cycle(1)
    }
    if (input.isActionJustPressed(GameAction.NextSurvivor)) this._member(1)
    if (input.isActionJustPressed(GameAction.PreviousSurvivor)) {
      this._member(-1)
    }

    this._refresh()
  }

  public override onDestroy(): void {
    this._container.destroy({ children: true })
  }

  public open(): void {
    const members = this._members()
    const selected = this._scene.selectedSurvivor
    const index = selected ? members.indexOf(selected) : -1
    this._memberIndex = Math.max(0, index)
    this._cursor = 0
    this._container.visible = true
    this._focusCamera()
    this._refresh()
  }

  public close(): void {
    this._container.visible = false
  }

  /**
   * Survivor whose plan and settings are being edited.
   */
  public get member(): Survivor | null {
    const members = this._members()
    return members[this._memberIndex % Math.max(1, members.length)] ?? null
  }

  public focus(survivor: Survivor): void {
    const index = this._members().indexOf(survivor)
    if (index === -1) return
    this._memberIndex = index
    this._focusCamera()
    this._refresh()
  }

  private _focusCamera(): void {
    const member = this.member
    if (!member) return
    const shift = (PANEL_WIDTH + PANEL_MARGIN * 2) / 2
    this._scene.focusCamera({
      x: member.position.x - shift,
      y: member.position.y,
    })
  }

  private _members(): Survivor[] {
    return this._scene.survivors.filter((survivor) => survivor.canAct)
  }

  private _member(step: number): void {
    const count = this._members().length
    if (count === 0) return
    this._memberIndex = (this._memberIndex + step + count) % count
    this._focusCamera()
  }

  private _cycle(step: number): void {
    this._rows[this._cursor]?.cycle(step)
  }

  private _refresh(): void {
    const members = this._members()
    const survivor = members[this._memberIndex % Math.max(1, members.length)]
    this._rows = survivor ? this._buildRows(survivor, members) : []
    this._cursor = Math.min(this._cursor, Math.max(0, this._rows.length - 1))
    this._layout(survivor ?? null)
  }

  private _buildRows(survivor: Survivor, members: Survivor[]): Row[] {
    const preferences = survivor.preferences
    const order = survivor.order
    const lessons = lessonOptions(survivor, members)
    const rows: Row[] = [
      {
        label: "Member",
        value: `${survivor.preset.displayName}${survivor.selected ? " (you)" : ""}`,
        cycle: (step) => this._member(step),
      },
      {
        label: "Order",
        value: orderKinds[order.kind],
        cycle: (step) => {
          let index = orderCycle.indexOf(order.kind)
          for (let i = 0; i < orderCycle.length; i++) {
            index = (index + step + orderCycle.length) % orderCycle.length
            const kind = orderCycle[index]
            if (kind !== "learn") {
              if (kind) survivor.setOrder(kind)
              return
            }
            const lesson = lessons[0]
            if (lesson) {
              startLesson(survivor, lesson)
              return
            }
          }
        },
      },
    ]

    if (order.kind === "watchCone") {
      rows.push({
        label: "Direction",
        value: watchDirections[order.direction] ?? "",
        cycle: (step) =>
          survivor.setOrder(
            "watchCone",
            (order.direction + step + watchDirections.length) %
              watchDirections.length,
          ),
      })
    }

    rows.push({
      label: "Tasks",
      value: `${survivor.plan.length}/${PLAN_MAX_ACTIONS}${survivor.tasksPaused ? " paused" : ""}`,
      cycle: (step) => {
        if (step < 0) survivor.plan.pop()
        else survivor.plan.length = 0
      },
    })

    rows.push(
      {
        label: "Repeat",
        value: preferences.repeatTasks ? "Loop the tasks" : "Once",
        cycle: () => {
          preferences.repeatTasks = !preferences.repeatTasks
        },
      },
      {
        label: "If controlled",
        value: controlPolicies[preferences.onControl],
        cycle: (step) => {
          preferences.onControl = cycleKey(
            controlPolicies,
            preferences.onControl,
            step,
          )
        },
      },
    )

    const lesson = survivor.knowledges.lesson
    const teacher = survivor.teacher
    rows.push({
      label: "Lesson",
      value:
        lesson && teacher
          ? `${knowledges[lesson.knowledge].displayName} with ${teacher.preset.displayName} ${Math.floor((lesson.elapsedMs / LESSON_DURATION_MS) * 100)}%`
          : lessons.length > 0
            ? `None (${lessons.length} available)`
            : "None available",
      cycle: (step) => {
        const options: (LessonOption | null)[] = [null, ...lessons]
        const current = options.findIndex(
          (option) =>
            option !== null &&
            option.knowledge === lesson?.knowledge &&
            option.teacher === teacher,
        )
        const next =
          options[
            (Math.max(0, current) + step + options.length) % options.length
          ]
        if (next) startLesson(survivor, next)
        else if (order.kind === "learn") survivor.setOrder("none")
      },
    })

    rows.push(
      {
        label: "Default",
        value: behaviours[preferences.behaviour],
        cycle: (step) => {
          preferences.behaviour = cycleKey(
            behaviours,
            preferences.behaviour,
            step,
          )
        },
      },
      {
        label: "Attitude",
        value: attitudes[preferences.attitude],
        cycle: (step) => {
          preferences.attitude = cycleKey(attitudes, preferences.attitude, step)
        },
      },
      {
        label: "Firearms",
        value: preferences.firearms ? "Allowed" : "Never",
        cycle: () => {
          preferences.firearms = !preferences.firearms
        },
      },
      {
        label: "Flee below",
        value:
          preferences.fleeBelow === 0
            ? "Never flee"
            : `${Math.round(preferences.fleeBelow * 100)}% health`,
        cycle: (step) => {
          const index = fleeThresholds.indexOf(
            preferences.fleeBelow as (typeof fleeThresholds)[number],
          )
          preferences.fleeBelow =
            fleeThresholds[
              (Math.max(0, index) + step + fleeThresholds.length) %
                fleeThresholds.length
            ] ?? 0
        },
      },
    )

    return rows
  }

  private _layout(survivor: Survivor | null): void {
    const { height } = pixi.screen
    const left = PANEL_MARGIN
    const top = PANEL_MARGIN
    const panelHeight = height - PANEL_MARGIN * 2
    const x = left + 16

    const accent = survivor
      ? memberColor(this._scene.survivors.indexOf(survivor))
      : palette.title
    this._background
      .clear()
      .rect(left + 6, top + 6, PANEL_WIDTH, panelHeight)
      .fill({ color: palette.outline, alpha: 0.6 })
      .rect(left, top, PANEL_WIDTH, panelHeight)
      .fill({ color: palette.panel, alpha: 0.94 })
      .rect(left, top, PANEL_WIDTH, panelHeight)
      .stroke({ color: palette.title, width: 2, alignment: 1 })
      .rect(left + 4, top + 4, PANEL_WIDTH - 8, panelHeight - 8)
      .stroke({ color: palette.plum, width: 2, alignment: 1 })
      .rect(left + 4, top + 4, PANEL_WIDTH - 8, LINE + 14)
      .fill(palette.titleShadow)
      .rect(left + 4, top + LINE + 18, PANEL_WIDTH - 8, 2)
      .fill(accent)
    if (this._rows[this._cursor]) {
      this._background
        .rect(
          left + 8,
          top + 10 + LINE * (this._cursor + 2),
          PANEL_WIDTH - 16,
          LINE,
        )
        .fill({ color: palette.plum, alpha: 0.9 })
    }

    this._title.position.set(x, top + 12)
    this._title.tint = survivor ? accent : HIGHLIGHT

    for (let i = 0; i < MAX_ROWS; i++) {
      const row = this._rows[i]
      const label = this._labels[i]
      const value = this._values[i]
      if (!label || !value) continue
      label.visible = value.visible = row !== undefined
      if (!row) continue
      const y = top + 12 + LINE * (i + 2)
      const active = i === this._cursor
      setText(label, `${active ? "> " : "  "}${row.label}`)
      setText(value, `< ${row.value} >`)
      label.tint = active ? HIGHLIGHT : MUTED
      value.tint = active ? HIGHLIGHT : WHITE
      label.position.set(x, y)
      value.position.set(x + LABEL_WIDTH, y)
    }

    const detailsY = top + 12 + LINE * (Math.max(this._rows.length, 1) + 3)
    const helpY = top + panelHeight - LINE * 3 - 8
    const lines = Math.max(0, Math.floor((helpY - detailsY) / LINE) - 1)
    this._details.position.set(x, detailsY)
    setText(
      this._details,
      survivor
        ? details(survivor).split("\n").slice(0, lines).join("\n")
        : "No one can act",
    )
    this._help.position.set(x, helpY)
  }

  private _text(tint: number): BitmapText {
    return pixelText({
      tint,
      scale: SCALE,
      style: { lineHeight: LINE },
    })
  }
}

function lessonOptions(student: Survivor, members: Survivor[]): LessonOption[] {
  const options: LessonOption[] = []
  for (const teacher of members) {
    if (teacher === student) continue
    for (const knowledge of teacher.knowledges.known) {
      if (student.knowledges.canLearn(knowledge, teacher.knowledges) === null) {
        options.push({ knowledge, teacher })
      }
    }
  }
  return options
}

function startLesson(student: Survivor, option: LessonOption): void {
  if (student.startLesson(option.knowledge, option.teacher) === null) {
    student.setOrder("learn")
  }
}

function cycleKey<T extends string>(
  record: Record<T, string>,
  current: T,
  step: number,
): T {
  const keys = Object.keys(record) as T[]
  const index = keys.indexOf(current)
  return keys[(index + step + keys.length) % keys.length] ?? current
}

function details(survivor: Survivor): string {
  const stats = survivor.preset.characteristics
  const names = Object.keys(characteristics) as (keyof typeof characteristics)[]
  const statLines: string[] = []
  for (let i = 0; i < names.length; i += 3) {
    statLines.push(
      names
        .slice(i, i + 3)
        .map((name) => `${characteristics[name].displayName} ${stats[name]}`)
        .join(" · "),
    )
  }
  const known = [...survivor.knowledges.known]
    .map((name) => knowledges[name].displayName)
    .join(", ")
  const needs = [...survivor.knowledges.needs]
    .map((name) => knowledges[name].displayName)
    .join(", ")

  const plan = survivor.plan.map(
    (step, index) => `${index + 1}. ${describeStep(step)}`,
  )

  return [
    plan.length > 0 ? "Tasks:" : "Tasks: click in the world to add some",
    ...plan,
    "",
    backgrounds[survivor.preset.background].displayName,
    ...statLines,
    `Knows: ${known || "nothing special"}`,
    `Needs: ${needs || "nothing"}`,
  ].join("\n")
}

function describeStep(step: SurvivorTask): string {
  switch (step.kind) {
    case "attack":
      return "Attack target"
    case "move":
      return "Go there"
    case "search":
      return `Search the ${step.spot.kind}`
    case "care":
      return `Treat ${step.patient.preset.displayName}`
    case "build":
      return `${step.site.built ? "Repair" : "Build"} the ${step.site.definition.displayName.toLowerCase()}`
    case "talk":
      return `Talk to ${step.stranger.preset.displayName}`
    case "salvage":
      return "Take apart"
  }
}

function setText(text: BitmapText, value: string): void {
  if (text.text !== value) text.text = value
}
