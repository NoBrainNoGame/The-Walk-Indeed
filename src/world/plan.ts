import type { PointData } from "pixi.js"
import { PLAN_MAX_ACTIONS } from "../utils/constants.ts"
import type { ContainerSpot } from "./Terrain.ts"

/**
 * Anything that can be attacked: zombies, bodies about to rise, and later
 * hostile humans, barrels or vehicles.
 */
export type Targetable = {
  readonly position: PointData
  readonly isDestroyed: boolean
}

/**
 * One step of a survivor's plan, set in the planner and carried out in
 * order. New kinds (build, repair, ...) come with the camp.
 */
export type PlannedAction<T extends Targetable = Targetable> =
  | { kind: "attack"; target: T }
  | { kind: "move"; point: PointData }
  | { kind: "search"; spot: ContainerSpot }

/**
 * Adds `action` to the plan, or removes it when the same step is already
 * planned. Returns false when the plan is full.
 */
export function togglePlannedAction<T extends Targetable>(
  plan: PlannedAction<T>[],
  action: PlannedAction<T>,
): boolean {
  const index = plan.findIndex((step) => sameAction(step, action))
  if (index !== -1) {
    plan.splice(index, 1)
    return true
  }
  if (plan.length >= PLAN_MAX_ACTIONS) return false
  plan.push(action)
  return true
}

/**
 * Finishes the current step. With `repeat`, it goes back to the end of the
 * list, except attacks (their target is gone).
 */
export function advancePlan<T extends Targetable>(
  plan: PlannedAction<T>[],
  repeat: boolean,
): void {
  const done = plan.shift()
  if (done && repeat && done.kind !== "attack") plan.push(done)
}

/**
 * Drops attacks on targets that are gone (`isValid` false).
 */
export function prunePlan<T extends Targetable>(
  plan: PlannedAction<T>[],
  isValid: (target: T) => boolean,
): void {
  for (let i = plan.length - 1; i >= 0; i--) {
    const step = plan[i]
    if (step?.kind === "attack" && !isValid(step.target)) plan.splice(i, 1)
  }
}

function sameAction<T extends Targetable>(
  a: PlannedAction<T>,
  b: PlannedAction<T>,
): boolean {
  if (a.kind === "attack" && b.kind === "attack") return a.target === b.target
  if (a.kind === "search" && b.kind === "search") {
    return a.spot.tx === b.spot.tx && a.spot.ty === b.spot.ty
  }
  return false
}
