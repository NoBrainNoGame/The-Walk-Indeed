import { Container, Point, type Ticker } from "pixi.js"
import { debug } from "../core/debug.ts"
import Scene from "../core/Scene.ts"
import type { CharacterName } from "../data/characters.ts"
import {
  SPATIAL_GRID_CELL_SIZE,
  ZOMBIE_COUNT,
  ZOMBIE_SPAWN_MARGIN,
} from "../utils/constants.ts"
import { randomIntInRange } from "../utils/random.ts"
import Camera from "../world/Camera.ts"
import SpatialGrid from "../world/SpatialGrid.ts"
import Survivor from "../world/Survivor.ts"
import Zombie from "../world/Zombie.ts"

export default class Survival extends Scene {
  public readonly survivors: Survivor[] = []
  public readonly zombies: Zombie[] = []
  public readonly zombieGrid = new SpatialGrid<Zombie>(SPATIAL_GRID_CELL_SIZE)
  public maxZombieSoundRadius = 0

  /**
   * For floors, flowers, lakes, etc.
   */
  public readonly floorStage = new Container({ label: "floor" })

  /**
   * For sound indicators, etc.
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

  public readonly camera = new Camera(this.container)

  public override async onSetup(): Promise<void> {
    await super.onSetup()

    this.container.label = "survival"
    this.container.addChild(
      this.floorStage,
      this.floorEffectsStage,
      this.debugStage,
      this.characterStage,
      this.skyStage,
    )

    this.debugStage.visible = debug.enabled
    debug.on("change", this._onDebugChange, this)

    this.addSurvivor("rick", { select: true })
    this._updateCamera()

    for (let i = 0; i < ZOMBIE_COUNT; i++) this.addZombie()
  }

  public override update(ticker: Ticker): void {
    super.update(ticker)
    if (this.isSetup) this._updateCamera()
  }

  public override onUpdate(): void {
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

  public override onDestroy(): void {
    debug.off("change", this._onDebugChange, this)
    super.onDestroy()
  }

  public addSurvivor(
    name: CharacterName,
    options?: { select?: boolean },
  ): Survivor {
    const survivor = new Survivor(this, name, this.camera.position)

    this.survivors.push(survivor)
    this.addChild(survivor)

    if (options?.select) this.select(survivor)

    return survivor
  }

  /**
   * Spawns a zombie just outside of the visible area.
   */
  public addZombie(): Zombie {
    const zombie = new Zombie(this, this._randomOffscreenPosition())

    this.zombies.push(zombie)
    this.addChild(zombie)

    return zombie
  }

  public select(...survivors: Survivor[]): void {
    for (const survivor of this.survivors) {
      survivor.selected = survivors.includes(survivor)
    }
  }

  private _updateCamera(): void {
    this.camera.follow(this.survivors)
    this.camera.update()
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
