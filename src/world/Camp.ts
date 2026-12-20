import {
  AnimatedSprite,
  Graphics,
  type PointData,
  Sprite,
  type Ticker,
} from "pixi.js"
import { sfx } from "../audio/sfx.ts"
import Entity from "../core/Entity.ts"
import type { ItemName } from "../data/items.ts"
import {
  type StructureName,
  structureCatalog,
  structures,
} from "../data/structures.ts"
import type Survival from "../scenes/Survival.ts"
import { palette } from "../ui/palette.ts"
import {
  CAMP_RADIUS_TILES,
  CHARACTER_COLLISION_HALF_SIZE,
  CHARACTER_COLLISION_OFFSET_Y,
  GARDEN_FARMING_SPEED,
  GARDEN_GROW_MS,
  GARDEN_MAX_CROPS,
  GARDEN_YIELD,
  REPAIR_MS,
  TILE_SIZE,
  WATCHTOWER_REACH,
} from "../utils/constants.ts"
import { dist } from "../utils/math.ts"
import { isAreaFree } from "./collision.ts"
import Inventory from "./Inventory.ts"
import type Survivor from "./Survivor.ts"

const DAMAGE_FLASH_MS = 150

/**
 * A structure placed in the camp: a construction site until built, then a
 * structure with health that zombies can break and survivors can repair.
 */
export class Site {
  public health = 0
  public built = false
  /**
   * Work done on the construction (or the repair), in ms.
   */
  public progressMs = 0
  /**
   * Materials were taken for the construction (or the current repair).
   */
  public paid = false
  public repairing = false
  public isDestroyed = false
  public flashMs = 0
  /**
   * A stash's stock.
   */
  public stock: Inventory | null = null
  /**
   * A garden: growth towards the next harvest (ms) and vegetables ready.
   */
  public growMs = 0
  public crops = 0
  public readonly position: PointData

  public constructor(
    public readonly kind: StructureName,
    public readonly tx: number,
    public readonly ty: number,
  ) {
    this.position = {
      x: (tx + 0.5) * TILE_SIZE,
      y: (ty + 0.5) * TILE_SIZE,
    }
  }

  public get definition() {
    return structureCatalog[this.kind]
  }

  public get maxHealth(): number {
    return this.definition.health
  }

  public get needsWork(): boolean {
    return !this.built || this.health < this.maxHealth
  }

  /**
   * Work needed to finish the construction or the repair, in ms.
   */
  public get workMs(): number {
    return this.built ? REPAIR_MS : this.definition.buildMs
  }
}

export type SiteSave = {
  kind: StructureName
  tx: number
  ty: number
  health: number
  built: boolean
  progressMs: number
  paid: boolean
  repairing: boolean
  stock?: [ItemName, number][]
  growMs?: number
  crops?: number
}

type SiteView = { sprite: Sprite; site: Site }

function key(tx: number, ty: number): string {
  return `${tx},${ty}`
}

/**
 * The troop's camp: construction sites and structures on the tile grid.
 * Built solid structures block characters and paths (through
 * `Terrain.structures`), walls also block the view.
 */
export default class Camp extends Entity {
  private readonly _sites = new Map<string, Site>()
  private readonly _views = new Map<Site, SiteView>()
  private readonly _bars = new Graphics({ label: "site bars" })

  public constructor(private readonly _world: Survival) {
    super()
    this._world.terrain.structures = {
      isSolidTile: (tx, ty) => {
        const site = this._sites.get(key(tx, ty))
        if (site?.built !== true || !site.definition.solid) return false
        return !(site.definition.troopPasses && this._world.terrain.troopPass)
      },
      isOpaqueTile: (tx, ty) => {
        const site = this._sites.get(key(tx, ty))
        return site?.built === true && site.definition.opaque
      },
    }
  }

  public get sites(): IterableIterator<Site> {
    return this._sites.values()
  }

  /**
   * The campfire marks the camp's center.
   */
  public get center(): PointData | null {
    for (const site of this._sites.values()) {
      if (site.kind === "campfire" && site.built) return site.position
    }
    return null
  }

  /**
   * The built, blocking structure right in front of a character moving
   * along `velocity` (unit vector), if any.
   */
  public blockingAhead(position: PointData, velocity: PointData): Site | null {
    const reach = CHARACTER_COLLISION_HALF_SIZE + 8
    const x = position.x + velocity.x * reach
    const y = position.y + CHARACTER_COLLISION_OFFSET_Y + velocity.y * reach
    const site = this.siteAt(
      Math.floor(x / TILE_SIZE),
      Math.floor(y / TILE_SIZE),
    )
    return site?.built && site.definition.solid ? site : null
  }

  /**
   * Walkable spots next to every built structure, clockwise around the camp.
   */
  public get patrolPoints(): PointData[] {
    const center = this.center
    const built = [...this._sites.values()].filter(
      (site) => site.built && site.kind !== "campfire",
    )
    if (center) {
      built.sort(
        (a, b) =>
          Math.atan2(a.position.y - center.y, a.position.x - center.x) -
          Math.atan2(b.position.y - center.y, b.position.x - center.x),
      )
    }
    return built.map((site) =>
      this._world.terrain.findWalkable(site.position, 2),
    )
  }

  public override async onSetup(): Promise<void> {
    this._world.floorEffectsStage.addChild(this._bars)
  }

  /**
   * Built stashes within `radius` of a point.
   */
  public stashesNear(point: PointData, radius: number): Site[] {
    const found: Site[] = []
    for (const site of this._sites.values()) {
      if (site.stock && dist(site.position, point) <= radius) found.push(site)
    }
    return found
  }

  /**
   * Moves what `keep` accepts between a survivor's bag and a stash;
   * returns the number of items moved.
   */
  public transfer(
    site: Site,
    survivor: Survivor,
    toStash: boolean,
    keep: (item: ItemName) => boolean,
  ): number {
    const stock = site.stock
    if (!stock) return 0
    const from = toStash ? survivor.inventory : stock
    const to = toStash ? stock : survivor.inventory
    let moved = 0
    for (const [item, count] of from.entries()) {
      if (!keep(item)) continue
      if (toStash && item === survivor.weaponItem) continue
      const added = to.add(item, count)
      from.remove(item, added)
      moved += added
    }
    if (moved > 0) sfx.pickup()
    survivor.notify(
      moved > 0
        ? `${toStash ? "Stored" : "Took"} ${moved} items`
        : toStash
          ? "Nothing to store"
          : "Nothing to take (or bag full)",
    )
    return moved
  }

  /**
   * Picks the vegetables of a garden into `survivor`'s bag.
   */
  public harvest(site: Site, survivor: Survivor): number {
    if (site.crops <= 0) return 0
    const added = survivor.inventory.add("vegetables", site.crops)
    site.crops -= added
    if (added > 0) {
      sfx.pickup()
      survivor.notify(`+${added} Vegetables`)
      this._refresh(site)
    } else survivor.notify("Bag full")
    return added
  }

  public override onUpdate(ticker: Ticker): void {
    const bars = this._bars.clear()
    for (const site of this._sites.values()) {
      if (!site.built || !site.definition.grows) continue
      if (site.crops >= GARDEN_MAX_CROPS) continue
      const farmer = this._world.survivors.some(
        (member) => member.isAlive && member.knowledges.has("farming"),
      )
      const before = this._gardenStage(site)
      site.growMs += ticker.deltaMS * (farmer ? GARDEN_FARMING_SPEED : 1)
      if (site.growMs >= GARDEN_GROW_MS) {
        site.growMs = 0
        site.crops = Math.min(GARDEN_MAX_CROPS, site.crops + GARDEN_YIELD)
      }
      if (this._gardenStage(site) !== before) this._refresh(site)
    }
    for (const { sprite, site } of this._views.values()) {
      if (sprite instanceof AnimatedSprite) sprite.update(ticker)
      if (site.flashMs > 0) {
        site.flashMs -= ticker.deltaMS
        sprite.tint = site.flashMs > 0 ? 0xff6666 : 0xffffff
      }
      const ratio = !site.built
        ? site.progressMs / site.workMs
        : site.repairing
          ? site.progressMs / site.workMs
          : site.health < site.maxHealth
            ? site.health / site.maxHealth
            : -1
      if (ratio < 0) continue
      const x = site.position.x - 18
      const y = site.position.y + TILE_SIZE / 2 - 6
      const color =
        !site.built || site.repairing
          ? palette.active
          : ratio > 0.5
            ? palette.good
            : palette.title
      bars
        .rect(x - 1, y - 1, 38, 6)
        .fill(palette.outline)
        .rect(x, y, Math.round(36 * Math.min(1, ratio)), 4)
        .fill(color)
    }
  }

  public override onDestroy(): void {
    for (const { sprite } of this._views.values()) sprite.destroy()
    this._views.clear()
    this._bars.destroy()
  }

  public siteAt(tx: number, ty: number): Site | null {
    return this._sites.get(key(tx, ty)) ?? null
  }

  public siteNear(point: PointData, range: number): Site | null {
    let best: Site | null = null
    let bestDistance = range
    for (const site of this._sites.values()) {
      const distance = dist(site.position, point)
      if (distance <= bestDistance) {
        best = site
        bestDistance = distance
      }
    }
    return best
  }

  public nearWatchtower(position: PointData): boolean {
    for (const site of this._sites.values()) {
      if (
        site.kind === "watchtower" &&
        site.built &&
        dist(site.position, position) <= WATCHTOWER_REACH
      ) {
        return true
      }
    }
    return false
  }

  /**
   * Why `kind` cannot be placed on this tile, if it cannot.
   */
  public placementRefusal(
    kind: StructureName,
    tx: number,
    ty: number,
  ): string | null {
    const terrain = this._world.terrain
    if (this._sites.has(key(tx, ty))) return "Already taken"
    if (terrain.isSolidTile(tx, ty)) return "Blocked"
    if (!this._world.fog.isExplored(tx, ty)) return "Unexplored"
    if (kind === "campfire" && this.center) return "One campfire per camp"
    const center = this.center
    if (
      center &&
      kind !== "campfire" &&
      Math.hypot(
        (tx + 0.5) * TILE_SIZE - center.x,
        (ty + 0.5) * TILE_SIZE - center.y,
      ) >
        CAMP_RADIUS_TILES * 3 * TILE_SIZE
    ) {
      return "Too far from the camp"
    }
    return null
  }

  public place(kind: StructureName, tx: number, ty: number): Site {
    const site = new Site(kind, tx, ty)
    this._sites.set(key(tx, ty), site)
    this._show(site)
    return site
  }

  public remove(site: Site): void {
    site.isDestroyed = true
    this._sites.delete(key(site.tx, site.ty))
    const view = this._views.get(site)
    view?.sprite.destroy()
    this._views.delete(site)
  }

  /**
   * Adds work done by a builder; returns true when the work is finished.
   */
  public work(site: Site, ms: number): boolean {
    site.progressMs += ms
    if (site.progressMs < site.workMs) return false
    site.progressMs = 0
    site.paid = false
    if (site.built) {
      site.health = site.maxHealth
      site.repairing = false
      return true
    }
    site.built = true
    site.health = site.maxHealth
    if (site.definition.storage) {
      site.stock = new Inventory({}, site.definition.storage)
    }
    this._refresh(site)
    this._clearTile(site)
    return true
  }

  /**
   * A zombie hits the structure; it breaks at 0.
   */
  public damage(site: Site, amount: number): void {
    if (!site.built) return
    site.health -= amount
    site.flashMs = DAMAGE_FLASH_MS
    this._world.effects.splinters(site.position.x, site.position.y)
    if (site.health > 0) return
    sfx.collapse(site.position)
    this._world.notify(`${site.definition.displayName} destroyed!`)
    this.remove(site)
  }

  public save(): SiteSave[] {
    return [...this._sites.values()].map((site) => ({
      kind: site.kind,
      tx: site.tx,
      ty: site.ty,
      health: site.health,
      built: site.built,
      progressMs: site.progressMs,
      paid: site.paid,
      repairing: site.repairing,
      stock: site.stock?.entries(),
      growMs: site.growMs,
      crops: site.crops,
    }))
  }

  public restore(saves: SiteSave[]): void {
    for (const save of saves) {
      if (!(save.kind in structures)) continue
      const site = new Site(save.kind, save.tx, save.ty)
      Object.assign(site, {
        health: save.health,
        built: save.built,
        progressMs: save.progressMs,
        paid: save.paid,
        repairing: save.repairing,
        growMs: save.growMs ?? 0,
        crops: save.crops ?? 0,
      })
      if (site.built && site.definition.storage) {
        site.stock = new Inventory({}, site.definition.storage)
        site.stock.restore(save.stock ?? [])
      }
      this._sites.set(key(site.tx, site.ty), site)
      this._show(site)
    }
  }

  private _show(site: Site): void {
    const sprite = this._createSprite(site)
    this._views.set(site, { sprite, site })
    this._world.characterStage.addChild(sprite)
  }

  private _refresh(site: Site): void {
    const view = this._views.get(site)
    if (!view) return
    view.sprite.destroy()
    view.sprite = this._createSprite(site)
    this._world.characterStage.addChild(view.sprite)
  }

  private _gardenStage(site: Site): number {
    if (site.crops > 0) return 2
    return site.growMs >= GARDEN_GROW_MS / 2 ? 1 : 0
  }

  private _createSprite(site: Site): Sprite {
    const sheet = this._world.terrain.sheet
    const definition = site.definition
    const position = {
      x: site.position.x,
      y: (site.ty + 1) * TILE_SIZE,
    }
    let sprite: Sprite
    if (!site.built) {
      sprite = new Sprite({
        texture: sheet.textures["tiles-site"],
        anchor: { x: 0.5, y: 1 },
        position,
        cullable: true,
      })
      sprite.alpha = 0.9
    } else if ("animated" in definition && definition.animated) {
      const animated = new AnimatedSprite({
        textures: sheet.animations[definition.frame] ?? [],
        autoUpdate: false,
        animationSpeed: 0.08,
        anchor: { x: 0.5, y: 1 },
        position,
        cullable: true,
      })
      animated.play()
      sprite = animated
    } else {
      sprite = new Sprite({
        texture:
          sheet.textures[
            `tiles-${definition.grows ? `garden-${this._gardenStage(site)}` : definition.frame}`
          ],
        anchor: { x: 0.5, y: 1 },
        position,
        cullable: true,
      })
    }
    sprite.zIndex = site.built ? position.y - TILE_SIZE / 2 : 0
    return sprite
  }

  /**
   * Characters standing where a solid structure appears step out of it.
   */
  private _clearTile(site: Site): void {
    if (!site.definition.solid) return
    const terrain = this._world.terrain
    const characters = [...this._world.survivors, ...this._world.zombies]
    for (const character of characters) {
      if (
        isAreaFree(
          character.position.x,
          character.position.y,
          terrain.isSolidAt,
        )
      )
        continue
      const free = terrain.findWalkable(character.position, 3)
      character.position.set(free.x, free.y)
    }
  }
}
