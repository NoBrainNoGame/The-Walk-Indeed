import { describe, expect, test } from "bun:test"
import { defaultPreferences } from "../data/orders.ts"
import {
  type GameSave,
  parseSave,
  SAVE_VERSION,
  setStartOptions,
  takeStartOptions,
} from "./save.ts"

const save: GameSave = {
  version: SAVE_VERSION,
  seed: 42,
  time: 12_000,
  kills: 3,
  troopAuto: false,
  opened: [["3,4", { planks: 2 }]],
  camp: [
    {
      kind: "barricade",
      tx: 1,
      ty: 2,
      health: 80,
      built: true,
      progressMs: 0,
      paid: false,
      repairing: false,
    },
  ],
  humanKills: 1,
  nextRaidAt: 360_000,
  metStrangers: ["glen"],
  vehicles: [
    {
      id: "car:3,0",
      kind: "car",
      x: 200,
      y: 24,
      heading: 0,
      fuel: 12,
      front: 40,
      health: 80,
      wreck: false,
      tint: 0xffffff,
      scavenged: false,
    },
  ],
  removed: ["4,5"],
  broken: ["3,4"],
  quests: [],
  atlas: [],
  survivors: [
    {
      preset: "rick",
      custom: null,
      x: 10,
      y: 20,
      health: 70,
      satiety: 55,
      items: [["planks", 3]],
      weaponIndex: 1,
      lostLimbs: ["arm"],
      headless: false,
      condition: "alive",
      deathCause: null,
      riseAt: null,
      infection: null,
      hemorrhage: null,
      known: ["firstAid"],
      taught: [],
      preferences: { ...defaultPreferences },
      order: { kind: "none", anchor: { x: 10, y: 20 }, direction: 0 },
      selected: true,
    },
  ],
}

describe("save", () => {
  test("round-trips through JSON", () => {
    expect(parseSave(JSON.stringify(save))).toEqual(save)
  })

  test("rejects broken, outdated or empty saves", () => {
    expect(parseSave(null)).toBeNull()
    expect(parseSave("{oops")).toBeNull()
    expect(parseSave(JSON.stringify({ ...save, version: 0 }))).toBeNull()
    expect(parseSave(JSON.stringify({ ...save, survivors: [] }))).toBeNull()
  })

  test("start options are read only once", () => {
    setStartOptions({ kind: "new", seed: 7 })
    expect(takeStartOptions()).toEqual({ kind: "new", seed: 7 })
    expect(takeStartOptions()).toBeNull()
  })
})
