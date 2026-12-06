import { describe, expect, test } from "bun:test"
import { PLAN_MAX_ACTIONS } from "../utils/constants.ts"
import type { Site } from "./Camp.ts"
import {
  advancePlan,
  type PlannedAction,
  prioritizeAction,
  prunePlan,
  togglePlannedAction,
} from "./plan.ts"

type Dummy = { position: { x: number; y: number }; isDestroyed: boolean }

const dummy = (): Dummy => ({ position: { x: 0, y: 0 }, isDestroyed: false })

describe("plan", () => {
  test("toggling the same target removes it", () => {
    const plan: PlannedAction<Dummy>[] = []
    const target = dummy()
    togglePlannedAction(plan, { kind: "attack", target })
    expect(plan.length).toBe(1)
    togglePlannedAction(plan, { kind: "attack", target })
    expect(plan.length).toBe(0)
  })

  test("the same container is only planned once", () => {
    const plan: PlannedAction<Dummy>[] = []
    const spot = { tx: 1, ty: 2, kind: "crate" as const }
    togglePlannedAction(plan, { kind: "search", spot })
    togglePlannedAction(plan, { kind: "search", spot: { ...spot } })
    expect(plan.length).toBe(0)
  })

  test("moves always add a step, up to the limit", () => {
    const plan: PlannedAction<Dummy>[] = []
    for (let i = 0; i < PLAN_MAX_ACTIONS + 2; i++) {
      togglePlannedAction(plan, { kind: "move", point: { x: 0, y: 0 } })
    }
    expect(plan.length).toBe(PLAN_MAX_ACTIONS)
    expect(togglePlannedAction(plan, { kind: "attack", target: dummy() })).toBe(
      false,
    )
  })

  test("attacks on gone targets are dropped, other steps kept", () => {
    const alive = dummy()
    const dead = { ...dummy(), isDestroyed: true }
    const plan: PlannedAction<Dummy>[] = [
      { kind: "attack", target: dead },
      { kind: "move", point: { x: 1, y: 1 } },
      { kind: "attack", target: alive },
    ]
    prunePlan(plan, (target) => !target.isDestroyed)
    expect(plan.map((step) => step.kind)).toEqual(["move", "attack"])
  })

  test("repeated tasks loop, attacks do not", () => {
    const a = { x: 0, y: 0 }
    const b = { x: 1, y: 1 }
    const plan: PlannedAction<Dummy>[] = [
      { kind: "attack", target: dummy() },
      { kind: "move", point: a },
      { kind: "move", point: b },
    ]
    advancePlan(plan, true)
    expect(plan.length).toBe(2)
    advancePlan(plan, true)
    expect(plan.map((step) => step.kind === "move" && step.point)).toEqual([
      b,
      a,
    ])
    advancePlan(plan, false)
    expect(plan.length).toBe(1)
  })

  test("urgent orders go first and keep the plan bounded", () => {
    const patient = dummy()
    const plan: PlannedAction<Dummy, Dummy>[] = []
    for (let i = 0; i < PLAN_MAX_ACTIONS; i++) {
      plan.push({ kind: "move", point: { x: i, y: 0 } })
    }
    prioritizeAction(plan, { kind: "care", patient })
    expect(plan.length).toBe(PLAN_MAX_ACTIONS)
    expect(plan[0]?.kind).toBe("care")
    prioritizeAction(plan, { kind: "care", patient })
    expect(plan.filter((step) => step.kind === "care").length).toBe(1)
  })

  test("care is dropped once the patient no longer needs it", () => {
    const patient = dummy()
    const plan: PlannedAction<Dummy, Dummy>[] = [
      { kind: "care", patient },
      { kind: "move", point: { x: 0, y: 0 } },
    ]
    advancePlan(plan, true)
    expect(plan.map((step) => step.kind)).toEqual(["move"])
    plan.unshift({ kind: "care", patient })
    prunePlan(
      plan,
      () => true,
      () => false,
    )
    expect(plan.map((step) => step.kind)).toEqual(["move"])
  })

  test("build steps are never repeated and drop once done", () => {
    const site = { isDestroyed: false, needsWork: true } as unknown as Site
    const plan: PlannedAction<Dummy>[] = []
    togglePlannedAction(plan, { kind: "build", site })
    togglePlannedAction(plan, { kind: "build", site })
    expect(plan.length).toBe(0)
    togglePlannedAction(plan, { kind: "build", site })
    advancePlan(plan, true)
    expect(plan.length).toBe(0)
    togglePlannedAction(plan, { kind: "build", site })
    Object.assign(site, { needsWork: false })
    prunePlan(plan, () => true)
    expect(plan.length).toBe(0)
  })
})
