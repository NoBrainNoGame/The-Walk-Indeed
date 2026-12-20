import {
  Assets,
  type BitmapText,
  Container,
  type FederatedPointerEvent,
  Graphics,
  type PointData,
  Rectangle,
  Sprite,
  type Spritesheet,
  type Ticker,
} from "pixi.js"
import { sfx } from "../audio/sfx.ts"
import Entity from "../core/Entity.ts"
import { pixi } from "../core/pixi.ts"
import { type ItemName, items } from "../data/items.ts"
import { recipeCatalog, recipeNames } from "../data/recipes.ts"
import { weapons } from "../data/weapons.ts"
import type Survival from "../scenes/Survival.ts"
import type { AttackTarget } from "../scenes/Survival.ts"
import {
  GARDEN_GROW_MS,
  INTERACT_RANGE,
  PROMPT_HOVER_GRACE_MS,
  SHOT_HIT_RADIUS,
  TALK_RANGE,
  TILE_SIZE,
} from "../utils/constants.ts"
import { dist } from "../utils/math.ts"
import type { Site } from "../world/Camp.ts"
import { meleeHitChance, shotSpread, weaponSkill } from "../world/combat.ts"
import { amputationChance, stabilizeChance } from "../world/medical.ts"
import { memberColor } from "../world/PlanMarkers.ts"
import type Survivor from "../world/Survivor.ts"
import type { SurvivorTask } from "../world/Survivor.ts"
import type { ContainerSpot } from "../world/Terrain.ts"
import { palette } from "./palette.ts"
import { pixelText } from "./pixelFont.ts"

type Option = {
  color: number
  actor: string
  text: string
  run: (() => void) | null
  /**
   * A refused option: clicking it tracks what is missing as a quest.
   */
  quest?: () => void
}

type Prompt = {
  key: string
  title: string
  titleColor: number
  anchor: PointData
  options: Option[]
}

type Subject =
  | { kind: "target"; target: AttackTarget }
  | { kind: "teammate"; survivor: Survivor }
  | { kind: "container"; spot: ContainerSpot }
  | { kind: "site"; site: Site }
  | { kind: "ground"; point: PointData }
  | { kind: "stranger"; survivor: Survivor }
  | { kind: "salvage"; tx: number; ty: number }

const ROW_HEIGHT = 22
const PADDING = 8
const STATUS_ICON = 16

/**
 * Tells the player what can be done, above the world: urgent care for
 * infected or bleeding members (always shown), and the actions offered by
 * what the pointer hovers (a zombie, a body, furniture, a teammate). Each
 * option names the member who would do it; clicking it gives the order.
 * Also draws the health bars and status icons above the characters.
 */
export default class ActionPrompts extends Entity {
  public readonly container = new Container({ label: "prompts" })
  private readonly _bars = new Graphics()
  private readonly _icons = new Container({ label: "status icons" })
  private readonly _panels = new Map<string, PromptPanel>()
  private _sheet!: Spritesheet
  private _iconsUsed = 0
  private readonly _pointer = { x: 0, y: 0 }
  private readonly _pointerScreen = { x: 0, y: 0 }
  /**
   * Bubbles live on the screen, above the tilted world, so that their
   * buttons are clicked where they are seen.
   */
  public readonly panelLayer = new Container({
    label: "prompt panels",
    eventMode: "passive",
  })
  private _hovered: Subject | null = null
  private _menu: Subject | null = null
  private _hoverGraceMs = 0
  private _overPanel = false

  public constructor(private readonly _world: Survival) {
    super()
    this.container.addChild(this._bars, this._icons)
  }

  public get pointerOverPanel(): boolean {
    return this._overPanel
  }

  public override async onSetup(): Promise<void> {
    this._sheet = await Assets.load<Spritesheet>("/assets/ui/icons.json")
  }

  public override onUpdate(ticker: Ticker): void {
    this._drawOverheads()

    const subject =
      this._world.isGameOver || this._menu || this._overPanel
        ? null
        : this._subjectAt(this._pointer)
    if (subject) {
      this._hovered = subject
      this._hoverGraceMs = PROMPT_HOVER_GRACE_MS
    } else if (!this._overPanel) {
      this._hoverGraceMs -= ticker.deltaMS
      if (this._hoverGraceMs <= 0) this._hovered = null
    }

    const prompts = this._world.isGameOver ? [] : this._prompts()
    const seen = new Set<string>()
    let overPanel = false

    for (const prompt of prompts) {
      seen.add(prompt.key)
      let panel = this._panels.get(prompt.key)
      if (!panel) {
        panel = new PromptPanel()
        this._panels.set(prompt.key, panel)
        this.panelLayer.addChild(panel.container)
      }
      panel.show(prompt, this._world.worldToScreen(prompt.anchor))
      if (panel.contains(this._pointerScreen)) overPanel = true
    }

    for (const [key, panel] of this._panels) {
      if (seen.has(key)) continue
      panel.destroy()
      this._panels.delete(key)
    }

    this._overPanel = overPanel
  }

  public override onDestroy(): void {
    this.container.destroy({ children: true })
  }

  public onPointerMove(event: FederatedPointerEvent): void {
    const point = this._world.screenToWorld(event.global)
    this._pointer.x = point.x
    this._pointer.y = point.y
    this._pointerScreen.x = event.global.x
    this._pointerScreen.y = event.global.y
  }

  public get menuOpen(): boolean {
    return this._menu !== null
  }

  /**
   * Pins the actions offered at `point` (right click) until one is picked
   * or the menu is closed; the world waits meanwhile.
   */
  public openMenu(point: PointData): void {
    this._hovered = null
    this._menu = this._subjectAt(point, true) ?? {
      kind: "ground",
      point: { x: point.x, y: point.y },
    }
  }

  public closeMenu(): void {
    this._menu = null
  }

  private _subjectAt(point: PointData, menu = false): Subject | null {
    const world = this._world

    for (const survivor of world.survivors) {
      if (
        survivor.canAct &&
        !survivor.vehicle &&
        dist(survivor.position, { x: point.x, y: point.y + 8 }) < 20
      ) {
        return { kind: "teammate", survivor }
      }
    }

    const target = world.targetAt(point)
    if (target) return { kind: "target", target }

    for (const stranger of world.strangers) {
      if (
        stranger.canAct &&
        !stranger.hostile &&
        stranger.seen &&
        dist(stranger.position, { x: point.x, y: point.y + 8 }) < 20
      ) {
        return { kind: "stranger", survivor: stranger }
      }
    }

    const tx = Math.floor(point.x / TILE_SIZE)
    const ty = Math.floor(point.y / TILE_SIZE)
    if (!world.fog.isExplored(tx, ty)) return null
    const site = world.camp.siteAt(tx, ty) ?? world.camp.siteAt(tx, ty + 1)
    if (site && !site.isDestroyed) {
      if (
        site.needsWork ||
        (site.built &&
          (site.kind === "workbench" ||
            site.definition.storage !== undefined ||
            site.definition.grows === true))
      ) {
        return { kind: "site", site }
      }
      if (menu) return { kind: "salvage", tx: site.tx, ty: site.ty }
    }
    const spot = world.terrain.findContainer(point, TILE_SIZE * 0.6)
    if (spot && !world.terrain.isOpened(spot.tx, spot.ty)) {
      return { kind: "container", spot }
    }
    if (menu) {
      for (const below of [ty, ty + 1]) {
        if (world.salvageAt(tx, below))
          return { kind: "salvage", tx, ty: below }
      }
    }
    return null
  }

  private _prompts(): Prompt[] {
    const prompts: Prompt[] = []
    if (this._menu) {
      const menu = this._subjectPrompt(this._menu)
      if (menu) {
        prompts.push(this._pinned(menu))
        return prompts
      }
      this._menu = null
    }
    const hovered = this._hovered

    for (const patient of this._world.survivors) {
      const care = this._carePrompt(patient)
      if (care) prompts.push(care)
    }

    if (!hovered) return prompts

    if (
      hovered.kind === "teammate" &&
      prompts.some(
        (prompt) =>
          prompt.key === `care-${hovered.survivor.preset.displayName}`,
      )
    ) {
      return prompts
    }
    const prompt = this._subjectPrompt(hovered)
    if (prompt) prompts.push(prompt)
    else this._hovered = null
    return prompts
  }

  private _subjectPrompt(subject: Subject): Prompt | null {
    switch (subject.kind) {
      case "target":
        return this._world.isValidTarget(subject.target)
          ? this._attackPrompt(subject.target)
          : null
      case "container":
        return this._world.terrain.isOpened(subject.spot.tx, subject.spot.ty)
          ? null
          : this._searchPrompt(subject.spot)
      case "site":
        return subject.site.isDestroyed ? null : this._sitePrompt(subject.site)
      case "teammate": {
        if (!subject.survivor.canAct) return null
        const prompt = this._teammatePrompt(subject.survivor)
        return prompt.options.length > 0 ? prompt : null
      }
      case "ground":
        return this._groundPrompt(subject.point)
      case "stranger":
        return subject.survivor.canAct && !subject.survivor.hostile
          ? this._strangerPrompt(subject.survivor)
          : null
      case "salvage":
        return this._salvagePrompt(subject.tx, subject.ty)
    }
  }

  /**
   * The right-click version of a prompt: picking an option closes the menu
   * first, so the order is given to a running world.
   */
  private _pinned(prompt: Prompt): Prompt {
    return {
      ...prompt,
      key: "menu",
      options: [
        ...prompt.options.map((option) => {
          const run = option.run
          const quest = option.quest
          return {
            ...option,
            quest: quest
              ? () => {
                  this._world.closeMenu()
                  quest()
                }
              : undefined,
            run: run
              ? () => {
                  this._world.closeMenu()
                  run()
                }
              : null,
          }
        }),
        {
          color: palette.muted,
          actor: "",
          text: "CLOSE",
          run: () => this._world.closeMenu(),
        },
      ],
    }
  }

  private _strangerPrompt(stranger: Survivor): Prompt {
    const options = this._members().map(({ survivor, color }) => {
      const distance = dist(survivor.position, stranger.position)
      return {
        color,
        actor: shortName(survivor),
        text:
          distance <= TALK_RANGE
            ? "TALK"
            : `TALK ${Math.round(distance / TILE_SIZE)}M`,
        run: this._assign(survivor, { kind: "talk", stranger }),
      }
    })
    const mood = stranger.talked
      ? `TRUST ${stranger.trust}`
      : stranger.temperament.toUpperCase()
    return {
      key: "hover",
      title: `${stranger.preset.displayName.toUpperCase()} · ${mood}`,
      titleColor: palette.active,
      anchor: stranger.position,
      options,
    }
  }

  private _groundPrompt(point: PointData): Prompt {
    const world = this._world
    const tx = Math.floor(point.x / TILE_SIZE)
    const ty = Math.floor(point.y / TILE_SIZE)
    const reachable =
      world.fog.isExplored(tx, ty) && world.terrain.isWalkable(point)
    const options: Option[] = this._members().map(({ survivor, color }) => ({
      color,
      actor: shortName(survivor),
      text: reachable
        ? `GO ${Math.round(dist(survivor.position, point) / TILE_SIZE)}M`
        : "CANNOT GO",
      run: reachable
        ? this._assign(survivor, {
            kind: "move",
            point: { x: point.x, y: point.y },
          })
        : null,
    }))
    options.push({
      color: palette.title,
      actor: "CAMP",
      text: "BUILD...",
      run: () => world.setBuildMode(world.lastBuildMode),
    })
    return {
      key: "hover",
      title: "ACTIONS",
      titleColor: palette.active,
      anchor: point,
      options,
    }
  }

  private _members(): { survivor: Survivor; color: number }[] {
    return this._world.survivors
      .map((survivor, index) => ({ survivor, color: memberColor(index) }))
      .filter(({ survivor }) => survivor.canAct)
  }

  private _assign(actor: Survivor, task: SurvivorTask): () => void {
    return () => this._world.assignTask(actor, task)
  }

  /**
   * Always shown above a member who will die or turn without help.
   */
  private _carePrompt(patient: Survivor): Prompt | null {
    const amputation = patient.amputationTimeLeft
    const hemorrhage = patient.hemorrhage
    if (amputation === null && !hemorrhage) return null
    if (!patient.isAlive) return null

    const left =
      amputation ?? (hemorrhage ? hemorrhage.deadline - this._world.time : 0)
    const title =
      amputation !== null
        ? `INFECTED! AMPUTATE ${clock(left)}`
        : `BLEEDING! ${clock(left)}`

    const options: Option[] = this._members().map(({ survivor, color }) => {
      const actor = shortName(survivor)
      const task: SurvivorTask = { kind: "care", patient }
      const self = survivor === patient ? " (SELF)" : ""
      if (amputation !== null) {
        if (!survivor.hasBlade) {
          return {
            color,
            actor,
            text: "NEEDS A BLADE",
            run: null,
            quest: () => survivor.trackCareQuest(patient),
          }
        }
        const chance = pct(amputationChance(survivor.medicalTraining))
        return {
          color,
          actor,
          text: `CUT ${chance}${self}`,
          run: this._assign(survivor, task),
        }
      }
      const training = survivor.medicalTraining
      if (training === "none") {
        return {
          color,
          actor,
          text: "NO MEDICAL SKILL",
          run: null,
          quest: () => survivor.trackCareQuest(patient),
        }
      }
      if (training === "firstAid" && hemorrhage?.firstAidTried) {
        return { color, actor, text: "FIRST AID FAILED", run: null }
      }
      return {
        color,
        actor,
        text: `STOP BLEEDING ${pct(stabilizeChance(training))}${self}`,
        run: this._assign(survivor, task),
      }
    })

    return {
      key: `care-${patient.preset.displayName}`,
      title,
      titleColor: palette.title,
      anchor: patient.position,
      options,
    }
  }

  private _attackPrompt(target: AttackTarget): Prompt {
    const options = this._members()
      .filter(({ survivor }) => survivor !== target)
      .map(({ survivor, color }) => {
        const weapon = weapons[survivor.weapon]
        const firearm = survivor.loadedFirearm
        const used =
          weapon.type === "firearm"
            ? weapon
            : firearm
              ? weapons[firearm]
              : weapon
        const distance = dist(survivor.position, target.position)
        const skill = weaponSkill(used, survivor.preset.characteristics)
        const chance =
          used.type === "firearm"
            ? shotChance(distance, shotSpread(used, skill))
            : meleeHitChance(skill)
        return {
          color,
          actor: shortName(survivor),
          text: `${used.displayName.toUpperCase()} ${pct(chance)}`,
          run: this._assign(survivor, { kind: "attack", target }),
        }
      })
    const human = "preset" in target ? target : null
    return {
      key: "hover",
      title: !human
        ? "ATTACK"
        : human.willRise
          ? "DESTROY THE BRAIN"
          : `ATTACK ${human.preset.displayName.toUpperCase()}`,
      titleColor: palette.title,
      anchor: target.position,
      options,
    }
  }

  private _searchPrompt(spot: ContainerSpot): Prompt {
    const center = {
      x: (spot.tx + 0.5) * TILE_SIZE,
      y: (spot.ty + 0.5) * TILE_SIZE,
    }
    const options = this._members().map(({ survivor, color }) => ({
      color,
      actor: shortName(survivor),
      text:
        dist(survivor.position, center) <= INTERACT_RANGE
          ? "SEARCH NOW"
          : `SEARCH ${Math.round(dist(survivor.position, center) / TILE_SIZE)}M`,
      run: this._assign(survivor, { kind: "search", spot }),
    }))
    return {
      key: "hover",
      title: `SEARCH THE ${spot.kind.toUpperCase()}`,
      titleColor: palette.active,
      anchor: center,
      options,
    }
  }

  private _salvagePrompt(tx: number, ty: number): Prompt | null {
    const target = this._world.salvageAt(tx, ty)
    if (!target) return null
    const center = { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE }
    const loot = Object.entries(target.items)
      .map(([name, count]) => `${count} ${items[name as ItemName].displayName}`)
      .join(" ")
      .toUpperCase()
    return {
      key: "hover",
      title: `TAKE APART THE ${target.label.toUpperCase()}${loot ? `: ${loot}` : ""}`,
      titleColor: palette.active,
      anchor: center,
      options: this._salvageOptions(tx, ty),
    }
  }

  private _salvageOptions(tx: number, ty: number): Option[] {
    const target = this._world.salvageAt(tx, ty)
    if (!target) return []
    const center = { x: (tx + 0.5) * TILE_SIZE, y: (ty + 0.5) * TILE_SIZE }
    const seconds = Math.ceil(target.ms / 1000)
    return this._members().map(({ survivor, color }) => {
      const working =
        survivor.salvageProgress !== null &&
        survivor.plan[0]?.kind === "salvage"
      const far = dist(survivor.position, center) > INTERACT_RANGE
      return {
        color,
        actor: shortName(survivor),
        text: target.refusal
          ? target.refusal.toUpperCase()
          : working
            ? "WORKING"
            : far
              ? `TAKE APART ${Math.round(dist(survivor.position, center) / TILE_SIZE)}M`
              : `TAKE APART ${seconds}S`,
        run: target.refusal
          ? null
          : this._assign(survivor, { kind: "salvage", tx, ty }),
      }
    })
  }

  private _stashPrompt(site: Site): Prompt {
    const stock = site.stock
    const name = site.definition.displayName.toUpperCase()
    const near = (survivor: Survivor) =>
      dist(survivor.position, site.position) <= INTERACT_RANGE * 1.2
    const members = this._members()
    const actor =
      members.find(({ survivor }) => survivor.selected && near(survivor)) ??
      members.find(({ survivor }) => near(survivor))
    const weight = stock ? stock.weight.toFixed(0) : "0"
    const camp = this._world.camp
    const row = (
      text: string,
      toStash: boolean,
      keep: (item: ItemName) => boolean,
    ): Option => ({
      color: actor?.color ?? palette.muted,
      actor: actor ? shortName(actor.survivor) : "",
      text: actor ? text : `${text}: GET CLOSER`,
      run: actor
        ? () => camp.transfer(site, actor.survivor, toStash, keep)
        : null,
    })
    const material = (item: ItemName) => items[item].category === "material"
    const supplies = (item: ItemName) =>
      items[item].category === "food" ||
      items[item].category === "medical" ||
      items[item].category === "ammo"
    return {
      key: "hover",
      title: `${name} ${weight}/${site.definition.storage ?? 0} KG`,
      titleColor: palette.active,
      anchor: site.position,
      options: [
        row("STORE MATERIALS", true, material),
        row("STORE EVERYTHING", true, () => true),
        row("TAKE FOOD, CARE, AMMO", false, supplies),
        row("TAKE MATERIALS", false, material),
        ...this._menuSalvage(site),
      ],
    }
  }

  private _gardenPrompt(site: Site): Prompt {
    const name = site.definition.displayName.toUpperCase()
    const grown = Math.floor((site.growMs / GARDEN_GROW_MS) * 100)
    return {
      key: "hover",
      title:
        site.crops > 0 ? `${name}: ${site.crops} READY` : `${name}: ${grown}%`,
      titleColor: site.crops > 0 ? palette.good : palette.muted,
      anchor: site.position,
      options: [
        ...this._members().map(({ survivor, color }) => {
          const near =
            dist(survivor.position, site.position) <= INTERACT_RANGE * 1.2
          return {
            color,
            actor: shortName(survivor),
            text:
              site.crops === 0
                ? "NOTHING YET"
                : near
                  ? `HARVEST ${site.crops}`
                  : "TOO FAR",
            run:
              near && site.crops > 0
                ? () => this._world.camp.harvest(site, survivor)
                : null,
          }
        }),
        ...this._menuSalvage(site),
      ],
    }
  }

  private _sitePrompt(site: Site): Prompt {
    const name = site.definition.displayName.toUpperCase()
    if (!site.needsWork && site.stock) return this._stashPrompt(site)
    if (!site.needsWork && site.definition.grows) {
      return this._gardenPrompt(site)
    }
    if (!site.needsWork && site.kind !== "workbench") {
      return {
        key: "hover",
        title: name,
        titleColor: palette.muted,
        anchor: site.position,
        options: this._menuSalvage(site),
      }
    }
    if (!site.needsWork) {
      const members = this._members()
      const near = (survivor: Survivor) =>
        dist(survivor.position, site.position) <= INTERACT_RANGE * 1.1
      const crafter =
        members.find(({ survivor }) => survivor.selected && near(survivor)) ??
        members.find(({ survivor }) => near(survivor)) ??
        members[0]
      return {
        key: "hover",
        title: `${name}: CRAFT`,
        titleColor: palette.active,
        anchor: site.position,
        options: [
          ...recipeNames.map((recipe) => {
            const definition = recipeCatalog[recipe]
            const survivor = crafter?.survivor
            const missing = survivor ? survivor.craftMissing(recipe) : []
            const cost = Object.entries(definition.cost)
              .map(
                ([item, count]) =>
                  `${count} ${items[item as ItemName].displayName}`,
              )
              .join(" + ")
            const ready = survivor && near(survivor) && missing.length === 0
            return {
              color: crafter?.color ?? palette.muted,
              actor: survivor ? shortName(survivor) : "",
              text: `${definition.displayName.toUpperCase()} (${cost.toUpperCase()})`,
              run:
                ready && survivor ? () => survivor.craft(site, recipe) : null,
              quest: ready
                ? undefined
                : () => this._world.trackCraftQuest(recipe),
            }
          }),
          ...this._menuSalvage(site),
        ],
      }
    }
    const verb = site.built ? "REPAIR" : "BUILD"
    const options: Option[] = this._members().map(({ survivor, color }) => {
      const refusal =
        survivor.workSite === site ? "WORKING" : survivor.workRefusal(site)
      const seconds = Math.ceil(
        (site.workMs - site.progressMs) / 1000 / survivor.buildSpeed(site),
      )
      return {
        color,
        actor: shortName(survivor),
        text: refusal ?? `${verb} ${seconds}S`,
        run: refusal ? null : this._assign(survivor, { kind: "build", site }),
        quest:
          refusal && refusal !== "WORKING"
            ? () => this._world.trackQuest(survivor.workHelp(site, refusal))
            : undefined,
      }
    })
    const helpers = this._members().filter(
      ({ survivor }) => !survivor.selected && survivor.order.kind !== "build",
    )
    if (helpers.length > 0) {
      options.push({
        color: palette.active,
        actor: "ALL",
        text: "ORDER: BUILD THE CAMP PLAN",
        run: () => {
          for (const { survivor } of helpers) survivor.setOrder("build")
          this._world.notify(
            `${helpers.length} member(s) now work on the camp plan`,
          )
        },
      })
    }
    return {
      key: "hover",
      title: `${verb} THE ${name}`,
      titleColor: site.built ? palette.title : palette.active,
      anchor: site.position,
      options: [...options, ...this._menuSalvage(site)],
    }
  }

  /**
   * In the right-click menu, a site can also be taken down.
   */
  private _menuSalvage(site: Site): Option[] {
    return this._menu ? this._salvageOptions(site.tx, site.ty) : []
  }

  private _teammatePrompt(patient: Survivor): Prompt {
    const options: Option[] = []
    if (!patient.selected) {
      options.push({
        color: memberColor(this._world.survivors.indexOf(patient)),
        actor: shortName(patient),
        text: "TAKE CONTROL",
        run: () => this._world.select(patient),
      })
    }
    for (const { survivor, color } of this._members()) {
      if (patient.health >= patient.maxHealth) break
      if (!survivor.hasMedicalSupplies) continue
      options.push({
        color,
        actor: shortName(survivor),
        text: survivor === patient ? "HEAL SELF" : "HEAL",
        run: this._assign(survivor, { kind: "care", patient }),
      })
    }
    if (patient.hasFood && patient.satiety < 70) {
      options.push({
        color: memberColor(this._world.survivors.indexOf(patient)),
        actor: shortName(patient),
        text: "EAT",
        run: () => patient.eat(),
      })
    }
    return {
      key: "hover",
      title: `${patient.preset.displayName.toUpperCase()} ${Math.ceil(patient.health)} HP`,
      titleColor: memberColor(this._world.survivors.indexOf(patient)),
      anchor: patient.position,
      options,
    }
  }

  private _drawOverheads(): void {
    const bars = this._bars.clear()
    this._iconsUsed = 0
    const world = this._world

    for (const survivor of world.survivors) {
      if (survivor.vehicle) continue
      const { x, y } = survivor.position
      const top = Math.round(y - 34)
      if (survivor.canAct || survivor.condition === "fainted") {
        healthBar(bars, Math.round(x), top, 30, survivor.health / 100)
      }
      const icons: string[] = []
      if (survivor.condition === "fainted") icons.push("zzz")
      if (survivor.condition === "dead" && survivor.willRise) {
        icons.push("zombie")
      }
      if (survivor.infection && survivor.isAlive) icons.push("bite")
      if (survivor.hemorrhage) icons.push("blood")
      if (survivor.isPanicking) icons.push("panic")
      if (survivor.canAct && survivor.plan.length > 0) {
        icons.push(survivor.tasksPaused ? "pause" : "task")
      }
      if (survivor.canAct && survivor.satiety < 25) icons.push("food")
      icons.forEach((name, index) => {
        this._icon(
          name,
          Math.round(x + (index - (icons.length - 1) / 2) * (STATUS_ICON + 2)),
          top - 12,
        )
      })
    }

    for (const zombie of world.zombies) {
      if (zombie.health >= zombie.maxHealth || !zombie.seen) continue
      if (!world.fog.isVisible(zombie.position)) continue
      healthBar(
        bars,
        Math.round(zombie.position.x),
        Math.round(zombie.position.y - 30),
        22,
        zombie.health / zombie.maxHealth,
      )
    }

    const icons = this._icons.children
    for (let i = this._iconsUsed; i < icons.length; i++) {
      const icon = icons[i]
      if (icon) icon.visible = false
    }
  }

  private _icon(name: string, x: number, y: number): void {
    if (!this.isSetup) return
    const texture = this._sheet.textures[`icons-${name}`]
    if (!texture) return
    let sprite = this._icons.children[this._iconsUsed] as Sprite | undefined
    if (!sprite) {
      sprite = new Sprite({ anchor: 0.5 })
      this._icons.addChild(sprite)
    }
    this._iconsUsed++
    sprite.texture = texture
    sprite.visible = true
    sprite.position.set(x, y)
  }
}

/**
 * One framed panel of options, rebuilt only when its content changes.
 */
class PromptPanel {
  public readonly container = new Container({ eventMode: "passive" })
  private readonly _frame = new Graphics()
  private readonly _highlight = new Graphics()
  private _signature = ""
  private _width = 0
  private _height = 0
  private _texts: BitmapText[] = []
  private _rows: Container[] = []
  private _runs: ((() => void) | null)[] = []

  private readonly _cursor = pixelText({ text: ">", scale: 2 })

  public constructor() {
    this._cursor.tint = palette.active
    this.container.addChild(this._frame, this._highlight)
  }

  public show(prompt: Prompt, anchor: PointData): void {
    const signature = [
      prompt.title,
      ...prompt.options.map(
        (o) => `${o.actor}${o.text}${o.run !== null}${o.quest !== undefined}`,
      ),
    ].join("|")
    if (signature !== this._signature) {
      this._signature = signature
      this._build(prompt)
    }
    this._runs = prompt.options.map(
      (option) => option.run ?? option.quest ?? null,
    )

    const screen = pixi.screen
    const x = clamp(
      Math.round(anchor.x - this._width / 2),
      4,
      screen.width - this._width - 4,
    )
    const y = clamp(
      Math.round(anchor.y - 58 - this._height),
      4,
      screen.height - this._height - 4,
    )
    this.container.position.set(x, y)
  }

  public contains(point: PointData): boolean {
    const { x, y } = this.container.position
    return (
      point.x >= x &&
      point.x <= x + this._width &&
      point.y >= y &&
      point.y <= y + this._height
    )
  }

  public destroy(): void {
    this.container.destroy({ children: true })
  }

  private _build(prompt: Prompt): void {
    for (const text of this._texts) text.destroy()
    for (const row of this._rows) row.destroy({ children: true })
    this._texts = []
    this._rows = []

    const title = pixelText({ text: prompt.title, scale: 2 })
    title.tint = prompt.titleColor
    title.position.set(PADDING, PADDING - 2)
    this._texts.push(title)
    this.container.addChild(title)

    let width = title.width
    const top = PADDING + ROW_HEIGHT

    prompt.options.forEach((option, index) => {
      const row = new Container()
      row.position.set(0, top + index * ROW_HEIGHT)
      const swatch = new Graphics()
        .rect(PADDING + 14, 6, 8, 8)
        .fill(option.color)
      const actor = pixelText({ text: option.actor, scale: 2 })
      actor.tint = option.run ? option.color : palette.muted
      actor.position.set(PADDING + 28, 0)
      const text = pixelText({ text: option.text, scale: 2 })
      text.tint = option.run ? palette.idle : palette.muted
      text.position.set(PADDING + 28 + 96, 0)
      row.addChild(swatch, actor, text)
      width = Math.max(width, text.x + text.width - PADDING)
      if (option.run || option.quest) {
        row.eventMode = "static"
        row.cursor = "pointer"
        row.on("pointerover", () => {
          sfx.hover()
          this._hover(index)
        })
        row.on("pointerout", () => this._hover(-1))
        row.on("pointertap", (event: FederatedPointerEvent) => {
          event.stopPropagation()
          sfx.click()
          this._runs[index]?.()
        })
      }
      this._rows.push(row)
      this.container.addChild(row)
    })

    if (prompt.options.length === 0) {
      const none = pixelText({ text: "NOTHING TO DO", scale: 2 })
      none.tint = palette.muted
      none.position.set(PADDING + 14, top)
      this._texts.push(none)
      this.container.addChild(none)
    }

    this.container.addChild(this._cursor)
    this._width = Math.ceil(width + PADDING * 2)
    this._height =
      top + Math.max(1, prompt.options.length) * ROW_HEIGHT + PADDING - 4
    for (const row of this._rows) {
      row.hitArea = new Rectangle(0, -2, this._width, ROW_HEIGHT)
    }

    this._frame
      .clear()
      .rect(0, 0, this._width, this._height)
      .fill({ color: palette.panel, alpha: 0.92 })
      .rect(0, 0, this._width, this._height)
      .stroke({ color: prompt.titleColor, width: 2, alignment: 1 })
      .rect(PADDING, PADDING + ROW_HEIGHT - 5, this._width - PADDING * 2, 2)
      .fill({ color: palette.titleShadow })
      .moveTo(this._width / 2 - 6, this._height)
      .lineTo(this._width / 2, this._height + 7)
      .lineTo(this._width / 2 + 6, this._height)
      .fill({ color: prompt.titleColor })
    this._hover(-1)
  }

  private _hover(index: number): void {
    this._highlight.clear()
    const row = this._rows[index]
    this._cursor.visible = row !== undefined
    if (!row) return
    this._highlight
      .rect(2, row.y - 2, this._width - 4, ROW_HEIGHT)
      .fill({ color: palette.titleShadow, alpha: 0.9 })
    this._cursor.position.set(PADDING - 2, row.y)
  }
}

function healthBar(
  graphics: Graphics,
  x: number,
  y: number,
  width: number,
  ratio: number,
): void {
  const clamped = Math.max(0, Math.min(1, ratio))
  const color =
    clamped > 0.6 ? palette.good : clamped > 0.3 ? palette.active : 0xc0182a
  const left = x - width / 2
  graphics
    .rect(left - 1, y - 1, width + 2, 6)
    .fill(palette.outline)
    .rect(left, y, width, 4)
    .fill(palette.titleShadow)
    .rect(left, y, Math.round(width * clamped), 4)
    .fill(color)
}

function shotChance(distance: number, spreadDegrees: number): number {
  const half = (Math.atan2(SHOT_HIT_RADIUS, distance) * 180) / Math.PI
  return Math.min(1, half / Math.max(0.01, spreadDegrees))
}

function shortName(survivor: Survivor): string {
  return (survivor.preset.displayName.split(" ")[0] ?? "").toUpperCase()
}

function pct(chance: number): string {
  return `${Math.round(chance * 100)}%`
}

function clock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
