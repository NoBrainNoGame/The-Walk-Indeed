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
const LABEL_WIDTH = 200
const CHIP_PAD = 6
const CHIP_HEIGHT = LINE + 2
const ROW = CHIP_HEIGHT + 2
const GAP = 6

const WHITE = palette.idle
const MUTED = palette.muted
const HIGHLIGHT = palette.active

type Row = {
  label: string
  value: string
  cycle: (step: number) => void
}

type NavItem = { kind: "setting"; row: Row } | { kind: "task"; index: number }

type ChipStyle = {
  color?: number
  active?: boolean
  enabled?: boolean
  framed?: boolean
}

type LessonOption = { knowledge: KnowledgeName; teacher: Survivor }

const orderCycle = Object.keys(orderKinds) as OrderKind[]

/**
 * A clickable label in the planner, framed like the HUD key caps; lights
 * up under the pointer.
 */
class Chip {
  public readonly container = new Container({
    eventMode: "static",
    cursor: "pointer",
  })
  public onTap: (() => void) | null = null
  private readonly _frame = new Graphics()
  private readonly _text = pixelText({ scale: SCALE })
  private _hover = false
  private _key = ""
  private _style: Required<ChipStyle> = {
    color: WHITE,
    active: false,
    enabled: true,
    framed: true,
  }

  public constructor() {
    this.container.addChild(this._frame, this._text)
    this.container.on("pointertap", (event: FederatedPointerEvent) => {
      event.stopPropagation()
      if (this._style.enabled) {
        sfx.click()
        this.onTap?.()
      }
    })
    this.container.on("pointerover", () => {
      if (this._style.enabled) sfx.hover()
      this._hover = true
      this._draw()
    })
    this.container.on("pointerout", () => {
      this._hover = false
      this._draw()
    })
  }

  public get hovered(): boolean {
    return this._hover
  }

  /**
   * Shows the chip at (x, y); returns its width.
   */
  public show(label: string, x: number, y: number, style: ChipStyle): number {
    this._style = {
      color: style.color ?? WHITE,
      active: style.active ?? false,
      enabled: style.enabled ?? true,
      framed: style.framed ?? true,
    }
    setText(this._text, label)
    this.container.visible = true
    this.container.position.set(x, y)
    this.container.cursor = this._style.enabled ? "pointer" : "default"
    this._draw()
    return this._width
  }

  public hide(): void {
    this.container.visible = false
    this._hover = false
    this.onTap = null
  }

  private get _width(): number {
    return (
      Math.round(this._text.width) + (this._style.framed ? CHIP_PAD * 2 : 0)
    )
  }

  private _draw(): void {
    const { color, active, enabled, framed } = this._style
    const lit = enabled && (this._hover || active)
    const key = `${this._text.text}|${color}|${lit}|${enabled}|${framed}|${active}`
    if (key === this._key) return
    this._key = key
    const width = this._width
    const tint = !enabled ? MUTED : lit ? HIGHLIGHT : color
    this._text.tint = tint
    this._text.position.set(framed ? CHIP_PAD : 0, 2)
    this._frame.clear()
    if (!framed) {
      this._frame
        .rect(0, 0, width, CHIP_HEIGHT)
        .fill({ color: 0, alpha: 0.001 })
      return
    }
    this._frame
      .rect(0, 0, width, CHIP_HEIGHT)
      .fill({ color: lit ? palette.plum : palette.panel, alpha: 0.95 })
      .rect(0, 0, width, CHIP_HEIGHT)
      .stroke({
        color: lit ? HIGHLIGHT : enabled ? color : palette.plum,
        width: 2,
        alignment: 1,
      })
  }
}

/**
 * Planning menu (Tab / Start): pauses the game, keeps the world visible and
 * sets each survivor's order, auto-mode preferences and task list (tasks
 * picked with the mouse in the world). Everything is clickable: member
 * tabs, `<` `>` on each setting, and on each task buttons to move it up or
 * down or cancel it, plus run/pause, loop and clear for the whole list.
 */
export default class Planner extends Entity {
  private readonly _container = new Container({
    label: "planner",
    visible: false,
  })
  private readonly _background = new Graphics()
  private readonly _title = this._text(HIGHLIGHT)
  private readonly _labels: BitmapText[] = []
  private readonly _details = this._text(MUTED)
  private readonly _help = this._text(MUTED)
  private readonly _measurer = pixelText({ scale: SCALE })
  private readonly _chips: Chip[] = []
  private _chipsUsed = 0
  private _labelsUsed = 0
  private _memberIndex = 0
  private _cursor = 0
  private _nav: NavItem[] = []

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
    this._title.text = "PLANNING · PAUSED"
    this._help.text = [
      "Click a zombie, furniture or the ground: add a task",
      "Z/S row · Q/D change/move · E cancel · W/X member",
    ].join("\n")

    this._scene.container.addChild(this._container)
  }

  public override onUpdate(_ticker: Ticker): void {
    if (!this._container.visible) return

    if (input.isActionJustPressed(GameAction.Cancel)) {
      this._scene.setPaused(false)
      return
    }

    const count = this._nav.length
    if (count > 0) {
      if (input.isActionJustPressed(GameAction.MoveUp)) {
        this._cursor = (this._cursor - 1 + count) % count
      }
      if (input.isActionJustPressed(GameAction.MoveDown)) {
        this._cursor = (this._cursor + 1) % count
      }
    }
    const item = this._nav[this._cursor]
    const member = this.member
    if (item?.kind === "setting") {
      if (input.isActionJustPressed(GameAction.MoveLeft)) item.row.cycle(-1)
      if (
        input.isActionJustPressed(GameAction.MoveRight) ||
        input.isActionJustPressed(GameAction.Action) ||
        input.isActionJustPressed(GameAction.Select)
      ) {
        item.row.cycle(1)
      }
    } else if (item?.kind === "task" && member) {
      if (input.isActionJustPressed(GameAction.MoveLeft)) {
        this._moveTask(member, item.index, -1)
      }
      if (input.isActionJustPressed(GameAction.MoveRight)) {
        this._moveTask(member, item.index, 1)
      }
      if (
        input.isActionJustPressed(GameAction.Action) ||
        input.isActionJustPressed(GameAction.Select)
      ) {
        this._removeTask(member, item.index)
      }
    }
    if (input.isActionJustPressed(GameAction.NextSurvivor)) this._member(1)
    if (input.isActionJustPressed(GameAction.PreviousSurvivor)) {
      this._member(-1)
    }

    this._refresh()
  }

  public override onDestroy(): void {
    this._measurer.destroy()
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

  private _moveTask(survivor: Survivor, index: number, step: number): void {
    const plan = survivor.plan
    const target = index + step
    const task = plan[index]
    if (!task || target < 0 || target >= plan.length) return
    plan.splice(index, 1)
    plan.splice(target, 0, task)
    const cursor = this._nav.findIndex(
      (item) => item.kind === "task" && item.index === index,
    )
    if (cursor !== -1) this._cursor = cursor + step
  }

  private _removeTask(survivor: Survivor, index: number): void {
    if (index < 0 || index >= survivor.plan.length) return
    if (index === 0) survivor.stopWork()
    survivor.plan.splice(index, 1)
  }

  private _clearTasks(survivor: Survivor): void {
    if (survivor.plan.length > 0) survivor.stopWork()
    survivor.plan.length = 0
  }

  private _refresh(): void {
    const members = this._members()
    const survivor = members[this._memberIndex % Math.max(1, members.length)]
    const rows = survivor ? this._buildRows(survivor, members) : []
    this._nav = [
      ...rows.map((row): NavItem => ({ kind: "setting", row })),
      ...(survivor?.plan ?? []).map(
        (_, index): NavItem => ({ kind: "task", index }),
      ),
    ]
    this._cursor = Math.min(this._cursor, Math.max(0, this._nav.length - 1))
    this._layout(survivor ?? null, members)
  }

  private _buildRows(survivor: Survivor, members: Survivor[]): Row[] {
    const preferences = survivor.preferences
    const order = survivor.order
    const lessons = lessonOptions(survivor, members)
    const rows: Row[] = [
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
      label: "If controlled",
      value: controlPolicies[preferences.onControl],
      cycle: (step) => {
        preferences.onControl = cycleKey(
          controlPolicies,
          preferences.onControl,
          step,
        )
      },
    })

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

  private _chip(): Chip {
    let chip = this._chips[this._chipsUsed]
    if (!chip) {
      chip = new Chip()
      this._chips.push(chip)
      this._container.addChild(chip.container)
    }
    this._chipsUsed++
    return chip
  }

  private _label(text: string, x: number, y: number, tint: number): void {
    let label = this._labels[this._labelsUsed]
    if (!label) {
      label = this._text(MUTED)
      this._labels.push(label)
      this._container.addChild(label)
    }
    this._labelsUsed++
    label.visible = true
    setText(label, text)
    label.tint = tint
    label.position.set(x, y + 2)
  }

  private _button(
    label: string,
    x: number,
    y: number,
    onTap: (() => void) | null,
    style: ChipStyle = {},
  ): number {
    const chip = this._chip()
    chip.onTap = onTap
    return chip.show(label, x, y, { ...style, enabled: onTap !== null })
  }

  private _layout(survivor: Survivor | null, members: Survivor[]): void {
    this._chipsUsed = 0
    this._labelsUsed = 0
    const { height } = pixi.screen
    const left = PANEL_MARGIN
    const top = PANEL_MARGIN
    const right = left + PANEL_WIDTH - 12
    const panelHeight = height - PANEL_MARGIN * 2
    const x = left + 16
    const accent = survivor
      ? memberColor(this._scene.survivors.indexOf(survivor))
      : palette.title

    const background = this._background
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

    this._title.position.set(x, top + 12)
    this._title.tint = HIGHLIGHT
    const resume = "TAB RESUME ▶"
    this._button(resume, right - this._measure(resume), top + 9, () =>
      this._scene.setPaused(false),
    )

    let y = top + LINE + 30
    let cx = x
    members.forEach((member, index) => {
      const color = memberColor(this._scene.survivors.indexOf(member))
      const name = `${member.preset.displayName}${member.selected ? " (you)" : ""}`
      cx +=
        this._button(
          name,
          cx,
          y,
          () => {
            this._memberIndex = index
            this._focusCamera()
          },
          { color, active: member === survivor },
        ) + GAP
    })

    y += LINE + 12
    this._label("ORDERS", x, y, accent)
    y += LINE + 2
    const highlight = () => {
      background
        .rect(left + 8, y - 1, PANEL_WIDTH - 16, ROW)
        .fill({ color: palette.plum, alpha: 0.9 })
    }

    this._nav.forEach((item, index) => {
      if (item.kind !== "setting") return
      const active = index === this._cursor
      if (active) highlight()
      this._label(
        `${active ? "> " : "  "}${item.row.label}`,
        x,
        y,
        active ? HIGHLIGHT : MUTED,
      )
      let vx = x + LABEL_WIDTH
      vx +=
        this._button("<", vx, y, () => {
          this._cursor = index
          item.row.cycle(-1)
        }) + GAP
      vx +=
        this._button(
          item.row.value,
          vx,
          y,
          () => {
            this._cursor = index
            item.row.cycle(1)
          },
          { framed: false, color: active ? HIGHLIGHT : WHITE },
        ) + GAP
      this._button(">", vx, y, () => {
        this._cursor = index
        item.row.cycle(1)
      })
      y += ROW
    })

    y += 10
    const plan = survivor?.plan ?? []
    this._label(`TASKS ${plan.length}/${PLAN_MAX_ACTIONS}`, x, y, accent)
    if (survivor) {
      const clear = "× CLEAR ALL"
      let bx = right - this._measure(clear)
      this._button(
        clear,
        bx,
        y,
        plan.length > 0 ? () => this._clearTasks(survivor) : null,
        { color: palette.title },
      )
      const loop = survivor.preferences.repeatTasks ? "LOOP: ON" : "LOOP: OFF"
      bx -= this._measure(loop) + GAP
      this._button(
        loop,
        bx,
        y,
        () => {
          survivor.preferences.repeatTasks = !survivor.preferences.repeatTasks
        },
        { active: survivor.preferences.repeatTasks },
      )
      const run = survivor.tasksPaused ? "▶ RUN" : "‖ PAUSE"
      bx -= this._measure(run) + GAP
      this._button(
        run,
        bx,
        y,
        plan.length > 0
          ? () => {
              survivor.tasksPaused = !survivor.tasksPaused
            }
          : null,
        { color: survivor.tasksPaused ? palette.good : WHITE },
      )
    }
    y += LINE + 6

    if (survivor && plan.length === 0) {
      this._label("No task yet: click in the world to add one", x, y, MUTED)
      y += ROW
    }
    this._nav.forEach((item, index) => {
      if (item.kind !== "task" || !survivor) return
      const step = plan[item.index]
      if (!step) return
      const active = index === this._cursor
      if (active) highlight()
      const current = item.index === 0 && !survivor.tasksPaused
      this._label(
        `${active ? "> " : "  "}${item.index + 1}. ${describeStep(step)}${current ? " · now" : ""}`,
        x,
        y,
        active ? HIGHLIGHT : current ? palette.good : WHITE,
      )
      const remove = "×"
      let bx = right - this._measure(remove)
      this._button(
        remove,
        bx,
        y,
        () => this._removeTask(survivor, item.index),
        {
          color: palette.title,
        },
      )
      bx -= this._measure("↓") + GAP
      this._button(
        "↓",
        bx,
        y,
        item.index < plan.length - 1
          ? () => this._moveTask(survivor, item.index, 1)
          : null,
      )
      bx -= this._measure("↑") + GAP
      this._button(
        "↑",
        bx,
        y,
        item.index > 0 ? () => this._moveTask(survivor, item.index, -1) : null,
      )
      y += ROW
    })

    const helpY = top + panelHeight - LINE * 2 - 12
    const detailsY = y + 12
    const lines = Math.max(0, Math.floor((helpY - detailsY) / LINE) - 1)
    this._details.position.set(x, detailsY)
    setText(
      this._details,
      survivor
        ? details(survivor).split("\n").slice(0, lines).join("\n")
        : "No one can act",
    )
    this._help.position.set(x, helpY)

    for (let i = this._chipsUsed; i < this._chips.length; i++) {
      this._chips[i]?.hide()
    }
    for (let i = this._labelsUsed; i < this._labels.length; i++) {
      const label = this._labels[i]
      if (label) label.visible = false
    }
  }

  private _measure(label: string): number {
    setText(this._measurer, label)
    return Math.round(this._measurer.width) + CHIP_PAD * 2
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

  return [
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
    case "vehicle":
      return "Use the vehicle"
  }
}

function setText(text: BitmapText, value: string): void {
  if (text.text !== value) text.text = value
}
