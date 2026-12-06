import {
  Container,
  type FederatedPointerEvent,
  Graphics,
  Point,
  type PointData,
  Sprite,
  type Ticker,
} from "pixi.js"
import { debug } from "../core/debug.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import Scene from "../core/Scene.ts"
import { type CharacterName, characters } from "../data/characters.ts"
import type { ZombieSprite } from "../data/sprites.ts"
import {
  type StructureName,
  structureCatalog,
  structureNames,
} from "../data/structures.ts"
import { weapons } from "../data/weapons.ts"
import ActionPrompts from "../ui/ActionPrompts.ts"
import Planner from "../ui/Planner.ts"
import { palette } from "../ui/palette.ts"
import SurvivalHud from "../ui/SurvivalHud.ts"
import {
  AUTOSAVE_MS,
  CHARACTER_FEET_RADIUS,
  CLICK_TARGET_RADIUS,
  INTERACT_RANGE,
  MELEE_ARC_DEGREES,
  NOISE_WAVE_MIN_VOLUME,
  SEPARATION_MAX_PUSH,
  SEPARATION_STRENGTH,
  SHOT_HIT_RADIUS,
  SHOT_TRACER_MS,
  SOUND_RADIUS_PER_VOLUME,
  SPATIAL_GRID_CELL_SIZE,
  SPAWN_ATTEMPTS,
  TILE_SIZE,
  WATCH_ALL_AROUND_RADIUS,
  WATCH_CONE_HALF_ANGLE,
  WATCH_CONE_RADIUS,
  ZOMBIE_DESPAWN_DISTANCE,
  ZOMBIE_INITIAL_COUNT,
  ZOMBIE_SPAWN_MARGIN,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { angleBetween, dist } from "../utils/math.ts"
import { randomIntInRange, randomSeed } from "../utils/random.ts"
import Camera from "../world/Camera.ts"
import Camp from "../world/Camp.ts"
import type { Gait } from "../world/Character.ts"
import { separation } from "../world/collision.ts"
import { zombieWave } from "../world/difficulty.ts"
import Effects from "../world/Effects.ts"
import FogOfWar from "../world/FogOfWar.ts"
import PlanMarkers from "../world/PlanMarkers.ts"
import { prioritizeAction, togglePlannedAction } from "../world/plan.ts"
import SpatialGrid from "../world/SpatialGrid.ts"
import Survivor, { type SurvivorTask } from "../world/Survivor.ts"
import { watchAngle } from "../world/SurvivorBrain.ts"
import {
  clearSave,
  type GameSave,
  SAVE_VERSION,
  takeStartOptions,
  writeSave,
} from "../world/save.ts"
import Terrain from "../world/Terrain.ts"
import Zombie from "../world/Zombie.ts"

export type AttackTarget = Zombie | Survivor

const candidates: Zombie[] = []
const separationNeighbours: Zombie[] = []
const separationPush = { x: 0, y: 0 }

export default class Survival extends Scene {
  public readonly survivors: Survivor[] = []
  public readonly zombies: Zombie[] = []
  public readonly zombieGrid = new SpatialGrid<Zombie>(SPATIAL_GRID_CELL_SIZE)
  public maxZombieSoundRadius = 0

  /**
   * Scene time in ms (survival duration); stops when the game is over.
   */
  public time = 0
  public kills = 0
  public isGameOver = false

  /**
   * The planning menu is open: the world is frozen.
   */
  public paused = false

  /**
   * Moved by the camera; holds every world stage.
   */
  public readonly world = new Container({ label: "world" })

  /**
   * For floors, flowers, lakes, etc.
   */
  public readonly floorStage = new Container({ label: "floor" })

  /**
   * For sound indicators, shot tracers, etc.
   */
  public readonly floorEffectsStage = new Container({ label: "floor effects" })

  /**
   * For debug visualizers (sound and detection radiuses), toggled with F3.
   */
  public readonly debugStage = new Container({ label: "debug" })

  /**
   * For survivors, zombies, walls, houses, etc.
   */
  public readonly characterStage = new Container({
    label: "characters",
    sortableChildren: true,
  })

  /**
   * For birds, smoke, etc.
   */
  public readonly skyStage = new Container({ label: "sky" })

  public readonly camera = new Camera(this.world)

  private readonly _start = takeStartOptions()
  private readonly _loaded =
    this._start?.kind === "continue" ? this._start.save : null
  private _autosaveMs = 0

  /**
   * Seeded world: the saved one, the seed typed on the title screen, or
   * `?seed=123` in the URL replays a given world.
   */
  public readonly terrain = new Terrain(
    this,
    this._loaded?.seed ??
      (this._start?.kind === "new" ? this._start.seed : null) ??
      seedFromUrl() ??
      randomSeed(),
  )

  /**
   * What the survivors see and remember.
   */
  public readonly fog = new FogOfWar(this)

  public readonly effects = new Effects(this)

  /**
   * Construction sites and structures of the troop's camp.
   */
  public readonly camp = new Camp(this)

  private readonly _hud = new SurvivalHud(this)
  private readonly _planner = new Planner(this)
  private readonly _planMarkers = new PlanMarkers()
  private readonly _prompts = new ActionPrompts(this)

  /**
   * Under the world: receives clicks that hit no interactive sprite, without
   * making every world display object hit-testable.
   */
  private readonly _pointerCatcher = new Container({
    label: "pointer catcher",
    eventMode: "static",
  })
  private readonly _shotTracer = new Graphics()
  private readonly _watchZones = new Graphics()
  private readonly _targetMarkers = new Graphics()
  private _shotTracerRemainingMs = 0
  private _spawnCooldownMs = 0

  /**
   * No incarnated survivor: the whole troop runs on its own (V / Select).
   */
  public troopAuto = false

  /**
   * Build mode (B): the structure placed by a click, shown under the pointer.
   */
  public buildMode: StructureName | null = null
  public lastBuildMode: StructureName = "barricade"
  private readonly _buildLayer = new Container({ label: "build ghost" })
  private readonly _ghost = new Sprite({ anchor: { x: 0.5, y: 1 } })
  private readonly _ghostFrame = new Graphics()
  private readonly _pointerWorld = { x: 0, y: 0 }
  private readonly _onContextMenu = (event: MouseEvent) => {
    event.preventDefault()
    if (!this.isSetup || this.isGameOver || this.paused) return
    if (this.buildMode) {
      this.setBuildMode(null)
      return
    }
    const screen = new Point()
    pixi.renderer.events.mapPositionToPoint(
      screen,
      event.clientX,
      event.clientY,
    )
    const hit = pixi.renderer.events.rootBoundary.hitTest(screen.x, screen.y)
    if (!this._isWorldEvent(hit)) return
    this._prompts.openMenu({
      x: screen.x + this.camera.view.x,
      y: screen.y + this.camera.view.y,
    })
  }
  private readonly _onWheel = (event: WheelEvent) => {
    if (this.buildMode) this.cycleBuildMode(Math.sign(event.deltaY) || 1)
  }
  private _lastControlled: Survivor | null = null

  public get selectedSurvivor(): Survivor | null {
    return this.survivors.find((survivor) => survivor.selected) ?? null
  }

  /**
   * Who the troop follows: the incarnated survivor, or in troop auto mode
   * the first one with tasks, else the first one able to act.
   */
  public get leader(): Survivor | null {
    return (
      this.selectedSurvivor ??
      this.survivors.find((s) => s.canAct && s.plan.length > 0) ??
      this.survivors.find((s) => s.canAct) ??
      null
    )
  }

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = "survival"
    Object.assign(globalThis, { __SURVIVAL__: this })
    this.world.addChild(
      this.floorStage,
      this.floorEffectsStage,
      this.effects.groundStage,
      this.characterStage,
      this.effects.airStage,
      this.fog.layer,
      this.effects.noiseStage,
      this.debugStage,
      this.skyStage,
      this._planMarkers.container,
      this._prompts.container,
      this._buildLayer,
    )
    this._buildLayer.addChild(this._ghostFrame, this._ghost)
    this._buildLayer.visible = false
    this.floorEffectsStage.addChild(
      this._watchZones,
      this._targetMarkers,
      this._shotTracer,
    )
    this._pointerCatcher.hitArea = pixi.screen
    this._pointerCatcher.on("pointertap", this._onPointerTap, this)
    this._pointerCatcher.on("pointermove", this._onPointerMove, this)
    this._pointerCatcher.on("globalpointermove", (event) => {
      this._pointerWorld.x = event.global.x + this.camera.view.x
      this._pointerWorld.y = event.global.y + this.camera.view.y
    })
    pixi.canvas.addEventListener("contextmenu", this._onContextMenu)
    window.addEventListener("beforeunload", this._onBeforeUnload)
    pixi.canvas.addEventListener("wheel", this._onWheel, { passive: true })
    this._pointerCatcher.on(
      "globalpointermove",
      this._prompts.onPointerMove,
      this._prompts,
    )
    this.container.addChild(this._pointerCatcher, this.world)

    this.debugStage.visible = debug.enabled
    debug.on("change", this._onDebugChange, this)
    this.addChild(this.effects, this.camp)

    await this.terrain.load()

    const loaded = this._loaded
    if (loaded) this._restore(loaded)
    else this._startNewRun()
    this.camera.update()
    this.terrain.update(this.camera.view, 0, true)

    for (let i = 0; i < ZOMBIE_INITIAL_COUNT; i++) this.addZombie()

    this.fog.update(this.camera.view, 0, true)

    this.addChild(this._prompts, this._hud, this._planner)
  }

  public override update(ticker: Ticker): void {
    if (!this.isSetup) return

    if (!this.isGameOver && input.isActionJustPressed(GameAction.Menu)) {
      this.setPaused(!this.paused)
    }

    if (this.paused) {
      this._hud.update(ticker)
      this._prompts.update(ticker)
      this._planner.update(ticker)
      this._drawPlans()
      return
    }

    if (this._prompts.menuOpen) {
      if (
        this.isGameOver ||
        input.isActionJustPressed(GameAction.Cancel) ||
        input.isActionJustPressed(GameAction.Menu)
      ) {
        this.closeMenu()
      }
      this._hud.update(ticker)
      this._prompts.update(ticker)
      this._drawPlans()
      return
    }

    super.update(ticker)
    if (!this.isSetup) return

    const focus = this.leader
    if (focus) this.camera.follow(focus.position, ticker.deltaMS)
    this.camera.update()
    this.terrain.update(this.camera.view, ticker.deltaMS)
    this.fog.update(this.camera.view, ticker.deltaMS)
  }

  public override onUpdate(ticker: Ticker): void {
    if (!this.isGameOver) this.time += ticker.deltaMS

    this._rebuildZombieGrid()
    this._separateCharacters()
    this._updateShotTracer(ticker)

    if (this.isGameOver) return

    this._spawnZombies(ticker)
    this._despawnFarZombies()
    if (input.isActionJustPressed(GameAction.AutoMode)) this.toggleTroopAuto()
    this._updateBuildMode()
    this._switchSurvivorFromInput()
    this._ensureSelection()
    this._drawTroopOverlays()
    this._drawPlans()

    if (!this.survivors.some((survivor) => survivor.isAlive)) {
      this.isGameOver = true
      clearSave()
      this._hud.showGameOver()
      return
    }

    this._autosaveMs += ticker.deltaMS
    if (this._autosaveMs >= AUTOSAVE_MS) {
      this._autosaveMs = 0
      this.save()
    }
  }

  private _startNewRun(): void {
    const start = this.terrain.findWalkable({ x: 0, y: 0 })
    this.camera.snap(start)

    this.addSurvivor("rick", { select: true, position: start })
    this.addSurvivor("carl", {
      position: this.terrain.findWalkable({
        x: start.x - TILE_SIZE * 1.5,
        y: start.y + TILE_SIZE,
      }),
    })
    this.addSurvivor("daryl", {
      position: this.terrain.findWalkable({
        x: start.x + TILE_SIZE * 1.5,
        y: start.y + TILE_SIZE,
      }),
    })
  }

  private _restore(save: GameSave): void {
    this.time = save.time
    this.kills = save.kills
    this.terrain.restoreOpened(save.opened)
    this.camp.restore(save.camp)
    let selected: Survivor | null = null
    for (const entry of save.survivors) {
      if (!(entry.preset in characters)) continue
      const survivor = this.addSurvivor(entry.preset, {
        position: { x: entry.x, y: entry.y },
      })
      survivor.restore(entry)
      if (entry.selected) selected = survivor
    }
    if (selected) this.select(selected)
    else if (save.troopAuto) this.toggleTroopAuto()
    const focus = selected ?? this.survivors[0]
    this.camera.snap(focus ? focus.position : { x: 0, y: 0 })
  }

  /**
   * Seed, world diff (opened containers, camp) and troop, kept in
   * localStorage so that the run can be continued from the title screen.
   */
  public save(): void {
    if (!this.isSetup || this.isGameOver) return
    const survivors = this.survivors.filter((survivor) => !survivor.isDestroyed)
    if (survivors.length === 0) return
    writeSave({
      version: SAVE_VERSION,
      seed: this.terrain.seed,
      time: this.time,
      kills: this.kills,
      troopAuto: this.troopAuto,
      opened: this.terrain.openedContainers,
      camp: this.camp.save(),
      survivors: survivors.map((survivor) => survivor.toSave()),
    })
  }

  private readonly _onBeforeUnload = () => this.save()

  public override onDestroy(): void {
    window.removeEventListener("beforeunload", this._onBeforeUnload)
    debug.off("change", this._onDebugChange, this)
    pixi.canvas.removeEventListener("contextmenu", this._onContextMenu)
    pixi.canvas.removeEventListener("wheel", this._onWheel)
    this.terrain.destroy()
    this._planMarkers.destroy()
    this.fog.destroy()
    super.onDestroy()
  }

  public addSurvivor(
    name: CharacterName,
    options?: { select?: boolean; position?: PointData },
  ): Survivor {
    const survivor = new Survivor(
      this,
      name,
      options?.position ?? this.camera.position,
    )

    this.survivors.push(survivor)
    this.addChild(survivor)

    if (options?.select) this.select(survivor)

    return survivor
  }

  /**
   * Spawns a zombie at `position`, or on free ground just outside of the
   * visible area (none when no free spot is found).
   */
  public addZombie(
    position?: PointData,
    sprite?: ZombieSprite,
    gait?: Gait,
  ): Zombie | null {
    const spawn = position ?? this._findOffscreenSpawn()
    if (!spawn) return null

    const zombie = new Zombie(this, spawn, sprite, gait)

    this.zombies.push(zombie)
    this.addChild(zombie)

    return zombie
  }

  public killZombie(zombie: Zombie): void {
    if (this._removeZombie(zombie)) this.kills++
  }

  /**
   * Replaces a dead survivor by a zombie at the same place.
   */
  public reanimate(survivor: Survivor): void {
    const index = this.survivors.indexOf(survivor)
    if (index === -1) return

    this.survivors.splice(index, 1)
    this.removeChild(survivor)
    const limbs = survivor.lostLimbs
    this.addZombie(
      survivor.position,
      `${survivor.preset.sprite}-zombie`,
      limbs.includes("leg")
        ? "walk-noleg"
        : limbs.includes("arm")
          ? "walk-noarm"
          : "walk",
    )
  }

  /**
   * Centers the view on `position` at once (used by the planner while the
   * world is frozen).
   */
  public focusCamera(position: PointData): void {
    this.camera.snap(position)
    this.camera.update()
    this.terrain.update(this.camera.view, 0, true)
    this.fog.update(this.camera.view, 0, true)
  }

  /**
   * In the planner, clicking a survivor edits their plan; otherwise it makes
   * them the incarnated survivor.
   */
  public onSurvivorClick(survivor: Survivor): void {
    if (!survivor.canAct) return
    if (this.paused) this._planner.focus(survivor)
    else this.select(survivor)
  }

  /**
   * Gives `actor` an order from a prompt: done at once by the incarnated
   * survivor when in reach, otherwise put first in the actor's task list.
   */
  public assignTask(actor: Survivor, task: SurvivorTask): void {
    if (!actor.canAct) return
    if (actor.selected && !this.paused && this._doNow(actor, task)) return
    prioritizeAction(actor.plan, task)
    actor.tasksPaused = false
    if (!actor.selected) {
      this.notify(`${actor.preset.displayName}: on it`)
    }
  }

  private _doNow(actor: Survivor, task: SurvivorTask): boolean {
    if (task.kind === "care") {
      const patient = task.patient
      if (
        patient !== actor &&
        dist(actor.position, patient.position) > INTERACT_RANGE
      ) {
        return false
      }
      actor.care(patient)
      return true
    }
    if (task.kind === "search") {
      const center = {
        x: (task.spot.tx + 0.5) * TILE_SIZE,
        y: (task.spot.ty + 0.5) * TILE_SIZE,
      }
      if (dist(actor.position, center) > INTERACT_RANGE) return false
      actor.interact(task.spot)
      return true
    }
    if (task.kind === "build") {
      if (dist(actor.position, task.site.position) > INTERACT_RANGE) {
        return false
      }
      return actor.startWork(task.site)
    }
    if (task.kind === "attack") {
      const weapon = weapons[actor.weapon]
      const reach = dist(actor.position, task.target.position)
      if (weapon.type !== "firearm" && reach > weapon.range) {
        const firearm = actor.loadedFirearm
        if (!firearm) return false
        actor.equip(firearm)
      }
      const current = weapons[actor.weapon]
      if (
        current.type === "firearm" &&
        this.shotRefusal(actor, task.target, current.range)
      ) {
        return false
      }
      actor.attack(task.target)
      return true
    }
    return false
  }

  /**
   * A loud noise at `position`: a visible wave spreads to its radius and
   * every zombie inside walks to the source.
   */
  public makeNoise(position: PointData, volume: number): void {
    if (volume < NOISE_WAVE_MIN_VOLUME) return
    const radius = volume * SOUND_RADIUS_PER_VOLUME
    this.effects.noiseWave(
      position.x,
      position.y,
      radius,
      volume >= 5 ? palette.title : palette.active,
    )
    for (const zombie of this.zombieGrid.query(position, radius, candidates)) {
      if (zombie.isDestroyed || !zombie.isStanding) continue
      if (dist(zombie.position, position) <= radius) zombie.hear(position)
    }
  }

  /**
   * Enters build mode with `kind` selected (`null` leaves it).
   */
  public setBuildMode(kind: StructureName | null): void {
    this.buildMode = kind
    if (kind) this.lastBuildMode = kind
    this._buildLayer.visible = kind !== null
    if (kind) {
      const definition = structureCatalog[kind]
      const sheet = this.terrain.sheet
      this._ghost.texture =
        sheet.animations[definition.frame]?.[0] ??
        sheet.textures[`tiles-${definition.frame}`] ??
        this._ghost.texture
    }
  }

  /**
   * Cycles the structure to place in build mode.
   */
  public cycleBuildMode(step: number): void {
    if (!this.buildMode) return
    const count = structureNames.length
    const index = structureNames.indexOf(this.buildMode)
    this.setBuildMode(structureNames[(index + step + count) % count] ?? null)
  }

  private _updateBuildMode(): void {
    if (input.isActionJustPressed(GameAction.Build)) {
      this.setBuildMode(this.buildMode ? null : (structureNames[0] ?? null))
    }
    if (!this.buildMode) return
    if (input.isActionJustPressed(GameAction.Cancel)) {
      this.setBuildMode(null)
      return
    }
    if (input.isActionJustPressed(GameAction.SwitchWeapon)) {
      this.cycleBuildMode(1)
    }

    const tx = Math.floor(this._pointerWorld.x / TILE_SIZE)
    const ty = Math.floor(this._pointerWorld.y / TILE_SIZE)
    const refusal = this.camp.placementRefusal(this.buildMode, tx, ty)
    const color = refusal ? palette.title : palette.good
    this._ghost.position.set((tx + 0.5) * TILE_SIZE, (ty + 1) * TILE_SIZE)
    this._ghost.tint = color
    this._ghost.alpha = 0.65
    this._ghostFrame
      .clear()
      .rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE)
      .stroke({ color, width: 2 })
  }

  /**
   * Puts a construction site there and sends the incarnated survivor (or
   * the leader) to build it.
   */
  private _placeSite(kind: StructureName, point: PointData): void {
    const tx = Math.floor(point.x / TILE_SIZE)
    const ty = Math.floor(point.y / TILE_SIZE)
    const refusal = this.camp.placementRefusal(kind, tx, ty)
    if (refusal) {
      this.notify(refusal)
      return
    }
    const site = this.camp.place(kind, tx, ty)
    const builder = this.leader
    if (!builder?.canAct) return
    const busy =
      builder.workSite !== null ||
      builder.plan.some((step) => step.kind === "build")
    if (!busy) {
      this.assignTask(builder, { kind: "build", site })
    } else if (togglePlannedAction(builder.plan, { kind: "build", site })) {
      builder.tasksPaused = false
    } else this.notify("Plan full")
  }

  public isValidTarget(target: AttackTarget): boolean {
    if (target.isDestroyed) return false
    return target instanceof Survivor ? target.willRise : true
  }

  /**
   * Whether the right-click action menu is open (the world waits).
   */
  public get menuOpen(): boolean {
    return this._prompts.menuOpen
  }

  public closeMenu(): void {
    this._prompts.closeMenu()
  }

  public setPaused(paused: boolean): void {
    this.closeMenu()
    if (paused) this.save()
    this.paused = paused
    if (paused) {
      this._planner.open()
      return
    }
    this._planner.close()
    for (const survivor of this.survivors) survivor.tasksPaused = false
  }

  public select(...survivors: Survivor[]): void {
    if (survivors.length > 0) this.troopAuto = false
    for (const survivor of this.survivors) {
      survivor.selected = survivors.includes(survivor)
    }
  }

  /**
   * Hands the incarnated survivor over to auto mode too (everyone carries
   * out their tasks and orders), or takes control of the leader again.
   */
  public toggleTroopAuto(): void {
    if (this.troopAuto) {
      const previous = this._lastControlled
      const next = previous?.canAct ? previous : this.leader
      if (next) {
        this.select(next)
        this.notify(`You control ${next.preset.displayName}`)
      }
      return
    }
    this._lastControlled = this.selectedSurvivor
    this.select()
    this.troopAuto = true
    this.notify("Whole troop in auto mode")
  }

  /**
   * Shows a short message to the player.
   */
  public notify(message: string): void {
    this._hud.toast(message)
  }

  public backToTitle(): void {
    this.save()
    this.switchScene("title")
  }

  /**
   * Closest zombie or downed body in reach, preferably within the attacker's
   * facing arc; otherwise the closest one in reach, which the attacker turns to.
   */
  public findMeleeTarget(
    attacker: Survivor,
    range: number,
  ): AttackTarget | null {
    const best = {
      inArc: null as AttackTarget | null,
      inArcDistance: Number.POSITIVE_INFINITY,
      closest: null as AttackTarget | null,
      closestDistance: Number.POSITIVE_INFINITY,
    }

    const consider = (target: AttackTarget) => {
      const distance = dist(attacker.position, target.position)
      if (distance > range) return

      if (distance < best.closestDistance) {
        best.closest = target
        best.closestDistance = distance
      }

      const offset = Math.abs(
        normalizeAngle(
          angleBetween(attacker.position, target.position) -
            attacker.facingAngle,
        ),
      )

      if (offset <= MELEE_ARC_DEGREES / 2 && distance < best.inArcDistance) {
        best.inArc = target
        best.inArcDistance = distance
      }
    }

    for (const zombie of this.zombieGrid.query(
      attacker.position,
      range,
      candidates,
    )) {
      if (!zombie.isDestroyed) consider(zombie)
    }

    for (const survivor of this.survivors) {
      if (survivor !== attacker && survivor.willRise) consider(survivor)
    }

    const target = best.inArc ?? best.closest
    if (target) attacker.lookAt(target.position)

    return target
  }

  /**
   * Fires along `angle` (degrees) and returns the first target hit.
   */
  public shoot(
    attacker: Survivor,
    range: number,
    angle = attacker.facingAngle,
  ): AttackTarget | null {
    const radians = (angle * Math.PI) / 180
    const dx = Math.cos(radians)
    const dy = Math.sin(radians)

    const reach = this.terrain.raycast(attacker.position, dx, dy, range)
    const best = { target: null as AttackTarget | null, distance: reach }

    const consider = (target: AttackTarget) => {
      const ox = target.position.x - attacker.position.x
      const oy = target.position.y - attacker.position.y
      const along = ox * dx + oy * dy

      if (along <= 0 || along >= best.distance) return
      if (Math.abs(ox * dy - oy * dx) > SHOT_HIT_RADIUS) return

      best.target = target
      best.distance = along
    }

    const middle = {
      x: attacker.position.x + (dx * range) / 2,
      y: attacker.position.y + (dy * range) / 2,
    }

    for (const zombie of this.zombieGrid.query(middle, range / 2, candidates)) {
      if (!zombie.isDestroyed) consider(zombie)
    }

    for (const survivor of this.survivors) {
      if (survivor !== attacker && survivor.willRise) consider(survivor)
    }

    this._showShot(attacker.position, {
      x: attacker.position.x + dx * best.distance,
      y: attacker.position.y + dy * best.distance,
    })

    return best.target
  }

  private _showShot(from: PointData, to: PointData): void {
    this._shotTracer
      .clear()
      .moveTo(from.x, from.y)
      .lineTo(to.x, to.y)
      .stroke({ color: 0xffffaa, width: 2, alpha: 0.8 })
    this._shotTracerRemainingMs = SHOT_TRACER_MS
  }

  private _updateShotTracer(ticker: Ticker): void {
    if (this._shotTracerRemainingMs <= 0) return
    this._shotTracerRemainingMs -= ticker.deltaMS
    if (this._shotTracerRemainingMs <= 0) this._shotTracer.clear()
  }

  /**
   * Keeps standing characters from overlapping: each one steps out of the
   * feet circle of its neighbours (zombies found through the grid).
   */
  private _separateCharacters(): void {
    const reach = CHARACTER_FEET_RADIUS * 2
    const push = separationPush
    const step = (self: Survivor | Zombie, other: Survivor | Zombie) => {
      if (other === self || !other.isStanding) return
      if (
        separation(
          self.position,
          other.position,
          reach,
          SEPARATION_STRENGTH,
          SEPARATION_MAX_PUSH,
          push,
        )
      ) {
        self.nudge(push.x, push.y)
      }
    }
    const separate = (self: Survivor | Zombie) => {
      if (!self.isStanding) return
      for (const survivor of this.survivors) step(self, survivor)
      this.zombieGrid.query(self.position, reach, separationNeighbours)
      for (const zombie of separationNeighbours) step(self, zombie)
    }

    for (const survivor of this.survivors) separate(survivor)
    for (const zombie of this.zombies) separate(zombie)
  }

  private _rebuildZombieGrid(): void {
    this.zombieGrid.clear()
    this.maxZombieSoundRadius = 0

    for (const zombie of this.zombies) {
      this.zombieGrid.insert(zombie)
      this.maxZombieSoundRadius = Math.max(
        this.maxZombieSoundRadius,
        zombie.soundRadius,
      )
    }
  }

  private _spawnZombies(ticker: Ticker): void {
    const wave = zombieWave(this.time)

    this._spawnCooldownMs -= ticker.deltaMS

    if (this._spawnCooldownMs > 0) return

    this._spawnCooldownMs = wave.spawnIntervalMs

    if (this.zombies.length < wave.maxActive) this.addZombie()
  }

  private _despawnFarZombies(): void {
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const zombie = this.zombies[i]
      if (
        zombie &&
        !zombie.hasTarget &&
        dist(zombie.position, this.camera.position) > ZOMBIE_DESPAWN_DISTANCE
      ) {
        this._removeZombie(zombie)
      }
    }
  }

  private _removeZombie(zombie: Zombie): boolean {
    const index = this.zombies.indexOf(zombie)
    if (index === -1) return false

    this.zombies.splice(index, 1)
    this.removeChild(zombie)

    return true
  }

  /**
   * Best target for a firearm: the closest visible one in range with a clear
   * line of fire, preferably within the shooter's facing arc.
   */
  public findShotTarget(shooter: Survivor, range: number): AttackTarget | null {
    let inArc: AttackTarget | null = null
    let inArcDistance = Number.POSITIVE_INFINITY
    let closest: AttackTarget | null = null
    let closestDistance = Number.POSITIVE_INFINITY

    const consider = (target: AttackTarget) => {
      if (this.shotRefusal(shooter, target, range)) return
      const distance = dist(shooter.position, target.position)
      if (distance < closestDistance) {
        closest = target
        closestDistance = distance
      }
      const offset = Math.abs(
        normalizeAngle(
          angleBetween(shooter.position, target.position) - shooter.facingAngle,
        ),
      )
      if (offset <= MELEE_ARC_DEGREES / 2 && distance < inArcDistance) {
        inArc = target
        inArcDistance = distance
      }
    }

    for (const zombie of this.zombieGrid.query(
      shooter.position,
      range,
      candidates,
    )) {
      if (!zombie.isDestroyed && zombie.seen) consider(zombie)
    }
    for (const survivor of this.survivors) {
      if (survivor !== shooter && survivor.willRise) consider(survivor)
    }

    return inArc ?? closest
  }

  /**
   * Why `shooter` cannot fire at `target` (out of range, wall in the way),
   * or null when the shot is possible.
   */
  public shotRefusal(
    shooter: Survivor,
    target: AttackTarget,
    range: number,
  ): string | null {
    const distance = dist(shooter.position, target.position)
    if (distance > range) return "Too far"
    if (distance < 1) return null
    const reach = this.terrain.raycast(
      shooter.position,
      (target.position.x - shooter.position.x) / distance,
      (target.position.y - shooter.position.y) / distance,
      distance,
    )
    return reach >= distance - TILE_SIZE / 4 ? null : "No line of fire"
  }

  /**
   * Clicks only act on a target (zombie, body about to rise): the incarnated
   * survivor strikes it with its melee weapon when in reach, otherwise
   * shoots it, drawing a loaded firearm if needed. Clicking the ground does
   * nothing: no shot into the void.
   */
  private _onPointerTap(event: FederatedPointerEvent): void {
    if (this.isGameOver) return
    if (event.button === 2) return
    if (this.menuOpen) {
      this.closeMenu()
      return
    }
    if (this.paused) {
      this._planClick(this._worldPoint(event))
      return
    }
    if (this.buildMode) {
      this._placeSite(this.buildMode, this._worldPoint(event))
      return
    }
    const survivor = this.selectedSurvivor
    if (!survivor?.canAct) return

    const target = this.targetAt(this._worldPoint(event))
    if (!target) return

    const weapon = weapons[survivor.weapon]
    const inReach = dist(survivor.position, target.position) <= weapon.range

    if (weapon.type !== "firearm" && !inReach) {
      const firearm = survivor.loadedFirearm
      if (firearm) survivor.equip(firearm)
    }

    survivor.attack(target)
  }

  /**
   * Adds the clicked thing to the planned member's plan: a target to attack,
   * a container to search or an explored walkable spot to reach. Clicking a
   * planned step again removes it.
   */
  private _planClick(point: PointData): void {
    const member = this._planner.member
    if (!member) return

    const target = this.targetAt(point)
    if (target) {
      this._addToPlan(member, { kind: "attack", target })
      return
    }

    const tx = Math.floor(point.x / TILE_SIZE)
    const ty = Math.floor(point.y / TILE_SIZE)
    if (!this.fog.isExplored(tx, ty)) return

    const spot = this.terrain.findContainer(point, TILE_SIZE * 0.75)
    if (spot) {
      this._addToPlan(member, { kind: "search", spot })
      return
    }

    const planned = member.plan.findIndex(
      (step) => step.kind === "move" && dist(step.point, point) < TILE_SIZE / 2,
    )
    if (planned !== -1) {
      member.plan.splice(planned, 1)
      return
    }

    if (!this.terrain.isWalkable(point)) return
    this._addToPlan(member, {
      kind: "move",
      point: { x: point.x, y: point.y },
    })
  }

  private _addToPlan(member: Survivor, step: SurvivorTask) {
    if (!member.togglePlan(step)) this.notify("Task list full")
  }

  private _drawPlans(): void {
    this._planMarkers.draw(
      this.survivors,
      this.paused ? this._planner.member : null,
      (position) => this.fog.isVisible(position),
    )
  }

  private _onPointerMove(event: FederatedPointerEvent): void {
    if (this.isGameOver) return
    const target = this.targetAt(this._worldPoint(event))
    const cursor = target ? "crosshair" : this.paused ? "pointer" : "default"
    if (this._pointerCatcher.cursor !== cursor) {
      this._pointerCatcher.cursor = cursor
    }
  }

  private _isWorldEvent(target: unknown): boolean {
    if (target === this._pointerCatcher) return true
    let node = target instanceof Container ? target : null
    while (node) {
      if (node === this.world) return true
      node = node.parent
    }
    return false
  }

  private _worldPoint(event: FederatedPointerEvent): PointData {
    return {
      x: event.global.x + this.camera.view.x,
      y: event.global.y + this.camera.view.y,
    }
  }

  public targetAt(point: PointData): AttackTarget | null {
    let best: AttackTarget | null = null
    let bestDistance = CLICK_TARGET_RADIUS

    for (const zombie of this.zombieGrid.query(
      point,
      CLICK_TARGET_RADIUS,
      candidates,
    )) {
      if (zombie.isDestroyed || !zombie.seen) continue
      const distance = dist(point, zombie.position)
      if (distance <= bestDistance) {
        best = zombie
        bestDistance = distance
      }
    }

    for (const survivor of this.survivors) {
      if (!survivor.willRise) continue
      const distance = dist(point, survivor.position)
      if (distance <= bestDistance) {
        best = survivor
        bestDistance = distance
      }
    }

    return best
  }

  private _switchSurvivorFromInput(): void {
    const step = input.isActionJustPressed(GameAction.NextSurvivor)
      ? 1
      : input.isActionJustPressed(GameAction.PreviousSurvivor)
        ? -1
        : 0
    if (step === 0) return

    const able = this.survivors.filter((survivor) => survivor.canAct)
    if (able.length < 2) return
    const current = this.selectedSurvivor
    const index = current ? able.indexOf(current) : -1
    const next = able[(index + step + able.length) % able.length]
    if (next) this.select(next)
  }

  /**
   * Watch zones of posted survivors and the zombies the troop is fighting.
   */
  private _drawTroopOverlays(): void {
    const zones = this._watchZones.clear()
    const markers = this._targetMarkers.clear()

    for (const survivor of this.survivors) {
      if (!survivor.canAct || survivor.selected) continue
      const { kind, anchor, direction } = survivor.order
      const { x, y } = survivor.position

      if (kind === "watchCone") {
        const angle = (watchAngle(direction) * Math.PI) / 180
        const half = (WATCH_CONE_HALF_ANGLE * Math.PI) / 180
        zones
          .moveTo(x, y)
          .arc(x, y, WATCH_CONE_RADIUS, angle - half, angle + half)
          .lineTo(x, y)
          .fill({ color: 0xffd23c, alpha: 0.08 })
          .stroke({ color: 0xffd23c, width: 2, alpha: 0.35 })
      } else if (kind === "watch360") {
        zones
          .circle(x, y, WATCH_ALL_AROUND_RADIUS)
          .fill({ color: 0xffd23c, alpha: 0.05 })
          .stroke({ color: 0xffd23c, width: 2, alpha: 0.3 })
      } else if (kind === "hold") {
        zones
          .rect(anchor.x - 6, anchor.y - 6, 12, 12)
          .stroke({ color: 0xffd23c, width: 2, alpha: 0.5 })
      }

      const target = survivor.autoTarget
      if (
        target &&
        !target.isDestroyed &&
        this.fog.isVisible(target.position)
      ) {
        const tx = Math.round(target.position.x)
        const ty = Math.round(target.position.y) + 20
        markers
          .rect(tx - 12, ty - 2, 6, 4)
          .rect(tx + 6, ty - 2, 6, 4)
          .fill({ color: 0xe0404a, alpha: 0.8 })
      }
    }
  }

  private _ensureSelection(): void {
    if (this.troopAuto) return
    const selected = this.selectedSurvivor
    if (selected?.canAct) return

    const next = this.survivors.find((survivor) => survivor.canAct)
    if (next) this.select(next)
  }

  private _findOffscreenSpawn(): Point | null {
    for (let attempt = 0; attempt < SPAWN_ATTEMPTS; attempt++) {
      const position = this._randomOffscreenPosition()
      if (this.terrain.isWalkable(position)) return position
    }
    return null
  }

  private _randomOffscreenPosition(): Point {
    const { x, y, width, height } = this.camera.view
    const left = x - ZOMBIE_SPAWN_MARGIN
    const top = y - ZOMBIE_SPAWN_MARGIN
    const right = x + width + ZOMBIE_SPAWN_MARGIN
    const bottom = y + height + ZOMBIE_SPAWN_MARGIN

    switch (randomIntInRange(0, 4)) {
      case 0:
        return new Point(x + Math.random() * width, top)
      case 1:
        return new Point(right, y + Math.random() * height)
      case 2:
        return new Point(x + Math.random() * width, bottom)
      default:
        return new Point(left, y + Math.random() * height)
    }
  }

  private _onDebugChange(enabled: boolean): void {
    this.debugStage.visible = enabled
  }
}

function seedFromUrl(): number | null {
  const value = Number.parseInt(
    new URLSearchParams(window.location.search).get("seed") ?? "",
    10,
  )
  return Number.isFinite(value) ? value : null
}

function normalizeAngle(angle: number): number {
  return ((((angle + 180) % 360) + 360) % 360) - 180
}
