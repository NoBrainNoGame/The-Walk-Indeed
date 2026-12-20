import {
  Container,
  type FederatedPointerEvent,
  Graphics,
  Point,
  type PointData,
  Sprite,
  type Ticker,
} from "pixi.js"
import { llm } from "../ai/llm.ts"
import { ambience } from "../audio/Ambience.ts"
import { audio } from "../audio/audio.ts"
import { music } from "../audio/Music.ts"
import { sfx } from "../audio/sfx.ts"
import { debug } from "../core/debug.ts"
import { input } from "../core/input.ts"
import { pixi } from "../core/pixi.ts"
import Scene from "../core/Scene.ts"
import {
  type CharacterName,
  type CharacterPreset,
  characters,
} from "../data/characters.ts"
import { type ItemName, items } from "../data/items.ts"
import { knowledges } from "../data/knowledges.ts"
import { type RecipeName, recipeCatalog } from "../data/recipes.ts"
import type { ZombieSprite } from "../data/sprites.ts"
import {
  generateStranger,
  parodyStrangers,
  type StrangerPreset,
  type Temperament,
} from "../data/strangers.ts"
import {
  type StructureName,
  structureCatalog,
  structureNames,
} from "../data/structures.ts"
import { vehicleCatalog } from "../data/vehicles.ts"
import { weapons } from "../data/weapons.ts"
import ActionPrompts from "../ui/ActionPrompts.ts"
import Delegation, { type DelegationOption } from "../ui/Delegation.ts"
import Dialogue from "../ui/Dialogue.ts"
import Minimap from "../ui/Minimap.ts"
import Planner from "../ui/Planner.ts"
import { palette } from "../ui/palette.ts"
import QuestLog from "../ui/QuestLog.ts"
import SurvivalHud from "../ui/SurvivalHud.ts"
import {
  AUTOSAVE_MS,
  BOARD_RANGE,
  BULLET_MAX_PIERCE,
  CAMERA_LOOKAHEAD_FRAMES,
  CHARACTER_FEET_RADIUS,
  CHUNK_SIZE,
  CLICK_TARGET_RADIUS,
  DELEGATION_COOLDOWN_MS,
  INTERACT_RANGE,
  MAP_PAGE_TILES,
  MELEE_ARC_DEGREES,
  NOISE_WAVE_MIN_VOLUME,
  PARODY_CHANCE,
  PERSPECTIVE_TILT,
  RAID_FIRST_MS,
  RAID_INTERVAL_MS,
  RAID_SIZE_MAX,
  RAID_SIZE_MIN,
  SEPARATION_MAX_PUSH,
  SEPARATION_STRENGTH,
  SHAKEN_MS,
  SHARED_BAG_RADIUS,
  SHOT_HIT_RADIUS,
  SHOT_TRACER_MS,
  SOUND_RADIUS_PER_VOLUME,
  SPATIAL_GRID_CELL_SIZE,
  SPAWN_ATTEMPTS,
  STASH_REACH,
  STRANGER_CHUNK_CHANCE,
  STRANGER_MIN_START_DISTANCE,
  TALK_RANGE,
  TILE_SIZE,
  UNSKILLED_REPAIR_FACTOR,
  WATCH_ALL_AROUND_RADIUS,
  WATCH_CONE_HALF_ANGLE,
  WATCH_CONE_RADIUS,
  ZOMBIE_DESPAWN_DISTANCE,
  ZOMBIE_INITIAL_COUNT,
  ZOMBIE_SPAWN_MARGIN,
} from "../utils/constants.ts"
import { GameAction } from "../utils/enums.ts"
import { angleBetween, dist } from "../utils/math.ts"
import { hash2d, randomIntInRange, randomSeed } from "../utils/random.ts"
import { blueprintTiles } from "../world/blueprint.ts"
import Camera from "../world/Camera.ts"
import Camp from "../world/Camp.ts"
import type { Gait } from "../world/Character.ts"
import Chatter from "../world/Chatter.ts"
import { separation } from "../world/collision.ts"
import { zombieWave } from "../world/difficulty.ts"
import { rollVehicles } from "../world/driving.ts"
import Effects from "../world/Effects.ts"
import FogOfWar from "../world/FogOfWar.ts"
import {
  containerKinds,
  Ground,
  isContainerProp,
  Prop,
} from "../world/generation.ts"
import type Inventory from "../world/Inventory.ts"
import { groundDist, groundX, levelOf } from "../world/levels.ts"
import PerspectiveFilter from "../world/PerspectiveFilter.ts"
import PlanMarkers, { memberColor } from "../world/PlanMarkers.ts"
import { flatFromTilted, tiltedFromFlat } from "../world/perspective.ts"
import { prioritizeAction, togglePlannedAction } from "../world/plan.ts"
import { type Requirement, requirementMet } from "../world/quests.ts"
import Rooftops from "../world/Rooftops.ts"
import { poiKinds } from "../world/roads.ts"
import SpatialGrid from "../world/SpatialGrid.ts"
import Survivor, { type SurvivorTask } from "../world/Survivor.ts"
import { watchAngle } from "../world/SurvivorBrain.ts"
import {
  mergeItems,
  type SalvageTarget,
  salvageProps,
  salvageTable,
  structureSalvage,
  structureSalvageMs,
} from "../world/salvage.ts"
import {
  clearSave,
  type GameSave,
  SAVE_VERSION,
  takeStartOptions,
  writeSave,
} from "../world/save.ts"
import { bagGroup, SharedBag } from "../world/sharedBag.ts"
import Terrain from "../world/Terrain.ts"
import Upright from "../world/Upright.ts"
import Vehicle, { type VehicleSave } from "../world/Vehicle.ts"
import Zombie from "../world/Zombie.ts"

export type AttackTarget = Zombie | Survivor

/**
 * An action the incarnated survivor failed: what it needs, and the order
 * to give someone else who can (`capable` adds checks beyond `needs`).
 */
export type HelpRequest = {
  key: string
  title: string
  reason: string
  needs: Requirement[]
  task?: SurvivorTask
  capable?: (member: Survivor) => boolean
  /**
   * Only the actor's own bag counts (items are not shared).
   */
  personal?: boolean
}

const candidates: Zombie[] = []
const windowsHit: { tx: number; ty: number }[] = []
const separationNeighbours: Zombie[] = []
const separationPush = { x: 0, y: 0 }

export default class Survival extends Scene {
  public readonly survivors: Survivor[] = []
  /**
   * People met in the world, not (yet) in the troop.
   */
  public readonly strangers: Survivor[] = []
  /**
   * Troop and strangers: everyone zombies can bite.
   */
  public readonly humans: Survivor[] = []
  public humanKills = 0
  private readonly _metStrangers = new Set<string>()
  private readonly _visitedChunks = new Set<string>()
  private _strangerScanMs = 0
  private _nextRaidAt = RAID_FIRST_MS
  private _groupCount = 0
  public readonly vehicles: Vehicle[] = []
  private readonly _vehicleIds = new Set<string>()
  private readonly _parked = new Map<string, Vehicle>()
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
   * Tilted like `world` but drawn above the upright `characterStage`:
   * effects in the air, markers, overhead bars.
   */
  public readonly overlay = new Container({ label: "world overlay" })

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

  public readonly camera = new Camera([this.world, this.overlay])

  public readonly upright = new Upright(this)

  private readonly _start = takeStartOptions()
  private readonly _loaded =
    this._start?.kind === "continue" ? this._start.save : null
  private _autosaveMs = 0
  private _heat = 0
  private readonly _lookAhead = new Point()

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
  public readonly rooftops = new Rooftops(this)

  private readonly _hud = new SurvivalHud(this)
  private readonly _minimap = new Minimap(this)
  private readonly _planner = new Planner(this)
  private readonly _planMarkers = new PlanMarkers()
  private readonly _prompts = new ActionPrompts(this)
  private readonly _dialogue = new Dialogue(this)
  private readonly _delegation = new Delegation(this)
  private readonly _questLog = new QuestLog(this)
  private readonly _chatter = new Chatter(this)
  private readonly _helpAsked = new Map<string, number>()
  private readonly _bags = new Map<Survivor, SharedBag>()
  /**
   * Pages of the road atlas revealed by map pieces ("px,py").
   */
  public readonly atlas = new Set<string>()
  private _placeCheckMs = 0
  private _place: string | null = null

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
  private _dragStart: { tx: number; ty: number } | null = null
  private _swallowTap = false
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
    this._prompts.openMenu(this.screenToWorld(screen))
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
    this.terrain.vehicles = {
      isSolidTile: (tx, ty) => this._parked.has(`${tx},${ty}`),
    }
    await super.onSetup()

    this.container.label = "survival"
    Object.assign(globalThis, { __SURVIVAL__: this })
    this.world.addChild(
      this.floorStage,
      this.floorEffectsStage,
      this.effects.groundStage,
      this.fog.layer,
      this.effects.noiseStage,
      this.debugStage,
    )
    this.overlay.addChild(
      this.effects.airStage,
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
    this._pointerCatcher.on("pointerdown", (event: FederatedPointerEvent) => {
      if (!this.buildMode || event.button !== 0) return
      const point = this._worldPoint(event)
      this._dragStart = {
        tx: Math.floor(point.x / TILE_SIZE),
        ty: Math.floor(point.y / TILE_SIZE),
      }
    })
    const release = (event: FederatedPointerEvent) => {
      const start = this._dragStart
      this._dragStart = null
      if (!start || !this.buildMode) return
      const point = this._worldPoint(event)
      const end = {
        tx: Math.floor(point.x / TILE_SIZE),
        ty: Math.floor(point.y / TILE_SIZE),
      }
      if (end.tx === start.tx && end.ty === start.ty) return
      this._swallowTap = true
      this.planStructures(this.buildMode, blueprintTiles(start, end))
    }
    this._pointerCatcher.on("pointerup", release)
    this._pointerCatcher.on("pointerupoutside", release)
    this._pointerCatcher.on("pointermove", this._onPointerMove, this)
    this._pointerCatcher.on("globalpointermove", (event) => {
      const point = this.screenToWorld(event.global)
      this._pointerWorld.x = point.x
      this._pointerWorld.y = point.y
    })
    pixi.canvas.addEventListener("contextmenu", this._onContextMenu)
    window.addEventListener("beforeunload", this._onBeforeUnload)
    pixi.canvas.addEventListener("wheel", this._onWheel, { passive: true })
    this._pointerCatcher.on(
      "globalpointermove",
      this._prompts.onPointerMove,
      this._prompts,
    )
    this.container.addChild(
      this._pointerCatcher,
      this.world,
      this.characterStage,
      this.overlay,
      this._prompts.panelLayer,
    )
    if (PERSPECTIVE_TILT > 0) {
      const filter = new PerspectiveFilter(PERSPECTIVE_TILT)
      for (const layer of [this.world, this.overlay]) {
        layer.filters = [filter]
        layer.filterArea = this.camera.view
      }
    }

    this.debugStage.visible = debug.enabled
    debug.on("change", this._onDebugChange, this)
    this.addChild(this.effects, this.camp, this.rooftops)

    await this.terrain.load()

    const loaded = this._loaded
    if (loaded) this._restore(loaded)
    else this._startNewRun()
    this.camera.update()
    this.terrain.update(this.camera.view, 0, true)

    for (let i = 0; i < ZOMBIE_INITIAL_COUNT; i++) this.addZombie()

    this.fog.update(this.camera.view, 0, true)

    this.addChild(
      this._prompts,
      this._hud,
      this._planner,
      this._dialogue,
      this._questLog,
      this._chatter,
      this._delegation,
      this._minimap,
    )
    music.play("game")
    llm.load()
    ambience.start()
  }

  public override update(ticker: Ticker): void {
    if (!this.isSetup) return
    this._step(ticker)
    if (!this.isSetup) return
    this.upright.project(ticker.deltaMS)
    this._updateAudio(ticker.deltaMS)
  }

  /**
   * Places the listener at the camera and sets the music's danger level
   * from the dead closing in, recent noise (fights, shots) and wounds.
   */
  private _updateAudio(deltaMs: number): void {
    audio.listener.x = this.camera.position.x
    audio.listener.y = this.camera.position.y
    if (this.isGameOver) {
      music.setIntensity(0)
      return
    }
    const frozen =
      this.paused || this._dialogue.isOpen || this._delegation.isOpen
    this._heat = Math.max(0, this._heat - deltaMs / 7000)
    const focus = this.camera.position
    let near = 0
    let chasing = 0
    for (const zombie of this.zombieGrid.query(
      focus,
      TILE_SIZE * 14,
      candidates,
    )) {
      if (zombie.isDestroyed || !zombie.isStanding) continue
      const distance = dist(zombie.position, focus)
      if (distance > TILE_SIZE * 14) continue
      near++
      if (zombie.hasTarget && distance < TILE_SIZE * 9) chasing++
    }
    const wounded = this.survivors.some(
      (survivor) =>
        survivor.isAlive && survivor.health < survivor.maxHealth * 0.35,
    )
    music.setIntensity(
      0.12 +
        Math.min(0.45, chasing * 0.08) +
        Math.min(0.15, near * 0.015) +
        Math.min(0.4, this._heat) +
        (wounded ? 0.1 : 0),
    )
    if (!frozen) ambience.update(deltaMs, near)
  }

  private _step(ticker: Ticker): void {
    this._bags.clear()
    if (this._delegation.isOpen) {
      if (this.isGameOver) this._delegation.close()
      this._hud.update(ticker)
      this._minimap.update(ticker)
      this._questLog.update(ticker)
      this._delegation.update(ticker)
      this._drawPlans()
      return
    }

    if (
      !this.isGameOver &&
      !this._dialogue.isOpen &&
      input.isActionJustPressed(GameAction.Menu)
    ) {
      this.setPaused(!this.paused)
    }

    if (this.paused) {
      this._hud.update(ticker)
      this._minimap.update(ticker)
      this._prompts.update(ticker)
      this._planner.update(ticker)
      this._questLog.update(ticker)
      this._drawPlans()
      return
    }

    if (this._dialogue.isOpen) {
      if (this.isGameOver) this._dialogue.close()
      this._hud.update(ticker)
      this._minimap.update(ticker)
      this._prompts.update(ticker)
      this._dialogue.update(ticker)
      this._questLog.update(ticker)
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
      this._minimap.update(ticker)
      this._prompts.update(ticker)
      this._questLog.update(ticker)
      this._drawPlans()
      return
    }

    super.update(ticker)
    if (!this.isSetup) return

    const focus = this.leader
    this._placeCheckMs -= ticker.deltaMS
    if (focus && this._placeCheckMs <= 0) {
      this._placeCheckMs = 1000
      this._announcePlace(focus)
    }
    if (focus) {
      const vehicle = focus.vehicle
      if (vehicle) {
        this._lookAhead.set(
          vehicle.position.x + vehicle.velocity.x * CAMERA_LOOKAHEAD_FRAMES,
          vehicle.position.y + vehicle.velocity.y * CAMERA_LOOKAHEAD_FRAMES,
        )
        this.camera.follow(this._lookAhead, ticker.deltaMS)
      } else this.camera.follow(focus.position, ticker.deltaMS)
    }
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
    this._meetStrangers(ticker)
    this._launchRaids()
    if (input.isActionJustPressed(GameAction.AutoMode)) this.toggleTroopAuto()
    this._updateBuildMode()
    this._switchSurvivorFromInput()
    this._ensureSelection()
    this._drawTroopOverlays()
    this._drawPlans()

    if (!this.survivors.some((survivor) => survivor.isAlive)) {
      this.isGameOver = true
      sfx.death(null)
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
  }

  private _restore(save: GameSave): void {
    this.time = save.time
    this.kills = save.kills
    this.terrain.restoreOpened(save.opened)
    this.terrain.restoreBroken(save.broken)
    this.terrain.restoreRemoved(save.removed)
    this.camp.restore(save.camp)
    this._questLog.restore(save.quests)
    for (const page of save.atlas) this.atlas.add(page)
    let selected: Survivor | null = null
    this.humanKills = save.humanKills
    this._nextRaidAt = save.nextRaidAt
    for (const id of save.metStrangers) this._metStrangers.add(id)
    for (const entry of save.survivors) {
      const preset =
        entry.custom ??
        (entry.preset in characters ? (entry.preset as CharacterName) : null)
      if (!preset) continue
      const survivor = this.addSurvivor(preset, {
        position: { x: entry.x, y: entry.y },
      })
      survivor.restore(entry)
      if (entry.selected) selected = survivor
    }
    for (const entry of save.vehicles) this._restoreVehicle(entry)
    if (selected) this.select(selected)
    else if (save.troopAuto) this.toggleTroopAuto()
    const focus = selected ?? this.survivors[0]
    this.camera.snap(focus ? focus.position : { x: 0, y: 0 })
  }

  private _restoreVehicle(entry: VehicleSave): void {
    if (!(entry.kind in vehicleCatalog)) return
    const vehicle = new Vehicle(this, entry.kind, entry.id, entry)
    vehicle.scavenged = entry.scavenged
    vehicle.touched = true
    this.addVehicle(vehicle)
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
      removed: this.terrain.removedTiles,
      broken: this.terrain.brokenTiles,
      quests: this._questLog.quests.filter((quest) => quest.starred),
      atlas: [...this.atlas],
      camp: this.camp.save(),
      humanKills: this.humanKills,
      nextRaidAt: this._nextRaidAt,
      metStrangers: [...this._metStrangers],
      vehicles: this.vehicles
        .filter((vehicle) => vehicle.touched)
        .map((vehicle) => vehicle.toSave()),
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
    ambience.stop()
    super.onDestroy()
  }

  public addSurvivor(
    name: CharacterName | CharacterPreset,
    options?: { select?: boolean; position?: PointData },
  ): Survivor {
    const survivor = new Survivor(
      this,
      name,
      options?.position ?? this.camera.position,
    )

    this.survivors.push(survivor)
    this.humans.push(survivor)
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
    const index = this.humans.indexOf(survivor)
    if (index === -1) return

    this.humans.splice(index, 1)
    const list = survivor.faction === "troop" ? this.survivors : this.strangers
    list.splice(list.indexOf(survivor), 1)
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
    if (task.kind === "talk") {
      if (dist(actor.position, task.stranger.position) > TALK_RANGE) {
        return false
      }
      this.openDialogue(actor, task.stranger)
      return true
    }
    if (task.kind === "salvage") {
      const center = {
        x: (task.tx + 0.5) * TILE_SIZE,
        y: (task.ty + 0.5) * TILE_SIZE,
      }
      if (dist(actor.position, center) > INTERACT_RANGE) return false
      return actor.startSalvage(task.tx, task.ty)
    }
    if (task.kind === "build") {
      if (dist(actor.position, task.site.position) > INTERACT_RANGE) {
        return false
      }
      return actor.startWork(task.site)
    }
    if (task.kind === "vehicle") {
      if (this.vehicleNear(actor) !== task.vehicle) return false
      this.useVehicle(actor)
      return true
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
   * What can be taken apart on tile (tx, ty): a camp structure (built or
   * not), a wall or window, furniture or a tree. `refusal` says why not yet.
   */
  public salvageAt(tx: number, ty: number): SalvageTarget | null {
    const site = this.camp.siteAt(tx, ty)
    if (site && !site.isDestroyed) {
      const definition = site.definition
      return {
        label: definition.displayName,
        ms: structureSalvageMs(definition.buildMs),
        items: structureSalvage(
          definition.cost,
          site.built,
          site.paid,
          site.health / site.maxHealth,
        ),
        refusal: null,
      }
    }
    const prop = this.terrain.propAt(tx, ty)
    const propKind = salvageProps[prop]
    if (propKind) {
      const salvage = salvageTable[propKind]
      const items = { ...salvage.items }
      if (isContainerProp(prop)) {
        if (!this.terrain.isOpened(tx, ty)) {
          return { ...salvage, items, refusal: "Search it first" }
        }
        const left = this.terrain.openContainer({
          tx,
          ty,
          kind: containerKinds[prop],
        })
        mergeItems(items, left)
      }
      return { ...salvage, items, refusal: null }
    }
    if (prop !== Prop.None) return null
    const ground = this.terrain.groundTile(tx, ty)
    if (ground === Ground.Wall) return { ...salvageTable.wall, refusal: null }
    if (ground === Ground.Window || ground === Ground.BrokenWindow) {
      return { ...salvageTable.window, refusal: null }
    }
    return null
  }

  /**
   * `survivor` finished taking tile (tx, ty) apart: it is gone for good and
   * its materials go to the bag (what does not fit is left behind).
   */
  public salvage(survivor: Survivor, tx: number, ty: number): void {
    const target = this.salvageAt(tx, ty)
    if (!target || target.refusal) return
    const site = this.camp.siteAt(tx, ty)
    if (site) this.camp.remove(site)
    else this.terrain.removeTile(tx, ty)
    const x = (tx + 0.5) * TILE_SIZE
    const y = (ty + 0.5) * TILE_SIZE
    this.effects.splinters(x, y)
    survivor.notify(`${target.label} taken apart`, true)
    sfx.crack(survivor.position)
    sfx.pickup()
    let leftBehind = false
    for (const [name, count] of Object.entries(target.items)) {
      const item = name as ItemName
      const added = survivor.inventory.add(item, count ?? 0)
      if (added > 0) survivor.notify(`+${added} ${items[item].displayName}`)
      if (added < (count ?? 0)) leftBehind = true
    }
    if (leftBehind) survivor.notify("Too heavy: some left behind")
  }

  /**
   * A loud noise at `position`: a visible wave spreads to its radius and
   * every zombie inside walks to the source.
   */
  public makeNoise(position: PointData, volume: number): void {
    this._heat = Math.min(0.6, this._heat + volume / 40)
    if (volume < NOISE_WAVE_MIN_VOLUME) return
    const radius = volume * SOUND_RADIUS_PER_VOLUME
    this.effects.noiseWave(
      position.x,
      position.y,
      radius,
      volume >= 5 ? palette.title : palette.active,
    )
    const heard =
      levelOf(position.x) > 0
        ? { x: groundX(position.x), y: position.y }
        : position
    for (const zombie of this.zombieGrid.query(heard, radius, candidates)) {
      if (zombie.isDestroyed || !zombie.isStanding) continue
      if (dist(zombie.position, heard) <= radius) zombie.hear(heard)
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
    const refusal = this._planRefusal(this.buildMode, tx, ty)
    const color = refusal ? palette.title : palette.good
    this._ghost.position.set((tx + 0.5) * TILE_SIZE, (ty + 1) * TILE_SIZE)
    this._ghost.tint = color
    this._ghost.alpha = 0.65
    const frame = this._ghostFrame.clear()
    const tiles = this._dragStart
      ? blueprintTiles(this._dragStart, { tx, ty })
      : [{ tx, ty }]
    for (const tile of tiles) {
      const ok = !this._planRefusal(this.buildMode, tile.tx, tile.ty)
      frame
        .rect(tile.tx * TILE_SIZE, tile.ty * TILE_SIZE, TILE_SIZE, TILE_SIZE)
        .stroke({ color: ok ? palette.good : palette.title, width: 2 })
    }
  }

  /**
   * Puts a construction site there and sends the incarnated survivor (or
   * the leader) to build it.
   */
  /**
   * Like `Camp.placementRefusal`, but a plan not started yet (unpaid
   * site) can be replaced by another structure (a gate in a planned wall).
   */
  private _planRefusal(
    kind: StructureName,
    tx: number,
    ty: number,
  ): string | null {
    const existing = this.camp.siteAt(tx, ty)
    if (existing && !existing.built && !existing.paid) {
      return existing.kind === kind ? "Already planned" : null
    }
    return this.camp.placementRefusal(kind, tx, ty)
  }

  private _planSite(kind: StructureName, tx: number, ty: number) {
    const existing = this.camp.siteAt(tx, ty)
    if (existing && !existing.built && !existing.paid)
      this.camp.remove(existing)
    return this.camp.place(kind, tx, ty)
  }

  /**
   * Lays out a whole plan (a dragged line or the outline of a rectangle):
   * every tile where the structure fits becomes a construction site that
   * stays until built or taken apart, whoever works on it and whenever.
   */
  public planStructures(
    kind: StructureName,
    tiles: { tx: number; ty: number }[],
  ): number {
    let placed = 0
    for (const { tx, ty } of tiles) {
      if (this._planRefusal(kind, tx, ty)) continue
      this._planSite(kind, tx, ty)
      placed++
    }
    const name = structureCatalog[kind].displayName.toLowerCase()
    this.notify(
      placed > 0
        ? `Plan: ${placed} × ${name} (order "Build the camp plan" to work on it)`
        : "Nothing fits there",
    )
    return placed
  }

  private _placeSite(kind: StructureName, point: PointData): void {
    const tx = Math.floor(point.x / TILE_SIZE)
    const ty = Math.floor(point.y / TILE_SIZE)
    const refusal = this._planRefusal(kind, tx, ty)
    if (refusal) {
      this.notify(refusal)
      return
    }
    const site = this._planSite(kind, tx, ty)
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

  /**
   * Whether the troop may strike `target`: zombies, bodies about to rise
   * and hostile strangers.
   */
  public isValidTarget(target: AttackTarget): boolean {
    if (target.isDestroyed) return false
    if (!(target instanceof Survivor)) return true
    return (
      target.willRise ||
      (target.isAlive && target.faction === "stranger" && target.hostile)
    )
  }

  /**
   * Whether `attacker` (troop or stranger) may strike `target`.
   */
  public addVehicle(vehicle: Vehicle): void {
    this._vehicleIds.add(vehicle.id)
    this.vehicles.push(vehicle)
    this.addChild(vehicle)
    this._park(vehicle)
  }

  /**
   * The vehicle within reach of `survivor`, if any.
   */
  public vehicleNear(survivor: Survivor): Vehicle | null {
    let best: Vehicle | null = null
    let bestDistance = INTERACT_RANGE / 2
    for (const vehicle of this.vehicles) {
      if (vehicle.driver) continue
      const distance = vehicle.distanceTo(survivor.position)
      if (distance <= bestDistance) {
        best = vehicle
        bestDistance = distance
      }
    }
    return best
  }

  /**
   * What `F` does next to a vehicle (null when none is in reach).
   */
  public vehicleHint(survivor: Survivor): string | null {
    const vehicle = this.vehicleNear(survivor)
    if (!vehicle) return null
    const name = vehicle.displayName.toUpperCase()
    const definition = vehicle.definition
    switch (vehicle.condition) {
      case "wreck":
        return vehicle.scavenged
          ? `${name}: NOTHING LEFT`
          : `F SCAVENGE THE ${name}`
      case "broken": {
        if (vehicle.repairer) {
          return `REPAIRING... ${Math.floor((vehicle.repairMs / vehicle.repairDuration) * 100)}%`
        }
        const knowledge = definition.repairKnowledge
        const slow = knowledge && !survivor.knowledges.has(knowledge)
        const part = knowledge ? "spareParts" : "scrap"
        return survivor.bag.count(part) > 0
          ? `F REPAIR THE ${name}${slow ? " (SLOW)" : ""}`
          : `${name}: NEEDS ${knowledge ? "SPARE PARTS" : "SCRAP"}`
      }
      case "empty":
        if (survivor.bag.count("fuel") > 0) return `F REFUEL THE ${name}`
        break
    }
    const verb = definition.animal || vehicle.kind !== "car" ? "RIDE" : "DRIVE"
    if (
      definition.knowledge &&
      !survivor.knowledges.has(definition.knowledge)
    ) {
      return `${name}: CAN'T DRIVE`
    }
    return `F ${verb} THE ${name}`
  }

  /**
   * `F` next to a vehicle: scavenge, repair, refuel or get in. Returns
   * false when no vehicle is in reach.
   */
  public useVehicle(survivor: Survivor): boolean {
    const vehicle = this.vehicleNear(survivor)
    if (!vehicle || vehicle.repairer) return vehicle !== null
    const definition = vehicle.definition
    switch (vehicle.condition) {
      case "wreck":
        this._scavenge(survivor, vehicle)
        return true
      case "broken": {
        const knowledge = definition.repairKnowledge
        const part = knowledge ? "spareParts" : "scrap"
        const needs: Requirement[] = [
          { kind: "items", items: [part], count: 1 },
        ]
        const help = (reason: string) =>
          this.requestHelp(survivor, {
            key: `repair:${vehicle.kind}`,
            title: `Repair the ${vehicle.displayName.toLowerCase()}`,
            reason,
            needs,
            task: { kind: "vehicle", vehicle },
          })
        if (survivor.bag.count(part) === 0) {
          const reason = knowledge ? "Needs spare parts" : "Needs scrap"
          survivor.notify(reason)
          help(reason)
        } else {
          const skilled = !knowledge || survivor.knowledges.has(knowledge)
          vehicle.startRepair(survivor, skilled ? 1 : UNSKILLED_REPAIR_FACTOR)
          if (!skilled) survivor.notify("No mechanic: this will take a while")
          survivor.lookAt(vehicle.position)
        }
        return true
      }
      case "empty":
        if (vehicle.refuel(survivor)) {
          survivor.notify(`Refueled: ${Math.round(vehicle.fuel)} L`)
          return true
        }
        if (survivor.bag.count("fuel") === 0) {
          survivor.notify("Needs a jerrycan")
          this.requestHelp(survivor, {
            key: "fuel",
            title: `Refuel the ${vehicle.displayName.toLowerCase()}`,
            reason: "The tank is empty",
            needs: [{ kind: "items", items: ["fuel"], count: 1 }],
            task: { kind: "vehicle", vehicle },
          })
          if (survivor.selected) return true
        }
        break
    }
    if (
      definition.knowledge &&
      !survivor.knowledges.has(definition.knowledge)
    ) {
      survivor.notify(`Can't drive (needs ${definition.knowledge})`)
      this.requestHelp(survivor, {
        key: `drive:${vehicle.kind}`,
        title: `Drive the ${vehicle.displayName.toLowerCase()}`,
        reason: `Needs ${knowledges[definition.knowledge].displayName.toLowerCase()}`,
        needs: [{ kind: "knowledge", any: [definition.knowledge] }],
        task: { kind: "vehicle", vehicle },
      })
      return true
    }
    if (!survivor.selected && survivor.faction === "troop") {
      const previous = this.survivors.find((member) => member.selected)
      this.select(survivor)
      if (previous) this.notify(`You control ${survivor.preset.displayName}`)
    }
    this.enterVehicle(survivor, vehicle)
    return true
  }

  /**
   * `survivor` takes the wheel (or the saddle); followers close by hop in.
   */
  public enterVehicle(survivor: Survivor, vehicle: Vehicle): void {
    if (vehicle.definition.animal) sfx.neigh(vehicle.position)
    else if (vehicle.kind === "bike") sfx.bell(vehicle.position)
    else sfx.door(vehicle.position)
    this._unpark(vehicle)
    vehicle.driver = survivor
    vehicle.touched = true
    survivor.vehicle = vehicle
    survivor.velocity.set(0, 0)
    for (const member of this.survivors) {
      if (vehicle.isFull) break
      if (
        member === survivor ||
        member.vehicle ||
        !member.canAct ||
        member.selected ||
        dist(member.position, vehicle.position) > BOARD_RANGE
      ) {
        continue
      }
      vehicle.passengers.push(member)
      member.vehicle = vehicle
    }
    const others = vehicle.passengers.length
    survivor.notify(
      others > 0
        ? `${vehicle.displayName} (+${others}) · F to get off`
        : `${vehicle.displayName} · F to get off`,
    )
  }

  /**
   * Gets `survivor` out; when the driver gets off, everyone does and the
   * vehicle stays parked there.
   */
  public leaveVehicle(survivor: Survivor): void {
    const vehicle = survivor.vehicle
    if (!vehicle) return
    const leaving = vehicle.driver === survivor ? vehicle.occupants : [survivor]
    if (vehicle.driver === survivor) {
      vehicle.driver = null
      vehicle.speed = 0
      vehicle.velocity.set(0, 0)
      this._park(vehicle)
      if (!vehicle.definition.animal && vehicle.kind !== "bike") {
        sfx.door(vehicle.position)
      }
    } else {
      vehicle.passengers.splice(vehicle.passengers.indexOf(survivor), 1)
    }
    vehicle.passengers.length =
      vehicle.driver === null ? 0 : vehicle.passengers.length
    const half = vehicle.halfSize
    leaving.forEach((member, index) => {
      member.vehicle = null
      member.container.visible = true
      const side = index % 2 === 0 ? 1 : -1
      const spot = this.terrain.findWalkable(
        half.x > half.y
          ? {
              x: vehicle.position.x - half.x / 2 + index * 12,
              y: vehicle.position.y + side * (half.y + TILE_SIZE / 2),
            }
          : {
              x: vehicle.position.x + side * (half.x + TILE_SIZE / 2),
              y: vehicle.position.y - half.y / 2 + index * 12,
            },
        4,
      )
      member.position.set(spot.x, spot.y)
    })
  }

  private _scavenge(survivor: Survivor, vehicle: Vehicle): void {
    if (vehicle.scavenged) {
      survivor.notify("Nothing left")
      return
    }
    vehicle.scavenged = true
    vehicle.touched = true
    const roll = (salt: number) =>
      hash2d(this.terrain.seed, vehicle.position.x, vehicle.position.y, salt)
    const found: string[] = []
    const take = (name: "scrap" | "spareParts" | "fuel", count: number) => {
      if (count <= 0) return
      const added = survivor.inventory.add(name, count)
      if (added > 0)
        found.push(
          `${added} ${name === "spareParts" ? "spare parts" : name === "fuel" ? "jerrycan" : "scrap"}`,
        )
    }
    take("scrap", 1 + Math.floor(roll(1) * 3))
    if (roll(2) < 0.5) take("spareParts", 1)
    if (vehicle.definition.tank > 0 && roll(3) < 0.25) take("fuel", 1)
    survivor.perform("search")
    this.makeNoise(vehicle.position, 1.5)
    survivor.notify(found.length > 0 ? `Found ${found.join(", ")}` : "Bag full")
  }

  private _park(vehicle: Vehicle): void {
    for (const { tx, ty } of vehicle.tiles()) {
      this._parked.set(`${tx},${ty}`, vehicle)
    }
    for (const character of [...this.humans, ...this.zombies]) {
      if (
        character.isDestroyed ||
        (character instanceof Survivor && character.vehicle)
      )
        continue
      if (this.terrain.isWalkable(character.position)) continue
      const free = this.terrain.findWalkable(character.position, 3)
      character.position.set(free.x, free.y)
    }
  }

  private _unpark(vehicle: Vehicle): void {
    for (const { tx, ty } of vehicle.tiles()) {
      const key = `${tx},${ty}`
      if (this._parked.get(key) === vehicle) this._parked.delete(key)
    }
  }

  public isValidTargetFor(attacker: Survivor, target: AttackTarget): boolean {
    if (target.isDestroyed || target === attacker) return false
    if (!(target instanceof Survivor)) return true
    if (target.vehicle) return false
    if (target.willRise) return true
    return (
      target.isAlive &&
      target.faction !== attacker.faction &&
      (target.hostile || attacker.hostile)
    )
  }

  /**
   * A stranger struck by the troop turns hostile, with its whole group.
   */
  public onHumanHit(victim: Survivor, by: Survivor): void {
    if (victim.faction === by.faction) return
    if (victim.faction === "stranger" && !victim.hostile) {
      this.makeHostile(victim)
    }
  }

  public makeHostile(stranger: Survivor): void {
    for (const other of this.strangers) {
      if (other === stranger || other.groupId === stranger.groupId) {
        if (!other.hostile) other.innocent = true
        other.hostile = true
      }
    }
  }

  /**
   * The troop killed a stranger: its gear goes to the killer, and killing
   * someone who meant no harm leaves the killer shaken.
   */
  public onHumanKilled(victim: Survivor, by: Survivor): void {
    if (by.faction !== "troop" || victim.faction !== "stranger") return
    this.humanKills++
    const taken: string[] = []
    for (const [name, count] of victim.inventory.entries()) {
      const added = by.inventory.add(name, count)
      victim.inventory.remove(name, added)
      if (added > 0) taken.push(`${added} ${items[name].displayName}`)
    }
    if (taken.length > 0) by.notify(`Looted ${taken.join(", ")}`, true)
    if (victim.innocent) {
      by.shakenUntil = this.time + SHAKEN_MS
      by.notify("Shaken: killed someone who meant no harm", true)
    }
  }

  /**
   * Places a stranger in the world (alone, or in the raiding group
   * `groupId`).
   */
  public addStranger(
    preset: StrangerPreset,
    position: PointData,
    groupId = ++this._groupCount,
  ): Survivor {
    const stranger = new Survivor(this, preset, position)
    stranger.faction = "stranger"
    stranger.temperament = preset.temperament
    stranger.hostile = preset.temperament === "hostile"
    stranger.innocent = !stranger.hostile
    stranger.groupId = groupId
    stranger.seen = false
    stranger.on("death", () => this._metStrangers.add(preset.id))
    this.strangers.push(stranger)
    this.humans.push(stranger)
    this.addChild(stranger)
    return stranger
  }

  /**
   * The stranger joins the troop for good.
   */
  public recruit(stranger: Survivor): void {
    const index = this.strangers.indexOf(stranger)
    if (index === -1) return
    this.strangers.splice(index, 1)
    stranger.faction = "troop"
    stranger.hostile = false
    stranger.seen = true
    stranger.memoryMs = 0
    stranger.container.alpha = 1
    stranger.order.anchor = { x: stranger.position.x, y: stranger.position.y }
    stranger.setOrder("follow")
    this.survivors.push(stranger)
    this._metStrangers.add(stranger.presetName)
    this.notify(`${stranger.preset.displayName} joins the troop!`)
  }

  /**
   * Talks with a stranger: the world waits until the dialogue is over.
   */
  public openDialogue(speaker: Survivor, stranger: Survivor): void {
    if (!speaker.canAct || !stranger.canAct || stranger.hostile) return
    this.closeMenu()
    this._dialogue.open(speaker, stranger)
  }

  public get dialogueOpen(): boolean {
    return this._dialogue.isOpen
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
    if (paused !== this.paused) (paused ? sfx.open : sfx.close)()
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
   * Map pieces torn from a container at (tx, ty): each reveals on the map
   * the roads and buildings of a page of the atlas, the one it was found
   * in first, then the ones around (seeded, never one already known).
   */
  public revealMapPieces(tx: number, ty: number, count: number): void {
    const px = Math.floor(tx / MAP_PAGE_TILES)
    const py = Math.floor(ty / MAP_PAGE_TILES)
    const seed = this.terrain.seed
    for (let piece = 0; piece < count; piece++) {
      const pages: { x: number; y: number }[] = [{ x: px, y: py }]
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx || dy) pages.push({ x: px + dx, y: py + dy })
        }
      }
      const fresh = pages.filter(
        (page) => !this.atlas.has(`${page.x},${page.y}`),
      )
      const page =
        fresh.find((candidate) => candidate.x === px && candidate.y === py) ??
        fresh[Math.floor(hash2d(seed, tx, ty, 77 + piece) * fresh.length)]
      if (!page) {
        this.notify("Map piece: nothing new around here")
        continue
      }
      this.atlas.add(`${page.x},${page.y}`)
      const center = {
        x: (page.x + 0.5) * MAP_PAGE_TILES,
        y: (page.y + 0.5) * MAP_PAGE_TILES,
      }
      const place = this.terrain.generator.roads
        .poisNear(center.x, center.y, MAP_PAGE_TILES)
        .sort(
          (a, b) =>
            Math.hypot(a.x - center.x, a.y - center.y) -
            Math.hypot(b.x - center.x, b.y - center.y),
        )[0]
      this.notify(
        place
          ? `Map piece: the area of ${place.name} (M to see it)`
          : "Map piece: a new area on the map (M)",
      )
    }
  }

  /**
   * Tells the name of the place of interest the troop walks into.
   */
  private _announcePlace(focus: Survivor): void {
    const place = this.terrain.generator.roads.poiAt(
      groundX(focus.position.x) / TILE_SIZE,
      focus.position.y / TILE_SIZE,
    )
    const key = place ? `${place.cx},${place.cy}` : null
    if (key === this._place) return
    this._place = key
    if (!place) return
    this.notify(`${poiKinds[place.kind].label}: ${place.name}`)
    this._chatter.react(
      "place",
      `${poiKinds[place.kind].label.toLowerCase()} ${place.name}`,
    )
  }

  /**
   * The bags `survivor` can use: its own plus those of the troop members
   * around (chained within `SHARED_BAG_RADIUS`), cached for the frame.
   */
  public bagOf(survivor: Survivor): SharedBag {
    const cached = this._bags.get(survivor)
    if (cached) return cached
    const members =
      survivor.faction === "troop" && survivor.isAlive
        ? bagGroup(
            this.survivors.filter((member) => member.isAlive),
            survivor,
            SHARED_BAG_RADIUS,
          )
        : [survivor]
    const stocks = members.map((member) => member.inventory)
    if (survivor.faction === "troop") {
      const stashes = new Set<Inventory>()
      for (const member of members) {
        for (const site of this.camp.stashesNear(
          member.position,
          STASH_REACH,
        )) {
          if (site.stock) stashes.add(site.stock)
        }
      }
      stocks.push(...stashes)
    }
    const bag = new SharedBag(stocks)
    this._bags.set(survivor, bag)
    return bag
  }

  /**
   * The incarnated survivor could not do something. If other members can,
   * the world waits while the player picks who gets the order; otherwise
   * (or on request) what is missing becomes a quest on the screen edge.
   */
  public requestHelp(actor: Survivor, request: HelpRequest): void {
    if (!actor.selected || actor.faction !== "troop" || this.isGameOver) return
    if (this._delegation.isOpen || this._dialogue.isOpen) return
    const { task } = request
    const capable = task
      ? this.survivors.filter(
          (member) =>
            member !== actor &&
            member.canAct &&
            !member.vehicle &&
            request.needs.every((need) =>
              requirementMet(need, {
                inventory: member.bag,
                knowledges: member.knowledges,
              }),
            ) &&
            (request.capable?.(member) ?? true),
        )
      : []
    const asked = this._helpAsked.get(request.key)
    if (
      !task ||
      capable.length === 0 ||
      (asked !== undefined && this.time - asked < DELEGATION_COOLDOWN_MS)
    ) {
      this._addQuest(actor, request)
      return
    }
    const options: DelegationOption[] = capable
      .sort(
        (a, b) =>
          dist(a.position, actor.position) - dist(b.position, actor.position),
      )
      .map((member) => ({
        text: `${member.preset.displayName}: do it (${Math.round(
          dist(member.position, actor.position) / TILE_SIZE,
        )} m)`,
        color: memberColor(this.survivors.indexOf(member)),
        choose: () => this.assignTask(member, task),
      }))
    options.push(
      {
        text: "Track as a quest",
        color: palette.idle,
        choose: () => this._addQuest(actor, request),
      },
      { text: "Cancel", color: palette.muted, choose: () => {} },
    )
    actor.velocity.set(0, 0)
    this._delegation.open(
      `${actor.preset.displayName} can't: ${request.title}`,
      request.reason,
      options,
      () => this._helpAsked.set(request.key, this.time),
    )
  }

  public trackQuest(request: HelpRequest, actor?: Survivor): void {
    this._addQuest(actor, request)
  }

  private _addQuest(actor: Survivor | undefined, request: HelpRequest): void {
    const owner = request.personal ? actor?.preset.displayName : undefined
    this._questLog.add(
      owner ? `${request.key}:${owner}` : request.key,
      owner ? `${request.title} (${owner})` : request.title,
      request.needs,
      owner,
    )
  }

  public trackCraftQuest(recipe: RecipeName = "nails"): void {
    const definition = recipeCatalog[recipe]
    this._questLog.add(
      `craft:${recipe}`,
      `Craft ${definition.displayName}`,
      Object.entries(definition.cost).map(([name, count]) => ({
        kind: "items" as const,
        items: [name as ItemName],
        count: count ?? 0,
      })),
    )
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

    for (const human of this.humans) {
      if (this.isValidTargetFor(attacker, human)) consider(human)
    }

    const target = best.inArc ?? best.closest
    if (target) attacker.lookAt(target.position)

    return target
  }

  /**
   * Fires along `angle` (degrees) and returns the bodies the bullet goes
   * through, closest first (it stops at a wall or after BULLET_MAX_PIERCE
   * bodies).
   */
  public shoot(
    attacker: Survivor,
    range: number,
    angle = attacker.facingAngle,
  ): AttackTarget[] {
    const radians = (angle * Math.PI) / 180
    const dx = Math.cos(radians)
    const dy = Math.sin(radians)

    windowsHit.length = 0
    const reach = this.terrain.raycast(
      attacker.position,
      dx,
      dy,
      range,
      true,
      windowsHit,
    )
    const hits: { target: AttackTarget; along: number }[] = []

    const consider = (target: AttackTarget) => {
      const ox = target.position.x - attacker.position.x
      const oy = target.position.y - attacker.position.y
      const along = ox * dx + oy * dy
      if (along <= 0 || along >= reach) return
      if (Math.abs(ox * dy - oy * dx) > SHOT_HIT_RADIUS) return
      hits.push({ target, along })
    }

    const middle = {
      x: attacker.position.x + (dx * range) / 2,
      y: attacker.position.y + (dy * range) / 2,
    }

    for (const zombie of this.zombieGrid.query(middle, range / 2, candidates)) {
      if (!zombie.isDestroyed) consider(zombie)
    }

    for (const human of this.humans) {
      if (this.isValidTargetFor(attacker, human)) consider(human)
    }

    hits.sort((a, b) => a.along - b.along)
    if (hits.length > BULLET_MAX_PIERCE) hits.length = BULLET_MAX_PIERCE
    const last =
      hits.length === BULLET_MAX_PIERCE ? (hits.at(-1)?.along ?? reach) : reach

    for (const window of windowsHit) {
      const x = (window.tx + 0.5) * TILE_SIZE
      const y = (window.ty + 0.5) * TILE_SIZE
      if (
        (x - attacker.position.x) * dx + (y - attacker.position.y) * dy >
        last
      ) {
        break
      }
      this.terrain.breakWindow(window.tx, window.ty)
      this.effects.splinters(x, y)
      sfx.glass({ x, y })
    }

    this._showShot(attacker.position, {
      x: attacker.position.x + dx * last,
      y: attacker.position.y + dy * last,
    })

    return hits.map((hit) => hit.target)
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
      for (const human of this.humans) step(self, human)
      this.zombieGrid.query(self.position, reach, separationNeighbours)
      for (const zombie of separationNeighbours) step(self, zombie)
    }

    for (const human of this.humans) separate(human)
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
        groundDist(zombie.position, this.camera.position) >
          ZOMBIE_DESPAWN_DISTANCE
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
    for (const human of this.humans) {
      if (!this.isValidTargetFor(shooter, human)) continue
      if (shooter.faction === "troop" && human.faction !== "troop") {
        if (!human.seen) continue
      }
      consider(human)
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
    windowsHit.length = 0
    const reach = this.terrain.raycast(
      shooter.position,
      (target.position.x - shooter.position.x) / distance,
      (target.position.y - shooter.position.y) / distance,
      distance,
      true,
      windowsHit,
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
    const clicked = this._troopMemberAt(this._worldPoint(event))
    if (clicked) {
      this.onSurvivorClick(clicked)
      return
    }
    if (this.menuOpen) {
      this.closeMenu()
      return
    }
    if (this.paused) {
      this._planClick(this._worldPoint(event))
      return
    }
    if (this._swallowTap) {
      this._swallowTap = false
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
      if (node === this.world || node === this.overlay) return true
      node = node.parent
    }
    return false
  }

  private _worldPoint(event: FederatedPointerEvent): PointData {
    return this.screenToWorld(event.global)
  }

  private _troopMemberAt(point: PointData): Survivor | null {
    for (const survivor of this.survivors) {
      if (!survivor.canAct || survivor.vehicle) continue
      const dx = point.x - survivor.position.x
      const dy = point.y - (survivor.position.y - 4)
      if (Math.abs(dx) < 14 && Math.abs(dy) < 22) return survivor
    }
    return null
  }

  /**
   * The world point shown at screen point `screen` (through the 2.5D tilt).
   */
  public screenToWorld(screen: PointData): PointData {
    const view = this.camera.view
    const flat = flatFromTilted(
      screen.x / view.width,
      screen.y / view.height,
      PERSPECTIVE_TILT,
      { x: 0, y: 0 },
    )
    return { x: view.x + flat.x * view.width, y: view.y + flat.y * view.height }
  }

  /**
   * Where world point `point` shows on screen (through the 2.5D tilt).
   */
  public worldToScreen(point: PointData): PointData {
    const view = this.camera.view
    const tilted = tiltedFromFlat(
      (point.x - view.x) / view.width,
      (point.y - view.y) / view.height,
      PERSPECTIVE_TILT,
      { x: 0, y: 0 },
    )
    return { x: tilted.x * view.width, y: tilted.y * view.height }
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

    for (const survivor of this.humans) {
      if (!this.isValidTarget(survivor)) continue
      if (survivor.faction === "stranger" && !survivor.seen) continue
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

  /**
   * Each chunk seen for the first time may hold a stranger, chosen from the
   * seed: the same world always holds the same people (minus those met).
   */
  private _meetStrangers(ticker: Ticker): void {
    this._strangerScanMs -= ticker.deltaMS
    if (this._strangerScanMs > 0) return
    this._strangerScanMs = 1000

    const view = this.camera.view
    if (levelOf(view.x) > 0) return
    const seed = this.terrain.seed
    const x0 = Math.floor(view.x / CHUNK_SIZE) - 1
    const y0 = Math.floor(view.y / CHUNK_SIZE) - 1
    const x1 = Math.floor((view.x + view.width) / CHUNK_SIZE) + 1
    const y1 = Math.floor((view.y + view.height) / CHUNK_SIZE) + 1
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const key = `${cx},${cy}`
        if (this._visitedChunks.has(key)) continue
        this._visitedChunks.add(key)
        for (const spawn of rollVehicles(this.terrain.generator, cx, cy)) {
          if (this._vehicleIds.has(spawn.id)) continue
          this.addVehicle(new Vehicle(this, spawn.kind, spawn.id, spawn))
        }
        if (hash2d(seed, cx, cy, 701) >= STRANGER_CHUNK_CHANCE) continue
        const center = {
          x: (cx + 0.5) * CHUNK_SIZE,
          y: (cy + 0.5) * CHUNK_SIZE,
        }
        if (Math.hypot(center.x, center.y) < STRANGER_MIN_START_DISTANCE) {
          continue
        }
        const preset = this._strangerPreset(cx, cy)
        if (!preset) continue
        this.addStranger(preset, this.terrain.findWalkable(center, 6))
      }
    }
  }

  private _strangerPreset(cx: number, cy: number): StrangerPreset | null {
    const seed = this.terrain.seed
    const roll = hash2d(seed, cx, cy, 702)
    const taken = (id: string) =>
      this._metStrangers.has(id) ||
      this.humans.some((human) => human.presetName === id)
    if (roll < PARODY_CHANCE) {
      const parody =
        parodyStrangers[
          Math.floor((roll / PARODY_CHANCE) * parodyStrangers.length)
        ]
      if (parody && !taken(parody.id)) return parody
    }
    const mood = hash2d(seed, cx, cy, 703)
    const temperament: Temperament =
      mood < 0.45 ? "friendly" : mood < 0.85 ? "wary" : "hostile"
    const preset = generateStranger(
      Math.floor(hash2d(seed, cx, cy, 704) * 2 ** 31),
      temperament,
    )
    return taken(preset.id) ? null : preset
  }

  /**
   * Once the camp stands, raiders come for it from time to time.
   */
  private _launchRaids(): void {
    if (this.time < this._nextRaidAt) return
    const center = this.camp.center
    if (!center) return
    this._nextRaidAt = this.time + RAID_INTERVAL_MS
    const spawn = this._findOffscreenSpawn()
    if (!spawn) return
    const size = randomIntInRange(RAID_SIZE_MIN, RAID_SIZE_MAX)
    const group = ++this._groupCount
    for (let i = 0; i < size; i++) {
      const raider = this.addStranger(
        generateStranger(randomSeed(), "hostile"),
        this.terrain.findWalkable(
          { x: spawn.x + (i % 2) * TILE_SIZE, y: spawn.y + i * TILE_SIZE },
          4,
        ),
        group,
      )
      raider.innocent = false
      raider.raidGoal = { x: center.x, y: center.y }
    }
    this.notify(`Raiders are coming for the camp! (${size})`)
  }

  private _findOffscreenSpawn(): Point | null {
    for (let attempt = 0; attempt < SPAWN_ATTEMPTS; attempt++) {
      const position = this._randomOffscreenPosition()
      if (this.terrain.isWalkable(position)) return position
    }
    return null
  }

  /**
   * Seen from upstairs, newcomers still arrive on the ground.
   */
  private _randomOffscreenPosition(): Point {
    const { y, width, height } = this.camera.view
    const x = groundX(this.camera.view.x)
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
