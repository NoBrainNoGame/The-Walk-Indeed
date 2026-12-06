import { Assets, Point, Sprite, type Spritesheet, type Ticker } from "pixi.js"
import Entity from "../core/Entity.ts"
import { input } from "../core/input.ts"
import { type VehicleKind, vehicles } from "../data/vehicles.ts"
import type Survival from "../scenes/Survival.ts"
import {
  CRASH_INJURY,
  CRASH_INJURY_SPEED,
  JERRYCAN_LITERS,
  NOISE_REPEAT_MS,
  RUN_OVER_DAMAGE_PER_SPEED,
  RUN_OVER_MIN_SPEED,
  TILE_SIZE,
  VEHICLE_BRAKE,
  VEHICLE_FRICTION,
  VEHICLE_REPAIR_MS,
} from "../utils/constants.ts"
import { angleToDirection, vectorAngle } from "../utils/math.ts"
import {
  angleDifference,
  bodyPoints,
  crashDamage,
  turnToward,
  type VehicleCondition,
  type VehicleSpawn,
  vehicleCondition,
} from "./driving.ts"
import type Survivor from "./Survivor.ts"
import type Zombie from "./Zombie.ts"

const SHEET = "/assets/vehicles/vehicles.json"
const HIT_COOLDOWN_MS = 500
const points: { x: number; y: number }[] = []
const next = { x: 0, y: 0 }
const runOver: Zombie[] = []

export type VehicleSave = Omit<VehicleSpawn, "x" | "y"> & {
  x: number
  y: number
  scavenged: boolean
}

/**
 * A car, motorbike, bicycle or horse: parked where the seed put it until
 * someone drives (or rides) it away.
 */
export default class Vehicle extends Entity {
  public readonly position: Point
  public heading: number
  public speed = 0
  public fuel: number
  public front: number
  public health: number
  public wreck: boolean
  public scavenged = false
  public readonly tint: number
  public driver: Survivor | null = null
  public readonly passengers: Survivor[] = []
  /**
   * Someone repairing it, and how far along.
   */
  public repairer: Survivor | null = null
  public repairMs = 0
  /**
   * Moved or changed since generated: kept in the save.
   */
  public touched = false

  private _sprite: Sprite | null = null
  private _sheet: Spritesheet | null = null
  private _direction = angleToDirection(0)
  private _noiseMs = 0
  private _stepMs = 0
  private _frame = 0
  private _warnMs = 0
  private readonly _hits = new Map<Zombie, number>()

  public constructor(
    private readonly _world: Survival,
    public readonly kind: VehicleKind,
    public readonly id: string,
    spawn: Omit<VehicleSpawn, "id" | "kind">,
  ) {
    super()
    this.position = new Point(spawn.x, spawn.y)
    this.heading = spawn.heading
    this.fuel = spawn.fuel
    this.front = spawn.front
    this.health = spawn.health
    this.wreck = spawn.wreck
    this.tint = spawn.tint
    this._direction = angleToDirection(this.heading)
  }

  public get definition() {
    return vehicles[this.kind]
  }

  public get displayName(): string {
    return this.wreck
      ? `${this.definition.displayName} wreck`
      : this.definition.displayName
  }

  public get condition(): VehicleCondition {
    return vehicleCondition(this)
  }

  public get occupants(): Survivor[] {
    return this.driver ? [this.driver, ...this.passengers] : this.passengers
  }

  public get isFull(): boolean {
    return this.occupants.length >= this.definition.seats
  }

  /**
   * Half size of the body along x and y for its current direction.
   */
  public get halfSize(): { x: number; y: number } {
    const { halfLength, halfWidth } = this.definition
    const horizontal = this._direction === "left" || this._direction === "right"
    return horizontal
      ? { x: halfLength, y: halfWidth }
      : { x: halfWidth, y: halfLength }
  }

  /**
   * Tiles covered by the parked body.
   */
  public tiles(): { tx: number; ty: number }[] {
    const half = this.halfSize
    const tiles: { tx: number; ty: number }[] = []
    const x0 = Math.floor((this.position.x - half.x + 2) / TILE_SIZE)
    const x1 = Math.floor((this.position.x + half.x - 2) / TILE_SIZE)
    const y0 = Math.floor((this.position.y - half.y + 2) / TILE_SIZE)
    const y1 = Math.floor((this.position.y + half.y - 2) / TILE_SIZE)
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) tiles.push({ tx, ty })
    }
    return tiles
  }

  /**
   * Distance from `point` to the body's edge (0 inside).
   */
  public distanceTo(point: { x: number; y: number }): number {
    const half = this.halfSize
    const dx = Math.max(0, Math.abs(point.x - this.position.x) - half.x)
    const dy = Math.max(0, Math.abs(point.y - this.position.y) - half.y)
    return Math.hypot(dx, dy)
  }

  public override async onSetup(): Promise<void> {
    this._sheet = await Assets.load<Spritesheet>(SHEET)
    this._sprite = new Sprite({ anchor: { x: 0.5, y: 1 }, cullable: true })
    this._refreshSprite()
    this._world.characterStage.addChild(this._sprite)
  }

  public override onUpdate(ticker: Ticker): void {
    if (this.driver?.selected && this.driver.canAct) this._drive(ticker)
    else this.speed = Math.max(0, this.speed - VEHICLE_BRAKE * ticker.deltaTime)

    if (this.speed > 0) this._move(ticker)
    this._updateRepair(ticker)
    this._refreshSprite()
    if (this._sprite) {
      const tx = Math.floor(this.position.x / TILE_SIZE)
      const ty = Math.floor(this.position.y / TILE_SIZE)
      this._sprite.visible =
        this.occupants.length > 0 || this._world.fog.isExplored(tx, ty)
    }
    if (this._warnMs > 0) this._warnMs -= ticker.deltaMS
  }

  public override onDestroy(): void {
    this._sprite?.destroy()
  }

  /**
   * Pours a jerrycan in; returns false when the tank is already full.
   */
  public refuel(survivor: Survivor): boolean {
    const tank = this.definition.tank
    if (tank === 0 || this.fuel >= tank - 0.5) return false
    if (!survivor.inventory.remove("fuel", 1)) return false
    this.fuel = Math.min(tank, this.fuel + JERRYCAN_LITERS)
    this.touched = true
    return true
  }

  public startRepair(survivor: Survivor): void {
    this.repairer = survivor
    this.repairMs = 0
    survivor.perform("build", VEHICLE_REPAIR_MS)
  }

  public toSave(): VehicleSave {
    return {
      id: this.id,
      kind: this.kind,
      x: this.position.x,
      y: this.position.y,
      heading: this.heading,
      fuel: this.fuel,
      front: this.front,
      health: this.health,
      wreck: this.wreck,
      tint: this.tint,
      scavenged: this.scavenged,
    }
  }

  private _drive(ticker: Ticker): void {
    const definition = this.definition
    const movement = input.movement
    const steering = movement.x !== 0 || movement.y !== 0
    const condition = this.condition
    const canRun = condition === "working"
    const dt = ticker.deltaTime

    if (!steering) {
      this.speed = Math.max(0, this.speed - VEHICLE_FRICTION * dt)
      return
    }

    const target = vectorAngle(movement)
    const difference = Math.abs(angleDifference(this.heading, target))
    if (difference > 120 && this.speed > 0.5) {
      this.speed = Math.max(0, this.speed - VEHICLE_BRAKE * dt)
      return
    }

    const grip = Math.min(1, 0.4 + this.speed / definition.maxSpeed)
    this.heading = turnToward(
      this.heading,
      target,
      definition.turnRate * grip * dt,
    )

    if (!canRun) {
      this.speed = Math.max(0, this.speed - VEHICLE_FRICTION * dt)
      if (this._warnMs <= 0) {
        this._warnMs = 1500
        this.driver?.notify(
          condition === "empty"
            ? "Out of fuel"
            : condition === "wreck"
              ? "It's a wreck"
              : "It won't start",
        )
      }
      return
    }
    if (difference < 90) {
      this.speed = Math.min(
        definition.maxSpeed,
        this.speed + definition.acceleration * dt,
      )
    }
  }

  private _move(ticker: Ticker): void {
    const definition = this.definition
    const radians = (this.heading * Math.PI) / 180
    const step = this.speed * ticker.deltaTime
    const dx = Math.cos(radians) * step
    const dy = Math.sin(radians) * step

    const direction = angleToDirection(this.heading)
    if (direction !== this._direction) {
      const previous = this._direction
      this._direction = direction
      if (!this._isFree(this.position.x, this.position.y)) {
        this._direction = previous
      }
    }

    let blocked = false
    if (this._isFree(this.position.x + dx, this.position.y)) {
      this.position.x += dx
    } else blocked = true
    if (this._isFree(this.position.x, this.position.y + dy)) {
      this.position.y += dy
    } else blocked = true

    if (definition.tank > 0) {
      this.fuel = Math.max(
        0,
        this.fuel - (definition.consumption * step) / TILE_SIZE,
      )
    }
    this.touched = true

    if (blocked) this._crash()
    else this._runOver()

    this._noiseMs -= ticker.deltaMS
    if (this._noiseMs <= 0 && definition.noise >= 1) {
      this._noiseMs = NOISE_REPEAT_MS
      this._world.makeNoise(this.position, definition.noise)
    }
    if (definition.animal) {
      this._stepMs -= ticker.deltaMS * (0.5 + this.speed / definition.maxSpeed)
      if (this._stepMs <= 0) {
        this._stepMs = 160
        this._frame = 1 - this._frame
      }
    }
  }

  private _isFree(x: number, y: number): boolean {
    const half = this.halfSize
    next.x = x
    next.y = y
    for (const point of bodyPoints(next, half.x, half.y, points)) {
      if (this._world.terrain.isSolidAt(point.x, point.y)) return false
    }
    return true
  }

  private _crash(): void {
    const speed = this.speed
    this.speed = 0
    const damage = crashDamage(this.kind, speed)
    if (damage <= 0) return
    const radians = (this.heading * Math.PI) / 180
    const half = this.definition.halfLength
    const x = this.position.x + Math.cos(radians) * half
    const y = this.position.y + Math.sin(radians) * half
    this._world.effects.splinters(x, y)
    this._world.effects.floatingText("CRASH!", x, y - 20, 0xff6644)
    this._world.makeNoise({ x, y }, 5)
    this.front = Math.max(0, this.front - damage)
    this.health = Math.max(0, this.health - damage / 2)
    if (this.health <= 0) {
      this.wreck = true
      this.driver?.notify(`The ${this.definition.displayName} is totaled`, true)
    } else if (this.front <= 0) {
      this.driver?.notify("The front is smashed", true)
    }
    if (speed >= CRASH_INJURY_SPEED) {
      for (const occupant of this.occupants) {
        occupant.receiveHit({
          damage: CRASH_INJURY * (speed / this.definition.maxSpeed),
          from: { x, y },
          gore: false,
        })
      }
    }
  }

  private _runOver(): void {
    if (this.speed < RUN_OVER_MIN_SPEED) return
    const half = this.halfSize
    const now = this._world.time
    this._world.zombieGrid.query(
      this.position,
      Math.max(half.x, half.y) + 12,
      runOver,
    )
    for (const zombie of runOver) {
      if (zombie.isDestroyed || !zombie.isStanding) continue
      if (this.distanceTo(zombie.position) > 8) continue
      if ((this._hits.get(zombie) ?? 0) > now) continue
      this._hits.set(zombie, now + HIT_COOLDOWN_MS)
      const factor = this.definition.animal ? 0.5 : 1
      zombie.receiveHit({
        damage: this.speed * RUN_OVER_DAMAGE_PER_SPEED * factor,
        from: this.position,
        gore: false,
      })
      this.speed *= this.definition.halfLength > TILE_SIZE / 2 ? 0.85 : 0.6
      if (!this.definition.animal) this.health = Math.max(1, this.health - 1)
    }
    if (this._hits.size > 32) {
      for (const [zombie, until] of this._hits) {
        if (until < now) this._hits.delete(zombie)
      }
    }
  }

  private _updateRepair(ticker: Ticker): void {
    const repairer = this.repairer
    if (!repairer) return
    if (
      !repairer.canAct ||
      repairer.velocity.x !== 0 ||
      repairer.velocity.y !== 0 ||
      this.distanceTo(repairer.position) > TILE_SIZE * 1.5
    ) {
      this.repairer = null
      repairer.notify("Repair interrupted")
      return
    }
    this.repairMs += ticker.deltaMS
    if (this.repairMs < VEHICLE_REPAIR_MS) return
    this.repairer = null
    const part = this.definition.repairKnowledge ? "spareParts" : "scrap"
    if (!repairer.inventory.remove(part, 1)) return
    this.front = 100
    this.health = Math.max(this.health, this.definition.health * 0.6)
    this.touched = true
    repairer.notify(`${this.definition.displayName} repaired`, true)
  }

  private _refreshSprite(): void {
    const sprite = this._sprite
    const sheet = this._sheet
    if (!sprite || !sheet) return
    const definition = this.definition
    let frame = definition.frame
    if (this.wreck) frame = this.kind === "car" ? "car-wreck" : "moto-wreck"
    else if (this.kind === "car" && this.front <= 0) frame = "car-crushed"
    const name = definition.animal
      ? `vehicles-${frame}-${this._direction}-${this._frame}`
      : `vehicles-${frame}-${this._direction}`
    const texture = sheet.textures[name]
    if (texture && sprite.texture !== texture) sprite.texture = texture
    sprite.tint = this.wreck
      ? 0xffffff
      : this.condition === "broken" && this.kind !== "car"
        ? 0x777777
        : this.tint
    const bottom = this.position.y + this.halfSize.y
    sprite.position.set(this.position.x, bottom)
    sprite.zIndex = bottom
  }
}
