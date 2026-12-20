import type { Point, PointData, Ticker } from "pixi.js"
import { watchDirections } from "../data/orders.ts"
import { weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import type { AttackTarget } from "../scenes/Survival.ts"
import {
  AMPUTATION_WAIT_FOR_MEDIC_MS,
  ANCHOR_LEASH,
  AUTO_HEAL_BELOW,
  AWARENESS_RADIUS,
  BRAIN_DECISION_MS,
  CAMP_RADIUS_TILES,
  DEFENSIVE_RADIUS,
  FIREARM_MIN_DISTANCE,
  FLEE_DISTANCE,
  FOLLOW_DISTANCE,
  HUNGRY_THRESHOLD,
  INTERACT_RANGE,
  LEADER_INFLUENCE_RADIUS,
  LESSON_FOLLOW_DISTANCE,
  PANIC_CHECK_MS,
  PANIC_DURATION_MS,
  PANIC_RADIUS,
  PLAN_MOVE_ARRIVE,
  PLAN_SITE_REACH,
  PLAN_WARN_MS,
  PROTOCOL_CROWD,
  PROTOCOL_CROWD_RADIUS,
  PROTOCOL_DANGER_RADIUS,
  PROTOCOL_RESCUE_RADIUS,
  PROTOCOL_WEAK_HEALTH,
  SEARCH_AREA_RADIUS,
  SELF_DEFENSE_RADIUS,
  TALK_RANGE,
  TARGET_CHAIN_RADIUS,
  TARGET_LOSE_RADIUS,
  TILE_SIZE,
  WANDER_RADIUS_TILES,
  WATCH_ALL_AROUND_RADIUS,
  WATCH_CONE_HALF_ANGLE,
  WATCH_CONE_RADIUS,
} from "../utils/constants.ts"
import { angleBetween, dist } from "../utils/math.ts"
import { randomInRange } from "../utils/random.ts"
import type { Site } from "./Camp.ts"
import { weaponSkill } from "./combat.ts"
import type Survivor from "./Survivor.ts"
import type { ContainerSpot } from "./Terrain.ts"
import type Zombie from "./Zombie.ts"

const nearby: Zombie[] = []

type Goal = { point: PointData; arrive: number } | null

export function watchAngle(direction: number): number {
  return (direction % watchDirections.length) * 45
}

function angleGap(a: number, b: number): number {
  return Math.abs(((((a - b + 180) % 360) + 360) % 360) - 180)
}

/**
 * Decides what a survivor in auto mode does: fight or flee according to its
 * preferences, otherwise carry out its order or its default behaviour.
 */
export default class SurvivorBrain {
  private _decisionMs = Math.random() * BRAIN_DECISION_MS
  private _panicCheckMs = PANIC_CHECK_MS
  private _threat: AttackTarget | null = null
  private _planSearchStarted = false
  private _goal: Goal = null
  private _wanderPoint: Point | null = null
  private _patrolIndex = 0
  private _wanderCooldownMs = 0
  private _lookAroundMs = 0
  private _searchSpot: ContainerSpot | null = null
  private _planWarnAt = 0

  public constructor(
    private readonly _survivor: Survivor,
    private readonly _world: Survival,
  ) {}

  public get threat(): AttackTarget | null {
    return this._threat
  }

  public reset(): void {
    this._goal = null
    this._threat = null
    this._wanderPoint = null
    this._searchSpot = null
    this._planSearchStarted = false
    this._survivor.path.clear()
  }

  public update(ticker: Ticker): void {
    const survivor = this._survivor
    const now = this._world.time

    this._panicCheckMs -= ticker.deltaMS
    if (this._panicCheckMs <= 0) {
      this._panicCheckMs = PANIC_CHECK_MS
      this._checkPanic(now)
    }

    this._decisionMs -= ticker.deltaMS
    if (this._decisionMs <= 0) {
      this._decisionMs = BRAIN_DECISION_MS
      this._decide(now)
    }

    const goal = this._goal
    if (goal && survivor.searchProgress === null) {
      survivor.path.steer(
        survivor.position,
        goal.point,
        goal.arrive,
        ticker.deltaMS,
        survivor.velocity,
      )
    } else {
      survivor.velocity.set(0, 0)
    }

    this._fight()
    this._lookAround(ticker)
  }

  private _decide(now: number): void {
    const survivor = this._survivor
    const preferences = survivor.preferences
    const threat = this._acquireTarget()

    if (now < survivor.panicUntil && threat) {
      this._threat = null
      this._flee(threat)
      return
    }

    if (threat) {
      const distance = dist(survivor.position, threat.position)
      const healthRatio = survivor.health / survivor.maxHealth
      const planned = threat === this._plannedTarget()
      const anchored = this._isAnchored() && !planned
      const locked = threat === this._threat

      if (healthRatio < preferences.fleeBelow && distance < DEFENSIVE_RADIUS) {
        this._threat = null
        this._flee(threat)
        return
      }

      if (preferences.attitude === "protocol" && !planned) {
        if (this._followProtocol(threat, distance, anchored)) return
        this._calmRoutine()
        return
      }

      const engage =
        locked ||
        preferences.attitude === "aggressive" ||
        (preferences.attitude === "defensive" &&
          (distance <= DEFENSIVE_RADIUS || anchored)) ||
        distance <= SELF_DEFENSE_RADIUS

      if (engage) {
        this._threat = threat
        this._engage(threat, distance, anchored)
        return
      }

      if (
        preferences.attitude === "stealthy" &&
        !anchored &&
        distance <= DEFENSIVE_RADIUS
      ) {
        this._flee(threat)
        return
      }
    }

    if (
      preferences.attitude === "protocol" &&
      this._followProtocol(null, 0, this._isAnchored())
    ) {
      return
    }
    this._calmRoutine()
  }

  private _calmRoutine(): void {
    this._threat = null
    if (this._takeCareOfSelf()) return
    if (this._carryOutPlan()) return
    this._carryOutOrder()
  }

  /**
   * The survival protocol: stay quiet and keep moving. Walkers are left
   * alone, even those coming, unless one is about to get a member of the
   * troop (a member in grave danger): then the closest one is put down with
   * a silent weapon. Groups are fled, firearms only fire when cornered by a
   * group or against armed people. Returns false when nothing must be done.
   */
  private _followProtocol(
    threat: AttackTarget | null,
    distance: number,
    anchored: boolean,
  ): boolean {
    const survivor = this._survivor
    const crowd = this._crowd(PROTOCOL_CROWD_RADIUS)
    const cornered = this._crowd(SELF_DEFENSE_RADIUS * 1.5) > 0

    if (threat && crowd >= PROTOCOL_CROWD) {
      if (cornered && survivor.loadedFirearm) {
        this._threat = threat
        this._engage(threat, distance, anchored, true)
        return true
      }
      this._threat = null
      this._flee(threat)
      return true
    }

    if (threat && !this._isZombie(threat)) {
      this._threat = threat
      this._engage(threat, distance, anchored, true)
      return true
    }

    const danger = this._memberInDanger()
    if (!danger) return false
    const reach = dist(survivor.position, danger.position)
    const unarmed = this._bestMelee() === "fists"
    if (unarmed && !cornered) return false
    this._threat = danger
    this._engage(danger, reach, anchored, unarmed && cornered)
    return true
  }

  /**
   * The closest zombie about to get a member of the troop (this survivor
   * included): one hunting right next to them, or close to a member who is
   * down, bleeding or badly hurt.
   */
  private _memberInDanger(): Zombie | null {
    const survivor = this._survivor
    let best: Zombie | null = null
    let bestDistance = PROTOCOL_RESCUE_RADIUS
    for (const member of this._world.survivors) {
      if (!member.isAlive || member.vehicle) continue
      if (dist(member.position, survivor.position) > PROTOCOL_RESCUE_RADIUS) {
        continue
      }
      const weak =
        !member.canAct ||
        member.hemorrhage !== null ||
        member.health < member.maxHealth * PROTOCOL_WEAK_HEALTH
      const radius = weak ? DEFENSIVE_RADIUS : PROTOCOL_DANGER_RADIUS
      for (const zombie of this._world.zombieGrid.query(
        member.position,
        radius,
        nearby,
      )) {
        if (zombie.isDestroyed || !zombie.isStanding || !zombie.hasTarget) {
          continue
        }
        if (dist(zombie.position, member.position) > radius) continue
        const distance = dist(zombie.position, survivor.position)
        if (distance > bestDistance) continue
        best = zombie
        bestDistance = distance
      }
    }
    return best
  }

  private _isZombie(target: AttackTarget): target is Zombie {
    return !("faction" in target)
  }

  private _crowd(radius: number): number {
    const survivor = this._survivor
    let count = 0
    for (const zombie of this._world.zombieGrid.query(
      survivor.position,
      radius,
      nearby,
    )) {
      if (zombie.isDestroyed || !zombie.isStanding) continue
      if (dist(survivor.position, zombie.position) <= radius) count++
    }
    return count
  }

  private _plannedTarget(): AttackTarget | null {
    const step = this._survivor.plan[0]
    return step?.kind === "attack" ? step.target : null
  }

  /**
   * Carries out the first move or search step of the plan (attacks are
   * handled as locked targets). Returns false when there is none.
   */
  private _carryOutPlan(): boolean {
    const survivor = this._survivor
    const step = survivor.plan[0]
    if (!step || step.kind === "attack") return false

    if (step.kind === "move") {
      if (dist(survivor.position, step.point) <= PLAN_MOVE_ARRIVE) {
        this._goal = null
        survivor.completePlanStep()
      } else {
        this._goal = { point: step.point, arrive: PLAN_MOVE_ARRIVE * 0.6 }
      }
      return true
    }

    if (step.kind === "care") {
      const { patient } = step
      if (
        patient === survivor ||
        dist(survivor.position, patient.position) <= INTERACT_RANGE * 0.9
      ) {
        this._goal = null
        survivor.care(patient)
        survivor.completePlanStep()
      } else {
        this._goal = { point: patient.position, arrive: INTERACT_RANGE * 0.7 }
      }
      return true
    }

    if (step.kind === "talk") {
      const { stranger } = step
      if (dist(survivor.position, stranger.position) <= TALK_RANGE) {
        this._goal = null
        survivor.completePlanStep()
        this._world.openDialogue(survivor, stranger)
      } else {
        this._goal = { point: stranger.position, arrive: TALK_RANGE * 0.7 }
      }
      return true
    }

    if (step.kind === "build") {
      const { site } = step
      if (survivor.workSite === site || survivor.workSite?.needsWork) {
        this._goal = null
        return true
      }
      if (dist(survivor.position, site.position) <= INTERACT_RANGE * 0.95) {
        this._goal = null
        if (!survivor.startWork(site)) survivor.completePlanStep()
      } else {
        this._goal = { point: site.position, arrive: INTERACT_RANGE * 0.7 }
      }
      return true
    }

    if (step.kind === "salvage") {
      if (survivor.salvageProgress !== null) {
        this._goal = null
        return true
      }
      const center = {
        x: (step.tx + 0.5) * TILE_SIZE,
        y: (step.ty + 0.5) * TILE_SIZE,
      }
      if (dist(survivor.position, center) <= INTERACT_RANGE * 0.95) {
        this._goal = null
        if (!survivor.startSalvage(step.tx, step.ty)) {
          survivor.completePlanStep()
        }
      } else {
        this._goal = { point: center, arrive: INTERACT_RANGE * 0.8 }
      }
      return true
    }

    if (step.kind === "vehicle") {
      const { vehicle } = step
      if (this._world.vehicleNear(survivor) === vehicle) {
        this._goal = null
        survivor.completePlanStep()
        this._world.useVehicle(survivor)
      } else {
        this._goal = { point: vehicle.position, arrive: TILE_SIZE * 0.75 }
      }
      return true
    }

    const { spot } = step
    if (survivor.searchProgress !== null) {
      this._planSearchStarted = true
      this._goal = null
      return true
    }
    if (this._planSearchStarted) {
      this._planSearchStarted = false
      if (this._world.terrain.isOpened(spot.tx, spot.ty)) {
        survivor.completePlanStep()
        return true
      }
    }

    const center = {
      x: (spot.tx + 0.5) * TILE_SIZE,
      y: (spot.ty + 0.5) * TILE_SIZE,
    }
    if (dist(survivor.position, center) <= INTERACT_RANGE * 0.9) {
      this._goal = null
      survivor.interact(spot)
    } else {
      this._goal = { point: center, arrive: INTERACT_RANGE * 0.8 }
    }
    return true
  }

  /**
   * Keeps fighting the locked zombie until it dies or gets away; once it is
   * dead, chains to the closest zombie around. Otherwise looks for one.
   */
  private _acquireTarget(): AttackTarget | null {
    const survivor = this._survivor
    const planned = this._plannedTarget()
    if (planned) {
      this._threat = planned
      return planned
    }

    const current = this._threat

    if (current && !current.isDestroyed) {
      if (dist(survivor.position, current.position) <= TARGET_LOSE_RADIUS) {
        return current
      }
      this._threat = null
      return this._detect(this._detectionRadius())
    }

    if (current) {
      this._threat = null
      const next = this._detect(
        Math.max(TARGET_CHAIN_RADIUS, this._detectionRadius()),
      )
      if (next) this._threat = next
      return next
    }

    return this._detect(this._detectionRadius())
  }

  private _detectionRadius(): number {
    const order = this._survivor.order.kind
    if (order === "watchCone") return WATCH_CONE_RADIUS
    if (order === "watch360") return WATCH_ALL_AROUND_RADIUS
    return AWARENESS_RADIUS
  }

  /**
   * Closest zombie in `radius` that the survivor (or its troop) can see; the
   * watch cone only extends sight in its direction.
   */
  private _detect(radius: number): AttackTarget | null {
    const survivor = this._survivor
    const order = survivor.order.kind
    const cone = watchAngle(survivor.order.direction)

    let best: AttackTarget | null = null
    let bestDistance = radius

    for (const stranger of this._world.strangers) {
      if (!stranger.hostile || !stranger.isAlive) continue
      const distance = dist(survivor.position, stranger.position)
      if (distance > bestDistance) continue
      if (!stranger.seen && !this._canSee(stranger.position, distance)) continue
      best = stranger
      bestDistance = distance
    }

    for (const zombie of this._world.zombieGrid.query(
      survivor.position,
      radius,
      nearby,
    )) {
      if (zombie.isDestroyed) continue
      const distance = dist(survivor.position, zombie.position)
      if (distance > bestDistance) continue
      if (
        order === "watchCone" &&
        distance > Math.max(AWARENESS_RADIUS, TARGET_CHAIN_RADIUS) &&
        angleGap(angleBetween(survivor.position, zombie.position), cone) >
          WATCH_CONE_HALF_ANGLE
      ) {
        continue
      }
      if (!zombie.seen && !this._canSee(zombie.position, distance)) continue
      best = zombie
      bestDistance = distance
    }

    return best
  }

  private _canSee(target: PointData, distance: number): boolean {
    const from = this._survivor.position
    if (distance < 1) return true
    return (
      this._world.terrain.raycast(
        from,
        (target.x - from.x) / distance,
        (target.y - from.y) / distance,
        distance,
      ) >=
      distance - TILE_SIZE / 4
    )
  }

  private _engage(
    threat: AttackTarget,
    distance: number,
    anchored: boolean,
    allowFirearm = false,
  ): void {
    const survivor = this._survivor
    const firearm = this._usableFirearm(allowFirearm)

    if (firearm && distance > FIREARM_MIN_DISTANCE) {
      survivor.equip(firearm)
      const inRange =
        distance <= weapons[firearm].range * 0.9 &&
        this._canSee(threat.position, distance)
      this._goal = inRange
        ? null
        : { point: threat.position, arrive: TILE_SIZE * 2 }
      return
    }

    const melee = this._bestMelee()
    survivor.equip(melee)
    const reach = weapons[melee].range * 0.85
    const anchor = survivor.order.anchor

    if (
      anchored &&
      dist(anchor, threat.position) > ANCHOR_LEASH &&
      distance > reach
    ) {
      this._goal = { point: anchor, arrive: TILE_SIZE / 3 }
      return
    }

    this._goal =
      distance > reach * 0.8
        ? { point: threat.position, arrive: reach * 0.7 }
        : null
  }

  private _fight(): void {
    const survivor = this._survivor
    const threat = this._threat
    if (!threat || threat.isDestroyed) return

    const weapon = weapons[survivor.weapon]
    const distance = dist(survivor.position, threat.position)

    if (weapon.type === "firearm") {
      if (distance <= weapon.range && this._canSee(threat.position, distance)) {
        survivor.attack(threat)
      }
    } else if (distance <= weapon.range) {
      survivor.attack(threat)
    }
  }

  private _usableFirearm(allowed = false) {
    const survivor = this._survivor
    if (!survivor.preferences.firearms) return null
    const attitude = survivor.preferences.attitude
    if ((attitude === "stealthy" || attitude === "protocol") && !allowed) {
      return survivor.loadedSilentWeapon
    }
    return survivor.loadedFirearm
  }

  private _bestMelee() {
    const survivor = this._survivor
    const characteristics = survivor.preset.characteristics
    let best = survivor.weapons[survivor.weapons.length - 1] ?? "fists"
    let bestScore = -1
    for (const name of survivor.weapons) {
      const weapon = weapons[name]
      if (weapon.type !== "melee") continue
      const score = weapon.damage * (50 + weaponSkill(weapon, characteristics))
      if (score > bestScore) {
        best = name
        bestScore = score
      }
    }
    return best
  }

  private _flee(threat: AttackTarget): void {
    const survivor = this._survivor
    const leader = this._world.leader
    const away = angleBetween(threat.position, survivor.position)
    const radians = (away * Math.PI) / 180

    if (
      leader &&
      leader !== survivor &&
      dist(leader.position, threat.position) >
        dist(survivor.position, threat.position)
    ) {
      this._goal = { point: leader.position, arrive: FOLLOW_DISTANCE }
      return
    }

    this._goal = {
      point: {
        x: survivor.position.x + Math.cos(radians) * FLEE_DISTANCE,
        y: survivor.position.y + Math.sin(radians) * FLEE_DISTANCE,
      },
      arrive: TILE_SIZE / 2,
    }
  }

  private _takeCareOfSelf(): boolean {
    const survivor = this._survivor

    if (survivor.amputationTimeLeft !== null && survivor.hasBlade) {
      const medicComing = this._world.survivors.some(
        (other) =>
          other !== survivor && other.canAct && other.order.kind === "medic",
      )
      const urgent =
        (survivor.amputationTimeLeft ?? 0) < AMPUTATION_WAIT_FOR_MEDIC_MS
      if (!medicComing || urgent) {
        survivor.care(survivor)
        return true
      }
    }

    if (survivor.satiety < HUNGRY_THRESHOLD && survivor.hasFood) {
      survivor.eat()
      return false
    }

    if (
      survivor.health < survivor.maxHealth * AUTO_HEAL_BELOW &&
      survivor.hasMedicalSupplies
    ) {
      survivor.care(survivor)
    }

    return false
  }

  private _carryOutOrder(): void {
    const survivor = this._survivor
    const order = survivor.order

    switch (order.kind) {
      case "follow":
        this._follow()
        return
      case "hold":
      case "watchCone":
      case "watch360":
        this._goal = { point: order.anchor, arrive: TILE_SIZE / 3 }
        return
      case "search":
        this._search()
        return
      case "medic":
        if (!this._treatTeammates()) this._behave()
        return
      case "learn":
        this._learn()
        return
      case "build":
        if (!this._buildPlan()) this._behave()
        return
      case "none":
        this._behave()
        return
    }
  }

  /**
   * Works on the camp plan: the nearest site to build or repair that this
   * member can pay for (its bag, the troop around, the stash). Says once
   * a while what is missing when nothing can go on.
   */
  private _buildPlan(): boolean {
    const survivor = this._survivor
    const current = survivor.workSite
    if (current?.needsWork && !current.isDestroyed) {
      this._goal = null
      return true
    }
    let best: Site | null = null
    let bestDistance = PLAN_SITE_REACH
    let blocked: Site | null = null
    for (const site of this._world.camp.sites) {
      if (site.isDestroyed || !site.needsWork) continue
      const distance = dist(survivor.position, site.position)
      if (distance > PLAN_SITE_REACH) continue
      if (survivor.workRefusal(site)) {
        blocked ??= site
        continue
      }
      if (distance < bestDistance) {
        best = site
        bestDistance = distance
      }
    }
    if (!best) {
      if (blocked && this._world.time >= this._planWarnAt) {
        this._planWarnAt = this._world.time + PLAN_WARN_MS
        survivor.notify(
          `Camp plan: ${survivor.workRefusal(blocked)?.toLowerCase()}`,
          true,
        )
        this._world.trackQuest(
          survivor.workHelp(blocked, survivor.workRefusal(blocked) ?? ""),
        )
      }
      return false
    }
    if (bestDistance <= INTERACT_RANGE * 0.95) {
      this._goal = null
      survivor.startWork(best)
    } else {
      this._goal = { point: best.position, arrive: INTERACT_RANGE * 0.7 }
    }
    return true
  }

  private _behave(): void {
    switch (this._survivor.preferences.behaviour) {
      case "follow":
        this._follow()
        return
      case "stay":
        this._goal = {
          point: this._survivor.order.anchor,
          arrive: TILE_SIZE / 2,
        }
        return
      case "wander":
        this._wander(this._survivor.order.anchor, WANDER_RADIUS_TILES)
        return
      case "camp": {
        const center = this._world.camp.center
        if (center) this._wander(center, CAMP_RADIUS_TILES)
        else this._follow()
        return
      }
      case "patrol":
        this._patrol()
        return
    }
  }

  private _patrol(): void {
    const posts = this._world.camp.patrolPoints
    if (posts.length === 0) {
      this._follow()
      return
    }
    const survivor = this._survivor
    this._patrolIndex %= posts.length
    if (dist(survivor.position, posts[this._patrolIndex]) < TILE_SIZE * 1.2) {
      this._patrolIndex = (this._patrolIndex + 1) % posts.length
    }
    this._goal = { point: posts[this._patrolIndex], arrive: TILE_SIZE }
  }

  private _follow(): void {
    const survivor = this._survivor
    const leader = this._world.leader
    if (!leader || leader === survivor) {
      this._goal = null
      return
    }
    this._goal =
      dist(survivor.position, leader.position) > FOLLOW_DISTANCE
        ? { point: leader.position, arrive: FOLLOW_DISTANCE * 0.7 }
        : null
  }

  private _wander(anchor: PointData, radiusTiles: number): void {
    this._wanderCooldownMs -= BRAIN_DECISION_MS
    if (!this._wanderPoint || this._wanderCooldownMs <= 0) {
      this._wanderCooldownMs = randomInRange(4000, 7000)
      this._wanderPoint = this._world.terrain.findWalkable(
        {
          x: anchor.x + randomInRange(-1, 1) * radiusTiles * TILE_SIZE,
          y: anchor.y + randomInRange(-1, 1) * radiusTiles * TILE_SIZE,
        },
        3,
      )
    }
    this._goal = { point: this._wanderPoint, arrive: TILE_SIZE / 2 }
  }

  private _search(): void {
    const survivor = this._survivor
    if (survivor.searchProgress !== null) return

    const terrain = this._world.terrain
    const spot = this._searchSpot
    if (spot && terrain.isOpened(spot.tx, spot.ty)) this._searchSpot = null

    if (!this._searchSpot) {
      this._searchSpot = terrain.findContainer(
        survivor.order.anchor,
        SEARCH_AREA_RADIUS,
        (tx, ty) => !terrain.isOpened(tx, ty),
      )
      if (!this._searchSpot) {
        survivor.notify("Nothing left to search here")
        survivor.setOrder("none")
        return
      }
    }

    const target = this._searchSpot
    const center = {
      x: (target.tx + 0.5) * TILE_SIZE,
      y: (target.ty + 0.5) * TILE_SIZE,
    }
    if (dist(survivor.position, center) <= INTERACT_RANGE * 0.9) {
      this._goal = null
      survivor.interact(target)
    } else {
      this._goal = { point: center, arrive: INTERACT_RANGE * 0.8 }
    }
  }

  private _treatTeammates(): boolean {
    const survivor = this._survivor
    let patient: Survivor | null = null
    let best = 0

    for (const other of this._world.survivors) {
      if (other === survivor) continue
      const urgency = other.careUrgency(survivor)
      if (urgency > best) {
        patient = other
        best = urgency
      }
    }

    if (!patient) return false

    if (dist(survivor.position, patient.position) <= INTERACT_RANGE) {
      this._goal = null
      survivor.care(patient)
    } else {
      this._goal = { point: patient.position, arrive: INTERACT_RANGE * 0.8 }
    }
    return true
  }

  private _learn(): void {
    const survivor = this._survivor
    const teacher = survivor.teacher
    if (!teacher || !survivor.knowledges.lesson) {
      survivor.setOrder("none")
      return
    }
    this._goal =
      dist(survivor.position, teacher.position) > LESSON_FOLLOW_DISTANCE * 0.6
        ? { point: teacher.position, arrive: LESSON_FOLLOW_DISTANCE * 0.4 }
        : null
  }

  private _isAnchored(): boolean {
    const kind = this._survivor.order.kind
    return (
      kind === "hold" ||
      kind === "watchCone" ||
      kind === "watch360" ||
      (kind === "none" && this._survivor.preferences.behaviour === "stay")
    )
  }

  private _lookAround(ticker: Ticker): void {
    const survivor = this._survivor
    if (this._threat) {
      survivor.lookAt(this._threat.position)
      return
    }
    if (survivor.velocity.x !== 0 || survivor.velocity.y !== 0) return

    const order = survivor.order
    if (order.kind === "watchCone") {
      survivor.faceAngle(watchAngle(order.direction))
    } else if (order.kind === "watch360") {
      this._lookAroundMs -= ticker.deltaMS
      if (this._lookAroundMs <= 0) {
        this._lookAroundMs = 1500
        survivor.faceAngle(survivor.facingAngle + 90)
      }
    }
  }

  private _checkPanic(now: number): void {
    const survivor = this._survivor
    if (now < survivor.panicUntil) return

    let count = 0
    for (const zombie of this._world.zombieGrid.query(
      survivor.position,
      PANIC_RADIUS,
      nearby,
    )) {
      if (dist(zombie.position, survivor.position) <= PANIC_RADIUS) count++
    }

    const mentalHealth = survivor.mentalHealth
    if (count < 2 + Math.floor(mentalHealth / 25)) return

    const leader = this._world.leader
    const leadership =
      leader &&
      leader !== survivor &&
      leader.canAct &&
      dist(leader.position, survivor.position) <= LEADER_INFLUENCE_RADIUS
        ? leader.preset.characteristics.leadership
        : 0
    const chance = (1 - mentalHealth / 100) * 0.5 * (1 - leadership / 200)

    if (Math.random() < chance) {
      survivor.panicUntil = now + PANIC_DURATION_MS
      survivor.perform("scream")
      survivor.notify("Panics!")
    }
  }
}
