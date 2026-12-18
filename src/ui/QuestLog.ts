import {
  type BitmapText,
  Container,
  type FederatedPointerEvent,
  Graphics,
  type Ticker,
} from "pixi.js"
import { sfx } from "../audio/sfx.ts"
import Entity from "../core/Entity.ts"
import { pixi } from "../core/pixi.ts"
import type Survival from "../scenes/Survival.ts"
import {
  QUEST_MAX_SHOWN,
  QUEST_MAX_UNSTARRED,
  QUEST_REFRESH_MS,
  QUEST_TTL_MS,
} from "../utils/constants.ts"
import {
  pruneQuests,
  type Quest,
  type QuestHolder,
  questProgress,
  type Requirement,
  upsertQuest,
} from "../world/quests.ts"
import { palette } from "./palette.ts"
import { PIXEL_FONT_SIZE, pixelText } from "./pixelFont.ts"
import { HUD_MARGIN } from "./SurvivalHud.ts"

const PADDING = 8
const TITLE_LINE = PIXEL_FONT_SIZE * 2 + 4
const LINE = PIXEL_FONT_SIZE * 2 + 2
const HINT_LINE = PIXEL_FONT_SIZE + 4
const STAR = 26
const TOP = 190

/**
 * What the troop must find to do the actions that failed, on the left edge
 * of the screen: each requirement with the best count in one bag and where
 * to look. The star keeps a quest; others fade after a while.
 */
export default class QuestLog extends Entity {
  public readonly quests: Quest[] = []
  private readonly _container = new Container({ label: "quests" })
  private _refreshMs = 0
  private _key = ""
  private readonly _readyStarred = new Set<string>()

  public constructor(private readonly _scene: Survival) {
    super()
  }

  public override async onSetup(): Promise<void> {
    this._scene.container.addChild(this._container)
  }

  public add(
    key: string,
    title: string,
    needs: Requirement[],
    owner?: string,
  ): void {
    const isNew = !this.quests.some((quest) => quest.key === key)
    upsertQuest(
      this.quests,
      { key, title, needs, owner, bornAt: this._scene.time },
      QUEST_MAX_UNSTARRED,
    )
    if (isNew) sfx.open()
    this._refreshMs = 0
  }

  public toggleStar(key: string): void {
    const quest = this.quests.find((other) => other.key === key)
    if (!quest) return
    quest.starred = !quest.starred
    quest.bornAt = this._scene.time
    sfx.click()
    this._refreshMs = 0
  }

  /**
   * Starred quests survive a reload.
   */
  public restore(quests: readonly Quest[]): void {
    this.quests.length = 0
    for (const quest of quests) this.quests.push({ ...quest, starred: true })
  }

  public override onUpdate(ticker: Ticker): void {
    this._refreshMs -= ticker.deltaMS
    if (this._refreshMs > 0) return
    this._refreshMs = QUEST_REFRESH_MS

    const holders = this._holders()
    const completed = pruneQuests(
      this.quests,
      this._scene.time,
      QUEST_TTL_MS,
      (quest) => questProgress(quest, holders).ready !== null,
    )
    for (const quest of completed) {
      this._scene.notify(`Ready: ${quest.title}`)
    }
    this._draw(holders)
  }

  public override onDestroy(): void {
    this._container.destroy({ children: true })
  }

  private _holders(): QuestHolder[] {
    return this._scene.survivors
      .filter((survivor) => survivor.canAct)
      .map((survivor) => ({
        name: survivor.preset.displayName,
        inventory: survivor.inventory,
        knowledges: survivor.knowledges,
      }))
  }

  private _draw(holders: QuestHolder[]): void {
    const shown = this.quests.slice(0, QUEST_MAX_SHOWN)
    const progress = shown.map((quest) => questProgress(quest, holders))
    for (const [index, quest] of shown.entries()) {
      const ready = progress[index]?.ready
      if (!quest.starred || !ready) {
        this._readyStarred.delete(quest.key)
      } else if (!this._readyStarred.has(quest.key)) {
        this._readyStarred.add(quest.key)
        this._scene.notify(`Ready: ${quest.title} (${ready})`)
      }
    }
    const key = `${pixi.screen.height}|${shown
      .map(
        (quest, index) =>
          `${quest.key}${quest.starred}${quest.title}${progress[index]?.ready}${progress[
            index
          ]?.lines
            .map((line) => line.text)
            .join(",")}`,
      )
      .join("|")}`
    if (key === this._key) return
    this._key = key

    for (const child of this._container.removeChildren()) {
      child.destroy({ children: true })
    }
    this._container.position.set(HUD_MARGIN, TOP)
    let y = 0
    shown.forEach((quest, index) => {
      const state = progress[index]
      if (!state) return
      const card = this._card(quest, state.ready, state.lines)
      card.y = y
      y += card.height + 6
      this._container.addChild(card)
    })
  }

  private _card(
    quest: Quest,
    ready: string | null,
    lines: { text: string; hint: string; done: boolean }[],
  ): Container {
    const card = new Container()
    const texts: BitmapText[] = []
    const title = pixelText({ text: quest.title.toUpperCase(), scale: 2 })
    title.tint = ready ? palette.good : palette.active
    title.position.set(PADDING + STAR + 8, PADDING)
    texts.push(title)

    let y = PADDING + TITLE_LINE
    if (ready) {
      const who = pixelText({ text: `READY: ${ready.toUpperCase()}`, scale: 2 })
      who.tint = palette.good
      who.position.set(PADDING, y)
      texts.push(who)
      y += LINE
    }
    for (const line of lines) {
      const text = pixelText({
        text: `${line.done ? "+" : "-"} ${line.text.toUpperCase()}`,
        scale: 2,
      })
      text.tint = line.done ? palette.good : palette.idle
      text.position.set(PADDING, y)
      texts.push(text)
      y += LINE
      if (line.done || !line.hint) continue
      const hint = pixelText({ text: line.hint.toUpperCase(), scale: 1 })
      hint.tint = palette.muted
      hint.position.set(PADDING + 20, y)
      texts.push(hint)
      y += HINT_LINE
    }

    const width =
      Math.max(...texts.map((text) => text.x + text.width)) + PADDING
    const height = y + PADDING - 2
    const frame = new Graphics()
      .rect(0, 0, width, height)
      .fill({ color: palette.panel, alpha: 0.85 })
      .rect(0, 0, width, height)
      .stroke({
        color: quest.starred ? palette.active : palette.plum,
        width: 2,
        alignment: 1,
      })
      .rect(0, 0, 3, height)
      .fill(ready ? palette.good : palette.title)

    const star = new Graphics()
    drawStar(star, quest.starred)
    star.scale.set(2)
    star.position.set(PADDING, PADDING - 3)
    star.eventMode = "static"
    star.cursor = "pointer"
    star.hitArea = {
      contains: (x, y) => x >= -2 && y >= 0 && x < 15 && y < 14,
    }
    star.on("pointerover", () => sfx.hover())
    star.on("pointertap", (event: FederatedPointerEvent) => {
      event.stopPropagation()
      this.toggleStar(quest.key)
    })

    card.addChild(frame, star, ...texts)
    return card
  }
}

const STAR_ROWS = [
  "......#......",
  ".....###.....",
  ".....###.....",
  "#############",
  ".###########.",
  "...#######...",
  "...#######...",
  "..####.####..",
  "..###...###..",
  ".##.......##.",
]

function drawStar(graphics: Graphics, filled: boolean): void {
  const color = filled ? palette.active : palette.muted
  STAR_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== "#") continue
      const edge =
        row[x - 1] !== "#" ||
        row[x + 1] !== "#" ||
        STAR_ROWS[y - 1]?.[x] !== "#" ||
        STAR_ROWS[y + 1]?.[x] !== "#"
      if (!filled && !edge) continue
      graphics.rect(x, y + 2, 1, 1)
    }
  })
  graphics.fill(color)
}
