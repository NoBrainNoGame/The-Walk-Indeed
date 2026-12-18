import type { PointData } from "pixi.js"
import { PLAN_MAX_ACTIONS } from "../utils/constants.ts"
import type { Site } from "./Camp.ts"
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
export type PlannedAction<
  T extends Targetable = Targetable,
  P extends Targetable = Targetable,
> =
  | { kind: "attack"; target: T }
  | { kind: "move"; point: PointData }
  | { kind: "search"; spot: ContainerSpot }
  | { kind: "care"; patient: P }
  | { kind: "build"; site: Site }
  | { kind: "talk"; stranger: P }
  | { kind: "salvage"; tx: number; ty: number }
  | { kind: "vehicle"; vehicle: Targetable }

/**
 * Adds `action` to the plan, or removes it when the same step is already
 * planned. Returns false when the plan is full.
 */
export function togglePlannedAction<T extends Targetable, P extends Targetable>(
  plan: PlannedAction<T, P>[],
  action: PlannedAction<T, P>,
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
 * Puts `action` first (an urgent order), moving it if already planned and
 * dropping the last step when the plan is full.
 */
export function prioritizeAction<T extends Targetable, P extends Targetable>(
  plan: PlannedAction<T, P>[],
  action: PlannedAction<T, P>,
): void {
  const index = plan.findIndex((step) => sameAction(step, action))
  if (index !== -1) plan.splice(index, 1)
  plan.unshift(action)
  if (plan.length > PLAN_MAX_ACTIONS) plan.length = PLAN_MAX_ACTIONS
}

/**
 * Finishes the current step. With `repeat`, it goes back to the end of the
 * list, except attacks and care (their target is gone or treated).
 */
export function advancePlan<T extends Targetable, P extends Targetable>(
  plan: PlannedAction<T, P>[],
  repeat: boolean,
): void {
  const done = plan.shift()
  if (
    done &&
    repeat &&
    done.kind !== "attack" &&
    done.kind !== "care" &&
    done.kind !== "build" &&
    done.kind !== "salvage" &&
    done.kind !== "talk" &&
    done.kind !== "vehicle"
  ) {
    plan.push(done)
  }
}

/**
 * Drops attacks on targets that are gone (`isValid` false) and care for
 * patients who no longer need it (`needsCare` false).
 */
export function prunePlan<T extends Targetable, P extends Targetable>(
  plan: PlannedAction<T, P>[],
  isValid: (target: T) => boolean,
  needsCare: (patient: P) => boolean = (patient) => !patient.isDestroyed,
  canTalk: (stranger: P) => boolean = (stranger) => !stranger.isDestroyed,
  canSalvage: (tx: number, ty: number) => boolean = () => true,
): void {
  for (let i = plan.length - 1; i >= 0; i--) {
    const step = plan[i]
    if (
      (step?.kind === "attack" && !isValid(step.target)) ||
      (step?.kind === "care" && !needsCare(step.patient)) ||
      (step?.kind === "talk" && !canTalk(step.stranger)) ||
      (step?.kind === "salvage" && !canSalvage(step.tx, step.ty)) ||
      (step?.kind === "vehicle" && step.vehicle.isDestroyed) ||
      (step?.kind === "build" &&
        (step.site.isDestroyed || !step.site.needsWork))
    ) {
      plan.splice(i, 1)
    }
  }
}

function sameAction<T extends Targetable, P extends Targetable>(
  a: PlannedAction<T, P>,
  b: PlannedAction<T, P>,
): boolean {
  if (a.kind === "attack" && b.kind === "attack") return a.target === b.target
  if (a.kind === "care" && b.kind === "care") return a.patient === b.patient
  if (a.kind === "build" && b.kind === "build") return a.site === b.site
  if (a.kind === "talk" && b.kind === "talk") return a.stranger === b.stranger
  if (a.kind === "vehicle" && b.kind === "vehicle") {
    return a.vehicle === b.vehicle
  }
  if (a.kind === "salvage" && b.kind === "salvage") {
    return a.tx === b.tx && a.ty === b.ty
  }
  if (a.kind === "search" && b.kind === "search") {
    return a.spot.tx === b.spot.tx && a.spot.ty === b.spot.ty
  }
  return false
}
