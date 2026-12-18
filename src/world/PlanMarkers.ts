import { type BitmapText, Container, Graphics, type PointData } from "pixi.js"
import { pixelText } from "../ui/pixelFont.ts"
import { TILE_SIZE } from "../utils/constants.ts"
import type { PlannedAction, Targetable } from "./plan.ts"
import type Survivor from "./Survivor.ts"

const MEMBER_COLORS = [0xffd23c, 0x4ac0ff, 0x7cff5a, 0xff7ad9, 0xff9a3c]

export function memberColor(index: number): number {
  return MEMBER_COLORS[Math.max(0, index) % MEMBER_COLORS.length] ?? 0xffffff
}

const point = { x: 0, y: 0 }

/**
 * Draws every survivor's plan in the world: a path through its steps, a
 * marker per step and the step number, in the survivor's color.
 */
export default class PlanMarkers {
  public readonly container = new Container({ label: "plans" })
  private readonly _graphics = new Graphics()
  private readonly _labels: BitmapText[] = []

  public constructor() {
    this.container.addChild(this._graphics)
  }

  public draw(
    survivors: readonly Survivor[],
    focused: Survivor | null,
    isVisible: (position: PointData) => boolean,
  ): void {
    const graphics = this._graphics.clear()
    let used = 0

    survivors.forEach((survivor, member) => {
      if (!survivor.canAct || survivor.plan.length === 0) return
      const color = memberColor(member)
      const alpha = focused === null || focused === survivor ? 0.9 : 0.45
      const offset = (member % 3) * 10 - 10

      graphics.moveTo(survivor.position.x, survivor.position.y)
      for (const step of survivor.plan) {
        if (!stepPoint(step, isVisible)) continue
        graphics.lineTo(point.x, point.y)
      }
      graphics.stroke({ color, width: 2, alpha: alpha * 0.6 })

      survivor.plan.forEach((step, index) => {
        if (!stepPoint(step, isVisible)) return
        const x = Math.round(point.x)
        const y = Math.round(point.y)

        if (step.kind === "care") {
          graphics.rect(x - 2, y - 30, 4, 12).rect(x - 6, y - 26, 12, 4)
        } else if (step.kind === "attack") {
          bracket(graphics, x, y, 18)
        } else if (
          step.kind === "search" ||
          step.kind === "build" ||
          step.kind === "salvage"
        ) {
          bracket(graphics, x, y, TILE_SIZE / 2)
        } else {
          graphics.rect(x - 4, y - 4, 8, 8)
        }
        graphics.stroke({ color, width: 2, alpha })

        const label = this._label(used++)
        label.text = String(index + 1)
        label.tint = color
        label.alpha = alpha
        label.position.set(x + offset, y - 34)
      })
    })

    for (let i = used; i < this._labels.length; i++) {
      const label = this._labels[i]
      if (label) label.visible = false
    }
  }

  public destroy(): void {
    this.container.destroy({ children: true })
  }

  private _label(index: number): BitmapText {
    let label = this._labels[index]
    if (!label) {
      label = pixelText({ scale: 2, anchor: { x: 0.5, y: 0 } })
      this._labels.push(label)
      this.container.addChild(label)
    }
    label.visible = true
    return label
  }
}

function stepPoint(
  step: PlannedAction<Targetable>,
  isVisible: (position: PointData) => boolean,
): boolean {
  switch (step.kind) {
    case "attack":
      if (!isVisible(step.target.position)) return false
      point.x = step.target.position.x
      point.y = step.target.position.y
      return true
    case "move":
      point.x = step.point.x
      point.y = step.point.y
      return true
    case "search":
      point.x = (step.spot.tx + 0.5) * TILE_SIZE
      point.y = (step.spot.ty + 0.5) * TILE_SIZE
      return true
    case "care":
      point.x = step.patient.position.x
      point.y = step.patient.position.y
      return true
    case "build":
      point.x = step.site.position.x
      point.y = step.site.position.y
      return true
    case "talk":
      if (!isVisible(step.stranger.position)) return false
      point.x = step.stranger.position.x
      point.y = step.stranger.position.y
      return true
    case "salvage":
      point.x = (step.tx + 0.5) * TILE_SIZE
      point.y = (step.ty + 0.5) * TILE_SIZE
      return true
    case "vehicle":
      point.x = step.vehicle.position.x
      point.y = step.vehicle.position.y
      return true
  }
}

function bracket(graphics: Graphics, x: number, y: number, half: number) {
  const arm = Math.max(6, Math.round(half / 2))
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cx = x + sx * half
      const cy = y + sy * half
      graphics
        .moveTo(cx - sx * arm, cy)
        .lineTo(cx, cy)
        .lineTo(cx, cy - sy * arm)
    }
  }
}
