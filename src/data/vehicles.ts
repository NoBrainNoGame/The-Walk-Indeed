import type { KnowledgeName } from "./knowledges.ts"

export type VehicleKind = keyof typeof vehicleCatalog

export type VehicleDefinition = {
  displayName: string
  /**
   * Sprite name in the vehicle sheet (`<frame>-<direction>`).
   */
  frame: string
  /**
   * Driver included.
   */
  seats: number
  /**
   * Top speed, in px per frame at 60 fps.
   */
  maxSpeed: number
  /**
   * Speed gained per frame while accelerating.
   */
  acceleration: number
  /**
   * Turning speed at full speed, in degrees per frame.
   */
  turnRate: number
  /**
   * Share of the sideways slide the tires kill per frame: low grip
   * drifts, high grip goes where it points.
   */
  grip: number
  /**
   * Fuel tank in liters (0: no fuel needed).
   */
  tank: number
  /**
   * Liters burnt per tile driven.
   */
  consumption: number
  health: number
  /**
   * Noise of the engine (or the gallop) while moving.
   */
  noise: number
  /**
   * Half length and half width of the body, in px.
   */
  halfLength: number
  halfWidth: number
  /**
   * Needed to drive it.
   */
  knowledge: KnowledgeName | null
  /**
   * Needed to repair it (anyone can when null).
   */
  repairKnowledge: KnowledgeName | null
  /**
   * A living mount: never breaks down, stops at walls instead of crashing.
   */
  animal: boolean
}

export const vehicleCatalog = {
  car: {
    displayName: "Car",
    frame: "car",
    seats: 4,
    maxSpeed: 7,
    acceleration: 0.09,
    turnRate: 3.2,
    grip: 0.11,
    tank: 40,
    consumption: 0.005,
    health: 100,
    noise: 4,
    halfLength: 40,
    halfWidth: 18,
    knowledge: "driving",
    repairKnowledge: "mechanics",
    animal: false,
  },
  moto: {
    displayName: "Motorbike",
    frame: "moto",
    seats: 2,
    maxSpeed: 7.5,
    acceleration: 0.14,
    turnRate: 4.5,
    grip: 0.17,
    tank: 12,
    consumption: 0.002,
    health: 60,
    noise: 3.5,
    halfLength: 18,
    halfWidth: 10,
    knowledge: "driving",
    repairKnowledge: "mechanics",
    animal: false,
  },
  bike: {
    displayName: "Bicycle",
    frame: "bike",
    seats: 1,
    maxSpeed: 4,
    acceleration: 0.08,
    turnRate: 5,
    grip: 0.3,
    tank: 0,
    consumption: 0,
    health: 30,
    noise: 0,
    halfLength: 16,
    halfWidth: 8,
    knowledge: null,
    repairKnowledge: null,
    animal: false,
  },
  horse: {
    displayName: "Horse",
    frame: "horse",
    seats: 2,
    maxSpeed: 5.5,
    acceleration: 0.12,
    turnRate: 5,
    grip: 0.35,
    tank: 0,
    consumption: 0,
    health: 80,
    noise: 1.5,
    halfLength: 18,
    halfWidth: 10,
    knowledge: null,
    repairKnowledge: null,
    animal: true,
  },
} satisfies Record<string, VehicleDefinition>

export const vehicles: Record<VehicleKind, VehicleDefinition> = vehicleCatalog
