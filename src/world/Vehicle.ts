import { Assets, Point, Sprite, type Spritesheet, type Ticker } from "pixi.js"
import { EngineSound, sfx } from "../audio/sfx.ts"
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
  VEHICLE_ANGLES,
  VEHICLE_BOUNCE,
  VEHICLE_BRAKE,
  VEHICLE_FRICTION,
  VEHICLE_HANDBRAKE_GRIP,
  VEHICLE_REPAIR_MS,
  VEHICLE_REVERSE_SHARE,
  VEHICLE_SKID_SLIDE,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { angleToDirection } from "../utils/math.ts"
import {
  bodyPoints,
  crashDamage,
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
  /**
   * Where the body is going (px per frame), not always where it points.
   */
  public readonly velocity = new Point()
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
  public repairDuration = VEHICLE_REPAIR_MS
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
  private _throttle = 0
  private _slide = 0
  private _skidMs = 0
  private readonly _engine: EngineSound | null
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
    const definition = vehicles[kind]
    this._engine =
      definition.tank > 0
        ? new EngineSound(
            kind === "car" ? 38 : 55,
            kind === "car" ? 0.22 : 0.18,
          )
        : null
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
    else this._coast(ticker)

    this.speed = Math.hypot(this.velocity.x, this.velocity.y)
    if (this.speed > 0) this._move(ticker)
    this._updateEngine()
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
    this._engine?.stop()
    this._sprite?.destroy()
  }

  private _updateEngine(): void {
    const engine = this._engine
    if (!engine) return
    if (!this.driver || this.condition !== "working") {
      engine.stop()
      return
    }
    engine.update(
      this.position,
      Math.min(1, this.speed / this.definition.maxSpeed),
      this._throttle,
    )
  }

  /**
   * Pours a jerrycan in; returns false when the tank is already full.
   */
  public refuel(survivor: Survivor): boolean {
    const tank = this.definition.tank
    if (tank === 0 || this.fuel >= tank - 0.5) return false
    if (!survivor.bag.remove("fuel", 1)) return false
    this.fuel = Math.min(tank, this.fuel + JERRYCAN_LITERS)
    this.touched = true
    return true
  }

  public startRepair(survivor: Survivor, slowness = 1): void {
    this.repairer = survivor
    this.repairMs = 0
    this.repairDuration = VEHICLE_REPAIR_MS * slowness
    survivor.perform("build", this.repairDuration)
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

  /**
   * Arcade driving: up accelerates, down brakes then reverses, left and
   * right steer the vehicle itself (more at speed, inverted in reverse).
   * The body keeps its momentum: the tires only kill part of the sideways
   * slide each frame, and the handbrake lets it drift.
   */
  private _drive(ticker: Ticker): void {
    const definition = this.definition
    const movement = input.movement
    const condition = this.condition
    const canRun = condition === "working"
    const dt = ticker.deltaTime
    const handbrake =
      input.isActionPressed(GameAction.Handbrake) ||
      input.isActionPressed(GameAction.Action)
    const radians = (this.heading * Math.PI) / 180
    const hx = Math.cos(radians)
    const hy = Math.sin(radians)
    let forward = this.velocity.x * hx + this.velocity.y * hy
    let side = -this.velocity.x * hy + this.velocity.y * hx
    const throttle = -movement.y
    this._throttle = 0

    if (throttle !== 0 && !canRun) {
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
    } else if (throttle > 0) {
      this._throttle = throttle
      if (forward < definition.maxSpeed) {
        forward += definition.acceleration * throttle * dt
      }
    } else if (throttle < 0) {
      if (forward > 0.2) {
        forward = Math.max(0, forward - VEHICLE_BRAKE * -throttle * dt)
      } else {
        this._throttle = -throttle * 0.6
        forward = Math.max(
          -definition.maxSpeed * VEHICLE_REVERSE_SHARE,
          forward - definition.acceleration * 0.7 * -throttle * dt,
        )
      }
    }
    if (throttle === 0 || this._throttle === 0) {
      const friction = VEHICLE_FRICTION * dt
      forward =
        Math.abs(forward) <= friction
          ? 0
          : forward - Math.sign(forward) * friction
    }
    if (handbrake) forward *= 0.975 ** dt

    const ratio = Math.abs(forward) / definition.maxSpeed
    const steering = Math.min(1, Math.abs(forward) / 1.2)
    const turn =
      movement.x *
      definition.turnRate *
      steering *
      (1 - 0.3 * ratio) *
      (handbrake ? 1.5 : 1) *
      Math.sign(forward || 1) *
      dt
    this.heading = (((this.heading + turn) % 360) + 360) % 360

    const grip = handbrake ? VEHICLE_HANDBRAKE_GRIP : definition.grip
    side *= (1 - grip) ** dt
    const turned = (this.heading * Math.PI) / 180
    const nx = Math.cos(turned)
    const ny = Math.sin(turned)
    this.velocity.set(forward * nx - side * ny, forward * ny + side * nx)
    this._slide = Math.abs(side)
  }

  private _coast(ticker: Ticker): void {
    const speed = Math.hypot(this.velocity.x, this.velocity.y)
    const slowed = Math.max(0, speed - VEHICLE_BRAKE * ticker.deltaTime)
    if (slowed === 0) this.velocity.set(0, 0)
    else
      this.velocity.set(
        (this.velocity.x / speed) * slowed,
        (this.velocity.y / speed) * slowed,
      )
    this._throttle = 0
    this._slide = 0
  }

  private _move(ticker: Ticker): void {
    const definition = this.definition
    const dx = this.velocity.x * ticker.deltaTime
    const dy = this.velocity.y * ticker.deltaTime
    const step = Math.hypot(dx, dy)

    const direction = angleToDirection(this.heading)
    if (direction !== this._direction) {
      const previous = this._direction
      this._direction = direction
      if (!this._isFree(this.position.x, this.position.y)) {
        this._direction = previous
      }
    }

    let impact = 0
    if (this._isFree(this.position.x + dx, this.position.y)) {
      this.position.x += dx
    } else {
      impact = Math.max(impact, Math.abs(this.velocity.x))
      this.velocity.x *= -VEHICLE_BOUNCE
    }
    if (this._isFree(this.position.x, this.position.y + dy)) {
      this.position.y += dy
    } else {
      impact = Math.max(impact, Math.abs(this.velocity.y))
      this.velocity.y *= -VEHICLE_BOUNCE
    }

    if (definition.tank > 0) {
      this.fuel = Math.max(
        0,
        this.fuel - (definition.consumption * step) / TILE_SIZE,
      )
    }
    this.touched = true
    this.speed = Math.hypot(this.velocity.x, this.velocity.y)

    if (impact > 0.6) this._crash(impact)
    else this._runOver()

    if (this._slide > VEHICLE_SKID_SLIDE && !definition.animal) {
      this._skidMs -= ticker.deltaMS
      if (this._skidMs <= 0) {
        this._skidMs = 40
        const half = this.definition.halfLength * 0.7
        const radians = (this.heading * Math.PI) / 180
        this._world.effects.skidMark(
          this.position.x - Math.cos(radians) * half,
          this.position.y - Math.sin(radians) * half,
        )
        sfx.skid(this.position, Math.min(1, this._slide / 4))
      }
    }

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
        sfx.step(this.position, true)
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

  private _crash(speed: number): void {
    sfx.crash(this.position, speed / this.definition.maxSpeed)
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
      const kept = this.definition.halfLength > TILE_SIZE / 2 ? 0.85 : 0.6
      this.velocity.x *= kept
      this.velocity.y *= kept
      this.speed *= kept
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
    if (this.repairMs < this.repairDuration) return
    this.repairer = null
    const part = this.definition.repairKnowledge ? "spareParts" : "scrap"
    if (!repairer.bag.remove(part, 1)) return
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
    const angle =
      Math.round((this.heading / 360) * VEHICLE_ANGLES) % VEHICLE_ANGLES
    const name = definition.animal
      ? `vehicles-${frame}-${angle}-${this._frame}`
      : `vehicles-${frame}-${angle}`
    const texture = sheet.textures[name]
    if (texture && sprite.texture !== texture) {
      sprite.texture = texture
      sprite.anchor.copyFrom(texture.defaultAnchor ?? { x: 0.5, y: 0.5 })
    }
    sprite.tint = this.wreck
      ? 0xffffff
      : this.condition === "broken" && this.kind !== "car"
        ? 0x777777
        : this.tint
    sprite.position.set(this.position.x, this.position.y)
    sprite.zIndex = this.position.y + this.halfSize.y
  }
}
