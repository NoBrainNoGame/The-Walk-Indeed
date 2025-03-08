import { EventEmitter, Ticker } from "pixi.js"

export default abstract class Entity extends EventEmitter {
  public parent: Entity | null = null
  public children: Entity[] = []
  public isSetup = false
  public isDestroyed = false

  public abstract onSetup(): Promise<void>

  public abstract onUpdate(ticker: Ticker): void

  public abstract onDestroy(): void

  public addChild(...entities: Entity[]): void {
    entities.forEach((entity) => {
      entity.parent = this
      this.children.push(entity)

      if (this.isSetup) {
        if (!entity.isSetup) {
          entity.setup().catch((error) => {
            error.message = `Error setting up child entity: ${error.message}`
            throw error
          })
        }
      }
    })
  }

  public removeChild(...entities: Entity[]): void {
    entities.forEach((entity) => {
      entity.parent = null
      this.children = this.children.filter((e) => e !== entity)

      if (this.isSetup) {
        if (entity.isSetup) {
          entity.destroy()
        }
      }
    })
  }

  public async setup(): Promise<void> {
    this.isDestroyed = false
    await this.onSetup()
    await Promise.all(this.children.map((child) => child.setup()))
    this.isSetup = true
  }

  public update(ticker: Ticker): void {
    if (!this.isSetup) return
    this.onUpdate(ticker)
    this.children.forEach((child) => child.update(ticker))
  }

  public destroy(): void {
    this.isDestroyed = true
    this.isSetup = false
    this.removeAllListeners()
    this.children.forEach((child) => child.destroy())
    this.onDestroy()
  }

  public getFirstParent<T extends Entity>(instance: new () => T): T | null
  public getFirstParent<T extends Entity>(instance: new () => T, force: true): T
  public getFirstParent<T extends Entity>(
    instance: new () => T,
    force?: boolean,
  ): T | null {
    let currentParent = this.parent

    while (currentParent !== null) {
      if (currentParent instanceof instance) {
        return currentParent
      }
      currentParent = currentParent.parent
    }

    if (force) {
      throw new Error("Parent not found")
    }

    return null
  }
}
